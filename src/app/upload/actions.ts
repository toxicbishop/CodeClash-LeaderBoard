'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireMasterLabAdmin } from '@/lib/auth/guards';
import { createAdminClient } from '@/lib/supabase/server';
import { extractContestSlug } from '@/lib/hackerrank/client';
import { isContestSyncOpen, runContestSync, type SyncResponse } from '@/lib/hackerrank/sync';
import { isValidUuid } from '@/lib/validation/uuid';
import { encryptSecret } from '@/lib/security/encryption';
import { checkRateLimit } from '@/lib/security/rate-limit';
import type { AutoSyncStatus } from '@/types/database';

export type { SyncResponse } from '@/lib/hackerrank/sync';

export type LabSetFormState = {
  error?: string | null;
};

export async function upsertLabContestSetAction(
  _prevState: LabSetFormState,
  formData: FormData,
): Promise<LabSetFormState> {
  const { user } = await requireMasterLabAdmin();

  const competitionId = (formData.get('competition_id') as string) ?? '';
  const setName = (formData.get('set_name') as string) ?? '';
  const setCode = (formData.get('set_code') as string) ?? '';
  const labInchargeName = (formData.get('lab_incharge_name') as string) ?? '';
  const hackerrankSlug = (formData.get('hackerrank_slug') as string) ?? '';
  const roundRaw = formData.get('round_number') as string | null;
  const rawCookie = ((formData.get('hr_session_cookie') as string | null) ?? '')
    .replace(/[\r\n]+/g, '')
    .trim();

  const roundNumber = roundRaw ? Number.parseInt(roundRaw, 10) : 1;
  if (!Number.isFinite(roundNumber) || roundNumber < 1 || roundNumber > 10) {
    return { error: 'Round number must be between 1 and 10.' };
  }

  if (!isValidUuid(competitionId)) {
    return { error: 'Invalid competition ID.' };
  }
  if (!labInchargeName.trim()) {
    return { error: 'Lab In-Charge Name is required.' };
  }
  if (labInchargeName.trim().length > 100) {
    return { error: 'Lab In-Charge Name must be 100 characters or fewer.' };
  }
  if (!setName.trim() || !setCode.trim() || !hackerrankSlug.trim()) {
    return { error: 'Set name, set code, and HackerRank slug are all required.' };
  }

  const normalizedSetCode = setCode.trim().toLowerCase();
  if (normalizedSetCode.length > 20) {
    return { error: 'Set code must be 20 characters or fewer.' };
  }

  const extractedSlug = extractContestSlug(hackerrankSlug);
  if (!extractedSlug) {
    return {
      error:
        'Invalid HackerRank slug. Enter the contest slug (e.g. ccdemoseta) or a valid hackerrank.com/<slug> or hackerrank.com/contests/<slug> URL.',
    };
  }

  const adminClient = createAdminClient();
  const { data: inserted, error } = await adminClient
    .from('contest_sets')
    .insert({
      competition_id: competitionId,
      round_number: roundNumber,
      set_name: setName.trim(),
      set_code: normalizedSetCode,
      hackerrank_slug: extractedSlug,
      lab_incharge_name: labInchargeName.trim(),
      assigned_lab_admin_id: user.id,
      auto_sync_status: 'PENDING',
      ...(rawCookie ? { hr_session_cookie: encryptSecret(rawCookie) } : {}),
    })
    .select('set_id')
    .single();

  if (error || !inserted) {
    if (
      error?.code === '23505' ||
      error?.message.includes('contest_sets_competition_id_set_code_key') ||
      error?.message.includes('contest_sets_competition_id_round_number_set_code_key')
    ) {
      return {
        error: `A set with code "${normalizedSetCode}" already exists for Round ${roundNumber} in this competition. Open it below or choose another Set Code.`,
      };
    }
    return { error: error?.message || 'Failed to add contest set.' };
  }

  await adminClient.from('audit_logs').insert({
    user_id: user.id,
    action: 'LAB_CONTEST_SET_ADDED',
    entity_type: 'contest_set',
    entity_id: inserted.set_id,
    details: {
      competition_id: competitionId,
      set_name: setName.trim(),
      set_code: normalizedSetCode,
      hackerrank_slug: extractedSlug,
      lab_incharge_name: labInchargeName.trim(),
    },
  });

  revalidatePath('/upload');
  revalidatePath(`/admin/competitions/${competitionId}`);
  redirect(`/upload/${inserted.set_id}`);
}

export async function getContestSetSyncStatus(setId: string): Promise<{
  syncEnded?: boolean;
  autoSyncStatus?: AutoSyncStatus;
  rejectionReason?: string | null;
  error?: string;
}> {
  await requireMasterLabAdmin();

  if (!isValidUuid(setId)) {
    return { error: 'Invalid contest set ID.' };
  }

  const adminClient = createAdminClient();
  const { data, error } = await adminClient
    .from('contest_sets')
    .select('competition_id, auto_sync_status, auto_sync_rejection_reason')
    .eq('set_id', setId)
    .maybeSingle();

  if (error || !data) {
    return { error: 'Contest set not found.' };
  }

  if (!await isContestSyncOpen(data.competition_id)) return { syncEnded: true };
  return {
    autoSyncStatus: (data.auto_sync_status as AutoSyncStatus | undefined) ?? 'PENDING',
    rejectionReason: data.auto_sync_rejection_reason ?? null,
  };
}

export async function syncContestSetFromHackerRank(
  setId: string,
  overrideSlug?: string,
  sessionCookie?: string,
  labInchargeName?: string,
  options?: { isRequest?: boolean },
): Promise<SyncResponse> {
  const { user, supabase } = await requireMasterLabAdmin();

  if (!isValidUuid(setId)) {
    return { error: 'Invalid contest set ID.' };
  }

  // Rate limit manual requests and browser polling per user and contest set.
  const rateLimit = checkRateLimit('hr_sync', `${user.id}:${setId}`, 24, 60000);
  if (!rateLimit.success) {
    const waitSec = Math.max(1, Math.ceil(rateLimit.resetMs / 1000));
    return {
      error: `Rate limit exceeded for contest synchronization. Please wait ${waitSec}s before syncing again.`,
    };
  }

  return runContestSync(setId, supabase, {
    userId: user.id, overrideSlug, sessionCookie, labInchargeName, isRequest: options?.isRequest,
  });
}
