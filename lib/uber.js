// Server-only helpers for talking to Uber. Imported by the API route handlers.

export const UBER_AUTH_URL = 'https://auth.uber.com/oauth/v2/token';
export const UBER_API_BASE = 'https://api.uber.com/v1/direct';

const TIMEOUT_MS = 20000;

/*
 * Uber auth body per country. Each country is its own Uber client, so each one
 * sends its own client_id / client_secret in the x-www-form-urlencoded body:
 *
 *   client_id     = <that country's client ID>
 *   client_secret = <that country's client secret>
 *   grant_type    = client_credentials
 *   scope         = direct.organizations
 *
 * The values live in .env.local under the env var names below. There is no
 * fallback from one country to another: a country with missing credentials is
 * an error, never "use the US ones".
 */
export const AUTH_CONFIG = {
  US: {
    clientIdVar: 'UBER_US_CLIENT_ID',
    clientSecretVar: 'UBER_US_CLIENT_SECRET',
    scopeVar: 'UBER_US_SCOPE',
    // Names used by the first (US-only) version of this tool — still accepted for the US only.
    legacy: { clientIdVar: 'UBER_CLIENT_ID', clientSecretVar: 'UBER_CLIENT_SECRET' },
  },
  CA: {
    clientIdVar: 'UBER_CA_CLIENT_ID',
    clientSecretVar: 'UBER_CA_CLIENT_SECRET',
    scopeVar: 'UBER_CA_SCOPE',
  },
  UK: {
    clientIdVar: 'UBER_UK_CLIENT_ID',
    clientSecretVar: 'UBER_UK_CLIENT_SECRET',
    scopeVar: 'UBER_UK_SCOPE',
  },
};

const DEFAULT_SCOPE = 'direct.organizations';

function env(name) {
  const value = name ? process.env[name] : undefined;
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function readCredentials(country) {
  const cfg = AUTH_CONFIG[country];
  return {
    clientId: env(cfg.clientIdVar) || env(cfg.legacy?.clientIdVar),
    clientSecret: env(cfg.clientSecretVar) || env(cfg.legacy?.clientSecretVar),
    scope: env(cfg.scopeVar) || env('UBER_SCOPE') || DEFAULT_SCOPE,
  };
}

export function clientIdHint(clientId) {
  return clientId && clientId.length > 10 ? `${clientId.slice(0, 4)}…${clientId.slice(-4)}` : clientId || '';
}

/**
 * Returns { country, clientId, clientSecret, scope } for one country, or { error }.
 * Refuses when the country's credentials are missing, or when they are the same
 * as another country's (a copy-paste slip in .env.local), so one country can
 * never silently log in with another country's client.
 */
export function credentialsFor(country) {
  const cfg = AUTH_CONFIG[country];
  if (!cfg) return { error: `Unsupported country "${country}". Supported: ${Object.keys(AUTH_CONFIG).join(', ')}.` };

  const creds = readCredentials(country);
  if (!creds.clientId || !creds.clientSecret) {
    return {
      error: `${country} credentials are missing: set ${cfg.clientIdVar} and ${cfg.clientSecretVar} in .env.local, then restart the dev server.`,
    };
  }

  for (const other of Object.keys(AUTH_CONFIG)) {
    if (other === country) continue;
    const o = readCredentials(other);
    if ((o.clientId && o.clientId === creds.clientId) || (o.clientSecret && o.clientSecret === creds.clientSecret)) {
      return {
        error: `${country} and ${other} have the same Uber credentials (client ${clientIdHint(creds.clientId)}). Each country needs its own client ID and secret — check ${cfg.clientIdVar} / ${AUTH_CONFIG[other].clientIdVar} in .env.local.`,
      };
    }
  }

  return { country, ...creds };
}

/**
 * What the browser may know about each country's server-side credentials:
 * which env var it reads, which client_id it holds (not secret), or why it can't be used.
 * Never includes a client secret.
 */
export function serverClientInfo() {
  const out = {};
  for (const country of Object.keys(AUTH_CONFIG)) {
    const cfg = AUTH_CONFIG[country];
    const creds = credentialsFor(country);
    out[country] = creds.error
      ? { ready: false, clientIdVar: cfg.clientIdVar, clientSecretVar: cfg.clientSecretVar, error: creds.error }
      : { ready: true, clientIdVar: cfg.clientIdVar, clientSecretVar: cfg.clientSecretVar, clientId: creds.clientId };
  }
  return out;
}

/**
 * Calls Uber and always resolves to a uniform shape:
 * { ok, status, data, durationMs }
 * status 0 means the request never got a response (network error / timeout).
 */
export async function forward(url, init) {
  const started = Date.now();
  try {
    const res = await fetch(url, {
      ...init,
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await res.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { raw: text };
      }
    }
    return { ok: res.ok, status: res.status, data, durationMs: Date.now() - started };
  } catch (err) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      data: {
        error: timedOut
          ? `Uber did not respond within ${TIMEOUT_MS / 1000}s`
          : `Could not reach Uber: ${err?.message || String(err)}`,
      },
      durationMs: Date.now() - started,
    };
  }
}

/** Pulls the bearer token the browser sent along. */
export function bearerFrom(request) {
  const header = request.headers.get('authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/** The country whose credentials produced the bearer token (sent by the browser as X-Uber-Country). */
export function tokenCountryFrom(request) {
  const value = (request.headers.get('x-uber-country') || '').trim().toUpperCase();
  return AUTH_CONFIG[value] ? value : null;
}

/** Reads the JSON body sent by the browser, or null if it isn't valid JSON. */
export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function mask(secret) {
  if (!secret) return '';
  if (secret.length <= 8) return '••••••••';
  return `${secret.slice(0, 4)}••••••••${secret.slice(-4)}`;
}

/** Shape returned when our own route rejects a request before calling Uber. */
export function localError(message, status = 400) {
  return Response.json({ ok: false, status, data: { error: message }, durationMs: 0 });
}
