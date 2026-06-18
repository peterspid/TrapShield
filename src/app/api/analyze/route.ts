import { NextResponse } from "next/server";
import { z } from "zod";
import { getAssetBySymbol } from "@/lib/cmc";
import { generateAiNarrative } from "@/lib/openai";
import { sealTrapAnalysis } from "@/lib/onchain";
import { checkRateLimit, rateLimitHeaders } from "@/lib/rate-limit";
import { buildTrapAnalysis } from "@/lib/scoring";

export const dynamic = "force-dynamic";

const AnalyzeSchema = z.object({
  symbol: z
    .string()
    .transform((value) => value.trim().toUpperCase().replace(/[^A-Z0-9]/g, ""))
    .pipe(z.string().min(1, "Symbol is required.").max(12, "Symbol must be 12 characters or less.")),
  breakoutPrice: z.coerce.number().positive().optional(),
  direction: z.enum(["LONG", "SHORT"]).default("LONG"),
  timeframe: z.enum(["INTRADAY", "SWING", "POSITION"]).default("SWING"),
  walletAddress: z.string().optional()
});

export async function GET(request: Request) {
  const limited = rateLimit(request);
  if (limited) return limited;
  const { searchParams } = new URL(request.url);
  return analyze({
    symbol: searchParams.get("symbol") ?? "BTC",
    breakoutPrice: searchParams.get("breakoutPrice") ?? undefined,
    direction: searchParams.get("direction") ?? "LONG",
    timeframe: searchParams.get("timeframe") ?? "SWING",
    walletAddress: searchParams.get("walletAddress") ?? undefined
  });
}

export async function POST(request: Request) {
  const limited = rateLimit(request);
  if (limited) return limited;
  const body = (await request.json().catch(() => null)) as unknown;
  return analyze(body);
}

async function analyze(input: unknown) {
  const parsed = AnalyzeSchema.safeParse(input);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Analyze request was invalid.",
        detail: parsed.error.issues.map((issue) => issue.message).join(" ")
      },
      { status: 400 }
    );
  }

  try {
    const { asset, fearGreed, globalMetrics } = await getAssetBySymbol(parsed.data.symbol);
    const baseAnalysis = buildTrapAnalysis(parsed.data, asset, fearGreed, globalMetrics);
    const ai = await generateAiNarrative(baseAnalysis);
    const analysis = sealTrapAnalysis({
      ...baseAnalysis,
      aiNarrative: ai.narrative,
      modelStatus: ai.status
    });

    return NextResponse.json(analysis);
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "TrapShield analysis failed.",
        detail: error && typeof error === "object" && "upstreamMessage" in error ? error.upstreamMessage : undefined
      },
      { status: error && typeof error === "object" && "statusCode" in error ? Number(error.statusCode) : 502 }
    );
  }
}

function rateLimit(request: Request) {
  const result = checkRateLimit(request, {
    keyPrefix: "analyze",
    limit: 20,
    windowMs: 60_000
  });
  if (result.ok) return null;

  return NextResponse.json(
    { error: "Too many analysis requests. Try again shortly." },
    { status: 429, headers: rateLimitHeaders(result) }
  );
}
