import { revalidatePath, revalidateTag } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/server';
import { computeRankings } from '@/lib/ranking/engine';
import { LEADERBOARD_CACHE_TAG } from '@/lib/leaderboard/cache';
import { notifyStandingsChanged } from '@/lib/leaderboard/notify';
import type { TieBreakerRule } from '@/types/database';

export interface SnapshotResult {
  success?: boolean;
  error?: string;
  data?: {
    snapshot_id: string;
    version: number;
    total_entries: number;
  };
}

/**
 * Consolidates all APPROVED uploads for a competition round, deduplicates any
 * cross-set handles within that round (keeping the lower time_taken), computes
 * rankings using the competition's tie-breaker rules, and creates either a DRAFT
 * snapshot or an immediately PUBLISHED snapshot (superseding prior snapshots of
 * that same round only).
 */
export async function createCompetitionSnapshot(
  competitionId: string,
  actorUserId: string,
  options: { publishImmediately: boolean; auditAction?: string; roundNumber?: number; syncLease?: { setId: string; token: string } },
): Promise<SnapshotResult> {
  const adminClient = createAdminClient();
  const targetRound =
    typeof options.roundNumber === 'number' && Number.isFinite(options.roundNumber) && options.roundNumber > 0
      ? Math.floor(options.roundNumber)
      : 1;

  const [
    { data: competition, error: compError },
    { data: rules },
    { data: activeSets, error: setsError },
  ] = await Promise.all([
    adminClient
      .from('competitions')
      .select('competition_id, top_k')
      .eq('competition_id', competitionId)
      .single(),
    adminClient
      .from('tie_breaker_rules')
      .select('*')
      .eq('competition_id', competitionId)
      .order('priority', { ascending: true }),
    adminClient
      .from('contest_sets')
      .select('set_id, round_number')
      .eq('competition_id', competitionId)
      .eq('is_active', true),
  ]);

  if (compError || !competition) {
    return { error: 'Competition not found.' };
  }

  const activeSetIds = (activeSets ?? [])
    .filter((s) => ((s as { round_number?: number | null }).round_number ?? 1) === targetRound)
    .map((s) => s.set_id);
  if (setsError || activeSetIds.length === 0) {
    return { error: 'No approved submissions found to consolidate.' };
  }

  // Pick only the latest APPROVED upload per active contest set so historical
  // approved uploads never produce duplicate leaderboard entries.
  const { data: approvedUploads, error: uploadsError } = await adminClient
    .from('uploads')
    .select('upload_id, set_id, upload_version')
    .eq('competition_id', competitionId)
    .eq('status', 'APPROVED')
    .in('set_id', activeSetIds)
    .order('upload_version', { ascending: false });

  if (uploadsError) {
    return { error: `Failed to fetch approved uploads: ${uploadsError.message}` };
  }

  const latestUploadBySet = new Map<string, string>();
  for (const upload of approvedUploads ?? []) {
    if (!latestUploadBySet.has(upload.set_id)) {
      latestUploadBySet.set(upload.set_id, upload.upload_id);
    }
  }

  const latestUploadIds = Array.from(latestUploadBySet.values());
  if (latestUploadIds.length === 0) {
    return { error: 'No approved submissions found to consolidate.' };
  }

  const { data: participants, error: partError } = await adminClient
    .from('participants')
    .select(
      'participant_id, external_id, participant_name, set_id, contest_sets!inner(set_name, is_active), results(total_score, problems_solved, penalty, final_submission_time, incorrect_submissions)',
    )
    .eq('competition_id', competitionId)
    .in('upload_id', latestUploadIds);

  const activeRules: TieBreakerRule[] =
    rules && rules.length > 0
      ? (rules as TieBreakerRule[])
      : [
          {
            rule_id: '1',
            competition_id: competitionId,
            criterion: 'total_score',
            priority: 1,
            direction: 'DESC',
            enabled: true,
            approved_by: null,
          },
          {
            rule_id: '2',
            competition_id: competitionId,
            criterion: 'problems_solved',
            priority: 2,
            direction: 'DESC',
            enabled: true,
            approved_by: null,
          },
          {
            rule_id: '3',
            competition_id: competitionId,
            criterion: 'penalty',
            priority: 3,
            direction: 'ASC',
            enabled: true,
            approved_by: null,
          },
        ];

  if (partError || !participants || (participants.length === 0 && !options.syncLease)) {
    return { error: 'No approved submissions found to consolidate.' };
  }

  const flatInput = participants.map((p) => {
    const r = (
      p.results as unknown as Array<{
        total_score: number;
        problems_solved: number | null;
        penalty: number | null;
        final_submission_time: number | null;
        incorrect_submissions: number | null;
      }>
    )?.[0];
    const setName = (p.contest_sets as unknown as { set_name: string })?.set_name || 'Set';
    return {
      participant_id: p.participant_id,
      external_id: p.external_id,
      participant_name: p.participant_name,
      set_id: p.set_id,
      set_name: setName,
      total_score: Number(r?.total_score ?? 0),
      problems_solved: r?.problems_solved ?? null,
      penalty: r?.penalty ?? null,
      final_submission_time: r?.final_submission_time ?? null,
      incorrect_submissions: r?.incorrect_submissions ?? null,
    };
  });

  // Deduplicate same-round cross-set handles (keep faster time_taken / ignore 2nd submission)
  const dedupedByHandle = new Map<string, (typeof flatInput)[number]>();
  for (const item of flatInput) {
    const normalizedHandle = item.external_id.trim().toLowerCase();
    const existing = dedupedByHandle.get(normalizedHandle);
    if (!existing) {
      dedupedByHandle.set(normalizedHandle, item);
      continue;
    }
    const itemTime = item.penalty ?? Number.POSITIVE_INFINITY;
    const existingTime = existing.penalty ?? Number.POSITIVE_INFINITY;
    if (itemTime < existingTime) {
      dedupedByHandle.set(normalizedHandle, item);
    }
  }

  const ranked = computeRankings(
    Array.from(dedupedByHandle.values()),
    activeRules,
    competition.top_k,
  );

  const { data, error } = await adminClient.rpc(options.syncLease ? 'save_synced_snapshot' : 'save_ranked_snapshot', {
    ...(options.syncLease ? { p_set: options.syncLease.setId, p_token: options.syncLease.token } : {}),
    p_competition: competitionId,
    p_round: targetRound,
    p_actor: actorUserId,
    p_entries: ranked.map(({ participant_id, set_id, overall_rank, total_score, problems_solved, penalty }) => ({
      participant_id, set_id, overall_rank, total_score, problems_solved, penalty,
    })),
    p_publish: options.publishImmediately,
    p_audit_action: options.auditAction ??
      (options.publishImmediately ? 'LEADERBOARD_AUTO_PUBLISHED' : 'LEADERBOARD_GENERATED'),
  });
  if (error) return { error: `Failed to create snapshot: ${error.message}` };

  revalidatePath(`/admin/competitions/${competitionId}`);
  revalidatePath('/monitor');
  if (options.publishImmediately) {
    revalidateTag(LEADERBOARD_CACHE_TAG, { expire: 0 });
    notifyStandingsChanged(competitionId);
    revalidatePath('/leaderboard');
  }

  return { success: true, data };
}
