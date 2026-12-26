'use client';

import Link from 'next/link';
import { useActionState, useRef } from 'react';
import { provisionUser } from '@/app/admin/actions';
import { MIN_PASSWORD_LENGTH } from '@/lib/security/password';

const field = 'mt-1 block w-full border px-3 py-2';

export function NewStaffForm() {
  const [state, submit, pending] = useActionState(provisionUser, { error: null });
  const password = useRef<HTMLInputElement>(null);

  return (
    <form
      action={submit}
      className="mt-6 space-y-4"
      onReset={(event) => {
        // React resets the form when an action returns a validation error.
        // Keep the chosen role and identity, and clear only the password.
        event.preventDefault();
        if (password.current) password.current.value = '';
      }}
    >
      <div>
        <label htmlFor="name">Full name</label>
        <input id="name" name="name" required autoComplete="off" className={field} />
      </div>
      <div>
        <label htmlFor="email">Email address</label>
        <input id="email" name="email" type="email" required autoComplete="off" className={field} />
      </div>
      <div>
        <label htmlFor="role">Role</label>
        <select id="role" name="role" required className={field}>
          <option value="MASTER_LAB_ADMIN">Master Lab Admin</option>
          <option value="HOD">HOD (read-only)</option>
          <option value="PRINCIPAL">Principal (read-only)</option>
        </select>
      </div>
      <div>
        <label htmlFor="password">Initial password</label>
        <input ref={password} id="password" name="password" type="password" required className={field}
          minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" aria-describedby="password-help" />
        <p id="password-help" className="mt-2 text-sm text-muted-foreground">
          Use at least {MIN_PASSWORD_LENGTH} characters with uppercase and lowercase letters, a number and a special character.
        </p>
      </div>
      {state.error && <p role="alert" className="text-sm text-[var(--fall)]">{state.error}</p>}
      <div className="flex items-center justify-end gap-4 border-t pt-4">
        <Link href="/admin/users" className="py-2 text-sm font-medium hover:underline">Cancel</Link>
        <button type="submit" disabled={pending} className="atlas-primary px-4 py-2 text-sm">
          {pending ? 'Creating…' : 'Create account'}
        </button>
      </div>
    </form>
  );
}
