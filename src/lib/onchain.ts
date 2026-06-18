import { createHash, createHmac, timingSafeEqual } from "crypto";
import { fetchWithTimeout } from "@/lib/fetch-timeout";
import { toGwei } from "@/lib/format";
import type { ChainStatus, OnchainTokenProbe, TrapAnalysis } from "@/lib/types";

const ANALYSIS_SEAL_VERSION = "trapshield-analysis-v1";
export const MAX_ANALYSIS_AGE_MS = 15 * 60 * 1000;
const MAX_ANALYSIS_CLOCK_SKEW_MS = 60 * 1000;

type VerifyOptions = {
  enforceFreshness?: boolean;
  now?: number;
};

export async function getChainStatus(): Promise<ChainStatus> {
  const rpcUrl =
    process.env.CHAIN_RPC_URL ?? process.env.NEXT_PUBLIC_CHAIN_RPC_URL ?? "https://ethereum-rpc.publicnode.com";
  const [chainId, blockNumber, gasPrice] = await Promise.all([
    rpc<string>(rpcUrl, "eth_chainId"),
    rpc<string>(rpcUrl, "eth_blockNumber"),
    rpc<string>(rpcUrl, "eth_gasPrice")
  ]);

  return {
    chainId: String(Number.parseInt(chainId, 16)),
    blockNumber: Number.parseInt(blockNumber, 16),
    gasPriceGwei: toGwei(gasPrice),
    rpcUrl: redactRpc(rpcUrl),
    checkedAt: new Date().toISOString()
  };
}

export function createTrapShieldAttestation(analysis: TrapAnalysis, walletAddress: string, chainStatus: ChainStatus) {
  const expiresAt = new Date(Date.parse(analysis.generatedAt) + MAX_ANALYSIS_AGE_MS).toISOString();
  const payload = {
    app: "TrapShield AI",
    version: "0.1.0",
    analysisId: analysis.analysisId,
    verificationHash: analysis.verificationHash,
    walletAddress,
    chainId: chainStatus.chainId,
    blockNumber: chainStatus.blockNumber,
    gasPriceGwei: chainStatus.gasPriceGwei,
    generatedAt: analysis.generatedAt,
    expiresAt,
    asset: analysis.asset.symbol,
    signal: analysis.signal,
    fakeBreakoutProbability: analysis.fakeBreakoutProbability,
    riskScore: analysis.riskScore,
    riskLevel: analysis.riskLevel,
    entryZone: analysis.entryZone,
    stopLoss: analysis.stopLoss,
    target: analysis.target
  };
  const canonical = JSON.stringify(payload);
  const hash = createHash("sha256").update(canonical).digest("hex");

  return {
    id: `trapshield-${hash.slice(0, 16)}`,
    hash: `0x${hash}`,
    message: [
      "TrapShield AI risk attestation",
      `Asset: ${payload.asset}`,
      `Signal: ${payload.signal}`,
      `Fake breakout probability: ${payload.fakeBreakoutProbability}%`,
      `Risk score: ${payload.riskScore}`,
      `Wallet: ${payload.walletAddress}`,
      `Chain ID: ${payload.chainId}`,
      `Block: ${payload.blockNumber}`,
      `Generated: ${payload.generatedAt}`,
      `Expires: ${payload.expiresAt}`,
      `Hash: 0x${hash}`
    ].join("\n"),
    payload
  };
}

export function sealTrapAnalysis(analysis: TrapAnalysis): TrapAnalysis {
  const verificationHash = createAnalysisVerificationHash(analysis);

  return {
    ...analysis,
    analysisId: `trap-analysis-${verificationHash.slice(2, 18)}`,
    verificationHash
  };
}

export function verifyTrapAnalysis(analysis: TrapAnalysis, options: VerifyOptions = {}) {
  const expected = createAnalysisVerificationHash(analysis);
  const expectedId = `trap-analysis-${expected.slice(2, 18)}`;
  const sealed = safeEqual(expected, analysis.verificationHash) && analysis.analysisId === expectedId;
  if (!sealed) return false;
  if (!options.enforceFreshness) return true;
  return isAnalysisFresh(analysis.generatedAt, options.now ?? Date.now());
}

export async function probeEvmToken(contractAddress: string): Promise<OnchainTokenProbe> {
  const normalized = contractAddress.trim();
  if (!/^0x[a-fA-F0-9]{40}$/.test(normalized)) {
    return {
      contractAddress: normalized,
      chainId: "unknown",
      hasCode: false,
      codeSizeBytes: 0,
      name: null,
      symbol: null,
      decimals: null,
      totalSupply: null,
      checkedAt: new Date().toISOString(),
      status: "error",
      message: "Direct RPC probe only supports EVM contract addresses."
    };
  }

  const rpcUrl =
    process.env.CHAIN_RPC_URL ?? process.env.NEXT_PUBLIC_CHAIN_RPC_URL ?? "https://ethereum-rpc.publicnode.com";
  const chainIdHex = await rpc<string>(rpcUrl, "eth_chainId");
  const code = await rpc<string>(rpcUrl, "eth_getCode", [normalized, "latest"]);
  const hasCode = code !== "0x";
  const codeSizeBytes = hasCode ? Math.max(0, (code.length - 2) / 2) : 0;

  if (!hasCode) {
    return {
      contractAddress: normalized,
      chainId: String(Number.parseInt(chainIdHex, 16)),
      hasCode,
      codeSizeBytes,
      name: null,
      symbol: null,
      decimals: null,
      totalSupply: null,
      checkedAt: new Date().toISOString(),
      status: "error",
      message: "No deployed bytecode was found at this address on the configured RPC chain."
    };
  }

  const [name, symbol, decimals, totalSupply] = await Promise.all([
    safeEthCall<string>(rpcUrl, normalized, "0x06fdde03").then(decodeAbiString).catch(() => null),
    safeEthCall<string>(rpcUrl, normalized, "0x95d89b41").then(decodeAbiString).catch(() => null),
    safeEthCall<string>(rpcUrl, normalized, "0x313ce567").then(decodeUintNumber).catch(() => null),
    safeEthCall<string>(rpcUrl, normalized, "0x18160ddd").then(decodeUintString).catch(() => null)
  ]);

  const metadataComplete = Boolean(symbol && decimals !== null);

  return {
    contractAddress: normalized,
    chainId: String(Number.parseInt(chainIdHex, 16)),
    hasCode,
    codeSizeBytes,
    name,
    symbol,
    decimals,
    totalSupply,
    checkedAt: new Date().toISOString(),
    status: metadataComplete ? "ready" : "limited",
    message: metadataComplete
      ? "Direct RPC probe confirmed bytecode and ERC-20 metadata."
      : "Bytecode exists, but one or more ERC-20 metadata calls were unavailable."
  };
}

