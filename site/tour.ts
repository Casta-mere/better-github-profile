import { message, t, type Key } from './i18n/index';
import { spotlight, tipPosition, type TourStep } from './tour-plan';

/**
 * The what's-new tour on the page: the page dims, one target is lit (and stays usable), and a
 * card says what's new there. The markup is `#tour` in index.html; the steps come from
 * site/tour-plan.ts.
 */

/** Each highlight's text. Written out, so test/site-i18n.test.ts sees every key in use. */
const WHATS_NEW: Record<string, { title: Key; body?: Key; try?: Key }> = {
  stats: { title: 'whatsNew.stats.title', body: 'whatsNew.stats.body', try: 'whatsNew.stats.try' },
  preview: { title: 'whatsNew.preview.title', body: 'whatsNew.preview.body', try: 'whatsNew.preview.try' },
  authored: { title: 'whatsNew.authored.title', body: 'whatsNew.authored.body', try: 'whatsNew.authored.try' },
  remembered: { title: 'whatsNew.remembered.title' },
};

/** A highlight's title; its id when the page has no text for it (a release newer than the page). */
const titleOf = (id: string) => (WHATS_NEW[id] ? message(WHATS_NEW[id].title) : id);

/** Phones: the card is a bottom sheet, placed by CSS. */
const PHONE = '(max-width: 760px)';
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

