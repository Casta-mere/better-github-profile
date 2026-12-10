import { describe, expect, it } from 'vitest';
import type { Fetch } from '../site/check';
import { compareWorkflow, fetchWorkflowFile, setupToLoad, workflowToRead, workflowView, type WorkflowFile } from '../site/workflow-state';
import { CURRENT_VERSION, DEFAULT_SETUP, workflowYaml } from '../src/snippets/index';

/** A canned GitHub API answer, or a fetch that throws like a browser does when offline. */
type Route = { status?: number; body?: unknown; headers?: Record<string, string> } | 'network-error';

const FILE = '/repos/octo/octo/contents/.github/workflows/profile-cards.yml';

/** Answers `route` for the workflow file; anything else is GitHub's 404. Records the URLs it was asked for. */
function fakeFetch(route?: Route): Fetch & { calls: string[] } {
  const calls: string[] = [];
  const fetch: Fetch = async (url) => {
    calls.push(url);
    const path = url.replace(/^https:\/\/api\.github\.com/, '');
    if (path !== FILE || route === undefined) return Response.json({ message: 'Not Found' }, { status: 404 });
    if (route === 'network-error') throw new TypeError('Failed to fetch');
    return Response.json(route.body ?? {}, { status: route.status ?? 200, headers: route.headers });
  };
  return Object.assign(fetch, { calls });
}

/** The contents API's answer for a file: UTF-8 bytes in base64, wrapped at 60 columns like GitHub does. */
const contents = (text: string): Route => ({
  body: {
    name: 'profile-cards.yml',
    path: '.github/workflows/profile-cards.yml',
    type: 'file',
    encoding: 'base64',
    content: `${Buffer.from(text, 'utf8').toString('base64').replace(/.{60}/g, '$&\n')}\n`,
  },
});

const native = workflowYaml(DEFAULT_SETUP);
const strip = workflowYaml({ ...DEFAULT_SETUP, theme: 'strip', cards: ['strip'] });

describe('fetchWorkflowFile', () => {
  it('reads WORKFLOW_PATH in <user>/<user> through the contents API', async () => {
    const fetch = fakeFetch();
    await fetchWorkflowFile('octo', fetch);
    expect(fetch.calls).toEqual([`https://api.github.com${FILE}`]);
  });

  it('is missing on a 404', async () => {
    expect(await fetchWorkflowFile('octo', fakeFetch())).toEqual({ kind: 'missing' });
  });

  it('decodes the base64 content as UTF-8, non-ASCII included', async () => {
    const text = `# Profile cards — café ✓ 名片\n${native}`;
    expect(await fetchWorkflowFile('octo', fakeFetch(contents(text)))).toEqual({ kind: 'found', content: text });
  });

  it('finds the generated workflow, byte for byte', async () => {
    const file = await fetchWorkflowFile('octo', fakeFetch(contents(native)));
    expect(file).toEqual({ kind: 'found', content: native });
  });

  it('reports the rate limit: a 403 with no requests left, or a 429', async () => {
    const limited: Route = {
      status: 403,
      body: { message: 'API rate limit exceeded for 203.0.113.7.' },
      headers: { 'x-ratelimit-remaining': '0' },
    };
    expect(await fetchWorkflowFile('octo', fakeFetch(limited))).toEqual({ kind: 'rate-limited' });
    expect(await fetchWorkflowFile('octo', fakeFetch({ status: 429 }))).toEqual({ kind: 'rate-limited' });
  });

  it('reports a network error', async () => {
    expect(await fetchWorkflowFile('octo', fakeFetch('network-error'))).toEqual({ kind: 'network-error' });
  });

  it('reports any other status as an HTTP error', async () => {
    expect(await fetchWorkflowFile('octo', fakeFetch({ status: 500 }))).toEqual({ kind: 'http-error', status: 500 });
    expect(await fetchWorkflowFile('octo', fakeFetch({ status: 403, body: { message: 'Forbidden' } }))).toEqual({
      kind: 'http-error',
      status: 403,
    });
  });

  it('reports a body without base64 content (a directory, a file too large to inline, garbage) as an HTTP error', async () => {
    const bad = { kind: 'http-error', status: 200 };
    expect(await fetchWorkflowFile('octo', fakeFetch({ body: [{ name: 'x.yml' }] }))).toEqual(bad);
    expect(await fetchWorkflowFile('octo', fakeFetch({ body: { encoding: 'none', content: '' } }))).toEqual(bad);
    expect(await fetchWorkflowFile('octo', fakeFetch({ body: { encoding: 'base64', content: '!!!' } }))).toEqual(bad);
  });
});

