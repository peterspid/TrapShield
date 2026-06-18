import { NextResponse } from "next/server";
import { getChainStatus } from "@/lib/onchain";
import { checkRateLimit, rateLimitHeaders } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const limited = rateLimit(request);
  if (limited) return limited;

  try {
    const status = await getChainStatus();
    return NextResponse.json(status);
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Chain RPC status failed."
      },
      { status: 502 }
    );
  }
}

function rateLimit(request: Request) {
  const result = checkRateLimit(request, {
    keyPrefix: "onchain-status",
    limit: 60,
    windowMs: 60_000
  });
  if (result.ok) return null;

  return NextResponse.json(
    { error: "Too many RPC status requests. Try again shortly." },
    { status: 429, headers: rateLimitHeaders(result) }
  );
}
