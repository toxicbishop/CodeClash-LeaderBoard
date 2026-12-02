/**
 * src/lib/hackerrank/client.ts
 *
 * Fetches leaderboard data directly from HackerRank's REST API.
 * Handles pagination (100 entries per page) and optional session cookies
 * for private/invite-only contests.
 *
 * This runs exclusively on the server (called from Server Actions only).
 * Session cookies never reach the browser.
 */

export interface HackerRankEntry {
  rank: number;
  hacker: string;              // username / handle
  score: number;
  time_taken: number;          // penalty in seconds
  solved_challenges: number;
  submissions_total?: number;
  country?: string;
}

export interface HackerRankFetchResult {
  entries: HackerRankEntry[];
  total: number;
  slug: string;
}

export class HackerRankError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly slug?: string,
    public readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'HackerRankError';
  }
}

/**
 * Strict regex for validating HackerRank contest slugs.
 * HackerRank contest slugs only contain alphanumeric characters, hyphens, and underscores.
 * Any other characters (e.g. '/', '.', '?', '#', '@') are disallowed to prevent SSRF and path traversal.
 */
export const HACKERRANK_SLUG_REGEX = /^[a-zA-Z0-9_-]+$/;
export const HACKERRANK_REQUEST_TIMEOUT_MS = 10000; // 10-second timeout per page fetch
export const MAX_HACKERRANK_PAGES = 50;             // Max 50 pages (5,000 participants)

/**
 * Validates whether a slug is safe and valid for HackerRank API requests.
 */
export function isValidContestSlug(slug: unknown): slug is string {
  return typeof slug === 'string' && HACKERRANK_SLUG_REGEX.test(slug.trim());
}

const RESERVED_HACKERRANK_PATHS = new Set([
  'contests',
  'domains',
  'challenges',
  'dashboard',
  'auth',
  'login',
  'signup',
  'leaderboard',
  'profile',
  'settings',
  'apply',
  'work',
  'products',
  'pricing',
  'interview',
  'skills-verification',
  'community',
  'notifications',
  'about-us',
  'careers',
  'terms-of-service',
  'privacy',
  'blog',
]);

/**
 * Extracts a safe HackerRank contest slug from a raw slug
 * (e.g. "codeclash-2026-setA"), a short contest URL
 * (e.g. "https://www.hackerrank.com/ccdemoseta"), or a full contest URL
 * (e.g. "https://www.hackerrank.com/contests/codeclash-2026-setA/leaderboard").
 * Returns null for invalid slugs or non-HackerRank URLs.
 */
export function extractContestSlug(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (isValidContestSlug(trimmed)) {
    return trimmed;
  }

  // Only attempt URL extraction when the input looks like a HackerRank URL
  if (/^(?:https?:\/\/)?(?:www\.)?hackerrank\.com(?:\/|$)/i.test(trimmed)) {
    try {
      const normalizedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      const parsed = new URL(normalizedUrl);
      if (parsed.hostname !== 'www.hackerrank.com' && parsed.hostname !== 'hackerrank.com') {
        return null;
      }

      // Standard contest URL: /contests/<slug>[/...]
      const contestMatch = parsed.pathname.match(/^\/contests\/([a-zA-Z0-9_-]+)(?:\/.*)?$/);
      if (contestMatch && isValidContestSlug(contestMatch[1])) {
        return contestMatch[1];
      }

      // Short contest share URL: /<slug>[/]
      const shortMatch = parsed.pathname.match(/^\/([a-zA-Z0-9_-]+)\/?$/);
      if (
        shortMatch &&
        !RESERVED_HACKERRANK_PATHS.has(shortMatch[1].toLowerCase()) &&
        isValidContestSlug(shortMatch[1])
      ) {
        return shortMatch[1];
      }
    } catch {
      return null;
    }
  }

  return null;
}

const PAGE_SIZE = 100;
const RETRY_DELAYS_MS = [1500, 5000, 15000];
const TRANSIENT_STATUSES = new Set([429, 500, 502, 503, 504]);

function retryAfterMs(response: Response): number {
  const value = response.headers.get('Retry-After')?.trim();
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : 0;
}

