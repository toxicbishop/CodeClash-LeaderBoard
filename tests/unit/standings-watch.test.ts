import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { watchStandings } from '@/lib/leaderboard/watch';

const client = vi.hoisted(() => ({ channel: vi.fn(), removeChannel: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => client }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.useRealTimers();
});

it('coalesces notifications, checks for missed updates and falls back on disconnect', async () => {
  const channel = { on: vi.fn().mockReturnThis(), subscribe: vi.fn() };
  client.channel.mockReturnValue(channel);
  const refresh = vi.fn(async () => {});
  const stop = watchStandings('contest', refresh);
  expect(client.channel).toHaveBeenCalledWith('standings:contest');
  const changed = channel.on.mock.calls[0][2];
  const status = channel.subscribe.mock.calls[0][0];
  status('SUBSCRIBED');
  await vi.advanceTimersByTimeAsync(0);
  changed();
  changed();
  await vi.advanceTimersByTimeAsync(4999);
  expect(refresh).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(120000);
  expect(refresh).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(refresh).toHaveBeenCalledTimes(3);
  status('CHANNEL_ERROR');
  await vi.advanceTimersByTimeAsync(30000);
  expect(refresh).toHaveBeenCalledTimes(4);
  Object.assign(document, { hidden: true });
  document.dispatchEvent(new Event('visibilitychange'));
  expect(client.removeChannel).toHaveBeenCalledWith(channel);
  await vi.advanceTimersByTimeAsync(120000);
  expect(refresh).toHaveBeenCalledTimes(4);
  stop();
  expect(vi.getTimerCount()).toBe(0);
});
