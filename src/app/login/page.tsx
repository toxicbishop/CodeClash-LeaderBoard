import Link from 'next/link';
import Image from 'next/image';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { LoginForm } from './LoginForm';
import { FatFooter } from '@/components/FatFooter';
import { ThemeSelect } from '@/components/ThemeSelect';

export const metadata = {
  title: 'Sign In | Code Clash Leaderboard',
  description: 'Sign in to access the Competition or Lab Administrator portal',
};

export const instant = false;

export default async function LoginPage() {
  await connection();
  const cookieStore = await cookies();
  const hasAuthToken = cookieStore.getAll().some((c) => c.name.includes('-auth-token'));

  // Only check session if an auth cookie actually exists
  if (hasAuthToken) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { data: profile } = await supabase
        .from('users')
        .select('role')
        .eq('user_id', user.id)
        .maybeSingle();

      if (profile?.role === 'SUPER_ADMIN' || profile?.role === 'COMPETITION_ADMIN') {
        redirect('/admin');
      } else if (profile?.role === 'MASTER_LAB_ADMIN' || profile?.role === 'LAB_ADMIN') {
        redirect('/upload');
      } else if (profile?.role === 'HOD' || profile?.role === 'PRINCIPAL') {
        redirect('/leaderboard');
      }
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-50">
      <main className="atlas-login-layout flex-1">
        <section className="atlas-login-story" aria-labelledby="login-story-title">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link href="/" className="flex w-fit items-center gap-3 text-white">
              <Image src="/logo.png" alt="" width={1536} height={550} sizes="134px" preload className="h-12 w-[134px] object-contain object-left" />
              <span className="text-sm font-bold tracking-tight">Code Clash <span className="font-normal text-[#b8d2e8]">/ 2026</span></span>
            </Link>
            <ThemeSelect />
          </div>

          <div className="max-w-2xl py-12 sm:py-16">
            <h1 id="login-story-title" className="font-bold">One contest.<br />Every lab.<br /><span className="text-[#b8d2e8]">One clear ranking.</span></h1>
            <p className="mt-6 max-w-lg text-sm leading-7 text-[#d4e0e9] sm:text-base">
              A shared workspace for competition administrators and lab teams to prepare, verify, and publish Code Clash results.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-[#304a62] pt-5 text-xs text-[#b8d2e8]">
            <span className="inline-flex items-center gap-2"><svg aria-hidden="true" viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 3h14v14H3zM7 7h6M7 10h6M7 13h3" /></svg>Competition setup</span>
            <span className="inline-flex items-center gap-2"><svg aria-hidden="true" viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M10 2 3 5v4c0 4.4 2.9 7.5 7 9 4.1-1.5 7-4.6 7-9V5l-7-3Z" /><path d="m7 10 2 2 4-4" /></svg>Result review</span>
            <Link href="/leaderboard" className="text-white underline decoration-[#49647d] underline-offset-4 hover:decoration-white">View public standings</Link>
          </div>
        </section>

        <section className="atlas-login-panel" aria-labelledby="login-title">
          <div className="w-full max-w-md">
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">Administrator access</p>
            <h2 id="login-title" className="mt-2 text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">Sign in</h2>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              Use your competition or lab administrator account.
            </p>
            <div className="mt-8 rounded-xl border border-zinc-200 bg-white p-6 sm:p-8 dark:border-zinc-800 dark:bg-zinc-900">
              <LoginForm />
            </div>
            <p className="mt-5 text-center text-xs text-zinc-500 dark:text-zinc-400">
              Need the public results? <Link href="/leaderboard" className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400">Open the leaderboard</Link>
            </p>
          </div>
        </section>
      </main>

      <FatFooter />
    </div>
  );
}
