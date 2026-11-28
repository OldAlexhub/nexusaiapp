export function companionRetry(error: any, attempts: number, now = Date.now()) {
  const message = String(error?.message ?? '');
  if (
    /connect ChatGPT|ChatGPT authorization|sign.in|account.*renew|authorization.*renew/i.test(
      message,
    )
  )
    return {
      failed: true,
      pauseReason: 'authorization',
      attempts,
      retryAt: 0,
      phase: 'Waiting for ChatGPT sign-in',
    };
  const temporary =
    [408, 429, 500, 502, 503, 504].includes(error?.status) ||
    /network|connection|timed? ?out|abort|fetch failed|usage limit|HTTP 50[0234]/i.test(
      message,
    );
  if (temporary && attempts < 4) {
    const delay =
      /usage limit/i.test(message) || error?.status === 429
        ? 30 * 60000
        : [15000, 60000, 300000, 900000][attempts];
    return {
      failed: false,
      pauseReason: 'temporary',
      attempts: attempts + 1,
      retryAt: now + delay,
      phase: 'Saved · retrying automatically when the connection is ready',
    };
  }
  return {
    failed: true,
    pauseReason: 'review',
    attempts,
    retryAt: 0,
    phase: temporary
      ? 'Saved · repeated connection failures need attention'
      : 'Saved · needs your attention',
  };
}
