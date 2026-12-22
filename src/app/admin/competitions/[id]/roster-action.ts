'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { requireSuperAdmin } from '@/lib/auth/guards';
import { LEADERBOARD_CACHE_TAG } from '@/lib/leaderboard/cache';
import { notifyStandingsChanged } from '@/lib/leaderboard/notify';
import { parseRosterCsv } from '@/lib/leaderboard/roster';
import { isValidUuid } from '@/lib/validation/uuid';

interface ImportResult { error?: string; changed?: number }

export async function importRoster(
  competitionId: string, _previous: ImportResult, form: FormData,
): Promise<ImportResult> {
  const { supabase } = await requireSuperAdmin();
  if (!isValidUuid(competitionId)) return { error: 'Invalid competition ID.' };
  const file = form.get('roster');
  if (!(file instanceof File) || !file.size) return { error: 'Choose a roster CSV.' };
  if (file.size > 512 * 1024) return { error: 'Upload up to 512 KB at a time.' };

  let rows;
  try {
    rows = parseRosterCsv(await file.text());
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Could not read the CSV.' };
  }
  const { data, error } = await supabase.rpc('import_participant_roster', {
    p_competition: competitionId, p_rows: rows,
  });
  if (error) return { error: error.message };
  updateTag(LEADERBOARD_CACHE_TAG);
  if (data) notifyStandingsChanged(competitionId);
  revalidatePath('/leaderboard');
  revalidatePath('/monitor');
  revalidatePath(`/admin/competitions/${competitionId}`);
  return { changed: data };
}
