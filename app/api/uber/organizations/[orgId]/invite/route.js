import { getCountry } from '@/lib/config';
import { UBER_API_BASE, bearerFrom, forward, localError, readJson, tokenCountryFrom } from '@/lib/uber';

const ORG_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

// POST /api/uber/organizations/:orgId/invite — invites an admin to the organization.
// Headers: Authorization: Bearer <token>, X-Uber-Country: <country the token was issued for>
export async function POST(request, { params }) {
  const { orgId } = await params;

  const token = bearerFrom(request);
  if (!token) return localError('No access token. Authenticate first (step 3).', 401);
  if (!ORG_ID_PATTERN.test(orgId || '')) return localError(`"${orgId}" is not a valid organization ID.`);

  const tokenCountry = tokenCountryFrom(request);
  if (!tokenCountry) return localError('Missing X-Uber-Country header: which country is this token for?');

  const body = await readJson(request);
  if (!body || typeof body !== 'object') return localError('Request body must be JSON.');

  // The admin's phone country code must match the country the token is for.
  const country = getCountry(tokenCountry);
  const dial = body.user_details?.phone_details?.country_code;
  if (dial !== country.dialCode) {
    return localError(
      `Country mismatch: the token is for ${country.name} (+${country.dialCode}) but the admin's phone is +${dial || '?'}. Get a token for the right country first.`,
    );
  }

  const url = `${UBER_API_BASE}/organizations/${orgId}/memberships/invite`;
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
