export const createRateLimiter = ({
  windowMs = 15 * 60 * 1000,
  max = 100,
  keyPrefix = "global",
  message = "Too many requests, please try again later",
} = {}) => {
  const buckets = new Map(); // key -> { count, resetAt }

  const cleanup = (now) => {
    if (buckets.size < 500) return;
    for (const [k, v] of buckets.entries()) {
      if (v.resetAt <= now) buckets.delete(k);
    }
  };

  return (req, res, next) => {
    const now = Date.now();
    cleanup(now);

    const ip = typeof req.ip === "string" ? req.ip : "unknown";
    const key = `${keyPrefix}:${ip}`;
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 1, resetAt: now + windowMs };
      buckets.set(key, bucket);
      return next();
    }

    bucket.count += 1;
    if (bucket.count > max) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.set("Retry-After", String(retryAfter));
      return res.status(429).json({ message });
    }

    return next();
  };
};
