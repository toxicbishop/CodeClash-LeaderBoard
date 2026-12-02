import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowDown, ArrowRight, Code2, ExternalLink, Layers3, Trophy, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { HomeContestButton } from '@/components/HomeContestButton';

export const metadata: Metadata = {
  title: {
    absolute: 'CodeClash — Coding Competitions',
  },
  description:
    'Welcome to CodeClash. Explore the coding contest, compete across labs, and follow the standings.',
  openGraph: {
    title: 'CodeClash — Coding Competitions',
    description: 'One competition. Every lab. Welcome to CodeClash coding competitions.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
  },
};

export default function HomePage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex h-20 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-10">
          <span className="flex shrink-0 items-center gap-2 text-lg font-bold text-primary sm:gap-2.5 sm:text-xl" aria-label="CodeClash home">
            <Code2 className="size-6 sm:size-7" strokeWidth={2.5} aria-hidden="true" />
            CodeClash
          </span>
          <nav aria-label="Main navigation" className="flex items-center gap-3 sm:gap-7">
            <span className="hidden text-sm font-medium text-foreground sm:block" aria-current="page">
              Home
            </span>
            <HomeContestButton
              variant="ghost"
              className="hidden text-muted-foreground sm:inline-flex"
            >
              The contest <ArrowDown className="size-3.5" aria-hidden="true" />
            </HomeContestButton>
            <Link
              href="/login"
              className="whitespace-nowrap text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Admin sign in
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section aria-labelledby="home-title" className="relative overflow-hidden border-b border-border">
          <div className="mx-auto max-w-6xl px-6 pt-12 text-center sm:px-10 sm:pt-14">
            <div className="mb-5 inline-flex items-center gap-2 text-xs font-semibold uppercase text-muted-foreground">
              <span className="h-px w-6 bg-brand" /> The coding arena <span className="h-px w-6 bg-brand" />
            </div>
            <h1 id="home-title" className="text-5xl font-bold leading-tight text-primary sm:text-6xl lg:text-7xl">
              CodeClash
            </h1>
            <p className="mt-4 text-xl font-medium text-foreground sm:text-2xl">
              One competition. Every lab.
            </p>
            <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-muted-foreground sm:text-base">
              Bring your best code. Take on the challenge.
              <br className="hidden sm:block" /> Make every solution count.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" asChild className="h-11 px-6">
                <Link href="/leaderboard">
                  <Trophy aria-hidden="true" /> View live leaderboard <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
              <HomeContestButton variant="outline" size="lg" className="h-11 px-6">
                Contest details <ArrowDown aria-hidden="true" />
              </HomeContestButton>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Live standings · Every lab, one ranking
            </p>
            <div className="mx-auto mt-7 max-w-3xl">
              <Image
                src="/logo.png"
                alt="CodeClash: a blue knight and a purple knight face off with their laptops"
                width={1536}
                height={550}
                sizes="(max-width: 768px) 100vw, 768px"
                preload
                className="mx-auto block h-auto w-full object-contain"
              />
            </div>
          </div>
        </section>

        <section id="contest" aria-labelledby="contest-title" className="scroll-mt-8 bg-secondary/50">
          <div className="mx-auto max-w-6xl px-6 py-10 sm:px-10 sm:py-12">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="mb-2 font-mono text-xs font-medium uppercase text-muted-foreground">
                  Competition overview
                </p>
                <h2 id="contest-title" className="text-2xl font-semibold">
                  The CodeClash challenge
                </h2>
              </div>
              <span className="flex items-center gap-2 border-l-2 border-brand pl-3 text-xs font-medium text-muted-foreground">
                Contest schedule to be announced
              </span>
            </div>
            <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-8 border-t border-border pt-7 md:grid-cols-4">
              <div>
                <dt className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <Users className="size-4" aria-hidden="true" /> Format
                </dt>
                <dd className="mt-3 text-base font-semibold">Individual competition</dd>
              </div>
              <div className="md:border-l md:border-border md:pl-6">
                <dt className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <Layers3 className="size-4" aria-hidden="true" /> Arena
                </dt>
                <dd className="mt-3 text-base font-semibold">Across every lab</dd>
              </div>
              <div className="md:border-l md:border-border md:pl-6">
                <dt className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <Code2 className="size-4" aria-hidden="true" /> Platform
                </dt>
                <dd className="mt-3 font-mono text-base font-semibold">HackerRank</dd>
              </div>
              <div className="md:border-l md:border-border md:pl-6">
                <dt className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                  <Trophy className="size-4" aria-hidden="true" /> Standings
                </dt>
                <dd className="mt-3 text-base font-semibold">One unified ranking</dd>
              </div>
            </dl>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-6 text-xs text-muted-foreground sm:px-10">
          <span className="flex items-center gap-2">
            <Code2 className="size-4 text-primary" aria-hidden="true" />
            <span className="font-semibold text-foreground">CodeClash</span>
            <span className="ml-2">Built for the challenge.</span>
          </span>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link href="/terms" className="transition-colors hover:text-foreground">
              Terms
            </Link>
            <Link href="/privacy" className="transition-colors hover:text-foreground">
              Privacy
            </Link>
            <Link href="/fair-play" className="transition-colors hover:text-foreground">
              Fair play
            </Link>
            <Link href="/tiebreakers" className="transition-colors hover:text-foreground">
              Tiebreakers
            </Link>
            <Link href="/login" className="transition-colors hover:text-foreground">
              Admin sign in
            </Link>
            <Button asChild variant="link" className="h-auto p-0 text-xs text-muted-foreground">
              <a href="https://github.com/toxicbishop/CodeClash-LeaderBoard" target="_blank" rel="noreferrer">
                Project on GitHub <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            </Button>
          </div>
        </div>
      </footer>
    </div>
  );
}
