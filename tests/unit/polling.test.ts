import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPollScheduler, POLL_INTERVAL_MS, RETRY_INTERVAL_MS, SYNC_INTERVAL_MS } from '@/lib/use-polling';

describe('poll scheduling', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('spaces browser sync attempts 30 seconds apart even after an error', async () => {
    const poll = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
    const stop = createPollScheduler()(poll, 0, SYNC_INTERVAL_MS);
    await vi.advanceTimersByTimeAsync(59_999);
    expect(poll).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(poll).toHaveBeenCalledTimes(3);
    stop();
  });

  it('waits for a slow request, even across pause and resume', async () => {
    const start = createPollScheduler();
    let finish!: () => void;
    const first = vi.fn((signal: AbortSignal) => {
      expect(signal.aborted).toBe(false);
      return new Promise<void>((resolve) => { finish = resolve; });
    });
    const stop = start(first, 0);
    await vi.advanceTimersByTimeAsync(3 * POLL_INTERVAL_MS);
    expect(first).toHaveBeenCalledTimes(1);

    stop();
    expect(first.mock.calls[0][0].aborted).toBe(true);
    const resumed = vi.fn(async () => {});
    const stopResumed = start(resumed, 0);
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    expect(resumed).not.toHaveBeenCalled();
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(resumed).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    expect(resumed).toHaveBeenCalledTimes(2);
    expect(first).toHaveBeenCalledTimes(1);

    stopResumed();
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    expect(resumed).toHaveBeenCalledTimes(2);
  });

  it('cancels before the first tick and retries after a rejected request', async () => {
    const start = createPollScheduler();
    const poll = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
    start(poll, 0)();
    const stop = start(poll, POLL_INTERVAL_MS);

    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS - 1);
    expect(poll).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(RETRY_INTERVAL_MS);
    expect(poll).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(poll).toHaveBeenCalledTimes(2);
    stop();
  });
});
