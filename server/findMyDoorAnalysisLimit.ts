const buckets = new Map<string, { count: number; until: number }>()

/** Best-effort limit for the Find My Door photo read. Cold starts do not share the counter. */
export function allowFindMyDoorAnalysis(ip: string, now = Date.now(), limit = 8, windowMs = 10 * 60 * 1000) {
  if (!ip) return true
  for (const [key, value] of buckets) if (value.until <= now) buckets.delete(key)
  const existing = buckets.get(ip)
  const value = existing && existing.until > now ? existing : { count: 0, until: now + windowMs }
  value.count += 1
  buckets.set(ip, value)
  return value.count <= limit
}

export function resetFindMyDoorAnalysisLimit() {
  buckets.clear()
}
