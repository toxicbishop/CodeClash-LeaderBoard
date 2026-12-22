import { beforeEach, describe, expect, it, vi } from 'vitest';
import { syncContestSetFromHackerRank } from '@/app/upload/actions';
import { resetRateLimitStore } from '@/lib/security/rate-limit';

const { sessionClient, serviceClient, fetchHRMock, publishSnapshotMock } = vi.hoisted(() => ({
  sessionClient: vi.fn(),
  serviceClient: vi.fn(),
  fetchHRMock: vi.fn(),
  publishSnapshotMock: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: sessionClient,
  createAdminClient: serviceClient,
}));

vi.mock('@/lib/hackerrank/client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/hackerrank/client')>('@/lib/hackerrank/client');
  return {
    ...actual,
    fetchContestLeaderboard: fetchHRMock,
  };
});

vi.mock('@/lib/leaderboard/publish', () => ({
  createCompetitionSnapshot: publishSnapshotMock,
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock('next/server', () => ({ connection: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
  forbidden: vi.fn(() => {
    throw new Error('FORBIDDEN:403');
  }),
  unauthorized: vi.fn(() => {
    throw new Error('UNAUTHORIZED:401');
  }),
}));

beforeEach(() => {
  vi.resetAllMocks();
  resetRateLimitStore();
});

function setupLabSession(
  setRow: Record<string, unknown>,
  lastUpload: Record<string, unknown> | null = null,
  fixedUserId?: string,
) {
  const userId = fixedUserId ?? crypto.randomUUID();
  const readProfile = {
    single: async () => ({
      data: {
        name: 'Lab Admin User',
        email: 'lab@codeclash.com',
        role: 'MASTER_LAB_ADMIN',
        account_status: 'ACTIVE',
      },
    }),
  };

  const from = vi.fn((table: string) => {
    if (table === 'users') {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue(readProfile),
          }),
        }),
      };
    }
    if (table === 'contest_sets') {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: async () => ({ data: setRow, error: null }),
          }),
        }),
      };
    }
    if (table === 'uploads') {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              limit: vi.fn().mockReturnValue({
                maybeSingle: async () => ({ data: lastUpload, error: null }),
              }),
            }),
          }),
        }),
      };
    }
    if (table === 'participants') {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            neq: vi.fn().mockResolvedValue({ data: [] }),
          }),
        }),
      };
    }
    return {};
  });

  sessionClient.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: { id: userId } } }) },
    from,
  });

  const contestSetsUpdate = vi.fn().mockReturnValue({
    eq: vi.fn().mockResolvedValue({ error: null }),
  });
  const uploadsInsertSingle = vi.fn().mockResolvedValue({
    data: { upload_id: crypto.randomUUID() },
    error: null,
  });
  const uploadsInsert = vi.fn().mockReturnValue({
    select: vi.fn().mockReturnValue({ single: uploadsInsertSingle }),
  });
  const retireEarlier = vi.fn().mockResolvedValue({ error: null });
  const uploadsUpdate = vi.fn().mockReturnValue({
    eq: vi.fn().mockReturnValue({
      error: null,
      eq: vi.fn().mockReturnValue({
        lt: retireEarlier,
      }),
    }),
  });
  const participantsInsertSelect = vi.fn().mockResolvedValue({
    data: [{ participant_id: crypto.randomUUID(), external_id: 'alice' }],
    error: null,
  });

  const rpc = vi.fn(async (name: string) => ({
    data: name === 'claim_contest_sync' ? true : null, error: null,
  }));
  serviceClient.mockReturnValue({
    rpc,
    from: vi.fn((table: string) => {
      if (table === 'contest_sets') {
        return {
          update: contestSetsUpdate,
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({
              data: [{ set_id: setRow.set_id, uploads: [{ status: 'PENDING_APPROVAL' }] }],
            }),
          }),
        };
      }
      if (table === 'uploads') return { insert: uploadsInsert, update: uploadsUpdate };
      if (table === 'participants') {
        return {
          insert: vi.fn().mockReturnValue({ select: participantsInsertSelect }),
        };
      }
      if (table === 'results') return { insert: vi.fn().mockResolvedValue({ error: null }) };
      if (table === 'competitions') {
        return {
          update: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              neq: vi.fn().mockResolvedValue({ error: null }),
              eq: vi.fn().mockResolvedValue({ error: null }),
            }),
          }),
        };
      }
      if (table === 'audit_logs') return { insert: vi.fn().mockResolvedValue({ error: null }) };
      return {};
    }),
  });

  return { contestSetsUpdate, uploadsInsert, uploadsUpdate, retireEarlier, rpc };
}

