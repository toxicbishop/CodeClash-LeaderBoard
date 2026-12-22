import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/server';
import { extractContestSlug, fetchContestLeaderboard, HackerRankError } from './client';
import { validateHackerRankEntries } from './validate';
import { createCompetitionSnapshot } from '@/lib/leaderboard/publish';
import { decryptSecret, encryptSecret } from '@/lib/security/encryption';
import type { AutoSyncStatus } from '@/types/database';

export type SyncResponse = {
  success?: boolean;
  error?: string | null;
  retryAfterMs?: number;
  recordsCount?: number;
  warningsCount?: number;
  unchanged?: boolean;
  skipped?: boolean;
  syncEnded?: boolean;
  validationFailed?: boolean;
  pendingApproval?: boolean;
  autoPublished?: boolean;
  rejected?: boolean;
  autoSyncStatus?: AutoSyncStatus;
};

type Client = ReturnType<typeof createAdminClient>;
type SyncRequest = {
  userId: string;
  overrideSlug?: string;
  sessionCookie?: string;
  labInchargeName?: string;
  isRequest?: boolean;
};

export async function isContestSyncOpen(competitionId: string) {
  const { data, error } = await createAdminClient().from('open_hackerrank_competitions')
    .select('competition_id').eq('competition_id', competitionId).maybeSingle();
  if (error) throw new Error('Could not check the competition sync window.');
  return Boolean(data);
}

// Only the authenticated action can supply settings. Scheduled calls use stored approval.
export async function runContestSync(
  setId: string, supabase: Client, request?: SyncRequest,
): Promise<SyncResponse> {
  const adminClient = request ? createAdminClient() : supabase;
  const token = crypto.randomUUID();
  const { data: claimed, error } = await adminClient.rpc('claim_contest_sync', {
    p_set: setId, p_token: token, p_background: !request,
  });
  if (error) return { error: error.message };
  if (claimed === null) return { skipped: true, syncEnded: true };
  if (!claimed) {
    return request
      ? { error: 'A sync is already in progress for this competition. Try again shortly.', retryAfterMs: 5000 }
      : { skipped: true };
  }

  let result: SyncResponse = { error: 'Sync interrupted.' };
  try {
    result = await importStandings(setId, token, supabase, adminClient, request);
  } finally {
    const success = Boolean(result.success && !result.validationFailed);
    // Cron ticks every 30s. A full 30s cooldown after completion would skip the next tick.
    const retryDelay = result.retryAfterMs ?? (success ? 5000 : 30000);
    const { error: finishError } = await adminClient.rpc('finish_contest_sync', {
      p_set: setId, p_token: token, p_success: success,
      p_error: result.error ?? (result.validationFailed ? 'HackerRank standings failed validation.' : null),
      p_delay: Math.min(2147483647, Math.ceil(retryDelay / 1000)),
    });
    if (finishError) throw new Error('Could not save the sync status.');
  }
  return result;
}

