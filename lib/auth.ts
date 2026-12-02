// Supabase Auth scaffolding.
//
// @supabase/supabase-js is installed (done when the Supabase project
// was created). The client is still created through a lazy dynamic
// import behind the minimal SupabaseAuthClient interface below, so
// this file also typechecks without the package:
//
// - The import specifier is held in a variable, so TypeScript does
//   not try to resolve the package at compile time.
// - The import is only attempted when auth is actually configured
//   (not demo mode, and both env vars present), and any failure to
//   load the package is caught and treated as "auth unavailable" —
//   never a throw, never a network call.
//
// Auth is GRACEFULLY DISABLED whenever DEMO_MODE=true or either
// NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY is
// missing: getSession() returns null, the sign-in/sign-out stubs
// return a clear "auth not configured" result, and requireAuth()
// returns the same instead of throwing.
//
// Security: env values are never logged — only variable NAMES appear
// in messages. Passwords are only ever passed to the real Supabase
// client once it exists; the disabled stubs never touch them.
//
// Network failures from the real client are caught the same way:
// sign-in / sign-out return a failed result, never a throw.

export const AUTH_DISABLED_MESSAGE =
  "Auth is not configured — set NEXT_PUBLIC_SUPABASE_URL and " +
  "NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local and run with " +
  "DEMO_MODE=false, or keep using demo mode.";

export const AUTH_CLIENT_MISSING_MESSAGE =
  "Auth is configured but the Supabase client is not installed yet — " +
  "run `npm install @supabase/supabase-js` once the Supabase project exists.";

export type AuthResult<T> =
  | { ok: true; data: T }
  | { ok: false; disabled: boolean; error: string };

export interface AuthSession {
  user: { id: string; email: string | null };
}

/**
 * Minimal client interface — only the auth methods this file uses.
 * The real @supabase/supabase-js client satisfies it, so when the
 * package is installed the dynamically imported client can be used
 * through this interface with no other change.
 */
export interface SupabaseAuthClient {
  auth: {
    getSession(): Promise<{ data: { session: AuthSession | null } }>;
    signInWithPassword(credentials: {
      email: string;
      password: string;
    }): Promise<{
      data: { session: AuthSession | null };
      error: { message: string } | null;
    }>;
    signOut(): Promise<{ error: { message: string } | null }>;
  };
}

function isDemoMode(): boolean {
  return process.env.DEMO_MODE === "true";
}

function hasSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

/**
 * Live check, read fresh from env on every call: auth is disabled in
 * demo mode or when either Supabase env var is missing. Every function
 * in this file consults this (or getClient(), which does) rather than
 * trusting the import-time snapshot below.
 */
export function isAuthDisabled(): boolean {
  return isDemoMode() || !hasSupabaseEnv();
}

/**
 * Import-time snapshot of isAuthDisabled(). Use isAuthDisabled() when
 * the env may have changed since import; the functions below always
 * re-check live.
 */
export const authDisabled: boolean = isAuthDisabled();

let cachedClient: SupabaseAuthClient | null = null;

/**
 * Lazily create the Supabase client, or null when auth is disabled or
 * the package cannot be loaded (not installed yet). Never throws.
 */
async function getClient(): Promise<SupabaseAuthClient | null> {
  if (isAuthDisabled()) return null;
  if (cachedClient) return cachedClient;
  // Env var NAMES only — values are never logged or included in errors.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    // Dynamic import with a non-literal specifier: TypeScript does not
    // resolve the module at compile time, so this file typechecks with
    // no @supabase/supabase-js installed. The import result is `any`
    // for that reason; it is narrowed by the createClient check below
    // before anything is called on it.
    const specifier = "@supabase/supabase-js";
    const mod = await import(specifier);
    if (typeof mod?.createClient !== "function") return null;
    const client = mod.createClient(url, key) as SupabaseAuthClient;
    cachedClient = client;
    return client;
  } catch {
    // Package not installed yet (or failed to load): auth stays off.
    return null;
  }
}

/** Current session, or null when auth is disabled / unavailable. */
export async function getSession(): Promise<AuthSession | null> {
  const client = await getClient();
  if (!client) return null;
  try {
    const { data } = await client.auth.getSession();
    return data.session;
  } catch {
    return null;
  }
}

/** Sign in with email + password. Returns the disabled result when auth is off. */
export async function signInWithEmail(
  email: string,
  password: string,
): Promise<AuthResult<AuthSession>> {
  if (isAuthDisabled()) {
    return { ok: false, disabled: true, error: AUTH_DISABLED_MESSAGE };
  }
  const client = await getClient();
  if (!client) {
    return { ok: false, disabled: false, error: AUTH_CLIENT_MISSING_MESSAGE };
  }
  try {
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
    });
    if (error || !data.session) {
      return {
        ok: false,
        disabled: false,
        error: error?.message ?? "Sign-in failed.",
      };
    }
    return { ok: true, data: data.session };
  } catch (err) {
    // Network failure (or any client throw): a failed result, never a throw.
    return { ok: false, disabled: false, error: (err as Error).message };
  }
}

/** Sign out. Returns the disabled result when auth is off. */
export async function signOut(): Promise<AuthResult<null>> {
  if (isAuthDisabled()) {
    return { ok: false, disabled: true, error: AUTH_DISABLED_MESSAGE };
  }
  const client = await getClient();
  if (!client) {
    return { ok: false, disabled: false, error: AUTH_CLIENT_MISSING_MESSAGE };
  }
  try {
    const { error } = await client.auth.signOut();
    if (error) {
      return { ok: false, disabled: false, error: error.message };
    }
    return { ok: true, data: null };
  } catch (err) {
    // Network failure (or any client throw): a failed result, never a throw.
    return { ok: false, disabled: false, error: (err as Error).message };
  }
}

/**
 * For future protected routes / server actions: the current session,
 * or a disabled/error result when there is none. Never throws.
 */
export async function requireAuth(): Promise<AuthResult<AuthSession>> {
  if (isAuthDisabled()) {
    return { ok: false, disabled: true, error: AUTH_DISABLED_MESSAGE };
  }
  const session = await getSession();
  if (!session) {
    return {
      ok: false,
      disabled: false,
      error: "No active session — sign in to continue.",
    };
  }
  return { ok: true, data: session };
}