describe('Lab Admin One-Time Approval & Auto-Sync Workflow', () => {
  it('stops an open browser sync loop when the database closes the contest', async () => {
    const { rpc } = setupLabSession({});
    rpc.mockResolvedValueOnce({ data: null, error: null });
    const result = await syncContestSetFromHackerRank(crypto.randomUUID());
    expect(result.syncEnded).toBe(true);
    expect(result.retryAfterMs).toBeUndefined();
    expect(fetchHRMock).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('requires Lab In-Charge Name before requesting approval', async () => {
    const setId = crypto.randomUUID();
    const compId = crypto.randomUUID();
    setupLabSession({
      set_id: setId,
      competition_id: compId,
      set_name: 'Set A',
      hackerrank_slug: 'ccfinal',
      lab_incharge_name: null,
      auto_sync_status: 'PENDING',
      competitions: { status: 'NOT_STARTED' },
    });

    const res = await syncContestSetFromHackerRank(setId, 'ccfinal', undefined, '   ', { isRequest: true });
    expect(res.error).toMatch(/Lab In-Charge Name is required/i);
    expect(fetchHRMock).not.toHaveBeenCalled();
  });

  it('stages PENDING_APPROVAL without auto-publishing when auto_sync_status is PENDING', async () => {
    const setId = crypto.randomUUID();
    const compId = crypto.randomUUID();
    const { uploadsInsert, rpc } = setupLabSession({
      set_id: setId,
      competition_id: compId,
      set_name: 'Set A',
      hackerrank_slug: 'ccfinal',
      lab_incharge_name: 'Prof. Kumar',
      auto_sync_status: 'PENDING',
      competitions: { status: 'NOT_STARTED' },
    });

    fetchHRMock.mockResolvedValue({
      entries: [{ rank: 1, hacker: 'alice', score: 100, time_taken: 120, solved_challenges: 1 }],
      total: 1,
      slug: 'ccfinal',
    });

    const res = await syncContestSetFromHackerRank(setId, 'ccfinal', undefined, 'Prof. Kumar', { isRequest: true });
    expect(res.success).toBe(true);
    expect(res.pendingApproval).toBe(true);
    expect(res.autoPublished).toBe(false);
    expect(uploadsInsert).toHaveBeenCalledWith(expect.objectContaining({ status: 'SYNCING' }));
    expect(rpc).toHaveBeenCalledWith('finalize_contest_upload', expect.objectContaining({ p_set: setId, p_status: 'PENDING_APPROVAL' }));
    expect(publishSnapshotMock).not.toHaveBeenCalled();
  });

  it('auto-approves and publishes live leaderboard when auto_sync_status is APPROVED', async () => {
    const setId = crypto.randomUUID();
    const compId = crypto.randomUUID();
    const superAdminId = crypto.randomUUID();
    const { uploadsInsert, rpc } = setupLabSession({
      set_id: setId,
      competition_id: compId,
      set_name: 'Set A',
      hackerrank_slug: 'ccfinal',
      lab_incharge_name: 'Prof. Kumar',
      auto_sync_status: 'APPROVED',
      auto_sync_approved_by: superAdminId,
      competitions: { status: 'PUBLISHED' },
    });

    fetchHRMock.mockResolvedValue({
      entries: [{ rank: 1, hacker: 'alice', score: 150, time_taken: 140, solved_challenges: 2 }],
      total: 1,
      slug: 'ccfinal',
    });
    publishSnapshotMock.mockResolvedValue({
      success: true,
      data: { snapshot_id: crypto.randomUUID(), version: 2, total_entries: 1 },
    });

    const res = await syncContestSetFromHackerRank(setId, 'ccfinal', undefined, 'Prof. Kumar');
    expect(res.success).toBe(true);
    expect(res.autoPublished).toBe(true);
    expect(uploadsInsert).toHaveBeenCalledWith(expect.objectContaining({ status: 'SYNCING' }));
    expect(rpc).toHaveBeenCalledWith('finalize_contest_upload', expect.objectContaining({ p_set: setId, p_status: 'APPROVED' }));
    expect(publishSnapshotMock).toHaveBeenCalledWith(compId, superAdminId, {
      publishImmediately: true,
      auditAction: 'LEADERBOARD_AUTO_PUBLISHED',
      roundNumber: 1,
      syncLease: { setId, token: expect.any(String) },
    });
  });

  it('retries a failed publish with the same completed upload', async () => {
    const set = {
      set_id: crypto.randomUUID(),
      competition_id: crypto.randomUUID(),
      lab_incharge_name: 'Prof. Kumar',
      hackerrank_slug: 'ccfinal',
      auto_sync_status: 'APPROVED',
      competitions: { status: 'PUBLISHED' },
    };
    const first = setupLabSession(set);
    fetchHRMock.mockResolvedValue({
      entries: [{ rank: 1, hacker: 'alice', score: 100, time_taken: 120, solved_challenges: 1 }],
      total: 1,
    });
    publishSnapshotMock.mockResolvedValueOnce({ error: 'Publish interrupted' });
    expect((await syncContestSetFromHackerRank(set.set_id)).error).toBe('Publish interrupted');
    const inserted = first.uploadsInsert.mock.calls[0][0];
    expect(inserted.sync_metadata.publish_pending).toBe(true);
    expect(first.uploadsUpdate).not.toHaveBeenCalledWith(expect.objectContaining({ sync_metadata: expect.anything() }));

    const retry = setupLabSession(set, { ...inserted, upload_id: crypto.randomUUID(), status: 'APPROVED' });
    publishSnapshotMock.mockResolvedValueOnce({ success: true });
    expect(await syncContestSetFromHackerRank(set.set_id)).toMatchObject({ success: true, autoPublished: true });
    expect(retry.uploadsInsert).not.toHaveBeenCalled();
    expect(publishSnapshotMock).toHaveBeenCalledTimes(2);
    expect(retry.uploadsUpdate).toHaveBeenCalledWith({
      sync_metadata: { ...inserted.sync_metadata, publish_pending: false },
    });
  });

  it('publishes a waiting upload when the database lacks the SUPERSEDED upload status', async () => {
    const setId = crypto.randomUUID();
    const { retireEarlier, uploadsInsert, uploadsUpdate } = setupLabSession({
      set_id: setId,
      competition_id: crypto.randomUUID(),
      lab_incharge_name: 'Lab Admin',
      hackerrank_slug: 'ccfinal',
      auto_sync_status: 'APPROVED',
      competitions: { status: 'PUBLISHED' },
    }, {
      upload_id: crypto.randomUUID(), upload_version: 13, status: 'APPROVED',
      sync_metadata: { content_hash: 'alice:100:120:1', publish_pending: true },
    });
    fetchHRMock.mockResolvedValue({
      entries: [{ rank: 1, hacker: 'alice', score: 100, time_taken: 120, solved_challenges: 1 }],
      total: 1,
    });
    retireEarlier
      .mockResolvedValueOnce({ error: { code: '42501', message: 'permission denied' } })
      .mockResolvedValueOnce({ error: {
        code: '22P02', message: 'invalid input value for enum upload_status: "SUPERSEDED"',
      } });
    expect((await syncContestSetFromHackerRank(setId)).error).toMatch(/permission denied/);
    expect(publishSnapshotMock).not.toHaveBeenCalled();

    publishSnapshotMock.mockResolvedValue({ success: true });
    expect(await syncContestSetFromHackerRank(setId)).toMatchObject({ success: true, autoPublished: true });
    expect(publishSnapshotMock).toHaveBeenCalledTimes(1);
    expect(uploadsInsert).not.toHaveBeenCalled();
    expect(uploadsUpdate).toHaveBeenCalledWith({
      sync_metadata: { content_hash: 'alice:100:120:1', publish_pending: false },
    });
  });

  it('halts background ticks when Super Admin cancelled/rejected, and resets to PENDING on explicit re-request', async () => {
    const setId = crypto.randomUUID();
    const compId = crypto.randomUUID();
    const { contestSetsUpdate } = setupLabSession({
      set_id: setId,
      competition_id: compId,
      set_name: 'Set A',
      hackerrank_slug: 'ccfinal',
      lab_incharge_name: 'Prof. Kumar',
      auto_sync_status: 'REJECTED',
      auto_sync_rejection_reason: 'Wrong slug configured',
      competitions: { status: 'NOT_STARTED' },
    });

    const tickRes = await syncContestSetFromHackerRank(setId, 'ccfinal', undefined, 'Prof. Kumar');
    expect(tickRes.rejected).toBe(true);
    expect(tickRes.error).toMatch(/Wrong slug configured/i);
    expect(fetchHRMock).not.toHaveBeenCalled();

    fetchHRMock.mockResolvedValue({
      entries: [{ rank: 1, hacker: 'alice', score: 100, time_taken: 120, solved_challenges: 1 }],
      total: 1,
      slug: 'ccfinal',
    });

    const reRequestRes = await syncContestSetFromHackerRank(
      setId,
      'ccfinal',
      undefined,
      'Prof. Kumar',
      { isRequest: true },
    );
    expect(reRequestRes.success).toBe(true);
    expect(reRequestRes.pendingApproval).toBe(true);
    expect(contestSetsUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ auto_sync_status: 'PENDING', auto_sync_rejection_reason: null }),
    );
  });

  it('resets auto_sync_status to PENDING when slug is changed after approval', async () => {
    const setId = crypto.randomUUID();
    const compId = crypto.randomUUID();
    const { contestSetsUpdate } = setupLabSession({
      set_id: setId,
      competition_id: compId,
      set_name: 'Set A',
      hackerrank_slug: 'old-slug',
      lab_incharge_name: 'Prof. Kumar',
      auto_sync_status: 'APPROVED',
      auto_sync_approved_by: crypto.randomUUID(),
      competitions: { status: 'PUBLISHED' },
    });

    fetchHRMock.mockResolvedValue({
      entries: [{ rank: 1, hacker: 'alice', score: 100, time_taken: 120, solved_challenges: 1 }],
      total: 1,
      slug: 'new-slug',
    });

    const res = await syncContestSetFromHackerRank(setId, 'new-slug', undefined, 'Prof. Kumar');
    expect(res.success).toBe(true);
    expect(res.pendingApproval).toBe(true);
    expect(contestSetsUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ hackerrank_slug: 'new-slug', auto_sync_status: 'PENDING' }),
    );
    expect(publishSnapshotMock).not.toHaveBeenCalled();
  });

  it('passes set round_number to createCompetitionSnapshot for Round 2 sets', async () => {
    const setId = crypto.randomUUID();
    const compId = crypto.randomUUID();
    const superAdminId = crypto.randomUUID();
    setupLabSession({
      set_id: setId,
      competition_id: compId,
      round_number: 2,
      set_name: 'Set A',
      hackerrank_slug: 'cc-round2-seta',
      lab_incharge_name: 'Prof. Kumar',
      auto_sync_status: 'APPROVED',
      auto_sync_approved_by: superAdminId,
      competitions: { status: 'PUBLISHED' },
    });

    fetchHRMock.mockResolvedValue({
      entries: [{ rank: 1, hacker: 'alice', score: 150, time_taken: 140, solved_challenges: 2 }],
      total: 1,
      slug: 'cc-round2-seta',
    });
    publishSnapshotMock.mockResolvedValue({
      success: true,
      data: { snapshot_id: crypto.randomUUID(), version: 4, total_entries: 1 },
    });

    const res = await syncContestSetFromHackerRank(setId, 'cc-round2-seta', undefined, 'Prof. Kumar');
    expect(res.success).toBe(true);
    expect(res.autoPublished).toBe(true);
    expect(publishSnapshotMock).toHaveBeenCalledWith(compId, superAdminId, {
      publishImmediately: true,
      auditAction: 'LEADERBOARD_AUTO_PUBLISHED',
      roundNumber: 2,
      syncLease: { setId, token: expect.any(String) },
    });
  });

  it('skips redundant contest_sets and upload writes when an approved empty set is unchanged', async () => {
    const setId = crypto.randomUUID();
    const compId = crypto.randomUUID();
    const sharedUserId = crypto.randomUUID();
    const { contestSetsUpdate, uploadsInsert } = setupLabSession(
      {
        set_id: setId,
        competition_id: compId,
        set_name: 'Set A',
        hackerrank_slug: 'ccfinal',
        lab_incharge_name: 'Prof. Kumar',
        assigned_lab_admin_id: sharedUserId,
        auto_sync_status: 'APPROVED',
        competitions: { status: 'NOT_STARTED' },
      },
      {
        upload_version: 1,
        status: 'APPROVED',
        record_count: 0,
        sync_metadata: { content_hash: '' },
      },
      sharedUserId,
    );

    fetchHRMock.mockResolvedValue({
      entries: [],
      total: 0,
      slug: 'ccfinal',
    });

    const res = await syncContestSetFromHackerRank(setId, 'ccfinal', undefined, 'Prof. Kumar');
    expect(res.success).toBe(true);
    expect(res.unchanged).toBe(true);
    expect(contestSetsUpdate).not.toHaveBeenCalled();
    expect(uploadsInsert).not.toHaveBeenCalled();
  });

  it('isolates rate limiting per contest set so multi-set sync does not block other sets', async () => {
    const compId = crypto.randomUUID();
    const sharedUserId = crypto.randomUUID();
    const setAId = crypto.randomUUID();
    const setBId = crypto.randomUUID();

    fetchHRMock.mockResolvedValue({
      entries: [],
      total: 0,
      slug: 'ccfinal',
    });

    for (let i = 0; i < 15; i++) {
      setupLabSession(
        {
          set_id: setAId,
          competition_id: compId,
          set_name: 'Set A',
          hackerrank_slug: 'ccfinal-a',
          lab_incharge_name: 'Prof. Kumar',
          assigned_lab_admin_id: sharedUserId,
          auto_sync_status: 'APPROVED',
          competitions: { status: 'PUBLISHED' },
        },
        {
          upload_version: 1,
          status: 'APPROVED',
          record_count: 0,
          sync_metadata: { content_hash: '' },
        },
        sharedUserId,
      );
      const resA = await syncContestSetFromHackerRank(setAId, 'ccfinal-a', undefined, 'Prof. Kumar');
      expect(resA.success).toBe(true);
    }

    setupLabSession(
      {
        set_id: setBId,
        competition_id: compId,
        set_name: 'Set B',
        hackerrank_slug: 'ccfinal-b',
        lab_incharge_name: 'Prof. Kumar',
        assigned_lab_admin_id: sharedUserId,
        auto_sync_status: 'APPROVED',
        competitions: { status: 'PUBLISHED' },
      },
      {
        upload_version: 1,
        status: 'APPROVED',
        record_count: 0,
        sync_metadata: { content_hash: '' },
      },
      sharedUserId,
    );
    const resB = await syncContestSetFromHackerRank(setBId, 'ccfinal-b', undefined, 'Prof. Kumar');
    expect(resB.success).toBe(true);
  });
});
