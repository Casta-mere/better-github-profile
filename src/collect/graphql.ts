export type Fetch = typeof fetch;

const ENDPOINT = 'https://api.github.com/graphql';
const USER_AGENT = 'better-github-profile';
/** Longest `retry-after` we wait out; anything longer fails the attempt instead. */
const MAX_RETRY_AFTER_S = 60;

const TOKEN_REJECTED =
  'GitHub rejected the token (HTTP 401). Check the token secret (STATS_TOKEN) and its scopes: ' +
  'read:user, plus repo to include private work.';

/** The request failed for good. `message` names the last cause; it ends up in the stale warning. */
export class GraphQLFailure extends Error {
  readonly attempts: number;

  constructor(message: string, attempts: number) {
    super(message);
    this.name = 'GraphQLFailure';
    this.attempts = attempts;
  }
}

export interface GraphQLOptions {
  token: string;
  query: string;
  variables?: Record<string, unknown>;
  fetch?: Fetch;
  /** Retries after the first attempt. Default 3, so 4 attempts in total. */
  retries?: number;
  /** Wait before the next attempt, given the number of the attempt that just failed (1-based). */
  delayMs?: (attempt: number) => number;
  /** Per attempt, covering the response body too. */
  timeoutMs?: number;
}

/** One entry of a GraphQL response's `errors` array. */
export interface GraphQLError {
  message: string;
  type?: string;
  path?: (string | number)[];
}

/**
 * An error that means the token can't read one resource (an org with SAML SSO the token isn't
 * authorized for, or no permission), rather than a failed request.
 */
export const isAccessError = (e: GraphQLError): boolean => e.type === 'FORBIDDEN' || /SAML/i.test(e.message);

type Tolerate = (e: GraphQLError) => boolean;

type Outcome<T> =
  | { ok: true; data: T; tolerated: GraphQLError[] }
  | { ok: false; cause: string; retry: boolean; waitMs?: number };

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * POST a query to GitHub's GraphQL API. Retries network errors, timeouts, HTTP 5xx/429,
 * 403 with `retry-after`, and HTTP 200 with a non-empty `errors` array (partial data is
 * never trusted). A `retry-after` over 60 s is not waited out: that attempt fails for good.
 * Throws `GraphQLFailure` once retries run out or the failure is permanent.
 */
export async function graphql<T>(opts: GraphQLOptions): Promise<T> {
  return (await run<T>(opts, () => false)).data;
}

/**
 * Like `graphql`, except that a 200 with non-null `data` whose errors all pass `tolerate`
 * returns at once, with those errors. Any other error is treated as `graphql` treats it.
 */
export async function graphqlTolerant<T>(
  opts: GraphQLOptions & { tolerate: Tolerate },
): Promise<{ data: T; tolerated: GraphQLError[] }> {
  return run<T>(opts, opts.tolerate);
}

async function run<T>(opts: GraphQLOptions, tolerate: Tolerate): Promise<{ data: T; tolerated: GraphQLError[] }> {
  const retries = opts.retries ?? 3;
  const delayMs = opts.delayMs ?? ((attempt: number) => 2000 * 2 ** (attempt - 1));
  for (let attempt = 1; ; attempt++) {
    const outcome = await attemptOnce<T>(opts, tolerate);
    if (outcome.ok) return { data: outcome.data, tolerated: outcome.tolerated };
    if (!outcome.retry || attempt > retries) {
      const tries = `${attempt} attempt${attempt === 1 ? '' : 's'}`;
      throw new GraphQLFailure(`GitHub GraphQL request failed after ${tries}: ${outcome.cause}`, attempt);
    }
    await sleep(outcome.waitMs ?? delayMs(attempt));
  }
}

async function attemptOnce<T>(opts: GraphQLOptions, tolerate: Tolerate): Promise<Outcome<T>> {
  const timeoutMs = opts.timeoutMs ?? 30000;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Outcome<T>>((resolve) => {
    timer = setTimeout(() => {
      // Settle first, so the race reports the timeout and not the abort error it causes.
      resolve({ ok: false, cause: `timeout after ${timeoutMs} ms`, retry: true });
      controller.abort();
    }, timeoutMs);
  });
  try {
    return await Promise.race([request<T>(opts, tolerate, controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** One request, response body included. Never rejects. */
async function request<T>(opts: GraphQLOptions, tolerate: Tolerate, signal: AbortSignal): Promise<Outcome<T>> {
  const fetchFn = opts.fetch ?? fetch;
  let res: Response;
  try {
    res = await fetchFn(ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `bearer ${opts.token}`,
        'User-Agent': USER_AGENT,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query: opts.query, variables: opts.variables ?? {} }),
      signal,
    });
  } catch (err) {
    return { ok: false, cause: `network error: ${describe(err)}`, retry: true };
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    body = undefined;
  }

  if (!res.ok) return httpFailure(res, body);
  if (!isObj(body)) return { ok: false, cause: 'response was not JSON', retry: true };
  const hasData = body.data !== undefined && body.data !== null;
  if (Array.isArray(body.errors) && body.errors.length > 0) {
    const errors = body.errors.map(toGraphQLError);
    if (hasData && errors.every(tolerate)) return { ok: true, data: body.data as T, tolerated: errors };
    return { ok: false, cause: `GraphQL error: ${errors[0].message}`, retry: true };
  }
  if (!hasData) return { ok: false, cause: 'response had no data', retry: true };
  return { ok: true, data: body.data as T, tolerated: [] };
}

function toGraphQLError(x: unknown): GraphQLError {
  if (!isObj(x)) return { message: 'unknown error' };
  const e: GraphQLError = { message: typeof x.message === 'string' ? x.message : 'unknown error' };
  if (typeof x.type === 'string') e.type = x.type;
  if (Array.isArray(x.path)) e.path = x.path.filter((p): p is string | number => typeof p === 'string' || typeof p === 'number');
  return e;
}

function httpFailure(res: Response, body: unknown): Outcome<never> {
  const { status } = res;
  if (status === 401) return { ok: false, cause: TOKEN_REJECTED, retry: false };
  const message = isObj(body) && typeof body.message === 'string' ? body.message : undefined;
  const cause = `HTTP ${status}${message ? `: ${message}` : ''}`;
  const waitMs = retryAfterMs(res.headers.get('retry-after'));
  const retryable = status === 429 || status >= 500 || (status === 403 && waitMs !== undefined);
  if (!retryable) return { ok: false, cause, retry: false };
  if (waitMs !== undefined && waitMs > MAX_RETRY_AFTER_S * 1000) {
    // Don't stall the workflow: fail now, go stale, and let the next scheduled run try again.
    const limited = status === 403 || status === 429 ? 'rate limited, ' : '';
    const capped =
      `HTTP ${status}: ${limited}retry-after ${Math.ceil(waitMs / 1000)} s exceeds the ${MAX_RETRY_AFTER_S} s cap`;
    return { ok: false, cause: message ? `${capped} (${message})` : capped, retry: false };
  }
  return { ok: false, cause, retry: true, waitMs };
}

/** `retry-after` is either delay-seconds or an HTTP date. */
function retryAfterMs(header: string | null): number | undefined {
  if (header === null || header.trim() === '') return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(header);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

function describe(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const cause = err.cause instanceof Error ? ` (${err.cause.message})` : '';
  return `${err.message}${cause}`;
}
