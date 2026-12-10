import { describe, expect, it } from 'vitest';
import { PAGE_URL, whatsNewNotice, workflowPathFromRef } from '../src/action/whats-new';
import { DEFAULT_SETUP, workflowYaml } from '../src/snippets/index';

const v10 = [
  'name: Profile cards',
  'jobs:',
  '  update:',
  '    steps:',
  '      - uses: casta-mere/better-github-profile@v1',
  '        with:',
  '          token: ${{ secrets.STATS_TOKEN }}',
  '          include_forks: true',
  '',
].join('\n');

describe('whatsNewNotice', () => {
  it('notice for an unstamped v1.0 file', () => {
    const notice = whatsNewNotice(v10, 'octo')!;
    expect(notice).toContain('version 1.0.0; 3 new options');
    expect(notice).toContain(`${PAGE_URL}?user=octo`);
  });

  it('null when stamped with CURRENT_VERSION', () => {
    expect(whatsNewNotice(workflowYaml(DEFAULT_SETUP), 'octo')).toBeNull();
  });

  it("null for someone else's workflow", () => {
    expect(whatsNewNotice('jobs:\n  a:\n    steps:\n      - uses: actions/checkout@v4\n', 'octo')).toBeNull();
  });

  it('singular for one option', () => {
    expect(whatsNewNotice(`# better-github-profile setup: 1.1.0\n${v10}`, 'octo')).toContain('1 new option since');
  });

  it('null when only untargeted news is new', () => {
    expect(whatsNewNotice(`# better-github-profile setup: 1.2.0\n${v10}`, 'octo')).toBeNull();
    expect(whatsNewNotice(v10.replace('include_forks: true', 'languages_from: authored'), 'octo')).toBeNull();
  });

  it('encodes the owner', () => {
    expect(whatsNewNotice(v10, 'a b')).toContain('?user=a%20b');
  });
});

describe('workflowPathFromRef', () => {
  it('reads the path from GITHUB_WORKFLOW_REF', () => {
    expect(workflowPathFromRef('o/r/.github/workflows/x.yml@refs/heads/main')).toBe('.github/workflows/x.yml');
  });

  it('null without a usable ref', () => {
    expect(workflowPathFromRef(undefined)).toBeNull();
    expect(workflowPathFromRef('garbage')).toBeNull();
  });
});
