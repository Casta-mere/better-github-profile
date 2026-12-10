/**
 * Every release of the Action, oldest first: the inputs it added and what the selector page's
 * "what's new" tour shows for it. The newest entry is the current version (a test pins it to
 * package.json). Highlight text lives in site/i18n as `whatsNew.<id>.*`.
 */

/** One thing to show. When `target` is true, the page spotlights `[data-tour="<id>"]`. */
export interface Highlight {
  id: string;
  target: boolean;
}

export interface Release {
  version: string;
  /** Action inputs this release added. */
  inputs: readonly string[];
  highlights: readonly Highlight[];
}

export const RELEASES: readonly Release[] = [
  { version: '1.0.0', inputs: [], highlights: [] },
  {
    version: '1.1.0',
    inputs: ['stats'],
    highlights: [
      { id: 'stats', target: true },
      { id: 'preview', target: true },
    ],
  },
  {
    version: '1.2.0',
    inputs: ['languages_from', 'max_lines_per_commit'],
    highlights: [{ id: 'authored', target: true }],
  },
  { version: '1.3.0', inputs: [], highlights: [{ id: 'remembered', target: false }] },
];

export const CURRENT_VERSION: string = RELEASES.at(-1)!.version;

/** `x.y.z` as numbers; anything else is `0.0.0`. */
function parts(v: string): [number, number, number] {
  const m = /^\s*v?(\d+)\.(\d+)\.(\d+)\s*$/.exec(v);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
}

/** Negative when `a` is older than `b`, 0 when equal, positive when newer. */
export function compareVersions(a: string, b: string): number {
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
  return 0;
}

/** The highlights of the releases newer than `version`, oldest first. */
export function highlightsSince(version: string): { version: string; highlight: Highlight }[] {
  return RELEASES.filter((r) => compareVersions(r.version, version) > 0).flatMap((r) =>
    r.highlights.map((highlight) => ({ version: r.version, highlight })),
  );
}

/** The new options since `version`: the highlights the page can spotlight. Untargeted news isn't an option. */
export function optionsSince(version: string): { version: string; highlight: Highlight }[] {
  return highlightsSince(version).filter(({ highlight }) => highlight.target);
}