describe('compareWorkflow', () => {
  it('is same for the generated workflow itself', () => {
    expect(compareWorkflow(native, native)).toBe('same');
  });

  it('is same when only line endings differ (CRLF, CR)', () => {
    expect(compareWorkflow(native.replace(/\n/g, '\r\n'), native)).toBe('same');
    expect(compareWorkflow(native, native.replace(/\n/g, '\r'))).toBe('same');
  });

  it('is same with or without the trailing newline', () => {
    expect(native.endsWith('\n')).toBe(true);
    expect(compareWorkflow(native.trimEnd(), native)).toBe('same');
    expect(compareWorkflow(`${native}\n\n`, native)).toBe('same');
    expect(compareWorkflow(`${native.replace(/\n/g, '\r\n')}\r\n`, native.trimEnd())).toBe('same');
  });

  it('is same when lines carry trailing spaces or tabs', () => {
    expect(compareWorkflow(native.replace(/\n/g, '  \n').replace(/name: Profile cards/, '$&\t'), native)).toBe('same');
  });

  it('a file differing only in its stamp is the same', () => {
    expect(compareWorkflow(native.replace('setup: 1.3.0', 'setup: 1.0.0'), native)).toBe('same');
  });

  it('a file with no stamp but the same body is the same', () => {
    expect(compareWorkflow(native.split('\n').slice(2).join('\n'), native)).toBe('same');
  });

  it('is different for another theme or set of cards', () => {
    expect(compareWorkflow(native, strip)).toBe('different');
    const overviewOnly = workflowYaml({ ...DEFAULT_SETUP, cards: ['overview'] });
    expect(compareWorkflow(native, overviewOnly)).toBe('different');
  });

  it('is different when indentation changes, since YAML reads it', () => {
    expect(compareWorkflow(native.replace('    runs-on', '  runs-on'), native)).toBe('different');
  });
});

const found = (content: string): WorkflowFile => ({ kind: 'found', content });

describe('workflowView', () => {
  const view = (file: WorkflowFile | undefined, yaml = native, hasTarget = true) => workflowView({ file, hasTarget, yaml });

  it('is checking for a found repository whose file is not known yet, so Add is not offered', () => {
    expect(view(undefined)).toBe('checking');
  });

  it('is outdated when the same file was written by a version older than the options since', () => {
    const old = (fileVersion: string | null, yaml = native) => workflowView({ file: found(native), hasTarget: true, yaml, fileVersion });
    expect(old('1.0.0')).toBe('outdated');
    expect(old('1.2.0')).toBe('same'); // only untargeted news since
    expect(old(CURRENT_VERSION)).toBe('same');
    expect(old(null)).toBe('same');
    expect(old('1.0.0', strip)).toBe('different');
  });

  it('keeps showing a known answer, also while a new read runs: no flicker back to checking', () => {
    expect(view(found(native))).toBe('same');
    expect(view(found(strip))).toBe('different');
    expect(view({ kind: 'missing' })).toBe('missing');
    expect(view({ kind: 'rate-limited' })).toBe('trouble');
  });

  it('is missing once the read settles on a 404', () => {
    expect(view({ kind: 'missing' })).toBe('missing');
  });

  it('compares a found file with the YAML the page generates now', () => {
    expect(view(found(native.replace(/\n/g, '\r\n')))).toBe('same');
    expect(view(found(native), strip)).toBe('different');
    expect(view(found(strip), strip)).toBe('same');
  });

  it('is trouble when GitHub gave no answer, for the file or for the repository', () => {
    expect(view({ kind: 'network-error' })).toBe('trouble');
    expect(view({ kind: 'http-error', status: 500 })).toBe('trouble');
  });

  it('is missing without a target: the links are off, and the step reads as before', () => {
    expect(view(undefined, native, false)).toBe('missing');
    expect(view({ kind: 'rate-limited' }, native, false)).toBe('missing');
  });
});

describe('workflowToRead', () => {
  it('reads a found repository whose file is unknown and not being read', () => {
    expect(workflowToRead({ owner: 'octo', file: undefined, reading: false })).toBe('octo');
  });

  it('does not ask twice while a read is in flight', () => {
    expect(workflowToRead({ owner: 'octo', file: undefined, reading: true })).toBeNull();
  });

  it('does not read again once something is known (a refresh is asked for explicitly)', () => {
    expect(workflowToRead({ owner: 'octo', file: found(native), reading: false })).toBeNull();
    expect(workflowToRead({ owner: 'octo', file: { kind: 'missing' }, reading: false })).toBeNull();
    expect(workflowToRead({ owner: 'octo', file: { kind: 'rate-limited' }, reading: false })).toBeNull();
  });

  it('reads nothing without a found repository', () => {
    expect(workflowToRead({ owner: null, file: undefined, reading: false })).toBeNull();
  });
});

describe('setupToLoad', () => {
  const found: WorkflowFile = { kind: 'found', content: native };
  const base = { owner: 'octo', file: found, touched: false, loadedFor: null };

  it('loads a found file the visitor has not touched anything before', () => {
    expect(setupToLoad(base)).toBe('load');
  });

  it('offers it when the visitor has changed a control', () => {
    expect(setupToLoad({ ...base, touched: true })).toBe('offer');
  });

  it('does nothing for an owner already loaded, whatever the case', () => {
    expect(setupToLoad({ ...base, owner: 'Octo', loadedFor: 'octo' })).toBe('none');
    expect(setupToLoad({ ...base, owner: 'Octo', loadedFor: 'octo', touched: true })).toBe('none');
  });

  it('does nothing without a found file', () => {
    expect(setupToLoad({ ...base, file: { kind: 'missing' } })).toBe('none');
    expect(setupToLoad({ ...base, file: undefined })).toBe('none');
    expect(setupToLoad({ ...base, file: { kind: 'network-error' } })).toBe('none');
  });

  it('does nothing without an owner', () => {
    expect(setupToLoad({ ...base, owner: null })).toBe('none');
  });

  it('loads another owner after one was loaded', () => {
    expect(setupToLoad({ ...base, loadedFor: 'someone' })).toBe('load');
  });
});
