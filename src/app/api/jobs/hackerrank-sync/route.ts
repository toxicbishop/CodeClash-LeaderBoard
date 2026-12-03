import { timingSafeEqual, createHash } from 'node:crypto';
import { runContestSync } from '@/lib/hackerrank/sync';
import { createAdminClient } from '@/lib/supabase/server';
import { isValidUuid } from '@/lib/validation/uuid';

export const maxDuration = 120;

export async function POST(request: Request) {
  const secret = process.env.HACKERRANK_SYNC_SECRET;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  if (!secret || !timingSafeEqual(digest(request.headers.get('authorization') ?? ''), digest(`Bearer ${secret}`))) {
    return new Response(null, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.setId !== 'string' || !isValidUuid(body.setId)) {
    return Response.json({ error: 'Invalid contest set ID.' }, { status: 400 });
  }

  const result = await runContestSync(body.setId, createAdminClient());
  return Response.json({ synced: !!result.success, skipped: !!result.skipped }, {
    status: result.error ? 503 : 200,
  });
}
