import { NextResponse } from "next/server";
import { z } from "zod";
import { getMarketOverview } from "@/lib/cmc";
import { checkRateLimit, rateLimitHeaders } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const LimitSchema = z.coerce.number().int().min(5).max(100).default(30);

export async function GET(request: Request) {
  const limited = rateLimit(request);
  if (limited) return limited;

  const { searchParams } = new URL(request.url);
  const parsedLimit = LimitSchema.safeParse(searchParams.get("limit") ?? undefined);
  if (!parsedLimit.success) {
    return NextResponse.json(
      {
        error: "Market limit was invalid.",
        detail: "Use an integer limit between 5 and 100."
      },
      { status: 400 }
    );
  }

  try {
    const overview = await getMarketOverview(parsedLimit.data);
    return NextResponse.json(overview);
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Market data request failed.",
        detail: error && typeof error === "object" && "upstreamMessage" in error ? error.upstreamMessage : undefined
      },
      { status: error && typeof error === "object" && "statusCode" in error ? Number(error.statusCode) : 502 }
    );
  }
}

function rateLimit(request: Request) {
  const result = checkRateLimit(request, {
    keyPrefix: "market",
    limit: 80,
    windowMs: 60_000
  });
  if (result.ok) return null;

  return NextResponse.json(
    { error: "Too many market data requests. Try again shortly." },
    { status: 429, headers: rateLimitHeaders(result) }
  );
}
