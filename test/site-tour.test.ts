import { describe, expect, it } from 'vitest';
import { MAX_SPOTS, planTour, spotlight, tipPosition, type Rect } from '../site/tour-plan';

const item = (id: string, version = '1.1.0', target = true) => ({ version, highlight: { id, target } });
const all = () => true;

describe('planTour', () => {
  it('spotlights a few targeted, shown highlights, then finishes', () => {
    expect(planTour([item('a'), item('b'), item('c', '1.2.0')], all)).toEqual([
      { kind: 'spot', id: 'a', version: '1.1.0' },
      { kind: 'spot', id: 'b', version: '1.1.0' },
      { kind: 'spot', id: 'c', version: '1.2.0' },
      { kind: 'finish', listed: [] },
    ]);
  });

  it('spotlights the newest MAX_SPOTS and lists the older ones', () => {
    const items = [1, 2, 3, 4, 5, 6, 7].map((n) => item(`h${n}`, `1.${n}.0`));
    const steps = planTour(items, all);
    expect(MAX_SPOTS).toBe(5);
    expect(steps.filter((s) => s.kind === 'spot').map((s) => (s.kind === 'spot' ? s.id : ''))).toEqual(['h3', 'h4', 'h5', 'h6', 'h7']);
    expect(steps.at(-1)).toEqual({
      kind: 'finish',
      listed: [
        { id: 'h1', version: '1.1.0' },
        { id: 'h2', version: '1.2.0' },
      ],
    });
  });

  it('lists untargeted and hidden highlights, oldest first', () => {
    const steps = planTour([item('hidden', '1.1.0'), item('stats', '1.1.0'), item('remembered', '1.3.0', false)], (id) => id !== 'hidden');
    expect(steps).toEqual([
      { kind: 'spot', id: 'stats', version: '1.1.0' },
      {
        kind: 'finish',
        listed: [
          { id: 'hidden', version: '1.1.0' },
          { id: 'remembered', version: '1.3.0' },
        ],
      },
    ]);
  });

  it('nothing new, no tour', () => {
    expect(planTour([], all)).toEqual([]);
  });
});

const area = (r: Rect) => r.width * r.height;

describe('spotlight', () => {
  const viewport = { width: 1200, height: 800 };

  it('grows the target by the padding', () => {
    expect(spotlight({ left: 100, top: 200, width: 300, height: 100 }, viewport).ring).toEqual({ left: 92, top: 192, width: 316, height: 116 });
  });

  it('shades and ring tile the viewport', () => {
    const { ring, shades } = spotlight({ left: 100, top: 200, width: 300, height: 100 }, viewport);
    expect(shades.reduce((sum, s) => sum + area(s), 0) + area(ring)).toBe(1200 * 800);
  });

  it('no negative sizes for a target partly off-screen', () => {
    const { shades } = spotlight({ left: -50, top: 700, width: 300, height: 400 }, viewport);
    for (const s of shades) {
      expect(s.width).toBeGreaterThanOrEqual(0);
      expect(s.height).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('tipPosition', () => {
  const viewport = { width: 1200, height: 800 };
  const tip = { width: 340, height: 200 };
  const inside = (p: { left: number; top: number }) => {
    expect(p.left).toBeGreaterThanOrEqual(16);
    expect(p.left).toBeLessThanOrEqual(1200 - 340 - 16);
    expect(p.top).toBeGreaterThanOrEqual(16);
    expect(p.top).toBeLessThanOrEqual(800 - 200 - 16);
  };

  it('goes right of the ring when there is room', () => {
    const ring = { left: 100, top: 200, width: 300, height: 100 };
    const p = tipPosition(ring, tip, viewport);
    expect(p.left).toBe(ring.left + ring.width + 14);
    inside(p);
  });

  it('goes below a ring at the right edge', () => {
    const ring = { left: 800, top: 100, width: 380, height: 100 };
    const p = tipPosition(ring, tip, viewport);
    expect(p.top).toBe(ring.top + ring.height + 14);
    inside(p);
  });

  it('goes above a ring at the bottom right', () => {
    const ring = { left: 800, top: 600, width: 380, height: 150 };
    const p = tipPosition(ring, tip, viewport);
    expect(p.top).toBe(ring.top - 14 - tip.height);
    inside(p);
  });

  it('stays inside the margins for a ring bigger than the viewport', () => {
    inside(tipPosition({ left: -20, top: -20, width: 1300, height: 900 }, tip, viewport));
  });
});
