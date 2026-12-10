import { DEFAULT_SETUP, highlightsSince, parseWorkflow } from '../snippets/index';

/** The selector page, where the what's-new tour runs. */
export const PAGE_URL = 'https://casta-mere.github.io/better-github-profile/';

/**
 * One line for the run's log when the workflow was set up by an older version and options were
 * added since: how many, and a link that opens the page on the owner's settings. English only,
 * and null when there is nothing new or the file doesn't use this Action.
 */
export function whatsNewNotice(workflowText: string, owner: string): string | null {
  const parsed = parseWorkflow(workflowText, DEFAULT_SETUP);
  if (parsed === null) return null;
  const n = highlightsSince(parsed.version).length;
  if (n === 0) return null;
  return `This workflow was set up with version ${parsed.version}; ${n} new option${n === 1 ? '' : 's'} since. See what's new: ${PAGE_URL}?user=${encodeURIComponent(owner)}`;
}

/** The workflow file's path in the repository, from GITHUB_WORKFLOW_REF (`owner/repo/<path>@<ref>`). */
export function workflowPathFromRef(ref: string | undefined): string | null {
  const m = /^[^/]+\/[^/]+\/(.+?)@.+$/.exec(ref ?? '');
  return m ? m[1]! : null;
}
