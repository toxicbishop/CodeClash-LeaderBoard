'use client';

import { useId, useRef, useState, useTransition } from 'react';
import { removeLeaderboardParticipant } from '@/app/admin/actions';

export function RemoveParticipantForm({ competitionId }: { competitionId: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [decision, setDecision] = useState<{ handle: string; reason: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const fieldClass = 'mt-1 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950';

  function confirmRemoval() {
    if (!decision || pending) return;
    const { handle, reason } = decision;
    dialogRef.current?.close();
    startTransition(async () => {
      try {
        const result = await removeLeaderboardParticipant(competitionId, handle, reason);
        if (result.error) {
          setError(result.error);
          return;
        }
        setMessage(`${handle} is excluded from this competition’s leaderboard.`);
        formRef.current?.reset();
      } catch {
        setError('Could not confirm the removal. Check your connection and try again.');
      }
    });
  }

  return (
    <details className="rounded-lg border border-zinc-200 bg-white px-4 py-3 text-xs dark:border-zinc-800 dark:bg-zinc-900">
      <summary className="cursor-pointer font-medium text-zinc-700 dark:text-zinc-200">
        Remove a participant
      </summary>
      <form ref={formRef} className="mt-4 max-w-lg space-y-3" onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        const handle = String(fields.get('handle') ?? '').trim();
        const reason = String(fields.get('reason') ?? '').trim();
        setError('');
        setMessage('');
        if (!handle || !reason) {
          setError('Enter the HackerRank handle and a reason for removal.');
          return;
        }
        setDecision({ handle, reason });
        dialogRef.current?.showModal();
      }}>
        <p className="text-zinc-600 dark:text-zinc-400">
          Removal applies to every round of this competition, including future syncs.
          Published standings and qualifying places update automatically.
        </p>
        <fieldset disabled={pending} className="space-y-3">
          <label className="block font-medium">
            HackerRank handle
            <input name="handle" required maxLength={255} autoCapitalize="none" spellCheck={false}
              autoComplete="off" className={fieldClass} />
          </label>
          <label className="block font-medium">
            Private reason for removal
            <textarea name="reason" required maxLength={500} rows={2} className={fieldClass} />
          </label>
          <button type="submit" className="atlas-danger-outline rounded-lg border border-red-300 px-3 py-2 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950">
            {pending ? 'Removing…' : 'Remove participant'}
          </button>
        </fieldset>
        {error && <p role="alert" className="text-red-700 dark:text-red-400">{error}</p>}
        {message && <p role="status" className="text-emerald-700 dark:text-emerald-400">{message}</p>}
      </form>
      <dialog ref={dialogRef} aria-labelledby={titleId} aria-describedby={`${titleId}-scope`}
        onClose={() => setDecision(null)}
        className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-xl border border-zinc-200 bg-white p-5 text-zinc-900 backdrop:bg-black/45 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50">
        <h3 id={titleId} className="break-words text-base font-semibold">Remove {decision?.handle}?</h3>
        <p id={`${titleId}-scope`} className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">
          This excludes the participant from every round of this competition and publishes the corrected standings.
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => dialogRef.current?.close()} className="rounded-lg border px-3 py-2 font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800">Cancel</button>
          <button type="button" onClick={confirmRemoval} disabled={pending}
            className="atlas-danger-confirm rounded-lg bg-red-700 px-3 py-2 font-semibold text-white hover:bg-red-800 disabled:opacity-50">
            Confirm removal
          </button>
        </div>
      </dialog>
    </details>
  );
}
