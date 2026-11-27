export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

export class SlidingWindowRateLimiter {
  private readonly timestamps = new Map<string, number[]>();

  check(
    key: string,
    limit: number,
    windowMs: number,
    now: number = Date.now()
  ): RateLimitResult {
    const windowStart = now - windowMs;
    const recent = (this.timestamps.get(key) ?? []).filter((ts) => ts > windowStart);

    if (recent.length >= limit) {
      const oldest = recent[0];
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs: Math.max(0, oldest + windowMs - now)
      };
    }

    recent.push(now);
    this.timestamps.set(key, recent);

    return {
      allowed: true,
      remaining: limit - recent.length,
      retryAfterMs: 0
    };
  }
}