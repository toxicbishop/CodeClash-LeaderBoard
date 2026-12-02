'use client';

import { useActionState } from 'react';
import { importRoster } from './roster-action';

export function RosterImport({ competitionId }: { competitionId: string }) {
  const [result, submit, pending] = useActionState(importRoster.bind(null, competitionId), {});
  return (
    <form action={submit} className="mt-8 space-y-3 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="text-base font-semibold">Participant roster</h2>
      <p id="roster-help" className="text-sm text-zinc-600 dark:text-zinc-400">
        Upload a CSV with <code>handle</code> and <code>full_name</code> columns (up to 512 KB).
        Names appear on published standings and exports for every round. Upload again to add or correct names.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <input type="file" name="roster" accept=".csv,text/csv" required aria-label="Participant roster CSV"
          onChange={({ currentTarget }) => currentTarget.setCustomValidity(
            (currentTarget.files?.[0]?.size ?? 0) > 512 * 1024 ? 'Upload up to 512 KB at a time.' : '',
          )}
          aria-describedby="roster-help" className="max-w-full text-sm" />
        <button disabled={pending} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {pending ? 'Importing…' : 'Import roster'}
        </button>
      </div>
      {result.error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{result.error}</p>}
      {result.changed !== undefined && <p role="status" className="text-sm">
        {result.changed === 0 ? 'These names are already on the roster.' : `Updated ${result.changed} roster ${result.changed === 1 ? 'entry' : 'entries'}.`}
      </p>}
    </form>
  );
}
