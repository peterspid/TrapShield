import { NextResponse } from "next/server";
import { z } from "zod";
import { getDexInspection } from "@/lib/cmc";
import { checkRateLimit, rateLimitHeaders } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const DexQuerySchema = z.object({
  network: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{2,32}$/, "Network slug was invalid.")
    .default("ethereum"),
  contract: z.string().trim().min(1, "Contract address is required.").max(128, "Contract address was too long.")
});

export async function GET(request: Request) {
  const limited = rateLimit(request);
  if (limited) return limited;

  const { searchParams } = new URL(request.url);
  const parsed = DexQuerySchema.safeParse({
    network: searchParams.get("network") ?? "ethereum",
    contract: searchParams.get("contract") ?? ""
  });

  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "DEX inspection request was invalid.",
        detail: parsed.error.issues.map((issue) => issue.message).join(" ")
      },
      { status: 400 }
    );
  }

  const { network, contract } = parsed.data;
  if (network !== "solana" && !/^0x[a-fA-F0-9]{40}$/.test(contract)) {
    return NextResponse.json(
      {
        error: "Contract address was invalid.",
        detail: "Use a valid EVM address, or switch the network slug for supported non-EVM checks."
      },
      { status: 400 }
    );
  }

  try {
    const inspection = await getDexInspection(network, contract);
    return NextResponse.json(inspection, { status: inspection.status === "error" ? 400 : 200 });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "DEX inspection failed.",
        detail: error && typeof error === "object" && "upstreamMessage" in error ? error.upstreamMessage : undefined
      },
      { status: error && typeof error === "object" && "statusCode" in error ? Number(error.statusCode) : 502 }
    );
  }
}

function rateLimit(request: Request) {
  const result = checkRateLimit(request, {
    keyPrefix: "dex",
    limit: 30,
    windowMs: 60_000
  });
  if (result.ok) return null;

  return NextResponse.json(
    { error: "Too many DEX inspection requests. Try again shortly." },
    { status: 429, headers: rateLimitHeaders(result) }
  );
}
