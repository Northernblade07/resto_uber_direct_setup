import { getCountry } from '@/lib/config';
import { UBER_API_BASE, bearerFrom, forward, localError, readJson, tokenCountryFrom } from '@/lib/uber';

// POST /api/uber/organizations — creates a centralised or decentralised organization.
// Headers: Authorization: Bearer <token>, X-Uber-Country: <country the token was issued for>
export async function POST(request) {
  const token = bearerFrom(request);
  if (!token) return localError('No access token. Authenticate first (step 3).', 401);

  const tokenCountry = tokenCountryFrom(request);
  if (!tokenCountry) return localError('Missing X-Uber-Country header: which country is this token for?');

  const body = await readJson(request);
  if (!body || typeof body !== 'object') return localError('Request body must be JSON.');

  // The token must belong to the same country as the organization being created.
  const country = getCountry(tokenCountry);
  const iso2 = body.info?.address?.country_iso2;
  const dial = body.info?.point_of_contact?.phone_details?.country_code;
  if (iso2 !== country.iso2 || dial !== country.dialCode) {
    return localError(
      `Country mismatch: the token is for ${country.name} (${country.iso2}, +${country.dialCode}) but the organization is ${iso2 || '?'} / +${dial || '?'}. Get a token for the right country first.`,
    );
  }

  const url = `${UBER_API_BASE}/organizations`;
  const result = await forward(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  return Response.json({ ...result, request: { method: 'POST', url, body } });
}
