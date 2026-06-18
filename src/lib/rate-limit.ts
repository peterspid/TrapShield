import { createHash } from "crypto";

type RateLimitOptions = {
  keyPrefix: string;
  limit: number;
  windowMs: number;
};

type Bucket = {
  count: number;
  resetAt: number;
};

type RateLimitResult = {
  ok: boolean;
  limit: number;
  remaining: number;
  retryAfter: number;
  resetAt: number;
};

const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 1_000;

export function checkRateLimit(request: Request, options: RateLimitOptions): RateLimitResult {
  const now = Date.now();
  const key = `${options.keyPrefix}:${clientKey(request)}`;
  const current = buckets.get(key);
  const bucket = current && current.resetAt > now ? current : { count: 0, resetAt: now + options.windowMs };

  bucket.count += 1;
  buckets.set(key, bucket);
  pruneBuckets(now);

  const retryAfter = Math.max(0, Math.ceil((bucket.resetAt - now) / 1000));
  const remaining = Math.max(0, options.limit - bucket.count);

  return {
    ok: bucket.count <= options.limit,
    limit: options.limit,
    remaining,
    retryAfter,
    resetAt: bucket.resetAt
  };
}

export function rateLimitHeaders(result: RateLimitResult) {
  return {
    "Retry-After": String(result.retryAfter),
    "X-RateLimit-Limit": String(result.limit),
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": String(Math.ceil(result.resetAt / 1000))
  };
}

function clientKey(request: Request) {
  const userAgent = request.headers.get("user-agent")?.slice(0, 160) ?? "unknown";
  const ip = process.env.RATE_LIMIT_TRUST_PROXY_HEADERS === "true" ? trustedProxyIp(request) : "local";
  return createHash("sha256").update(`${ip}:${userAgent}`).digest("hex").slice(0, 32);
}

function trustedProxyIp(request: Request) {
  const candidates = [
    request.headers.get("cf-connecting-ip"),
    request.headers.get("true-client-ip"),
    request.headers.get("x-real-ip"),
    request.headers.get("x-forwarded-for")?.split(",")[0]
  ];

  for (const candidate of candidates) {
    const normalized = normalizeIp(candidate);
    if (normalized) return normalized;
  }

  return "local";
}

function normalizeIp(value: string | null | undefined) {
  const candidate = value?.trim().replace(/^\[/, "").replace(/\]$/, "");
  if (!candidate) return null;

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(candidate)) {
    const octets = candidate.split(".").map(Number);
    return octets.every((octet) => Number.isInteger(octet) && octet >= 0 && octet <= 255) ? candidate : null;
  }

  if (candidate.includes(":") && /^[a-fA-F0-9:]{2,45}$/.test(candidate)) {
    return candidate.toLowerCase();
  }

  return null;
}

function pruneBuckets(now: number) {
  if (buckets.size <= MAX_BUCKETS) return;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now || buckets.size > MAX_BUCKETS) {
      buckets.delete(key);
    }
  }
}
