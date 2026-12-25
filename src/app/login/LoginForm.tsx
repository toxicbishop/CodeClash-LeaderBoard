'use client';

import { useActionState, useState } from 'react';
import { login, type ActionState } from './actions';
import workspace from '@/components/workspace/Workspace.module.css';
import styles from './Entry.module.css';

const initialState: ActionState = { error: null };

export function LoginForm() {
  const [state, formAction, isPending] = useActionState(login, initialState);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const visibilityLabel = passwordVisible ? 'Hide password' : 'Show password';

  return (
    <form action={formAction} className={styles.form}>
      {state.error && (
        <div className={styles.error} role="alert">
          <p>{state.error}</p>
        </div>
      )}

      <div className={styles.formFields}>
        <div className={styles.formField}>
          <label
            htmlFor="email"
            className={workspace.label}
          >
            Username
          </label>
          <div>
            <input
              id="email"
              name="email"
              type="text"
              placeholder="Username"
              autoComplete="username"
              required
              className={workspace.field}
            />
          </div>
        </div>

        <div className={styles.formField}>
          <label
            htmlFor="password"
            className={workspace.label}
          >
            Password
          </label>
          <div className={styles.password}>
            <input
              id="password"
              name="password"
              type={passwordVisible ? 'text' : 'password'}
              placeholder="Password"
              autoComplete="current-password"
              required
              className={workspace.field}
            />
            <button
              type="button"
              aria-label={visibilityLabel}
              aria-controls="password"
              title={visibilityLabel}
              onClick={() => setPasswordVisible((visible) => !visible)}
              className={styles.passwordToggle}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="size-4">
                <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                <circle cx="12" cy="12" r="3" />
                {passwordVisible && <path d="m3 3 18 18" />}
              </svg>
            </button>
          </div>
        </div>
      </div>

      <div>
        <button
          type="submit"
          disabled={isPending}
          className={`${workspace.primary} ${styles.submit}`}
        >
          {isPending ? 'Signing in...' : 'Sign in'}
        </button>
      </div>
    </form>
  );
}
