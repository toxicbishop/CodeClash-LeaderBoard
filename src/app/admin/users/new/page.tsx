import Link from 'next/link';
import { AdminNav } from '@/components/AdminNav';
import { requireSuperAdmin } from '@/lib/auth/guards';
import { NewStaffForm } from './NewStaffForm';
import { FatFooter } from '@/components/FatFooter';

export const instant = false;

export default async function NewUserPage() {
  const { profile } = await requireSuperAdmin();

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 dark:bg-zinc-950">
      <AdminNav currentPath="/admin/users" adminName={profile.name} />

      <main className="flex-1 w-full max-w-xl mx-auto px-4 py-8">
        <Link
          href="/admin/users"
          className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 flex items-center space-x-1"
        >
          <span>← Back to staff</span>
        </Link>

        <div className="mt-6 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 sm:p-8 shadow-sm">
          <h1 className="text-xl font-bold text-zinc-900 dark:text-zinc-50">Add staff account</h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Lab admins sync results. HOD and Principal accounts can view and export published standings.
          </p>

          <NewStaffForm />
        </div>
      </main>

      <FatFooter />
    </div>
  );
}
