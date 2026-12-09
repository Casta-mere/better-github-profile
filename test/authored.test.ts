import { describe, expect, it, vi } from 'vitest';
import { collectAuthored, type AuthoredOptions, type TolerantQuery } from '../src/collect/authored';
import type { GraphQLError } from '../src/collect/graphql';
import type { AuthoredRepoNode, RepoNode } from '../src/collect/queries';

type Vars = Record<string, unknown>;
interface Call {
  query: string;
  variables: Vars;
}
interface Commit {
  additions: number;
  parents: number;
}

const node = (id: string, owner: string, name: string, extra: Partial<AuthoredRepoNode> = {}): AuthoredRepoNode => ({
  id,
  name,
  owner: { login: owner },
  isPrivate: false,
  isFork: false,
  languages: { edges: [{ size: 100, node: { name: 'Go', color: '#00ADD8' } }] },
  ...extra,
});

const owned = (id: string, name: string, extra: Partial<AuthoredRepoNode> = {}): RepoNode => ({
  ...node(id, 'octo', name, extra),
  stargazerCount: 0,
  forkCount: 0,
  primaryLanguage: null,
});

const FORBIDDEN: GraphQLError = {
  type: 'FORBIDDEN',
  message: 'Resource protected by organization SAML enforcement.',
  path: ['node'],
};

interface Setup {
  /** PR search results by `$q` (`is:pr author:@me` plus any `created:` range). */
  search?: (q: string) => { issueCount: number; repos: AuthoredRepoNode[] } | undefined;
  /** Repos from commit contributions, by year. */
  years?: Record<number, AuthoredRepoNode[]>;
  /** Repos from commit contributions by exact `from`/`to`; overrides `years` when given. */
  contributions?: (from: string, to: string) => AuthoredRepoNode[];
  /** Commits per repo id; a repo missing here has no default branch. */
  history?: Record<string, Commit[]>;
  /** Repo ids whose history query comes back FORBIDDEN. */
  forbidden?: string[];
  remaining?: number;
  /** Report `hasNextPage: true` with no cursor on this kind of query. */
  brokenCursor?: 'search' | 'history';
}

/** A fake tolerant query that routes by query text, like `fakeGitHub` in collect.test.ts. */
function fakeQuery(setup: Setup) {
  const calls: Call[] = [];
  const remaining = setup.remaining ?? 5000;
  const query = vi.fn(async (q: string, variables: Vars = {}) => {
    calls.push({ query: q, variables });
    const rateLimit = { remaining };
    if (q.includes('search(')) {
      const r = setup.search?.(String(variables.q)) ?? { issueCount: 0, repos: [] };
      const start = variables.after ? Number(variables.after) : 0;
      const page = r.repos.slice(start, start + 100);
      const hasNextPage = start + 100 < r.repos.length;
      return {
        data: {
          search: {
            issueCount: r.issueCount,
            pageInfo:
              setup.brokenCursor === 'search'
                ? { hasNextPage: true, endCursor: null }
                : { hasNextPage, endCursor: hasNextPage ? String(start + 100) : null },
            nodes: page.map((repository) => ({ repository })),
          },
          rateLimit,
        },
        tolerated: [],
      };
    }
    if (q.includes('commitContributionsByRepository')) {
      const year = Number(String(variables.from).slice(0, 4));
      const repos = setup.contributions
        ? setup.contributions(String(variables.from), String(variables.to))
        : (setup.years?.[year] ?? []);
      return {
        data: { viewer: { contributionsCollection: { commitContributionsByRepository: repos.map((repository) => ({ repository })) } }, rateLimit },
        tolerated: [],
      };
    }
    if (q.includes('history(')) {
      const id = String(variables.id);
      if (setup.forbidden?.includes(id)) return { data: { node: null, rateLimit }, tolerated: [FORBIDDEN] };
      const commits = setup.history?.[id];
      if (!commits) return { data: { node: { defaultBranchRef: null }, rateLimit }, tolerated: [] };
      const start = variables.after ? Number(variables.after) : 0;
      const page = commits.slice(start, start + 100);
      const hasNextPage = start + 100 < commits.length;
      return {
        data: {
          node: {
            defaultBranchRef: {
              target: {
                history: {
                  pageInfo:
                    setup.brokenCursor === 'history'
                      ? { hasNextPage: true, endCursor: null }
                      : { hasNextPage, endCursor: hasNextPage ? String(start + 100) : null },
                  nodes: page.map((c) => ({ additions: c.additions, parents: { totalCount: c.parents } })),
                },
              },
            },
          },
          rateLimit,
        },
        tolerated: [],
      };
    }
    throw new Error(`fake query: no route for ${q.slice(0, 40)}`);
  });
  const historyIds = () => calls.filter((c) => c.query.includes('history(')).map((c) => c.variables.id);
  const searchQs = () => calls.filter((c) => c.query.includes('search(')).map((c) => String(c.variables.q));
  return { query: query as unknown as TolerantQuery, calls, historyIds, searchQs };
}

