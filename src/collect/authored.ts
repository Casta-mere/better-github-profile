import type { GraphQLError } from './graphql';
import { repoExcluder, type AuthoredRepo } from './profile';
import {
  AUTHORED_YEAR_QUERY,
  HISTORY_QUERY,
  PR_SEARCH_QUERY,
  type AuthoredRepoNode,
  type AuthoredYearResponse,
  type HistoryResponse,
  type PRSearchResponse,
  type RateLimit,
  type RepoNode,
} from './queries';

export interface AuthoredOptions {
  /** The viewer's node id, for `history(author: {id})`. */
  viewerId: string;
  /** The viewer's account creation time; the PR search is split from this year on. */
  createdAt: string;
  /** Contribution years, for `commitContributionsByRepository`. */
  years: number[];
  includePrivate: boolean;
  includeForks: boolean;
  /** Repo names, or `owner/name`, matched case-insensitively. */
  excludeRepos: string[];
  maxLinesPerCommit: number;
  warn: (msg: string) => void;
  now?: () => Date;
}

export type TolerantQuery = <T>(
  query: string,
  variables?: Record<string, unknown>,
) => Promise<{ data: T; tolerated: GraphQLError[] }>;

/** GitHub search returns at most this many results per query. */
const SEARCH_CAP = 1000;
/** `commitContributionsByRepository` returns at most this many repos per range. */
const CONTRIBUTION_CAP = 100;
/** Stop before the hourly GraphQL budget runs out mid-run. */
const MIN_REMAINING = 100;
const PR_QUERY = 'is:pr author:@me';

/**
 * Find the repos the viewer wrote code in (owned repos, repos of their PRs, repos from
 * their commit contributions) and sum the lines they added on each default branch:
 * merge commits skipped, each commit capped at `maxLinesPerCommit`. Requests are sequential.
 * Repos the token can't read (SAML SSO, permissions) are skipped with one warning that
 * names no repo or org. Any other failure rejects.
 */
