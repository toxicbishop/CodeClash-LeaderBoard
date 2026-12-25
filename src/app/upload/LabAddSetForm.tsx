'use client';

import workspace from '@/components/workspace/Workspace.module.css';
import styles from './Lab.module.css';

import { useActionState, useState } from 'react';
import { upsertLabContestSetAction, type LabSetFormState } from '@/app/upload/actions';

interface ExistingSetMinimal {
  set_code: string;
  round_number?: number;
}

const initialState: LabSetFormState = { error: null };

function suggestNextSetCode(existingSets: ExistingSetMinimal[], roundNumber: number): string {
  const taken = new Set(
    existingSets
      .filter((s) => (s.round_number ?? 1) === roundNumber)
      .map((s) => s.set_code.trim().toLowerCase()),
  );
  for (let i = 0; i < 26; i++) {
    const letter = String.fromCharCode(65 + i);
    const candidate = `set${letter}`;
    if (!taken.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return '';
}

export function LabAddSetForm({
  competitionId,
  defaultInchargeName,
  existingSets,
}: {
  competitionId: string;
  defaultInchargeName: string;
  existingSets: ExistingSetMinimal[];
}) {
  const [isOpen, setIsOpen] = useState(existingSets.length === 0);
  const [state, formAction, isPending] = useActionState(upsertLabContestSetAction, initialState);

  const [roundNumber, setRoundNumber] = useState(1);
  const suggestedCode = suggestNextSetCode(existingSets, roundNumber);
  const suggestedLetter = suggestedCode.replace(/^set/i, '');

  const [inchargeName, setInchargeName] = useState(defaultInchargeName);
  const [setName, setSetName] = useState(suggestedLetter ? `Set ${suggestedLetter}` : '');
  const [setCode, setSetCode] = useState(suggestedCode);
  const [slug, setSlug] = useState('');
  const [cookie, setCookie] = useState('');

  if (!isOpen) {
    return (
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className={workspace.primary}
        >
          + Add Lab / Contest Set
        </button>
      </div>
    );
  }

  return (
    <div className={workspace.panel}>
      <div className={styles.cardHeader + " " + workspace.rule + " mb-4 pb-4"}>
        <div>
          <h2 className={workspace.heading}>
            Add Lab / Contest Set
          </h2>
          <p className={workspace.muted + " mt-1"}>
            Enter your name, HackerRank contest slug, and session cookie to request one-time Super Admin approval.
          </p>
        </div>
        {existingSets.length > 0 && (
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className={workspace.muted + " mt-1"}
          >
            Close
          </button>
        )}
      </div>

      <form action={formAction} className="mt-4 space-y-4">
        <input type="hidden" name="competition_id" value={competitionId} />

        {state?.error && (
          <div
            role="alert"
            className={styles.notice + " " + styles.bad}
          >
            {state.error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div>
            <label htmlFor="lab-round" className={workspace.label}>
              Round
            </label>
            <input
              id="lab-round"
              name="round_number"
              type="number"
              min={1}
              max={10}
              required
              value={roundNumber}
              onChange={(e) => setRoundNumber(Math.max(1, Math.min(10, Number.parseInt(e.target.value, 10) || 1)))}
              className={workspace.field + " mt-1"}
            />
          </div>

          <div>
            <label htmlFor="lab-incharge" className={workspace.label}>
              Lab In-Charge Name
            </label>
            <input
              id="lab-incharge"
              name="lab_incharge_name"
              type="text"
              required
              maxLength={100}
              value={inchargeName}
              onChange={(e) => setInchargeName(e.target.value)}
              placeholder="Your full name"
              className={workspace.field + " mt-1"}
            />
          </div>

          <div>
            <label htmlFor="lab-set-name" className={workspace.label}>
              Set / Lab Name
            </label>
            <input
              id="lab-set-name"
              name="set_name"
              type="text"
              required
              value={setName}
              onChange={(e) => setSetName(e.target.value)}
              placeholder="Set A"
              className={workspace.field + " mt-1"}
            />
          </div>

          <div>
            <label htmlFor="lab-set-code" className={workspace.label}>
              Set Code
            </label>
            <input
              id="lab-set-code"
              name="set_code"
              type="text"
              required
              maxLength={20}
              value={setCode}
              onChange={(e) => setSetCode(e.target.value)}
              placeholder="setA"
              className={workspace.field + " mt-1"}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="lab-contest-slug" className={workspace.label}>
              HackerRank Contest Slug or URL
            </label>
            <input
              id="lab-contest-slug"
              name="hackerrank_slug"
              type="text"
              required
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="Enter Slug or URL"
              className={workspace.field + " mt-1"}
            />
          </div>

          <div>
            <label htmlFor="lab-session" className={workspace.label}>
              HackerRank Session Cookie (Optional)
            </label>
            <input
              id="lab-session"
              name="hr_session_cookie"
              type="password"
              value={cookie}
              onChange={(e) => setCookie(e.target.value)}
              placeholder="Paste _hrank_session value for private contests"
              className={workspace.field + " mt-1"}
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isPending}
            className={workspace.primary}
          >
            {isPending ? 'Saving...' : 'Continue to Sync →'}
          </button>
        </div>
      </form>
    </div>
  );
}
