import { NextRequest, NextResponse } from 'next/server';
import { getCachedLeaderboardData } from '@/lib/leaderboard/cache';

export async function GET(request: NextRequest) {
  const requestedSlug = request.nextUrl.searchParams.get('comp')?.trim() || undefined;
  const requestedVersionRaw = request.nextUrl.searchParams.get('version');
  const namesRevision = request.nextUrl.searchParams.get('namesRevision');
  const requestedVersion =
    requestedVersionRaw !== null && requestedVersionRaw !== ''
      ? Number(requestedVersionRaw)
      : null;

  const requestedRoundRaw = request.nextUrl.searchParams.get('round');
  const parsedRound = requestedRoundRaw ? Number.parseInt(requestedRoundRaw, 10) : NaN;
  const requestedRound =
    Number.isFinite(parsedRound) && parsedRound > 0 ? parsedRound : undefined;

  const clientCurrentRoundRaw = request.nextUrl.searchParams.get('currentRound');
  const parsedClientCurrentRound = clientCurrentRoundRaw
    ? Number.parseInt(clientCurrentRoundRaw, 10)
    : NaN;
  const clientCurrentRound =
    Number.isFinite(parsedClientCurrentRound) && parsedClientCurrentRound > 0
      ? parsedClientCurrentRound
      : null;

  const data =
    requestedRound !== undefined
      ? await getCachedLeaderboardData(requestedSlug, requestedRound)
      : await getCachedLeaderboardData(requestedSlug);

  const published = data.status === 'PUBLISHED' && data.snapshot !== null;
  const responseOptions = { headers: { 'Cache-Control': 'no-store' } };
  const sameRound =
    clientCurrentRound === null || clientCurrentRound === data.currentRound;

  if (
    published &&
    sameRound &&
    (namesRevision === null || namesRevision === data.namesRevision) &&
    requestedVersion !== null &&
    Number.isFinite(requestedVersion) &&
    requestedVersion === data.snapshot?.version
  ) {
    return NextResponse.json(
      { unchanged: true, version: data.snapshot.version },
      responseOptions,
    );
  }

  return NextResponse.json(
    {
      unchanged: false,
      status: data.status,
      namesRevision: data.namesRevision,
      snapshot: published ? data.snapshot : null,
      currentRound: data.currentRound,
      viewingRound: data.viewingRound,
      rounds: data.rounds,
      sets: data.sets,
      tieBreakers: data.tieBreakers,
      entries: published ? data.entries : [],
    },
    responseOptions,
  );
}
