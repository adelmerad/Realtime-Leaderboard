/**
 * In-memory token bucket. Good enough for a single instance; behind several
 * instances this should move to a shared store such as Redis.
 */
export class RateLimiter {
  private buckets = new Map<string, { tokens: number; updatedAt: number }>()

  constructor(
    private readonly capacity: number,
    private readonly refillPerSecond: number,
  ) {}

  /** Try to take one token. Returns how long to wait (in seconds) when limited. */
  take(key: string, now: number = Date.now()): { allowed: true } | { allowed: false; retryAfter: number } {
    const bucket = this.buckets.get(key) ?? { tokens: this.capacity, updatedAt: now }
    const elapsed = (now - bucket.updatedAt) / 1000
    bucket.tokens = Math.min(this.capacity, bucket.tokens + elapsed * this.refillPerSecond)
    bucket.updatedAt = now

    if (bucket.tokens >= 1) {
      bucket.tokens -= 1
      this.buckets.set(key, bucket)
      return { allowed: true }
    }
    this.buckets.set(key, bucket)
    return { allowed: false, retryAfter: Math.ceil((1 - bucket.tokens) / this.refillPerSecond) }
  }

  /** Drop buckets that are full again, to keep memory bounded. */
  prune(now: number = Date.now()) {
    for (const [key, b] of this.buckets) {
      const tokens = b.tokens + ((now - b.updatedAt) / 1000) * this.refillPerSecond
      if (tokens >= this.capacity) this.buckets.delete(key)
    }
  }

  /** How many buckets are kept in memory. */
  get size() {
    return this.buckets.size
  }
}

// 30 submissions per minute per game key, with bursts of up to 30
const globalForLimiter = globalThis as unknown as {
  scoreLimiter?: RateLimiter
  loginLimiters?: { perIp: RateLimiter; global: RateLimiter }
}
export const scoreLimiter = globalForLimiter.scoreLimiter ?? new RateLimiter(30, 0.5)
globalForLimiter.scoreLimiter = scoreLimiter

// Admin login: 5 attempts per address, then 1 per minute. The global limit slows down
// attempts spread over many addresses.
const loginLimiters = globalForLimiter.loginLimiters ?? {
  perIp: new RateLimiter(5, 1 / 60),
  global: new RateLimiter(60, 0.5),
}
globalForLimiter.loginLimiters = loginLimiters

export function takeLoginAttempt(ip: string, now: number = Date.now()) {
  if (loginLimiters.perIp.size > 1000) loginLimiters.perIp.prune(now)
  const own = loginLimiters.perIp.take(ip, now)
  return own.allowed ? loginLimiters.global.take("login", now) : own
}
