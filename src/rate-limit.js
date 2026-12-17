const buckets = new Map();

export function allowRequest(key, { limit = 10, windowMs = 60_000, now = Date.now() } = {}) {
  const bucketKey = typeof key === "string" && key ? key : "unknown";
  const current = buckets.get(bucketKey);
  if (!current || current.resetAt <= now) {
    buckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 2_000) {
      for (const [candidate, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(candidate);
      }
      while (buckets.size > 2_000) {
        buckets.delete(buckets.keys().next().value);
      }
    }
    return true;
  }
  if (current.count >= limit) return false;
  current.count += 1;
  return true;
}
