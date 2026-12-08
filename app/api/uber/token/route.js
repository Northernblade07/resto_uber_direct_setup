import { UBER_AUTH_URL, credentialsFor, forward, localError, mask, readJson } from '@/lib/uber';

// POST /api/uber/token — client_credentials login for one country.
// Body: { "country": "US" | "CA" | "UK" } (required — there is no default country).
// The x-www-form-urlencoded body sent to Uber uses that country's own client_id / client_secret
// from .env.local (see AUTH_CONFIG in lib/uber.js).
export async function POST(request) {
  const body = await readJson(request);
  const country = typeof body?.country === 'string' ? body.country.trim().toUpperCase() : '';
  if (!country) return localError('Missing "country": the token request must say which country to log in for.');

  const creds = credentialsFor(country);
  if (creds.error) return localError(creds.error, 500);

  const form = new URLSearchParams({
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    grant_type: 'client_credentials',
    scope: creds.scope,
  });

  const result = await forward(UBER_AUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
  });

  return Response.json({
    ...result,
    country,
    request: {
      method: 'POST',
      url: UBER_AUTH_URL,
      contentType: 'application/x-www-form-urlencoded',
      country,
      // The secret is masked so the copied request is safe to paste around.
      body: {
        client_id: creds.clientId,
        client_secret: mask(creds.clientSecret),
        grant_type: 'client_credentials',
        scope: creds.scope,
      },
    },
  });
}
