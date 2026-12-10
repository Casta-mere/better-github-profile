import { describe, expect, it } from 'vitest';
import { STAT_KEYS, THEMES } from '../src/render/index';
import { inferVersion, parseWorkflow } from '../src/snippets/parse-workflow';
import { DEFAULT_SETUP, workflowYaml, type SetupConfig } from '../src/snippets/workflow';

/** A hand-written workflow with the given `with:` lines (after `token:`), no stamp. */
const file = (inputs: string[], head = '') =>
  [
    head,
    'name: Profile cards',
    'on:',
    '  schedule:',
    "    - cron: '0 5 * * *'",
    'jobs:',
    '  update:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - uses: actions/checkout@v4',
    '      - uses: casta-mere/better-github-profile@v1',
    '        with:',
    '          token: ${{ secrets.STATS_TOKEN }}',
    ...inputs.map((l) => `          ${l}`),
    '',
  ].join('\n');

describe('parseWorkflow', () => {
  const cases: [string, SetupConfig][] = [
    ['DEFAULT_SETUP', DEFAULT_SETUP],
    ['strip with stats', { ...DEFAULT_SETUP, theme: 'strip', cards: ['strip'], stats: ['followers', 'stars'] }],
    [
      'native with everything changed',
      {
        ...DEFAULT_SETUP,
        cards: ['overview'],
        includePrivate: false,
        includeForks: true,
        authoredLanguages: false,
        excludeRepos: ["it's", 'a: b'],
        excludeLangs: ['C++'],
        outputDir: 'img',
        telemetry: false,
      },
    ],
  ];
  for (const [name, c] of cases) {
    it(`round-trips every setting: ${name}`, () => {
      expect(parseWorkflow(workflowYaml(c), c)).toEqual({
        stamp: '1.3.0',
        version: '1.3.0',
        setup: c,
        skipped: [],
        customized: false,
      });
    });
  }

  it('absent languages_from means owned', () => {
    const p = parseWorkflow(file(['include_forks: true']), DEFAULT_SETUP)!;
    expect(p.setup.authoredLanguages).toBe(false);
    expect(p.setup.includeForks).toBe(true);
    expect(p.version).toBe('1.0.0');
    expect(p.stamp).toBeNull();
  });

  it('infers the version from inputs', () => {
    expect(parseWorkflow(file(['stats: stars']), DEFAULT_SETUP)!.version).toBe('1.1.0');
    expect(parseWorkflow(file(['languages_from: authored']), DEFAULT_SETUP)!.version).toBe('1.2.0');
    expect(parseWorkflow(file(['stats: stars', 'languages_from: authored']), DEFAULT_SETUP)!.version).toBe('1.2.0');
  });

  it('keeps base.readmeFormat', () => {
    const base: SetupConfig = { ...DEFAULT_SETUP, readmeFormat: 'markdown' };
    expect(parseWorkflow(workflowYaml(DEFAULT_SETUP), base)!.setup.readmeFormat).toBe('markdown');
  });

  it('parses a hand-edited file', () => {
    const edited = workflowYaml(DEFAULT_SETUP)
      .replace("'17 3 * * *'", "'0 6 * * 1'")
      .replace('      - uses: actions/checkout@v7', '      - uses: actions/checkout@v7\n      - run: echo hi')
      .replace('languages_from: authored', 'languages_from: authored\n          exclude_repos: "dotfiles" # mine')
      .replace(/\n/g, '\r\n');
    const p = parseWorkflow(edited, DEFAULT_SETUP)!;
    expect(p.setup).toEqual({ ...DEFAULT_SETUP, excludeRepos: ['dotfiles'] });
    expect(p.skipped).toEqual([]);
    expect(p.customized).toBe(true);
  });

  it('reads quoted values and trailing comments', () => {
    const p = parseWorkflow(
      file(["exclude_langs: 'it''s, Go'", 'exclude_repos: "a # b"', 'output_dir: img # where', 'include_private: false']),
      DEFAULT_SETUP,
    )!;
    expect(p.setup.excludeLangs).toEqual(["it's", 'Go']);
    expect(p.setup.excludeRepos).toEqual(['a # b']);
    expect(p.setup.outputDir).toBe('img');
    expect(p.setup.includePrivate).toBe(false);
  });

  it('reports unknown keys and values', () => {
    const p = parseWorkflow(file(['colour: red', 'stats: stars,bogus', 'cards: overview,nope']), DEFAULT_SETUP)!;
    expect(p.skipped).toContain('colour');
    expect(p.skipped).toContain('cards: nope');
    expect(p.setup.stats).toEqual(['stars']);
    expect(p.setup.cards).toEqual(['overview']);
    expect(p.customized).toBe(true);
  });

  it('reports bad values of known inputs', () => {
    const p = parseWorkflow(
      file(['theme: neon', 'include_forks: maybe', 'languages_from: everyone', 'max_lines_per_commit: 500']),
      DEFAULT_SETUP,
    )!;
    expect(p.skipped).toEqual(['theme: neon', 'include_forks: maybe', 'languages_from: everyone', 'max_lines_per_commit: 500']);
    expect(p.setup).toEqual({ ...DEFAULT_SETUP, authoredLanguages: false });
  });

  it('too many stats are skipped', () => {
    const many = STAT_KEYS.slice(0, THEMES.strip.maxStats + 1).join(',');
    const p = parseWorkflow(file(['theme: strip', `stats: ${many}`]), DEFAULT_SETUP)!;
    expect(p.setup.theme).toBe('strip');
    expect(p.setup.stats).toEqual([...THEMES.strip.defaultStats]);
    expect(p.skipped).toEqual([`stats: ${many}`]);
  });

  it('applies the theme first, wherever it is in the file', () => {
    const p = parseWorkflow(file(['stats: followers', 'theme: strip']), DEFAULT_SETUP)!;
    expect(p.setup.theme).toBe('strip');
    expect(p.setup.stats).toEqual(['followers']);
  });

  it('a newer stamp is kept', () => {
    const p = parseWorkflow(file([], '# better-github-profile setup: 9.0.0'), DEFAULT_SETUP)!;
    expect(p.version).toBe('9.0.0');
    expect(p.stamp).toBe('9.0.0');
  });

  it('ignores other steps’ with: blocks', () => {
    const text = file(['theme: strip']).replace(
      '      - uses: actions/checkout@v4',
      '      - uses: actions/checkout@v4\n        with:\n          fetch-depth: 0',
    );
    const p = parseWorkflow(text, DEFAULT_SETUP)!;
    expect(p.skipped).toEqual([]);
    expect(p.setup.theme).toBe('strip');
  });

  it('not our workflow → null', () => {
    expect(parseWorkflow('name: CI\njobs:\n  a:\n    steps:\n      - uses: actions/checkout@v4\n', DEFAULT_SETUP)).toBeNull();
  });
});

describe('inferVersion', () => {
  it('is the newest release whose inputs are used, else 1.0.0', () => {
    expect(inferVersion([])).toBe('1.0.0');
    expect(inferVersion(['theme', 'include_forks'])).toBe('1.0.0');
    expect(inferVersion(['stats'])).toBe('1.1.0');
    expect(inferVersion(['max_lines_per_commit', 'stats'])).toBe('1.2.0');
  });
});
