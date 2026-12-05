import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/jobs/hackerrank-sync/route';
import { runContestSync } from '@/lib/hackerrank/sync';

vi.mock('@/lib/hackerrank/sync', () => ({ runContestSync: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createAdminClient: () => ({}) }));

const setId = '12345678-1234-4123-8123-123456789abc';
function tick(secret = 'test-secret', set = setId) {
  return POST(new Request('http://localhost/api/jobs/hackerrank-sync', {
    method: 'POST',
    headers: { authorization: `Bearer ${secret}` },
    body: JSON.stringify({ setId: set }),
  }));
}

describe('background sync endpoint', () => {
  beforeEach(() => {
    vi.stubEnv('HACKERRANK_SYNC_SECRET', 'test-secret');
    vi.mocked(runContestSync).mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it('requires a configured, matching secret before accessing a contest', async () => {
    expect((await tick('incorrect')).status).toBe(401);
    vi.stubEnv('HACKERRANK_SYNC_SECRET', '');
    expect((await tick('')).status).toBe(401);
    expect(runContestSync).not.toHaveBeenCalled();
  });

  it('validates the set ID and skips a duplicate dispatch', async () => {
    expect((await tick('test-secret', 'bad-id')).status).toBe(400);
    vi.mocked(runContestSync).mockResolvedValue({ skipped: true });
    expect(await (await tick()).json()).toEqual({ synced: false, skipped: true });
    expect(runContestSync).toHaveBeenCalledExactlyOnceWith(setId, {});
  });

  it('reports a failed sync without returning provider details', async () => {
    vi.mocked(runContestSync).mockResolvedValue({ error: 'test provider detail' });
    const res = await tick();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ synced: false, skipped: false });
  });
});
