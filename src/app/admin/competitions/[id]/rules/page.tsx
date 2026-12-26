import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AdminNav } from '@/components/AdminNav';
import { requireSuperAdmin } from '@/lib/auth/guards';
import { RulesEditor } from './RulesEditor';
import { FatFooter } from '@/components/FatFooter';

export const instant = false;

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function TieBreakerRulesPage({ params }: PageProps) {
  const { profile, supabase } = await requireSuperAdmin();
  const { id: competitionId } = await params;

  const [{ data: competition }, { data: rules }] = await Promise.all([
    supabase
      .from('competitions')
      .select('competition_id, competition_name, slug')
      .eq('competition_id', competitionId)
      .single(),
    supabase
      .from('tie_breaker_rules')
      .select('*')
      .eq('competition_id', competitionId)
      .order('priority', { ascending: true }),
  ]);

  if (!competition) notFound();

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 dark:bg-zinc-950">
      <AdminNav currentPath="/admin/competitions" adminName={profile.name} />

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Link
          href={`/admin/competitions/${competitionId}`}
          className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          ← Back to {competition.competition_name}
        </Link>

        <div className="mt-6 mb-8">
          <h1 className="text-2xl sm:text-3xl font-black text-zinc-900 dark:text-zinc-50 mt-1">
            Tie-breaker rules
          </h1>
          <p className="mt-2 text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 max-w-2xl leading-relaxed">
            Rules run from top to bottom. When two participants tie, the next enabled rule decides their order.
          </p>
        </div>

        <RulesEditor competitionId={competitionId} initialRules={rules || []} />
      </main>

      <FatFooter currentCompetitionSlug={competition.slug} />
    </div>
  );
}
