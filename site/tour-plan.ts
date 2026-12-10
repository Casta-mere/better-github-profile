import type { Highlight } from '../src/snippets/index';

/**
 * The what's-new tour without the DOM: which highlights get a step, and where the spotlight
 * and its card go. Tested in test/site-tour.test.ts; site/tour.ts draws it.
 */

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface Size {
  width: number;
  height: number;
}

export type TourStep =
  | { kind: 'spot'; id: string; version: string }
  | { kind: 'finish'; listed: { id: string; version: string }[] };

/** At most this many spotlit steps: the newest ones. */
export const MAX_SPOTS = 5;

/**
 * The tour's steps, oldest first: a spotlit step for each of the newest MAX_SPOTS highlights
 * with a target on show, then one finish step listing everything else. No highlights, no steps.
 */
export function planTour(items: { version: string; highlight: Highlight }[], shown: (id: string) => boolean): TourStep[] {
  if (items.length === 0) return [];
  const candidates = items.filter(({ highlight: h }) => h.target && shown(h.id));
  const spots = new Set(candidates.slice(-MAX_SPOTS));
  return [
    ...[...spots].map(({ version, highlight }): TourStep => ({ kind: 'spot', id: highlight.id, version })),
    { kind: 'finish', listed: items.filter((i) => !spots.has(i)).map(({ version, highlight }) => ({ id: highlight.id, version })) },
  ];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/**
 * The ring around `target` (grown by `pad`) and the four shades around it: above and below
 * across the whole width, then left and right beside the ring. Together they cover the
 * viewport without overlapping the ring, and no size is negative.
 */
export function spotlight(target: Rect, viewport: Size, pad = 8): { ring: Rect; shades: [Rect, Rect, Rect, Rect] } {
  const ring = { left: target.left - pad, top: target.top - pad, width: target.width + 2 * pad, height: target.height + 2 * pad };
  const { width: vw, height: vh } = viewport;
  const top = clamp(ring.top, 0, vh);
  const bottom = clamp(ring.top + ring.height, top, vh);
  const left = clamp(ring.left, 0, vw);
  const right = clamp(ring.left + ring.width, left, vw);
  return {
    ring,
    shades: [
      { left: 0, top: 0, width: vw, height: top },
      { left: 0, top: bottom, width: vw, height: vh - bottom },
      { left: 0, top, width: left, height: bottom - top },
      { left: right, top, width: vw - right, height: bottom - top },
    ],
  };
}

/** Where the card goes: right of the ring, else below it, else above it; always inside the margins. */
export function tipPosition(ring: Rect, tip: Size, viewport: Size, gap = 14, margin = 16): { left: number; top: number } {
  const maxLeft = viewport.width - tip.width - margin;
  const maxTop = viewport.height - tip.height - margin;
  let left: number;
  let top: number;
  if (ring.left + ring.width + gap + tip.width <= viewport.width - margin) {
    left = ring.left + ring.width + gap;
    top = ring.top;
  } else if (ring.top + ring.height + gap + tip.height <= viewport.height - margin) {
    left = ring.left;
    top = ring.top + ring.height + gap;
  } else {
    left = ring.left;
    top = ring.top - gap - tip.height;
  }
  return { left: clamp(left, margin, maxLeft), top: clamp(top, margin, maxTop) };
}
