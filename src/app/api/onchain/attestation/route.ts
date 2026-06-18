import { NextResponse } from "next/server";
import { z } from "zod";
import { createTrapShieldAttestation, getChainStatus, verifyTrapAnalysis } from "@/lib/onchain";
import { checkRateLimit, rateLimitHeaders } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const RiskLevelSchema = z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);
const SignalSchema = z.enum(["ENTER_ON_RETEST", "WAIT_FOR_RETEST", "AVOID_TRAP", "MONITOR_ONLY"]);
const FeatureSchema = z
  .object({
    key: z.string().min(1),
    label: z.string().min(1),
    value: z.string().min(1),
    scoreImpact: z.number(),
    state: z.enum(["positive", "warning", "danger", "neutral"])
  })
  .strict();
const AssetSchema = z
  .object({
    id: z.number(),
    name: z.string().min(1),
    symbol: z.string().min(1).max(12),
    slug: z.string().min(1),
    cmcRank: z.number(),
    price: z.number(),
    volume24h: z.number(),
    marketCap: z.number(),
    circulatingSupply: z.number().optional(),
    percentChange1h: z.number(),
    percentChange24h: z.number(),
    percentChange7d: z.number(),
    volumeChange24h: z.number().optional(),
    lastUpdated: z.string().min(1),
    trapScore: z.number().min(0).max(100),
    breakoutScore: z.number().min(0).max(100),
    riskLevel: RiskLevelSchema
  })
  .strict();
const TrapAnalysisSchema = z
  .object({
    analysisId: z.string().regex(/^trap-analysis-[a-f0-9]{16}$/),
    verificationHash: z.string().regex(/^0x[a-f0-9]{64}$/),
    asset: AssetSchema,
    signal: SignalSchema,
    realBreakoutProbability: z.number().min(0).max(100),
    fakeBreakoutProbability: z.number().min(0).max(100),
    confidence: z.enum(["Low", "Medium", "High"]),
    riskLevel: RiskLevelSchema,
    riskScore: z.number().min(0).max(100),
    breakoutStrength: z.number().min(0).max(100),
    entryZone: z.string().min(1),
    stopLoss: z.string().min(1),
    target: z.string().min(1),
    features: z.array(FeatureSchema).min(1).max(12),
    reasoning: z.array(z.string()).max(8),
    aiNarrative: z.string().min(1),
    modelStatus: z.enum(["openai", "deterministic-fallback"]),
    generatedAt: z.string().min(1)
  })
  .strict();

const BodySchema = z.object({
  analysis: TrapAnalysisSchema,
  walletAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/, "Wallet address must be an EVM address.")
}).strict();

export async function POST(request: Request) {
  const limited = rateLimit(request);
  if (limited) return limited;

  const body = (await request.json().catch(() => null)) as unknown;
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Attestation request was invalid.",
        detail: parsed.error.issues.map((issue) => issue.message).join(" ")
      },
      { status: 400 }
    );
  }

  if (!verifyTrapAnalysis(parsed.data.analysis, { enforceFreshness: true })) {
    return NextResponse.json(
      {
        error: "TrapShield analysis verification failed.",
        detail: "Run a fresh analysis before creating an on-chain attestation. Reports expire after 15 minutes."
      },
      { status: 400 }
    );
  }

  try {
    const chainStatus = await getChainStatus();

    return NextResponse.json(createTrapShieldAttestation(parsed.data.analysis, parsed.data.walletAddress, chainStatus));
  } catch (error) {
    return NextResponse.json(
      {
        error: "Chain RPC status failed.",
        detail: error instanceof Error ? error.message : "TrapShield could not bind the attestation to a live chain block."
      },
      { status: 503 }
    );
  }
}

function rateLimit(request: Request) {
  const result = checkRateLimit(request, {
    keyPrefix: "attestation",
    limit: 20,
    windowMs: 60_000
  });
  if (result.ok) return null;

  return NextResponse.json(
    { error: "Too many attestation requests. Try again shortly." },
    { status: 429, headers: rateLimitHeaders(result) }
  );
}
