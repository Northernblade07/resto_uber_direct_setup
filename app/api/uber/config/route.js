import { serverClientInfo } from '@/lib/uber';

// Always read the current .env.local values, never a cached response.
export const dynamic = 'force-dynamic';

// GET /api/uber/config — which Uber client each country will log in with.
// Returns client IDs and env var names only; client secrets never leave the server.
export async function GET() {
  return Response.json(serverClientInfo(), { headers: { 'Cache-Control': 'no-store' } });
}
