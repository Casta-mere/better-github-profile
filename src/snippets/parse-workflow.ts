import { STAT_KEYS, THEMES } from '../render/index';
import { compareVersions, RELEASES } from './releases';
import { applyControl } from './state';
import { DEFAULT_SETUP, normalizeWorkflow, stampOf, workflowYaml, type SetupConfig } from './workflow';

/**
 * The selector page's settings read back from a workflow file: the inputs of its
 * `casta-mere/better-github-profile@…` step. Line-based, not a YAML parser: it reads what the
 * page writes plus the usual hand edits (quotes, comments, CRLF, other steps).
 */
export interface ParsedWorkflow {
  /** The stamp line's version, or null when the file has none. */
  stamp: string | null;
  /** `stamp`, or the version inferred from the inputs the file uses. */
  version: string;
  /** The settings; `readmeFormat` is the base's, since the workflow doesn't hold it. */
  setup: SetupConfig;
  /** `key` or `key: value` the page could not use, in file order. */
  skipped: string[];
  /** The file says more than the page would write for `setup` (a custom schedule, extra steps…). */
  customized: boolean;
}

const OUR_STEP = /^(\s*)(-\s+)?uses:\s*['"]?casta-mere\/better-github-profile@/i;
const KEY_VALUE = /^(\s*)([A-Za-z0-9_-]+)\s*:(?:\s+(.*))?$/;

const indentOf = (line: string) => line.length - line.trimStart().length;
const isNoise = (line: string) => line.trim() === '' || line.trim().startsWith('#');

/** A YAML scalar on one line: quotes removed (`''` → `'` in single quotes), or a trailing ` # comment` dropped. */
function scalar(raw: string): string {
  const v = raw.trim();
  if (v.startsWith("'")) {
    const m = /^'((?:[^']|'')*)'/.exec(v);
    if (m) return m[1]!.replace(/''/g, "'");
  }
  if (v.startsWith('"')) {
    const m = /^"((?:[^"\\]|\\.)*)"/.exec(v);
    if (m) return m[1]!.replace(/\\(.)/g, '$1');
  }
  return v.replace(/(^|\s+)#.*$/, '').trim();
}

/** The `with:` entries of our step, in file order; null when the file has no such step. */
function readInputs(lines: string[]): [string, string][] | null {
  const at = lines.findIndex((l) => OUR_STEP.test(l));
  if (at < 0) return null;
  const m = OUR_STEP.exec(lines[at]!)!;
  // The column the step's keys start at, and the line its list item starts on.
  const keyIndent = m[1]!.length + (m[2]?.length ?? 0);
  let start = at;
  if (m[2] === undefined) {
    while (start > 0 && !(indentOf(lines[start]!) < keyIndent && lines[start]!.trimStart().startsWith('-'))) start--;
  }
  const inputs: [string, string][] = [];
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i]!;
    if (isNoise(line)) continue;
    if (indentOf(line) < keyIndent) break;
    if (indentOf(line) !== keyIndent || !/^with\s*:\s*(#.*)?$/.test(line.trim())) continue;
    for (let j = i + 1; j < lines.length; j++) {
      const entry = lines[j]!;
      if (isNoise(entry)) continue;
      if (indentOf(entry) <= keyIndent) break;
      const kv = KEY_VALUE.exec(entry);
      if (kv) inputs.push([kv[2]!, scalar(kv[3] ?? '')]);
    }
    break;
  }
  return inputs;
}

/** The newest release that added an input among `inputKeys`; 1.0.0 when none did. */
export function inferVersion(inputKeys: readonly string[]): string {
  let version = RELEASES[0]!.version;
  for (const r of RELEASES) {
    if (r.inputs.some((k) => inputKeys.includes(k)) && compareVersions(r.version, version) > 0) version = r.version;
  }
  return version;
}

const list = (v: string) =>
  v
    .split(',')
    .map((x) => x.trim())
    .filter((x) => x.length > 0);

/**
 * `text`'s settings, starting from the Action's defaults (an input the file leaves out means
 * what the Action does without it), or null when the file doesn't use this Action.
 */
export function parseWorkflow(text: string, base: SetupConfig): ParsedWorkflow | null {
  const inputs = readInputs(text.split(/\r\n?|\n/));
  if (inputs === null) return null;

  let setup: SetupConfig = { ...DEFAULT_SETUP, authoredLanguages: false, readmeFormat: base.readmeFormat };
  const skipped: string[] = [];
  const skip = (item: string) => {
    if (!skipped.includes(item)) skipped.push(item);
  };

  // The theme first: it resets the cards and stats the other inputs then choose from.
  const theme = inputs.filter(([k]) => k === 'theme').at(-1);
  if (theme && theme[1] !== '') {
    if (Object.hasOwn(THEMES, theme[1])) setup = applyControl(setup, 'theme', theme[1]);
    else skip(`theme: ${theme[1]}`);
  }

  const bool = (key: string, v: string, set: (b: boolean) => void) => {
    const b = v.toLowerCase();
    if (b === 'true' || b === 'false') set(b === 'true');
    else if (v !== '') skip(`${key}: ${v}`);
  };

  for (const [key, v] of inputs) {
    switch (key) {
      case 'token':
      case 'theme':
        break;
      case 'cards': {
        const all = THEMES[setup.theme].cards;
        const chosen = list(v);
        for (const card of chosen) if (!all.includes(card)) skip(`cards: ${card}`);
        const cards = all.filter((card) => chosen.includes(card));
        setup = { ...setup, cards: cards.length > 0 ? cards : [...all] };
        break;
      }
      case 'stats': {
        for (const k of list(v)) if (!(STAT_KEYS as readonly string[]).includes(k)) skip(`stats: ${k}`);
        const next = applyControl(setup, 'stats', v);
        const known = list(v).some((k) => (STAT_KEYS as readonly string[]).includes(k));
        if (next === setup && known) skip(`stats: ${v}`);
        setup = next;
        break;
      }
      case 'include_private':
        bool(key, v, (b) => (setup = { ...setup, includePrivate: b }));
        break;
      case 'include_forks':
        bool(key, v, (b) => (setup = { ...setup, includeForks: b }));
        break;
      case 'telemetry':
        bool(key, v, (b) => (setup = { ...setup, telemetry: b }));
        break;
      case 'languages_from': {
        const from = v.toLowerCase();
        if (from === 'authored' || from === 'owned') setup = { ...setup, authoredLanguages: from === 'authored' };
        else if (v !== '') skip(`${key}: ${v}`);
        break;
      }
      case 'exclude_repos':
        setup = applyControl(setup, 'excludeRepos', v);
        break;
      case 'exclude_langs':
        setup = applyControl(setup, 'excludeLangs', v);
        break;
      case 'output_dir':
        setup = { ...setup, outputDir: v.replace(/\/+$/, '') || DEFAULT_SETUP.outputDir };
        break;
      case 'max_lines_per_commit':
        // The page has no control for it, so Update would drop it.
        skip(`${key}: ${v}`);
        break;
      default:
        skip(key);
    }
  }

  const stamp = stampOf(text);
  return {
    stamp,
    version: stamp ?? inferVersion(inputs.map(([k]) => k)),
    setup,
    skipped,
    customized: normalizeWorkflow(text) !== normalizeWorkflow(workflowYaml(setup)),
  };
}
