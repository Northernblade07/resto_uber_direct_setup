// Browser-side helpers: calling our API routes, token storage, clipboard.

const AUTH_KEY = 'uberDirect.auth.v2';

/**
 * auth is the saved token object for the country being worked on ({ token, country }).
 * Its country goes along as X-Uber-Country so the server can check it matches the request.
 */
export async function apiPost(path, body, auth) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth?.token) {
    headers.Authorization = `Bearer ${auth.token}`;
    headers['X-Uber-Country'] = auth.country;
  }
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return await res.json();
  } catch (err) {
    return { ok: false, status: 0, data: { error: `Could not reach the app server: ${err.message}` } };
  }
}

/** Turns Uber's (or our) error payload into one readable line. */
export function errorMessage(result) {
  const d = result?.data;
  const text =
    (typeof d?.message === 'string' && d.message) ||
    (typeof d?.error_description === 'string' && d.error_description) ||
    (typeof d?.error === 'string' && d.error) ||
    (typeof d?.raw === 'string' && d.raw.slice(0, 200)) ||
    '';
  const status = result?.status ? `HTTP ${result.status}` : 'Network error';
  if (result?.status === 401) return `${status} — the token was rejected. Get a new token in step 3. ${text}`.trim();
  return text ? `${status} — ${text}` : `${status} — request failed`;
}

// ---- token storage (the token is valid ~30 days, so we keep it between visits) ----
// Each country has its own Uber client, so each gets its own saved token, stored
// together with the client_id it was issued for. A saved token is only reused if
// that client_id still matches what the server is configured with for the country.

// Keys used by earlier versions. Tokens saved under them may have been issued for the
// wrong client, so they are deleted rather than reused.
const OLD_AUTH_KEYS = ['uberDirect.auth.v1', 'uberDirect.auth.v1.US', 'uberDirect.auth.v1.CA', 'uberDirect.auth.v1.UK'];

function authKey(country) {
  if (!country) throw new Error('Token storage needs a country — there is no default country');
  return `${AUTH_KEY}.${country}`;
}

export function removeOldTokens() {
  try {
    for (const key of OLD_AUTH_KEYS) localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

/** Asks our server which client_id each country will log in with (no secrets). */
export async function fetchServerClients() {
  try {
    const res = await fetch('/api/uber/config', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { clients: await res.json() };
  } catch (err) {
    return { error: `Could not read the server's Uber credentials: ${err.message}` };
  }
}

export function saveAuth(result, country) {
  if (!country) throw new Error('saveAuth needs the country the token was issued for');
  const expiresIn = Number(result.data.expires_in) || 0;
  const auth = {
    country,
    clientId: result.request?.body?.client_id || '',
    token: result.data.access_token,
    expiresAt: Date.now() + expiresIn * 1000,
    savedAt: Date.now(),
    result,
  };
  try {
    localStorage.setItem(authKey(country), JSON.stringify(auth));
  } catch {
    // storage unavailable (private mode) — the token still works for this session
  }
  return auth;
}

/**
 * Returns { auth } for a usable saved token, or { auth: null, discarded } when a saved
 * token was thrown away because it belongs to a different client than the server's.
 */
export function loadAuth(country, expectedClientId) {
  let auth = null;
  try {
    auth = JSON.parse(localStorage.getItem(authKey(country)) || 'null');
  } catch {
    return { auth: null };
  }
  if (!auth?.token || auth.country !== country || !(auth.expiresAt > Date.now() + 60_000)) return { auth: null };
  if (!expectedClientId || auth.clientId !== expectedClientId) {
    clearAuth(country);
    return { auth: null, discarded: auth.clientId || 'unknown client' };
  }
  return { auth };
}

export function clearAuth(country) {
  try {
    localStorage.removeItem(authKey(country));
  } catch {
    // ignore
  }
}

export function timeLeft(expiresAt) {
  const ms = expiresAt - Date.now();
  if (ms <= 0) return 'expired';
  const days = Math.floor(ms / 86_400_000);
  if (days >= 1) return `${days}d left`;
  const hours = Math.floor(ms / 3_600_000);
  if (hours >= 1) return `${hours}h left`;
  return `${Math.max(1, Math.floor(ms / 60_000))}m left`;
}

// ---- clipboard (falls back for plain-http internal hosts where navigator.clipboard is blocked) ----

export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}
