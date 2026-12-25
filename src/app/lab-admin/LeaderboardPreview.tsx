'use client';

import { useActionState, useState } from 'react';
import { submitLeaderboard } from './submission-actions';
import type { ActionResponse } from '@/app/admin/actions';
import workspace from '@/components/workspace/Workspace.module.css';
import styles from '../upload/Lab.module.css';
import {
  leaderboardFields,
  readLeaderboard,
  suggestColumns,
  validateLeaderboard,
  type ColumnMapping,
} from './leaderboard-preview';

const inputClass = workspace.field;
const initialState: ActionResponse = { error: null, success: false };

type Props = { competitionId: string; labId: string };

export default function LeaderboardPreview({ competitionId, labId }: Props) {
  const [state, action, pending] = useActionState(submitLeaderboard, initialState);
  const [file, setFile] = useState<Awaited<ReturnType<typeof readLeaderboard>>>();
  const [selectedFileName, setSelectedFileName] = useState('');
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);

  async function inspect(selected: File | undefined) {
    setFile(undefined);
    setSelectedFileName('');
    setError('');
    if (!selected) return;
    setReading(true);
    try {
      const parsed = await readLeaderboard(selected);
      setMapping(suggestColumns(parsed.headers));
      setFile(parsed);
      setSelectedFileName(selected.name);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not read the file.');
    } finally {
      setReading(false);
    }
  }

  const mappedFields = leaderboardFields.filter((field) => mapping[field.key] !== undefined);
  const selectedColumns = mappedFields.map((field) => mapping[field.key]);
  const columnsAreUnique = new Set(selectedColumns).size === selectedColumns.length;
  const requiredColumnsMapped = leaderboardFields.every(
    (field) => !field.required || mapping[field.key] !== undefined
  );
  const report =
    file && columnsAreUnique && requiredColumnsMapped
      ? validateLeaderboard(file.rows, mapping)
      : undefined;

  return (
    <form
      action={action}
      className={`${workspace.panel} ${styles.form}`}
    >
      <input type="hidden" name="competition_id" value={competitionId} />
      <input type="hidden" name="lab_id" value={labId} />
      <input type="hidden" name="rows" value={file ? JSON.stringify(file.rows) : ''} />
      <input type="hidden" name="mapping" value={JSON.stringify(mapping)} />
      <h2 className={workspace.heading}>Preview leaderboard file</h2>
      <div className="space-y-2">
        <label htmlFor="leaderboard-file" className={workspace.label}>
          Results file
        </label>
        <p id="file-instructions" className={workspace.muted}>
          Choose a CSV or Excel workbook up to 5 MB. Put column headers in the first row. Excel
          previews use the first worksheet.
        </p>
        <input
          id="leaderboard-file"
          name="file"
          type="file"
          accept=".csv,.xlsx"
          aria-describedby="file-instructions"
          disabled={reading || pending}
          onChange={(event) => void inspect(event.currentTarget.files?.[0])}
          className={inputClass}
        />
      </div>
      <div aria-live="polite">
        {reading && <p className={workspace.muted}>Reading file...</p>}
        {(error || state.error) && (
          <p className={`${styles.notice} ${styles.bad}`}>{error || state.error}</p>
        )}
        {state.success && (
          <p className={`${styles.notice} ${styles.good}`}>
            Submission received and queued for admin approval.
          </p>
        )}
      </div>
      {file && (
        <>
          <input type="hidden" name="file_name" value={selectedFileName} />
          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="mb-2 font-medium">Match file columns</legend>
            {leaderboardFields.map((field) => (
              <label key={field.key} className={`${styles.fieldGroup} ${workspace.label}`}>
                {field.label}
                {field.required && ' (required)'}
                <select
                  className={inputClass}
                  value={mapping[field.key] ?? ''}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setMapping((previous) => ({
                      ...previous,
                      [field.key]: value === '' ? undefined : Number(value),
                    }));
                  }}
                >
                  <option value="">Choose a column</option>
                  {file.headers.map((header, index) => (
                    <option key={index} value={index}>
                      {header || 'Unnamed'} (column {index + 1})
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </fieldset>
          {!requiredColumnsMapped && (
            <p className={`${styles.notice} ${styles.pending}`}>
              Match all required fields to see the preview.
            </p>
          )}
          {!columnsAreUnique && (
            <p className={`${styles.notice} ${styles.pending}`}>
              Choose a different column for each field.
            </p>
          )}
          {report && (
            <>
              <p className={workspace.muted} aria-live="polite">
                {file.rows.length} records · {report.valid} valid · {report.invalid} invalid ·{' '}
                {report.duplicates} with duplicate IDs
              </p>
              <div className="overflow-x-auto">
                <table className={workspace.table}>
                  <caption className="pb-2 text-left font-medium">
                    First {Math.min(10, file.rows.length)} records
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col" className="p-2">
                        Row
                      </th>
                      {mappedFields.map((field) => (
                        <th scope="col" key={field.key} className="p-2">
                          {field.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {file.rows.slice(0, 10).map((row) => (
                      <tr
                        key={row.number}
                        className="border-t border-zinc-200 dark:border-zinc-800"
                      >
                        <td className="p-2">{row.number}</td>
                        {mappedFields.map((field) => (
                          <td key={field.key} className="p-2">
                            {row.cells[mapping[field.key]!] || '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {report.issues.length > 0 && (
                <details>
                  <summary className={workspace.link}>
                    Validation issues ({report.issues.length})
                  </summary>
                  <ul className="mt-2 max-h-56 list-disc overflow-y-auto pl-5 text-sm">
                    {report.issues.map((issue) => (
                      <li key={`${issue.row}-${issue.message}`}>
                        Row {issue.row}. {issue.message}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <button
                type="submit"
                disabled={pending || report.invalid > 0}
                className={workspace.primary}
              >
                {pending ? 'Submitting...' : 'Submit for admin approval'}
              </button>
            </>
          )}
        </>
      )}
    </form>
  );
}