const OPTS: AuthoredOptions = {
  viewerId: 'U1',
  createdAt: '2021-03-02T10:00:00Z',
  years: [2025, 2026],
  includePrivate: true,
  includeForks: false,
  excludeRepos: [],
  maxLinesPerCommit: 2000,
  warn: () => {},
};

const run = (setup: Setup, ownedRepos: RepoNode[] = [], o: Partial<AuthoredOptions> = {}) => {
  const fake = fakeQuery(setup);
  return { fake, result: collectAuthored(fake.query, ownedRepos, { ...OPTS, ...o }) };
};

const ones = (n: number): Commit[] => Array.from({ length: n }, () => ({ additions: 1, parents: 1 }));

describe('collectAuthored', () => {
  it('sums capped additions and skips merges', async () => {
    const { result } = run({
      history: {
        R1: [
          { additions: 50, parents: 1 },
          { additions: 5000, parents: 1 },
          { additions: 9999, parents: 2 },
        ],
      },
    }, [owned('R1', 'foo')]);
    expect(await result).toEqual([
      { owner: 'octo', name: 'foo', isPrivate: false, isFork: false, languages: [{ name: 'Go', color: '#00ADD8', bytes: 100 }], lines: 2050 },
    ]);
  });

  it('counts a root commit (no parents)', async () => {
    const { result } = run({ history: { R1: [{ additions: 7, parents: 0 }] } }, [owned('R1', 'foo')]);
    expect((await result)[0].lines).toBe(7);
  });

  it('pages through history', async () => {
    const { result, fake } = run({ history: { R1: ones(101) } }, [owned('R1', 'foo')]);
    expect((await result)[0].lines).toBe(101);
    const calls = fake.calls.filter((c) => c.query.includes('history('));
    expect(calls).toHaveLength(2);
    expect(calls[0].variables).toMatchObject({ id: 'R1', author: 'U1' });
    expect(calls[1].variables.after).toBe('100');
  });

  it('dedupes repos by id', async () => {
    const pr = node('R1', 'octo', 'foo');
    const { result, fake } = run(
      {
        search: () => ({ issueCount: 2, repos: [pr, pr] }),
        years: { 2025: [pr], 2026: [pr] },
        history: { R1: ones(3) },
      },
      [owned('R1', 'foo')],
    );
    expect(await result).toHaveLength(1);
    expect(fake.historyIds()).toEqual(['R1']);
  });

  it('finds org repos through PRs and other repos through contributions', async () => {
    const { result } = run({
      search: () => ({ issueCount: 1, repos: [node('O1', 'acme', 'api')] }),
      years: { 2025: [node('P1', 'someone', 'lib')] },
      history: { O1: ones(2), P1: ones(3) },
    });
    expect((await result).map((r) => [r.owner, r.name, r.lines])).toEqual([
      ['acme', 'api', 2],
      ['someone', 'lib', 3],
    ]);
  });

  it('queries contributions for each given year', async () => {
    const { result, fake } = run({});
    await result;
    const years = fake.calls.filter((c) => c.query.includes('commitContributionsByRepository'));
    expect(years.map((c) => c.variables)).toEqual([
      { from: '2025-01-01T00:00:00Z', to: '2025-12-31T23:59:59Z' },
      { from: '2026-01-01T00:00:00Z', to: '2026-12-31T23:59:59Z' },
    ]);
  });

  it('splits a contribution year that hits the 100-repo limit by month', async () => {
    const many = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => node(`${prefix}${i}`, 'someone', `${prefix}${i}`));
    const { result, fake } = run(
      {
        contributions: (from, to) => {
          if (from === '2025-01-01T00:00:00Z' && to === '2025-12-31T23:59:59Z') return many('Y', 100);
          if (from === '2025-03-01T00:00:00Z' && to === '2025-03-31T23:59:59Z') return [node('M3', 'someone', 'march-only')];
          return [];
        },
        history: { M3: ones(4), Y0: ones(1) },
      },
      [],
      { years: [2025] },
    );
    const repos = await result;
    const ranges = fake.calls.filter((c) => c.query.includes('commitContributionsByRepository')).map((c) => [c.variables.from, c.variables.to]);
    expect(ranges).toHaveLength(13);
    expect(ranges[1]).toEqual(['2025-01-01T00:00:00Z', '2025-01-31T23:59:59Z']);
    expect(ranges[2]).toEqual(['2025-02-01T00:00:00Z', '2025-02-28T23:59:59Z']);
    expect(ranges[12]).toEqual(['2025-12-01T00:00:00Z', '2025-12-31T23:59:59Z']);
    expect(repos.map((r) => r.name).sort()).toEqual(['Y0', 'march-only']);
  });

  it('warns, with counts only, when a month still hits the 100-repo limit', async () => {
    const warn = vi.fn();
    const full = Array.from({ length: 100 }, (_, i) => node(`Z${i}`, 'acme', `z${i}`));
    const { result } = run({ contributions: () => full }, [], { years: [2025], warn });
    await result;
    expect(warn).toHaveBeenCalledTimes(1);
    const msg = String(warn.mock.calls[0][0]);
    expect(msg).toMatch(/100 repositories/);
    expect(msg).toMatch(/12 months?/);
    expect(msg).not.toMatch(/acme|z0/);
  });

  it('throws when the PR search reports a next page without a cursor', async () => {
    const { result } = run({ brokenCursor: 'search', search: () => ({ issueCount: 1, repos: [node('O1', 'acme', 'api')] }) });
    await expect(result).rejects.toThrow(/no page cursor/);
  });

  it('throws when commit history reports a next page without a cursor', async () => {
    const { result } = run({ brokenCursor: 'history', history: { R1: ones(3) } }, [owned('R1', 'foo')]);
    await expect(result).rejects.toThrow(/no page cursor/);
  });

  it('does not fetch history for repos with no language bytes', async () => {
    const { result, fake } = run(
      {
        search: () => ({ issueCount: 2, repos: [node('E1', 'acme', 'empty', { languages: { edges: [] } }), node('N1', 'acme', 'nolangs', { languages: null })] }),
        history: { E1: ones(5), N1: ones(5), R1: ones(1) },
      },
      [owned('R1', 'foo')],
    );
    expect((await result).map((r) => r.name)).toEqual(['foo']);
    expect(fake.historyIds()).toEqual(['R1']);
  });

  it('splits the PR search when issueCount > 1000', async () => {
    const current = new Date().getUTCFullYear();
    const history: Record<string, Commit[]> = {};
    const search = (q: string) => {
      const m = /created:(\d{4})-01-01\.\.\1-12-31$/.exec(q);
      if (!m) return { issueCount: 1500, repos: [node('X', 'acme', 'first-page-only')] };
      const year = Number(m[1]);
      history[`Y${year}`] = ones(1);
      return { issueCount: 1, repos: [node(`Y${year}`, 'acme', `repo-${year}`)] };
    };
    const { result, fake } = run({ search, history });
    const repos = await result;
    const qs = fake.searchQs();
    expect(qs[0]).toBe('is:pr author:@me');
    const years = Array.from({ length: current - 2021 + 1 }, (_, i) => 2021 + i);
    expect(qs.slice(1)).toEqual(years.map((y) => `is:pr author:@me created:${y}-01-01..${y}-12-31`));
    expect(repos.map((r) => r.name)).toEqual(years.map((y) => `repo-${y}`));
  });

  it('splits a year still over 1000 by month, and warns about a month still over 1000', async () => {
    const warn = vi.fn();
    const search = (q: string) => {
      if (!q.includes('created:')) return { issueCount: 3000, repos: [] };
      if (q.endsWith('created:2021-01-01..2021-12-31')) return { issueCount: 2500, repos: [] };
      if (q.endsWith('created:2021-02-01..2021-02-28')) return { issueCount: 1200, repos: [node('F', 'acme', 'feb')] };
      if (q.endsWith('created:2021-03-01..2021-03-31')) return { issueCount: 1, repos: [node('M', 'acme', 'mar')] };
      return { issueCount: 0, repos: [] };
    };
    const { result, fake } = run({ search, history: { F: ones(1), M: ones(1) } }, [], {
      warn,
      now: () => new Date('2022-06-01T00:00:00Z'),
    });
    expect((await result).map((r) => r.name)).toEqual(['feb', 'mar']);
    const qs = fake.searchQs();
    expect(qs).toContain('is:pr author:@me created:2021-12-01..2021-12-31');
    expect(qs).toContain('is:pr author:@me created:2022-01-01..2022-12-31');
    expect(qs).not.toContain('is:pr author:@me created:2022-01-01..2022-01-31');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('1000');
    expect(warn.mock.calls[0][0]).not.toContain('acme');
  });

  it('skips repos of an SSO-protected org', async () => {
    const warn = vi.fn();
    const { result } = run(
      {
        search: () => ({ issueCount: 2, repos: [node('O1', 'acme', 'api'), node('O2', 'other', 'web')] }),
        history: { O1: ones(5), O2: ones(4), R1: ones(1) },
        forbidden: ['O1'],
      },
      [owned('R1', 'foo')],
      { warn },
    );
    expect((await result).map((r) => r.name)).toEqual(['foo', 'web']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('Skipped 1 repositor');
    expect(warn.mock.calls[0][0]).not.toContain('acme');
    expect(warn.mock.calls[0][0]).not.toContain('api');
  });

  it('does not warn when nothing was skipped', async () => {
    const warn = vi.fn();
    await run({ history: { R1: ones(1) } }, [owned('R1', 'foo')], { warn }).result;
    expect(warn).not.toHaveBeenCalled();
  });

  it('repo without default branch contributes nothing', async () => {
    const { result } = run({ history: { R2: ones(1) } }, [owned('R1', 'empty'), owned('R2', 'foo')]);
    expect((await result).map((r) => r.name)).toEqual(['foo']);
  });

  it('a repo without commits by the user is left out', async () => {
    const { result } = run({ history: { R1: [] } }, [owned('R1', 'foo')]);
    expect(await result).toEqual([]);
  });

  it('private repos are not fetched when includePrivate is false', async () => {
    const { result, fake } = run(
      {
        search: () => ({ issueCount: 1, repos: [node('P1', 'acme', 'secret', { isPrivate: true })] }),
        history: { P1: ones(1), R1: ones(1) },
      },
      [owned('R1', 'foo')],
      { includePrivate: false },
    );
    expect((await result).map((r) => r.name)).toEqual(['foo']);
    expect(fake.historyIds()).not.toContain('P1');
  });

  it('forks are not fetched unless includeForks', async () => {
    const setup = { search: () => ({ issueCount: 1, repos: [node('F1', 'octo', 'fork', { isFork: true })] }), history: { F1: ones(1) } };
    const off = run(setup);
    expect(await off.result).toEqual([]);
    expect(off.fake.historyIds()).toEqual([]);
    const on = run(setup, [], { includeForks: true });
    expect((await on.result).map((r) => r.name)).toEqual(['fork']);
  });

  it('excludeRepos owner/name skips the history fetch', async () => {
    const { result, fake } = run(
      {
        search: () => ({ issueCount: 1, repos: [node('O1', 'acme', 'api')] }),
        history: { O1: ones(1), R1: ones(1) },
      },
      [owned('R1', 'api')],
      { excludeRepos: ['ACME/API'] },
    );
    expect((await result).map((r) => r.owner)).toEqual(['octo']);
    expect(fake.historyIds()).toEqual(['R1']);
  });

  it('throws when rate limit is nearly used up', async () => {
    const { result } = run({ remaining: 50, history: { R1: ones(1) } }, [owned('R1', 'foo')]);
    await expect(result).rejects.toThrow(/rate limit/);
  });
});