async function fetchPage(slug: string, headers: Record<string, string>, offset: number) {
  const url = new URL(`/rest/contests/${encodeURIComponent(slug)}/leaderboard`, 'https://www.hackerrank.com');
  if (url.origin !== 'https://www.hackerrank.com') {
    throw new HackerRankError('Invalid URL destination', 400, slug);
  }
  url.searchParams.set('offset', String(offset));
  url.searchParams.set('limit', String(PAGE_SIZE));

  for (let attempt = 0; ; attempt++) {
    url.searchParams.set('_', String(Date.now()));
    let response: Response;
    try {
      response = await fetch(url.toString(), {
        headers,
        signal: AbortSignal.timeout(HACKERRANK_REQUEST_TIMEOUT_MS),
        cache: 'no-store',
      });
    } catch (err: unknown) {
      if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
        throw new HackerRankError(`Request to HackerRank timed out after ${HACKERRANK_REQUEST_TIMEOUT_MS}ms for "${slug}"`, 408, slug);
      }
      throw new HackerRankError(`Network error fetching HackerRank leaderboard for "${slug}": ${String(err)}`, undefined, slug);
    }

    if (response.ok) {
      const page = await response.json();
      const rawTotal = page?.total;
      const total = typeof rawTotal === 'number' || (typeof rawTotal === 'string' && rawTotal.trim())
        ? Number(rawTotal)
        : NaN;
      if (!Array.isArray(page?.models) || !Number.isSafeInteger(total) || total < 0) {
        throw new HackerRankError(`Invalid HackerRank leaderboard page for "${slug}"`, undefined, slug);
      }
      return { models: page.models as HackerRankEntry[], total };
    }

    await response.body?.cancel();
    if (response.status === 404) {
      throw new HackerRankError(`Contest not found on HackerRank. Check the slug: "${slug}"`, 404, slug);
    }
    if (response.status === 401 || response.status === 403) {
      throw new HackerRankError(`Access denied for contest "${slug}". This contest may be private — provide a session cookie.`, response.status, slug);
    }

    const transient = TRANSIENT_STATUSES.has(response.status);
    const wait = transient ? retryAfterMs(response) : 0;
    const backoff = RETRY_DELAYS_MS[attempt];
    if (!transient || backoff === undefined || wait > RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1]) {
      throw new HackerRankError(`HackerRank returned HTTP ${response.status} for contest "${slug}"`, response.status, slug, wait || undefined);
    }
    await new Promise((resolve) => setTimeout(resolve, Math.max(wait, backoff)));
  }
}

/**
 * Fetch the full leaderboard for a HackerRank contest.
 *
 * @param slug           Contest slug, e.g. "codeclash-2026-setA"
 * @param sessionCookie  Optional _hrank_session value (or full Cookie header string) for private contests
 */
export async function fetchContestLeaderboard(
  slug: string,
  sessionCookie?: string,
): Promise<HackerRankFetchResult> {
  const trimmedSlug = (slug ?? '').trim();
  if (!isValidContestSlug(trimmedSlug)) {
    throw new HackerRankError(
      `Invalid HackerRank contest slug: "${slug}". Slugs may only contain alphanumeric characters, hyphens, and underscores.`,
      400,
      slug,
    );
  }

  const headers: Record<string, string> = {
    'Accept': 'application/json',
    'User-Agent': 'CodeClash-Leaderboard/2.0',
    'Cache-Control': 'no-cache, no-store',
    'Pragma': 'no-cache',
  };
  if (sessionCookie) {
    const cleanCookie = sessionCookie.replace(/[\r\n]+/g, '').trim();
    if (cleanCookie) {
      headers['Cookie'] = cleanCookie.includes('=')
        ? cleanCookie
        : `_hrank_session=${cleanCookie}`;
    }
  }

  // A moving page boundary can both repeat a handle and skip another one.
  // Start over once if the unique roster doesn't match the advertised total.
  for (let scan = 0; scan < 2; scan++) {
    const byHandle = new Map<string, HackerRankEntry>();
    const missingHandles: HackerRankEntry[] = [];
    let expectedTotal: number | undefined;

    for (let offset = 0; offset < MAX_HACKERRANK_PAGES * PAGE_SIZE; offset += PAGE_SIZE) {
      const { models, total } = await fetchPage(trimmedSlug, headers, offset);
      if (total > MAX_HACKERRANK_PAGES * PAGE_SIZE) {
        throw new HackerRankError(`Contest "${trimmedSlug}" exceeds the ${MAX_HACKERRANK_PAGES * PAGE_SIZE}-participant sync limit.`, undefined, trimmedSlug);
      }
      if (expectedTotal !== undefined && total !== expectedTotal) break;
      expectedTotal = total;

      for (const model of models) {
        const entry = {
          ...model,
          rank: Number(model.rank ?? 0),
          score: Number(model.score ?? 0),
          time_taken: Number(model.time_taken ?? 0),
          solved_challenges: Number(model.solved_challenges ?? 0),
        };
        const handle = typeof model.hacker === 'string' ? model.hacker.trim().toLowerCase() : '';
        if (handle) byHandle.set(handle, entry); // The latest observation includes score corrections.
        else missingHandles.push(entry); // Preserve malformed rows for upload validation.
      }

      if (offset + PAGE_SIZE >= total) {
        const entries = [...byHandle.values(), ...missingHandles];
        if (entries.length === total) return { entries, total, slug: trimmedSlug };
        break;
      }
      if (models.length < PAGE_SIZE) break;
    }
  }

  throw new HackerRankError(`Could not fetch a complete leaderboard for "${trimmedSlug}". Retry the sync.`, undefined, trimmedSlug);
}