function $<T extends HTMLElement = HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element ${selector}`);
  return found;
}

const px = (n: number) => `${n}px`;

function setBox(node: HTMLElement, r: { left: number; top: number; width: number; height: number }): void {
  Object.assign(node.style, { left: px(r.left), top: px(r.top), width: px(r.width), height: px(r.height) });
}

/** Starts the tour at its first step. `onEnd` runs when the visitor finishes or skips it. */
export function startTour(steps: TourStep[], onEnd: () => void): { relabel(): void; stop(): void } {
  const root = $('#tour');
  const shades = [...root.querySelectorAll<HTMLElement>('.tour-shade')];
  const ring = $('#tour-ring');
  const card = $('#tour-card');
  const label = $('#tour-label');
  const count = $('#tour-count');
  const dots = $('#tour-dots');
  const title = $('#tour-title');
  const text = $('#tour-text');
  const skip = $<HTMLButtonElement>('#tour-skip');
  const back = $<HTMLButtonElement>('#tour-back');
  const next = $<HTMLButtonElement>('#tour-next');
  let at = 0;
  let frame = 0;

  const targetOf = (step: TourStep) => $(`[data-tour="${step.kind === 'spot' ? step.id : 'update'}"]`);

  function place(): void {
    frame = 0;
    const viewport = { width: innerWidth, height: innerHeight };
    const { ring: box, shades: boxes } = spotlight(targetOf(steps[at]!).getBoundingClientRect(), viewport);
    setBox(ring, box);
    boxes.forEach((b, i) => setBox(shades[i]!, b));
    if (matchMedia(PHONE).matches) {
      card.style.left = card.style.top = '';
      return;
    }
    const pos = tipPosition(box, { width: card.offsetWidth, height: card.offsetHeight }, viewport);
    card.style.left = px(pos.left);
    card.style.top = px(pos.top);
  }

  const schedule = () => {
    if (frame === 0) frame = requestAnimationFrame(place);
  };

  function show(scroll: boolean): void {
    const step = steps[at]!;
    const last = at === steps.length - 1;
    label.textContent = step.kind === 'spot' ? t('tour.newIn', { version: step.version }) : t('tour.finishLabel');
    count.textContent = t('tour.count', { step: at + 1, total: steps.length });
    dots.replaceChildren(
      ...steps.map((_, i) => {
        const dot = document.createElement('i');
        if (i <= at) dot.className = 'on';
        return dot;
      }),
    );
    if (step.kind === 'spot') {
      const keys = WHATS_NEW[step.id];
      title.textContent = titleOf(step.id);
      const parts: (string | Node)[] = keys?.body ? [message(keys.body)] : [];
      if (keys?.try) {
        const tryIt = document.createElement('span');
        tryIt.className = 'tour-try';
        tryIt.textContent = message(keys.try);
        parts.push(' ', tryIt);
      }
      text.replaceChildren(...parts);
    } else {
      title.textContent = t('tour.finishTitle');
      const parts: Node[] = [document.createTextNode(t('tour.finishBody'))];
      if (step.listed.length > 0) {
        const also = document.createElement('p');
        also.className = 'tour-also';
        also.textContent = t('tour.alsoNew');
        const list = document.createElement('ul');
        list.append(
          ...step.listed.map(({ id }) => {
            const li = document.createElement('li');
            li.textContent = titleOf(id);
            return li;
          }),
        );
        parts.push(also, list);
      }
      text.replaceChildren(...parts);
    }
    skip.textContent = t('tour.skip');
    skip.hidden = last;
    back.textContent = t('tour.back');
    back.hidden = at === 0;
    next.textContent = last ? t('tour.done') : t('tour.next');
    resized.disconnect();
    resized.observe(document.body);
    resized.observe(targetOf(step));
    if (scroll) {
      const target = targetOf(step);
      const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      // A target too wide for the card beside it goes near the top, so the card fits below it.
      // (As tipPosition decides "right of the ring": ring padding 8, gap 14, margin 16.)
      const noRoomBeside = target.getBoundingClientRect().right + 8 + 14 + card.offsetWidth > innerWidth - 16;
      if (matchMedia(PHONE).matches || !noRoomBeside) {
        target.scrollIntoView({ block: matchMedia(PHONE).matches ? 'start' : 'center', behavior });
      } else {
        scrollTo({ top: scrollY + target.getBoundingClientRect().top - 24, behavior });
      }
      next.focus({ preventScroll: true });
    }
    schedule();
  }

  function go(to: number): void {
    if (to < 0) return;
    if (to >= steps.length) return finish();
    at = to;
    show(true);
  }

  /** Tab and Shift+Tab cycle through the card and the lit target only. */
  function trapTab(e: KeyboardEvent): void {
    const focusable = [card, targetOf(steps[at]!)].flatMap((box) =>
      [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => !n.hidden && n.offsetParent !== null),
    );
    if (focusable.length === 0) return;
    const i = focusable.indexOf(document.activeElement as HTMLElement);
    const to = e.shiftKey ? (i <= 0 ? focusable.length - 1 : i - 1) : i < 0 || i === focusable.length - 1 ? 0 : i + 1;
    e.preventDefault();
    focusable[to]!.focus();
  }

  function onKey(e: KeyboardEvent): void {
    const inField = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    if (e.key === 'Escape') finish();
    else if (e.key === 'Tab') trapTab(e);
    else if (e.key === 'ArrowRight' && !inField) go(at + 1);
    else if (e.key === 'ArrowLeft' && !inField) go(at - 1);
  }

  const onNext = () => go(at + 1);
  const onBack = () => go(at - 1);
  const onSkip = () => finish();
  // The lit target can change size (a ticked stat grows the preview): the spotlight follows.
  const resized = new ResizeObserver(schedule);

  function stop(): void {
    document.removeEventListener('keydown', onKey);
    removeEventListener('scroll', schedule);
    removeEventListener('resize', schedule);
    next.removeEventListener('click', onNext);
    back.removeEventListener('click', onBack);
    skip.removeEventListener('click', onSkip);
    resized.disconnect();
    if (frame !== 0) cancelAnimationFrame(frame);
    root.hidden = true;
  }

  function finish(): void {
    stop();
    onEnd();
  }

  document.addEventListener('keydown', onKey);
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule);
  next.addEventListener('click', onNext);
  back.addEventListener('click', onBack);
  skip.addEventListener('click', onSkip);
  root.hidden = false;
  show(true);

  return { relabel: () => show(false), stop };
}