async function importStandings(
  setId: string, token: string, supabase: Client, adminClient: Client, request?: SyncRequest,
): Promise<SyncResponse> {
  const { overrideSlug, sessionCookie, labInchargeName } = request ?? {};
  // 1. Fetch contest set details
  const { data: set, error: setError } = await supabase
    .from('contest_sets')
    .select('*, competitions(*)')
    .eq('set_id', setId)
    .single();

  if (setError || !set) {
    return { error: 'Contest set not found.' };
  }

  const userId: string | null = request?.userId ?? set.assigned_lab_admin_id ?? set.auto_sync_approved_by;
  if (!userId || (!request && set.auto_sync_status !== 'APPROVED')) {
    return { error: 'The set is no longer approved for background sync.' };
  }

  const resolvedInchargeName = (labInchargeName ?? set.lab_incharge_name ?? '').trim();
  if (!resolvedInchargeName) {
    return { error: 'Lab In-Charge Name is required before sending an approval request.' };
  }
  if (resolvedInchargeName.length > 100) {
    return { error: 'Lab In-Charge Name must be 100 characters or fewer.' };
  }

  const rawSlugInput = (overrideSlug?.trim() || set.hackerrank_slug || '').trim();
  const slug = extractContestSlug(rawSlugInput);
  if (!slug) {
    return {
      error: `Invalid HackerRank contest slug: "${rawSlugInput}". Enter the contest slug (e.g. ccdemoseta) or a valid hackerrank.com/<slug> or hackerrank.com/contests/<slug> URL.`,
    };
  }

  const providedCookie = sessionCookie?.replace(/[\r\n]+/g, '').trim() ?? '';
  const slugChanged = Boolean(overrideSlug?.trim()) && slug !== set.hackerrank_slug;
  const cookieChanged = Boolean(providedCookie);

  let currentAutoSyncStatus: AutoSyncStatus =
    (set.auto_sync_status as AutoSyncStatus | undefined) ?? 'PENDING';

  // Background auto-sync ticks must halt immediately if Super Admin cancelled/rejected
  if (currentAutoSyncStatus === 'REJECTED' && !request?.isRequest) {
    return {
      error: set.auto_sync_rejection_reason || 'Auto-sync was cancelled by the Super Admin.',
      rejected: true,
      autoSyncStatus: 'REJECTED',
    };
  }

  // Re-sending request after rejection, or changing slug/credentials, requires a fresh 1-time approval
  const resetToPending =
    (currentAutoSyncStatus === 'REJECTED' && Boolean(request?.isRequest)) ||
    slugChanged ||
    cookieChanged;

  if (resetToPending) {
    currentAutoSyncStatus = 'PENDING';
  }

  // Decrypt stored session cookie if present, never log it
  let cookie: string | undefined = undefined;
  if (providedCookie) {
    cookie = providedCookie;
  } else if (set.hr_session_cookie) {
    try {
      cookie = decryptSecret(set.hr_session_cookie);
    } catch {
      return { error: 'Failed to decrypt contest session credentials.' };
    }
  }

  // 2. Fetch from HackerRank
  let fetchResult;
  try {
    fetchResult = await fetchContestLeaderboard(slug, cookie);
  } catch (err: unknown) {
    if (err instanceof HackerRankError) {
      return { error: err.message, retryAfterMs: err.retryAfterMs };
    }
    return { error: `Failed to fetch from HackerRank: ${String(err)}` };
  }

  const { error: leaseError } = await adminClient.rpc('check_contest_sync', {
    p_set: setId, p_token: token, p_approved: !request,
  });
  if (leaseError) return { error: leaseError.message };

  // Only update contest_sets when credentials, metadata, or approval state actually changed
  const metadataChanged =
    resetToPending ||
    Boolean(providedCookie) ||
    slugChanged ||
    resolvedInchargeName !== ((set.lab_incharge_name as string | null) ?? '').trim() ||
    (set.assigned_lab_admin_id as string | null) !== userId;

  if (request && metadataChanged) {
    const { error } = await adminClient
      .from('contest_sets')
      .update({
        lab_incharge_name: resolvedInchargeName,
        assigned_lab_admin_id: userId,
        ...(providedCookie ? { hr_session_cookie: encryptSecret(providedCookie) } : {}),
        ...(slugChanged ? { hackerrank_slug: slug } : {}),
        ...(resetToPending
          ? { auto_sync_status: 'PENDING', auto_sync_rejection_reason: null }
          : {}),
      })
      .eq('set_id', setId);
    if (error) return { error: `Failed to save contest settings: ${error.message}` };
  }

  const { entries, total } = fetchResult;

  // 3. Validate entries
  const { valid, errors, duplicateHandles } = validateHackerRankEntries(entries);

  if (!request && errors.length > 0) {
    return { error: 'HackerRank standings failed validation: ' + errors[0].message };
  }

  // 4. Determine next version & skip redundant upload rows when auto-sync sees no changes
  const contentHash = valid
    .map((v) => `${v.hacker.trim().toLowerCase()}:${v.score}:${v.time_taken ?? 0}:${v.solved_challenges ?? 0}`)
    .sort()
    .join('|');

  const { data: lastUpload, error: lastUploadError } = await supabase
    .from('uploads')
    .select('upload_id, upload_version, status, sync_metadata')
    .eq('set_id', setId)
    .order('upload_version', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (lastUploadError) return { error: lastUploadError.message };
  const setRoundNumber = set.round_number ?? 1;
  const approvedBy = set.auto_sync_approved_by ?? userId;
  const lastMeta = lastUpload?.sync_metadata as Record<string, unknown> | null;
  const competition = Array.isArray(set.competitions) ? set.competitions[0] : set.competitions;
  let autoPublished = false;

  async function finishApprovedUpload(uploadId: string, version: number, metadata: Record<string, unknown>) {
    const { error: retireError } = await adminClient.from('uploads')
      .update({ status: 'SUPERSEDED' })
      .eq('set_id', setId)
      .eq('status', 'APPROVED')
      .lt('upload_version', version);
    // Before the upload_status migration, older approvals keep their original status.
    // Snapshot generation selects the highest approved upload_version for each set.
    const lacksSupersededStatus = retireError?.code === '22P02' &&
      retireError.message === 'invalid input value for enum upload_status: "SUPERSEDED"';
    if (retireError && !lacksSupersededStatus) {
      return `Failed to retire earlier uploads: ${retireError.message}`;
    }

    let shouldPublish = valid.length > 0;
    if (!shouldPublish && competition?.status === 'PUBLISHED') {
      // An empty feed can clear a live round, but must not start an empty future round.
      const { data, error } = await supabase.from('leaderboard_snapshots').select('snapshot_id')
        .eq('competition_id', set.competition_id).eq('round_number', setRoundNumber)
        .eq('status', 'PUBLISHED').limit(1).maybeSingle();
      if (error) return error.message;
      shouldPublish = Boolean(data);
    }
    if (shouldPublish) {
      const snapshot = await createCompetitionSnapshot(set.competition_id, approvedBy, {
        publishImmediately: true,
        auditAction: 'LEADERBOARD_AUTO_PUBLISHED',
        roundNumber: setRoundNumber,
        syncLease: { setId, token },
      });
      if (snapshot.error) return snapshot.error;
      autoPublished = true;
    }

    const { error } = await adminClient.from('uploads')
      .update({ sync_metadata: { ...metadata, publish_pending: false } })
      .eq('upload_id', uploadId);
    return error?.message;
  }

  // Retry a completed import's publication without creating a duplicate upload.
  if (
    lastUpload?.status === 'APPROVED' && currentAutoSyncStatus === 'APPROVED' &&
    errors.length === 0 && lastMeta?.content_hash === contentHash && lastMeta.publish_pending === true
  ) {
    const error = await finishApprovedUpload(lastUpload.upload_id, lastUpload.upload_version, lastMeta);
    if (error) return { error };
    return {
      success: true, autoPublished, recordsCount: valid.length,
      autoSyncStatus: currentAutoSyncStatus,
    };
  }
  if (
    lastUpload &&
    errors.length === 0 &&
    lastMeta?.content_hash === contentHash &&
    ((currentAutoSyncStatus === 'PENDING' && lastUpload.status === 'PENDING_APPROVAL') ||
      (currentAutoSyncStatus === 'APPROVED' &&
        lastUpload.status === 'APPROVED' &&
        (competition?.status === 'PUBLISHED' || valid.length === 0)))
  ) {
    return {
      success: true,
      recordsCount: valid.length,
      warningsCount: 0,
      unchanged: true,
      autoSyncStatus: currentAutoSyncStatus,
    };
  }

  const nextVersion = (lastUpload?.upload_version ?? 0) + 1;
  const canAutoApprove = currentAutoSyncStatus === 'APPROVED' && errors.length === 0;
  const now = new Date().toISOString();
  const status = errors.length > 0 ? 'VALIDATION_FAILED' : canAutoApprove ? 'APPROVED' : 'PENDING_APPROVAL';

  const syncMetadata = {
    total,
    fetched_count: entries.length,
    duplicates_in_set: duplicateHandles,
    content_hash: contentHash,
    publish_pending: canAutoApprove,
  };

  // 5. Cross-set collision detection: Check if external_ids exist in other sets of this SAME round
  const { data: existingParticipants } = await supabase
    .from('participants')
    .select('external_id, set_id, contest_sets(set_name, round_number)')
    .eq('competition_id', set.competition_id)
    .neq('set_id', setId);

  const existingMap = new Map<string, string>();
  existingParticipants?.forEach((p) => {
    const cs = p.contest_sets as unknown as { set_name?: string; round_number?: number | null } | null;
    if ((cs?.round_number ?? 1) !== setRoundNumber) return;
    const handle = p.external_id.toLowerCase().trim();
    const setName = cs?.set_name || 'Other Set';
    existingMap.set(handle, setName);
  });

  const collisions: Array<{ external_id: string; conflicting_set_name: string }> = [];
  valid.forEach((v) => {
    const handle = v.hacker.toLowerCase().trim();
    if (existingMap.has(handle)) {
      collisions.push({
        external_id: v.hacker,
        conflicting_set_name: existingMap.get(handle)!,
      });
    }
  });

  // 6. Insert into uploads
  const { data: upload, error: uploadError } = await adminClient
    .from('uploads')
    .insert({
      competition_id: set.competition_id,
      set_id: setId,
      uploaded_by: userId,
      hackerrank_slug: slug,
      upload_version: nextVersion,
      status: 'SYNCING',
      record_count: valid.length,
      sync_metadata: syncMetadata,
      validation_errors: errors.length > 0 ? errors : null,
      collision_flags: collisions.length > 0 ? collisions : null,
      ...(canAutoApprove
        ? {
            approved_by: set.auto_sync_approved_by ?? userId,
            approved_at: now,
          }
        : {}),
    })
    .select('upload_id')
    .single();

  if (uploadError || !upload) {
    return { error: `Failed to record upload: ${uploadError?.message}` };
  }

  // 7. Insert participants and results if valid
  if (valid.length > 0) {
    const participantRows = valid.map((v) => {
      const handle = v.hacker.toLowerCase().trim();
      const hasCollision = existingMap.has(handle);
      return {
        competition_id: set.competition_id,
        set_id: setId,
        upload_id: upload.upload_id,
        external_id: v.hacker.trim(),
        participant_name: v.hacker.trim(),
        has_collision: hasCollision,
      };
    });

    const { data: insertedParts, error: partError } = await adminClient
      .from('participants')
      .insert(participantRows)
      .select('participant_id, external_id');

    if (partError || !insertedParts) {
      return { error: `Failed to insert participants: ${partError?.message}` };
    }

    const partMap = new Map<string, string>();
    insertedParts.forEach((p) => {
      partMap.set(p.external_id.toLowerCase().trim(), p.participant_id);
    });

    const resultRows = valid.map((v) => {
      const pId = partMap.get(v.hacker.toLowerCase().trim())!;
      return {
        participant_id: pId,
        upload_id: upload.upload_id,
        total_score: v.score,
        problems_solved: v.solved_challenges ?? null,
        penalty: v.time_taken ?? null,
        raw_data: v as unknown as Record<string, unknown>,
      };
    });

    const { error: resError } = await adminClient.from('results').insert(resultRows);
    if (resError) {
      return { error: `Failed to insert scores: ${resError.message}` };
    }
  }

  const { error: finalizeError } = await adminClient.rpc('finalize_contest_upload', {
    p_set: setId, p_token: token, p_upload: upload.upload_id, p_status: status,
  });
  if (finalizeError) return { error: `Failed to finalize upload: ${finalizeError.message}` };

  if (canAutoApprove) {
    const error = await finishApprovedUpload(upload.upload_id, nextVersion, syncMetadata);
    if (error) return { error };
  } else {
    // Update competition status for pending approval workflow
    const { data: allSets } = await adminClient
      .from('contest_sets')
      .select('set_id, uploads(status)')
      .eq('competition_id', set.competition_id);

    if (allSets && allSets.length > 0) {
      const allHaveSubmissions = allSets.every((s) => {
        const upList = (s.uploads as Array<{ status: string }>) || [];
        return upList.some((u) => u.status === 'PENDING_APPROVAL' || u.status === 'APPROVED');
      });

      if (allHaveSubmissions) {
        await adminClient
          .from('competitions')
          .update({ status: 'READY_FOR_REVIEW' })
          .eq('competition_id', set.competition_id)
          .neq('status', 'PUBLISHED');
      } else {
        await adminClient
          .from('competitions')
          .update({ status: 'AWAITING_SYNC' })
          .eq('competition_id', set.competition_id)
          .eq('status', 'NOT_STARTED');
      }
    }
  }

  // 9. Audit log
  await adminClient.from('audit_logs').insert({
    user_id: userId,
    action: canAutoApprove ? 'HACKERRANK_AUTO_SYNC_PUBLISHED' : 'HACKERRANK_SYNC_REQUESTED',
    entity_type: 'upload',
    entity_id: upload.upload_id,
    details: {
      set_id: setId,
      set_name: set.set_name,
      lab_incharge_name: resolvedInchargeName,
      slug,
      version: nextVersion,
      valid_records: valid.length,
      errors_count: errors.length,
      collisions_count: collisions.length,
      auto_published: autoPublished,
      source: request ? 'upload_portal' : 'background',
    },
  });

  revalidatePath('/admin');
  revalidatePath('/upload');
  revalidatePath(`/upload/${setId}`);
  revalidatePath(`/admin/competitions/${set.competition_id}`);
  if (autoPublished) {
    revalidatePath('/leaderboard');
  }

  return {
    success: true,
    recordsCount: valid.length,
    warningsCount: collisions.length + errors.length,
    validationFailed: errors.length > 0,
    pendingApproval: currentAutoSyncStatus === 'PENDING',
    autoPublished,
    autoSyncStatus: currentAutoSyncStatus,
  };
}