export async function collectAuthored(query: TolerantQuery, owned: RepoNode[], o: AuthoredOptions): Promise<AuthoredRepo[]> {
  let remaining: number | undefined;
  let unreadable = 0;
  const ask = async <T extends RateLimit>(q: string, variables: Record<string, unknown>) => {
    if (remaining !== undefined && remaining < MIN_REMAINING) {
      throw new Error(
        `GitHub rate limit nearly used up (${remaining} left); authored languages need more requests. ` +
          'The next scheduled run will retry.',
      );
    }
    const { data, tolerated } = await query<T>(q, variables);
    if (data.rateLimit) remaining = data.rateLimit.remaining;
    return { data, tolerated };
  };

  // Candidates, keyed by repo id: the first one found wins.
  const candidates = new Map<string, AuthoredRepoNode>();
  const add = (r: AuthoredRepoNode | null | undefined) => {
    if (r && !candidates.has(r.id)) candidates.set(r.id, r);
  };
  owned.forEach(add);

  // Repos of the viewer's PRs. Null nodes (no access) are simply missing.
  const searchPage = async (q: string, after: string | null) => {
    const { data, tolerated } = await ask<PRSearchResponse>(PR_SEARCH_QUERY, { q, after });
    unreadable += tolerated.length;
    return data.search;
  };
  const firstPage = (q: string) => searchPage(q, null);
  /** Take every page of a search whose first page is already here. */
  const searchAll = async (q: string, first: PRSearchResponse['search']) => {
    for (let page = first; ; ) {
      for (const n of page.nodes) add(n?.repository);
      if (!page.pageInfo.hasNextPage) return;
      page = await searchPage(q, nextCursor(page.pageInfo, 'pull requests'));
    }
  };

  const all = await firstPage(PR_QUERY);
  if (all.issueCount <= SEARCH_CAP) await searchAll(PR_QUERY, all);
  else {
    const now = (o.now ?? (() => new Date()))();
    for (let year = new Date(o.createdAt).getUTCFullYear(); year <= now.getUTCFullYear(); year++) {
      const yq = `${PR_QUERY} created:${year}-01-01..${year}-12-31`;
      const yearPage = await firstPage(yq);
      if (yearPage.issueCount <= SEARCH_CAP) {
        await searchAll(yq, yearPage);
        continue;
      }
      for (let month = 1; month <= 12; month++) {
        const mm = String(month).padStart(2, '0');
        const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
        const mq = `${PR_QUERY} created:${year}-${mm}-01..${year}-${mm}-${last}`;
        const monthPage = await firstPage(mq);
        if (monthPage.issueCount > SEARCH_CAP) {
          o.warn(
            `More than ${SEARCH_CAP} pull requests in ${year}-${mm}; GitHub search returns only the first ${SEARCH_CAP}, ` +
              'so some repositories may be missed.',
          );
        }
        await searchAll(mq, monthPage);
      }
    }
  }

  // Repos from commit contributions: public repos pushed to without a PR. GitHub returns at
  // most CONTRIBUTION_CAP repos per range, so a full year is asked again month by month.
  const contributions = async (from: string, to: string) => {
    const { data, tolerated } = await ask<AuthoredYearResponse>(AUTHORED_YEAR_QUERY, { from, to });
    unreadable += tolerated.length;
    const found = data.viewer.contributionsCollection.commitContributionsByRepository;
    for (const c of found) add(c?.repository);
    return found.length;
  };
  let fullMonths = 0;
  for (const year of o.years) {
    if ((await contributions(`${year}-01-01T00:00:00Z`, `${year}-12-31T23:59:59Z`)) < CONTRIBUTION_CAP) continue;
    for (let month = 1; month <= 12; month++) {
      const mm = String(month).padStart(2, '0');
      const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
      const n = await contributions(`${year}-${mm}-01T00:00:00Z`, `${year}-${mm}-${last}T23:59:59Z`);
      if (n >= CONTRIBUTION_CAP) fullMonths++;
    }
  }
  if (fullMonths > 0) {
    o.warn(
      `Commits went to ${CONTRIBUTION_CAP} repositories or more in ${fullMonths} ${fullMonths === 1 ? 'month' : 'months'}; ` +
        `GitHub lists only ${CONTRIBUTION_CAP} per month, so repositories you pushed to without a pull request may be missed.`,
    );
  }

  // Filter before any history request. A repo with no language bytes would add no weight.
  const isExcluded = repoExcluder(o.excludeRepos);
  const hasLanguages = (r: AuthoredRepoNode) => (r.languages?.edges ?? []).some((e) => e.size > 0);
  const repos = [...candidates.values()].filter(
    (r) =>
      (o.includePrivate || !r.isPrivate) &&
      (o.includeForks || !r.isFork) &&
      !isExcluded(r.owner.login, r.name) &&
      hasLanguages(r),
  );

  /** Lines the viewer added to one repo, or `null` when the token can't read it. */
  const linesOf = async (repo: AuthoredRepoNode): Promise<number | null> => {
    let lines = 0;
    let after: string | null = null;
    for (;;) {
      const res: { data: HistoryResponse; tolerated: GraphQLError[] } = await ask<HistoryResponse>(HISTORY_QUERY, {
        id: repo.id,
        author: o.viewerId,
        after,
      });
      if (res.tolerated.length > 0) return null;
      const history = res.data.node?.defaultBranchRef?.target?.history;
      if (!history) return lines;
      for (const c of history.nodes) {
        // More than one parent is a merge: its additions repeat the merged branch.
        if (c.parents.totalCount <= 1) lines += Math.min(c.additions, o.maxLinesPerCommit);
      }
      if (!history.pageInfo.hasNextPage) return lines;
      after = nextCursor(history.pageInfo, 'commits');
    }
  };

  const result: AuthoredRepo[] = [];
  let skipped = 0;
  for (const repo of repos) {
    const lines = await linesOf(repo);
    if (lines === null) skipped++;
    else if (lines > 0) {
      result.push({
        owner: repo.owner.login,
        name: repo.name,
        isPrivate: repo.isPrivate,
        isFork: repo.isFork,
        languages: (repo.languages?.edges ?? []).map(({ size, node }) => ({ name: node.name, color: node.color, bytes: size })),
        lines,
      });
    }
  }

  if (skipped > 0 || unreadable > 0) o.warn(skippedMessage(skipped, unreadable));
  return result;
}

/**
 * The cursor of the next page. A next page without a cursor would silently truncate the
 * data, so it fails the run instead (as `fetchRepos` does) and the last good card stays.
 */
function nextCursor(pageInfo: { endCursor: string | null }, what: string): string {
  if (!pageInfo.endCursor) throw new Error(`GitHub reported more ${what} but returned no page cursor`);
  return pageInfo.endCursor;
}

/** Counts only: no repo or org name. */
function skippedMessage(repos: number, results: number): string {
  const parts: string[] = [];
  if (repos > 0) parts.push(`${repos} ${repos === 1 ? 'repository' : 'repositories'}`);
  if (results > 0) parts.push(`${results} pull request or contribution ${results === 1 ? 'result' : 'results'}`);
  return (
    `Skipped ${parts.join(' and ')} that the token can't read (organization SAML SSO or permissions). ` +
    'Authorize the token for those organizations to count them.'
  );
}
