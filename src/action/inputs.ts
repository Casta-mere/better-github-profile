import type { CollectOptions } from '../collect/collect';
import { checkStats, THEMES, type StatKey } from '../render/index';
import { unknownCard } from '../render/theme';
import type { ThemeName } from '../snapshot/types';

export interface ActionConfig extends CollectOptions {
  theme: ThemeName;
  /** Undefined = every card of the theme. */
  cards?: string[];
  /** Stats on the cards, in order. Undefined = the theme's default. */
  stats?: StatKey[];
  /** Repo-relative, without a trailing slash. */
  outputDir: string;
  telemetry: boolean;
}

const MISSING_TOKEN =
  'Missing input "token". Create a classic personal access token with the read:user scope ' +
  '(plus repo to include private work), save it as the repository secret STATS_TOKEN, and pass ' +
  '`token: ${{ secrets.STATS_TOKEN }}` to the action.';

const list = (raw: string) =>
  raw
    .split(',')
    .map((x) => x.trim())
    .filter((x) => x.length > 0);

/**
 * Turn the Action's inputs into a config. `get` behaves like `core.getInput`: '' for an input
 * that was not given. Throws on an empty token, an unknown theme or card, a bad boolean, `languages_from` or
 * `max_lines_per_commit`.
 */
export function readInputs(get: (name: string) => string): ActionConfig {
  const input = (name: string) => get(name).trim();

  const bool = (name: string, fallback: boolean) => {
    const v = input(name).toLowerCase();
    if (v === '') return fallback;
    if (v === 'true') return true;
    if (v === 'false') return false;
    throw new Error(`Input "${name}" must be true or false, got "${get(name)}"`);
  };

  const token = input('token');
  if (token === '') throw new Error(MISSING_TOKEN);

  const themeName = input('theme') || 'native';
  if (!Object.hasOwn(THEMES, themeName)) {
    throw new Error(`Unknown theme "${themeName}"; available: ${Object.keys(THEMES).join(', ')}`);
  }
  const theme = THEMES[themeName as ThemeName];

  const chosen = list(get('cards'));
  for (const card of chosen) if (!theme.cards.includes(card)) throw unknownCard(theme, card);

  const languagesFrom = input('languages_from').toLowerCase() || 'owned';
  if (languagesFrom !== 'owned' && languagesFrom !== 'authored') {
    throw new Error(`Input "languages_from" must be owned or authored, got "${get('languages_from')}"`);
  }

  const maxLines = input('max_lines_per_commit') || '2000';
  if (!/^[1-9]\d*$/.test(maxLines)) {
    throw new Error(`Input "max_lines_per_commit" must be a positive whole number, got "${get('max_lines_per_commit')}"`);
  }

  const statKeys = list(get('stats'));
  const stats = statKeys.length > 0 ? checkStats(theme, statKeys) : undefined;

  return {
    token,
    theme: theme.name,
    cards: chosen.length > 0 ? chosen : undefined,
    stats,
    includePrivate: bool('include_private', true),
    includeForks: bool('include_forks', false),
    excludeRepos: list(get('exclude_repos')),
    excludeLangs: list(get('exclude_langs')),
    languagesFrom,
    maxLinesPerCommit: Number(maxLines),
    outputDir: input('output_dir').replace(/\/+$/, '') || 'cards',
    telemetry: bool('telemetry', true),
  };
}
