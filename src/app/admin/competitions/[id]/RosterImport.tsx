'use client';

import { useActionState } from 'react';
import { importRoster } from './roster-action';

export function RosterImport({ competitionId }: { competitionId: string }) {
  const [result, submit, pending] = useActionState(importRoster.bind(null, competitionId), {});
  return (
    <form action={submit} className="mt-8 space-y-4 rounded-xl border border-border bg-card p-6">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-foreground">Participant roster</h2>
        <p id="roster-help" className="text-sm text-muted-foreground">
          Upload a CSV with <code>handle</code> and <code>full_name</code> columns (up to 512 KB).
          Names appear on published standings and exports for every round. Upload again to add or correct names.
        </p>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <input
          type="file"
          name="roster"
          accept=".csv,text/csv"
          required
          aria-label="Participant roster CSV"
          onChange={({ currentTarget }) =>
            currentTarget.setCustomValidity(
              (currentTarget.files?.[0]?.size ?? 0) > 512 * 1024
                ? 'Upload up to 512 KB at a time.'
                : '',
            )
          }
          aria-describedby="roster-help"
          className="block w-full max-w-md cursor-pointer rounded-lg border border-input bg-background px-3 py-1.5 text-xs text-muted-foreground file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-foreground hover:file:bg-accent"
        />
        <button
          type="submit"
          disabled={pending}
          className="shrink-0 cursor-pointer rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending ? 'Importing…' : 'Import roster'}
        </button>
      </div>
      {result.error && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
      {result.changed !== undefined && <p role="status" className="text-sm text-foreground">
        {result.changed === 0 ? 'These names are already on the roster.' : `Updated ${result.changed} roster ${result.changed === 1 ? 'entry' : 'entries'}.`}
      </p>}
    </form>
  );
}
