import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const attestationSecret = process.env.TRAPSHIELD_ATTESTATION_SECRET?.trim();

  return NextResponse.json({
    status: "ok",
    checkedAt: new Date().toISOString(),
    services: {
      coinMarketCapConfigured: Boolean(process.env.COINMARKETCAP_API_KEY),
      openAiConfigured: Boolean(process.env.OPENAI_API_KEY),
      rpcConfigured: Boolean(process.env.CHAIN_RPC_URL ?? process.env.NEXT_PUBLIC_CHAIN_RPC_URL),
      attestationSecretConfigured: Boolean(attestationSecret && attestationSecret.length >= 32),
      attestationRecorderConfigured: Boolean(process.env.NEXT_PUBLIC_ATTESTATION_CONTRACT_ADDRESS)
    }
  });
}
