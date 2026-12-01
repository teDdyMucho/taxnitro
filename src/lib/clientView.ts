// "View as client": staff seeing a client's portal the way the client sees it,
// opened from the client's profile (components/ClientView.tsx). It was the
// answer, 1 Dec 2026, when staff asked for a client's login. A client's
// password is theirs to change, so it is never handed round, and no one signs
// in as anyone else.
//
// The staff member stays signed in as themselves; only the screens are told
// they are the client. That is why the view is read-only, and not just by
// hiding buttons. Anything those screens wrote would go out with the staff
// member's rights in the client's name: a message "from" the client, staff
// messages to them marked as read, their monthly questionnaire answered, a
// password change landing on the staff member's own account, an email to the
// client. So while a client view is open, every request that could change
// something is refused here, before it leaves the browser. Supabase's requests
// and the n8n webhooks' are refused alike, in one place rather than button by
// button, where one would be missed.

/** Opened by a click and not on screen yet: its first render must already be read-only. */
let opening = false;
/**
 * Client views on screen. A count rather than a flag, because React may mount,
 * unmount and mount again (StrictMode, in development), and that unmount must
 * not end read-only while the view is still there.
 */
let shown = 0;

export const READ_ONLY_MESSAGE = 'This is a client view, so it is read-only. Exit client view to make changes.';

/** True from the click that opens a client view until it has gone. */
export function inClientView(): boolean {
  return opening || shown > 0;
}

/** Called by the click that opens a client view, before it renders. */
export function openingClientView(): void {
  opening = true;
}

/**
 * How long read-only outlasts the view. Supabase looks up the session before
 * each request goes out, and refreshing it can take a moment, so a request
 * started inside the view can reach the guard just after the view has closed.
 * It must still be refused. Nothing on the staff side writes this soon after.
 */
const GRACE_MS = 1500;

/** The client view is on screen; call what this returns when it leaves. */
export function clientViewShown(): () => void {
  shown += 1;
  opening = false;
  return () => {
    setTimeout(() => { shown = Math.max(0, shown - 1); }, GRACE_MS);
  };
}

// ── The guard ────────────────────────────────────────────────────────────────

const SUPABASE_URL = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '');

/**
 * Supabase's requests that read by POST. Two of them keep the staff member's
 * own session working: refreshing it, and ending it, because the idle sign-out
 * has to work from inside a client view too. The other two read files: a link
 * to open or download one, and the list of a folder's files.
 */
const READ_BY_POST = [
  '/auth/v1/token',
  '/auth/v1/logout',
  '/storage/v1/object/sign/',
  '/storage/v1/object/list/',
];

/** Whether a request would change something. Reading is a GET or a HEAD, apart from READ_BY_POST. */
export function changesSomething(url: string, method: string): boolean {
  const verb = method.toUpperCase();
  if (verb === 'GET' || verb === 'HEAD' || verb === 'OPTIONS') return false;
  if (SUPABASE_URL && url.startsWith(`${SUPABASE_URL}/`)) {
    const path = url.slice(SUPABASE_URL.length);
    return !READ_BY_POST.some(prefix => path.startsWith(prefix));
  }
  return true;
}

/**
 * What a refused request gets back instead of going out: a 403 with the
 * reason, which Supabase's clients read as an error carrying this message, so
 * a screen that shows its errors shows why.
 */
function refused(): Response {
  const body = {
    message: READ_ONLY_MESSAGE, error: 'read_only', code: 'read_only',
    statusCode: '403', details: null, hint: null,
  };
  return new Response(JSON.stringify(body), {
    status: 403,
    statusText: 'Read only',
    headers: { 'Content-Type': 'application/json' },
  });
}

// Bound now, before guardFetch() puts the guard in its place.
const realFetch: typeof fetch | undefined =
  typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : undefined;

/** fetch, refusing whatever would change something while a client view is open. */
export const guardedFetch: typeof fetch = (input, init) => {
  if (inClientView()) {
    const url = typeof input === 'string' ? input : ((input as Request).url ?? String(input));
    const method = init?.method ?? (input as Request).method ?? 'GET';
    if (changesSomething(url, method)) {
      console.warn(`Client view is read-only: refused ${method.toUpperCase()} ${url.split('?')[0]}`);
      return Promise.resolve(refused());
    }
  }
  return realFetch!(input, init);
};

let guarding = false;

/**
 * Puts the guard in front of every fetch the app makes: here the app's own
 * calls to the n8n webhooks (the upload and message emails, the chat), and
 * Supabase's through lib/supabase.ts. Outside a client view nothing changes.
 */
export function guardFetch(): void {
  if (guarding || !realFetch) return;
  guarding = true;
  (globalThis as any).fetch = guardedFetch;
}
