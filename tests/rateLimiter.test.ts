import { describe, expect, it } from "vitest";
import { SlidingWindowRateLimiter } from "../src/governance/rateLimiter.js";

describe("SlidingWindowRateLimiter", () => {
  it("allows calls within quota and decrements remaining count", () => {
    const limiter = new SlidingWindowRateLimiter();

    expect(limiter.check("alice:search", 2, 60_000, 1_000)).toEqual({
      allowed: true,
      remaining: 1,
      retryAfterMs: 0
    });

    expect(limiter.check("alice:search", 2, 60_000, 2_000)).toEqual({
      allowed: true,
      remaining: 0,
      retryAfterMs: 0
    });
  });

  it("blocks calls exceeding quota and calculates retryAfterMs", () => {
    const limiter = new SlidingWindowRateLimiter();

    limiter.check("alice:deploy", 2, 10_000, 1_000);
    limiter.check("alice:deploy", 2, 10_000, 4_000);

    const blocked = limiter.check("alice:deploy", 2, 10_000, 5_000);
    expect(blocked).toEqual({
      allowed: false,
      remaining: 0,
      retryAfterMs: 6_000
    });
  });

  it("allows new calls once the oldest timestamp slides out of the window", () => {
    const limiter = new SlidingWindowRateLimiter();

    limiter.check("alice:deploy", 1, 10_000, 1_000);
    expect(limiter.check("alice:deploy", 1, 10_000, 10_999).allowed).toBe(false);

    const recovered = limiter.check("alice:deploy", 1, 10_000, 11_000);
    expect(recovered).toEqual({
      allowed: true,
      remaining: 0,
      retryAfterMs: 0
    });
  });

  it("tracks quotas independently per key", () => {
    const limiter = new SlidingWindowRateLimiter();

    limiter.check("alice:search", 1, 60_000, 1_000);
    expect(limiter.check("alice:search", 1, 60_000, 1_500).allowed).toBe(false);
    expect(limiter.check("bob:search", 1, 60_000, 1_500).allowed).toBe(true);
  });
});