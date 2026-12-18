import { sanitizeResetAt, nextLocalMidnight } from '@/lib/monkeMeme/quota';

describe('MonkeMeme reset time', () => {
  const now = Date.UTC(2026, 11, 18, 15, 0);
  it('believes a reset time within the next day and a half, nothing else', () => {
    expect(sanitizeResetAt(now + 3600_000, now)).toBe(now + 3600_000);
    for (const bad of [undefined, null, 'x', NaN, now - 1, now, now + 40 * 3600_000]) expect(sanitizeResetAt(bad, now)).toBeUndefined();
  });
  it('next local midnight is after now and less than a day and an hour away (DST)', () => {
    const next = nextLocalMidnight(now);
    expect(next).toBeGreaterThan(now);
    expect(next - now).toBeLessThanOrEqual(25 * 3600_000);
    expect(new Date(next).getHours()).toBe(0);
  });
});