async function rpc<T>(rpcUrl: string, method: string, params: unknown[] = []) {
  const response = await fetchWithTimeout(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: method,
      method,
      params
    }),
    cache: "no-store"
  }, 10_000);
  const payload = (await response.json()) as { result?: T; error?: { message?: string } };
  if (!response.ok || payload.error || payload.result === undefined) {
    throw new Error(payload.error?.message ?? `RPC method ${method} failed.`);
  }
  return payload.result;
}

async function safeEthCall<T>(rpcUrl: string, to: string, data: string) {
  return rpc<T>(rpcUrl, "eth_call", [{ to, data }, "latest"]);
}

function decodeAbiString(data: string | null) {
  if (!data || data === "0x") return null;
  const hex = data.slice(2);

  if (hex.length === 64) {
    return decodeHexText(hex);
  }

  const lengthHex = hex.slice(64, 128);
  const length = Number.parseInt(lengthHex || "0", 16);
  if (!Number.isFinite(length) || length <= 0) return null;
  return decodeHexText(hex.slice(128, 128 + length * 2));
}

function decodeHexText(hex: string) {
  const clean = hex.replace(/00+$/g, "");
  if (!clean) return null;
  try {
    return Buffer.from(clean, "hex").toString("utf8").replace(/\0/g, "").trim() || null;
  } catch {
    return null;
  }
}

function decodeUintNumber(data: string | null) {
  const value = decodeUintString(data);
  return value === null ? null : Number(value);
}

function decodeUintString(data: string | null) {
  if (!data || data === "0x") return null;
  try {
    return BigInt(data).toString();
  } catch {
    return null;
  }
}

function redactRpc(rpcUrl: string) {
  try {
    const url = new URL(rpcUrl);
    const port = url.port ? `:${url.port}` : "";
    return `${url.protocol}//${url.hostname}${port}`;
  } catch {
    return "configured RPC";
  }
}

export function createAnalysisVerificationHash(analysis: TrapAnalysis) {
  const canonical = JSON.stringify({
    version: ANALYSIS_SEAL_VERSION,
    asset: {
      id: analysis.asset.id,
      symbol: analysis.asset.symbol,
      slug: analysis.asset.slug,
      price: analysis.asset.price,
      lastUpdated: analysis.asset.lastUpdated,
      trapScore: analysis.asset.trapScore,
      breakoutScore: analysis.asset.breakoutScore,
      riskLevel: analysis.asset.riskLevel
    },
    signal: analysis.signal,
    realBreakoutProbability: analysis.realBreakoutProbability,
    fakeBreakoutProbability: analysis.fakeBreakoutProbability,
    confidence: analysis.confidence,
    riskLevel: analysis.riskLevel,
    riskScore: analysis.riskScore,
    breakoutStrength: analysis.breakoutStrength,
    entryZone: analysis.entryZone,
    stopLoss: analysis.stopLoss,
    target: analysis.target,
    features: analysis.features.map((feature) => ({
      key: feature.key,
      value: feature.value,
      scoreImpact: feature.scoreImpact,
      state: feature.state
    })),
    reasoning: analysis.reasoning,
    aiNarrative: analysis.aiNarrative,
    modelStatus: analysis.modelStatus,
    generatedAt: analysis.generatedAt
  });

  return `0x${createHmac("sha256", attestationSecret()).update(canonical).digest("hex")}`;
}

function attestationSecret() {
  const secret = process.env.TRAPSHIELD_ATTESTATION_SECRET?.trim();
  if (!secret) {
    throw new Error("TRAPSHIELD_ATTESTATION_SECRET is missing. Set it in the server environment.");
  }
  if (secret.length < 32) {
    throw new Error("TRAPSHIELD_ATTESTATION_SECRET must be at least 32 characters.");
  }
  return secret;
}

function isAnalysisFresh(generatedAt: string, now: number) {
  const generatedAtMs = Date.parse(generatedAt);
  if (!Number.isFinite(generatedAtMs)) return false;
  if (generatedAtMs - now > MAX_ANALYSIS_CLOCK_SKEW_MS) return false;
  return now - generatedAtMs <= MAX_ANALYSIS_AGE_MS;
}

function safeEqual(left: string, right: string) {
  try {
    const a = Buffer.from(left);
    const b = Buffer.from(right);
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
