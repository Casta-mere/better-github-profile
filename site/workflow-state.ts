import { compareVersions, CURRENT_VERSION, normalizeWorkflow, optionsSince, WORKFLOW_PATH } from '../src/snippets/index';
import { badBody, fields, get, guard, type Fetch, type Trouble } from './check';

/**
 * Step 2's view of the workflow file already in the profile repository: missing, or found with
 * its text. Pure apart from the injected `fetch`, like `site/check.ts`, whose error handling it
 * shares. The page compares the found text with the generated YAML to choose between Add,
 * Update and "already up to date".
 */

export type WorkflowFile = { kind: 'missing' } | { kind: 'found'; content: string } | Trouble;

/** GitHub's base64 (wrapped at 60 columns) as UTF-8 text; plain `atob` would garble non-ASCII. */
function decodeBase64Utf8(base64: string): string {
  let binary: string;
  try {
    binary = atob(base64.replace(/\s+/g, ''));
  } catch {
    throw badBody();
  }
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

/** WORKFLOW_PATH in `<user>/<user>`, through the contents API. One request. */
export function fetchWorkflowFile(user: string, fetch: Fetch): Promise<WorkflowFile> {
  return guard(async (): Promise<WorkflowFile> => {
    const file = await get(fetch, `/repos/${user}/${user}/contents/${WORKFLOW_PATH}`);
    if (file === null) return { kind: 'missing' };
    const { content, encoding } = fields(file);
    if (typeof content !== 'string' || encoding !== 'base64') throw badBody();
    return { kind: 'found', content: decodeBase64Utf8(content) };
  });
}

/** Whether the committed workflow already says what the generated one says, ignoring editor noise and the stamp. */
export function compareWorkflow(current: string, generated: string): 'same' | 'different' {
  return normalizeWorkflow(current) === normalizeWorkflow(generated) ? 'same' : 'different';
}

/**
 * What step 2 offers: `checking` (nothing yet), Add (`missing`), Update (`different`, or
 * `outdated`: the same settings, written by a version older than options added since), nothing
 * (`same`), or both (`trouble`).
 */
export type WorkflowView = 'checking' | 'missing' | 'same' | 'outdated' | 'different' | 'trouble';

export interface WorkflowViewInput {
  /** The last read of the file (kept while a new one runs), a failed repository lookup, or undefined when nothing is known. */
  file: WorkflowFile | undefined;
  /** The repository links point somewhere: the repository was found, or GitHub couldn't be asked. */
  hasTarget: boolean;
  /** The workflow the page generates now. */
  yaml: string;
  /** The version that wrote the loaded file (stamped or inferred); null or absent when none was loaded. */
  fileVersion?: string | null;
}

/**
 * Step 2's view. A known answer wins, even while a new read runs, so a refresh never flickers.
 * With a target but no answer yet it is `checking`, whether or not a read is in flight: Add is
 * never offered before the file is known not to exist, or GitHub would refuse it ("a file with
 * the same name already exists"). Without a target the links are off anyway, so the step reads
 * as before: `missing`.
 */
export function workflowView({ file, hasTarget, yaml, fileVersion = null }: WorkflowViewInput): WorkflowView {
  if (!hasTarget) return 'missing';
  if (file === undefined) return 'checking';
  if (file.kind === 'found') {
    const compared = compareWorkflow(file.content, yaml);
    // One Update records the new version, so the notice and the tour stop coming back.
    const old = fileVersion !== null && compareVersions(fileVersion, CURRENT_VERSION) < 0 && optionsSince(fileVersion).length > 0;
    return compared === 'same' && old ? 'outdated' : compared;
  }
  return file.kind === 'missing' ? 'missing' : 'trouble';
}

export interface WorkflowReadInput {
  /** The found repository's owner; null when no repository is found (yet). */
  owner: string | null;
  /** What is known about its workflow file; undefined when nothing is. */
  file: WorkflowFile | undefined;
  /** A read of the file is in flight. */
  reading: boolean;
}

/**
 * Whose workflow file to start reading now, or null: a found repository whose file is unknown
 * and not being read. Asked on every render of step 2, so `checking` always has a read that ends it.
 */
export function workflowToRead({ owner, file, reading }: WorkflowReadInput): string | null {
  return owner !== null && file === undefined && !reading ? owner : null;
}

export interface LoadInput {
  /** The found repository's owner; null when none is found (yet). */
  owner: string | null;
  /** What is known about its workflow file. */
  file: WorkflowFile | undefined;
  /** The visitor has changed a control since the page loaded or since the last load. */
  touched: boolean;
  /** The lowercased owner whose file was last loaded (or offered and declined), or null. */
  loadedFor: string | null;
}

/**
 * Whether to fill the page from the owner's workflow file: `load` it now, `offer` a button (the
 * visitor already made choices, which a load would overwrite), or `none`. Each owner's file loads
 * at most once a page session.
 */
export function setupToLoad({ owner, file, touched, loadedFor }: LoadInput): 'load' | 'offer' | 'none' {
  if (owner === null || file?.kind !== 'found' || owner.toLowerCase() === loadedFor) return 'none';
  return touched ? 'offer' : 'load';
}
