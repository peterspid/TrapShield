import { clamp, formatCurrency, formatNumber, formatPercent } from "@/lib/format";
import type {
  AnalyzeRequest,
  FearGreed,
  GlobalMetrics,
  MarketAsset,
  RiskLevel,
  Signal,
  TrapAnalysis,
  TrapFeature
} from "@/lib/types";

const SCORING = {
  highFearGreed: 74,
  extremeGreed: 84,
  weakVolumeToMarketCap: 0.035,
  healthyVolumeToMarketCap: 0.075,
  overheatedOneHourMove: 3.2,
  overheatedDayMove: 9,
  deepSevenDayLag: -4,
  strongBreakout: 68,
  highTrap: 66,
  criticalTrap: 78
} as const;

export function scoreMarketAsset(
  asset: Omit<MarketAsset, "trapScore" | "breakoutScore" | "riskLevel">,
  fearGreed?: FearGreed | null
) {
  const volumeToMarketCap = asset.marketCap > 0 ? asset.volume24h / asset.marketCap : 0;
  const volumeScore = clamp(volumeToMarketCap * 650, 0, 34);
  const shortMomentum = clamp(asset.percentChange1h * 6, -24, 28);
  const dayMomentum = clamp(asset.percentChange24h * 3.1, -28, 34);
  const trendAgreement = asset.percentChange24h > 0 && asset.percentChange7d > 0 ? 12 : -8;
  const breakoutScore = clamp(48 + volumeScore + shortMomentum + dayMomentum + trendAgreement, 0, 100);

  let trapScore = 28;
  if (asset.percentChange1h >= SCORING.overheatedOneHourMove) trapScore += 16;
  if (asset.percentChange24h >= SCORING.overheatedDayMove) trapScore += 18;
  if (asset.percentChange7d <= SCORING.deepSevenDayLag && asset.percentChange24h > 4) trapScore += 14;
  if (volumeToMarketCap < SCORING.weakVolumeToMarketCap) trapScore += 16;
  if (volumeToMarketCap > SCORING.healthyVolumeToMarketCap) trapScore -= 10;
  if (asset.volumeChange24h && asset.volumeChange24h > 80 && asset.percentChange24h < 2) trapScore += 8;
  if (fearGreed && fearGreed.value >= SCORING.extremeGreed) trapScore += 13;
  if (fearGreed && fearGreed.value <= 25) trapScore -= 8;
  trapScore = clamp(trapScore + clamp(asset.percentChange1h - asset.percentChange24h / 8, -8, 10), 0, 100);

  return {
    trapScore: Math.round(trapScore),
    breakoutScore: Math.round(breakoutScore),
    riskLevel: riskFromScore(trapScore)
  };
}

export function buildTrapAnalysis(
  request: AnalyzeRequest,
  asset: MarketAsset,
  fearGreed: FearGreed | null,
  globalMetrics: GlobalMetrics | null,
  aiNarrative?: string,
  modelStatus: TrapAnalysis["modelStatus"] = "deterministic-fallback"
): TrapAnalysis {
  const features = buildFeatures(asset, fearGreed, globalMetrics);
  const fakeBreakoutProbability = clamp(Math.round(asset.trapScore), 0, 100);
  const realBreakoutProbability = 100 - fakeBreakoutProbability;
  const riskScore = clamp(Math.round(asset.trapScore * 0.7 + (100 - asset.breakoutScore) * 0.3), 0, 100);
  const breakoutStrength = clamp(Math.round(asset.breakoutScore), 0, 100);
  const signal = signalFromScores(realBreakoutProbability, fakeBreakoutProbability, riskScore);
  const confidence = confidenceFromFeatures(features, fakeBreakoutProbability);
  const zones = buildZones(request, asset);
  const reasoning = features
    .filter((feature) => feature.state !== "neutral")
    .sort((a, b) => Math.abs(b.scoreImpact) - Math.abs(a.scoreImpact))
    .slice(0, 5)
    .map((feature) => `${feature.label}: ${feature.value}`);

  return {
    analysisId: "unsealed",
    verificationHash: "unsealed",
    asset,
    signal,
    realBreakoutProbability,
    fakeBreakoutProbability,
    confidence,
    riskLevel: riskFromScore(riskScore),
    riskScore,
    breakoutStrength,
    entryZone: zones.entryZone,
    stopLoss: zones.stopLoss,
    target: zones.target,
    features,
    reasoning,
    aiNarrative: aiNarrative ?? deterministicNarrative(signal, asset, fakeBreakoutProbability, features),
    modelStatus,
    generatedAt: new Date().toISOString()
  };
}

export function deterministicNarrative(
  signal: Signal,
  asset: MarketAsset,
  fakeBreakoutProbability: number,
  features: TrapFeature[]
) {
  const strongestRisk = features.find((feature) => feature.state === "danger" || feature.state === "warning");
  const strongestSupport = features.find((feature) => feature.state === "positive");

  if (signal === "AVOID_TRAP") {
    return `${asset.symbol} is showing trap conditions at ${fakeBreakoutProbability}%. ${strongestRisk?.label ?? "Momentum"} is the main pressure point, so the safer move is to wait until price retests with cleaner volume.`;
  }

  if (signal === "ENTER_ON_RETEST") {
    return `${asset.symbol} has enough confirmation to plan a retest entry. ${strongestSupport?.label ?? "Market structure"} supports the breakout, but execution still needs a defined stop.`;
  }

  if (signal === "WAIT_FOR_RETEST") {
    return `${asset.symbol} is not clean enough for a chase entry. Wait for the first pullback and confirm whether volume holds above the breakout level.`;
  }

  return `${asset.symbol} is best monitored for now. The current data is mixed, so TrapShield is holding the signal until stronger confirmation appears.`;
}

function buildFeatures(asset: MarketAsset, fearGreed: FearGreed | null, globalMetrics: GlobalMetrics | null): TrapFeature[] {
  const volumeToMarketCap = asset.marketCap > 0 ? asset.volume24h / asset.marketCap : 0;

  return [
    {
      key: "momentum_1h",
      label: "One-hour momentum",
      value: formatPercent(asset.percentChange1h),
      scoreImpact: asset.percentChange1h >= SCORING.overheatedOneHourMove ? 16 : asset.percentChange1h > 0 ? 5 : -4,
      state: asset.percentChange1h >= SCORING.overheatedOneHourMove ? "warning" : asset.percentChange1h > 0 ? "positive" : "neutral"
    },
    {
      key: "daily_extension",
      label: "Daily extension",
      value: formatPercent(asset.percentChange24h),
      scoreImpact: asset.percentChange24h >= SCORING.overheatedDayMove ? 18 : asset.percentChange24h > 2 ? 6 : -3,
      state: asset.percentChange24h >= SCORING.overheatedDayMove ? "danger" : asset.percentChange24h > 2 ? "positive" : "neutral"
    },
    {
      key: "trend_agreement",
      label: "Seven-day alignment",
      value: formatPercent(asset.percentChange7d),
      scoreImpact: asset.percentChange7d > 0 ? -9 : 10,
      state: asset.percentChange7d > 0 ? "positive" : asset.percentChange7d < -4 ? "warning" : "neutral"
    },
    {
      key: "volume_quality",
      label: "Volume quality",
      value: `${formatNumber(volumeToMarketCap * 100)}% of market cap`,
      scoreImpact: volumeToMarketCap < SCORING.weakVolumeToMarketCap ? 16 : -10,
      state: volumeToMarketCap < SCORING.weakVolumeToMarketCap ? "danger" : "positive"
    },
    {
      key: "market_sentiment",
      label: "Fear and greed",
      value: fearGreed ? `${fearGreed.value} - ${fearGreed.classification}` : "Not available",
      scoreImpact: fearGreed && fearGreed.value >= SCORING.highFearGreed ? 12 : fearGreed && fearGreed.value < 35 ? -6 : 0,
      state: fearGreed && fearGreed.value >= SCORING.highFearGreed ? "warning" : "neutral"
    },
    {
      key: "btc_dominance",
      label: "BTC dominance",
      value: globalMetrics ? `${globalMetrics.btcDominance.toFixed(2)}%` : "Not available",
      scoreImpact: globalMetrics && globalMetrics.btcDominance > 58 && asset.symbol !== "BTC" ? 8 : 0,
      state: globalMetrics && globalMetrics.btcDominance > 58 && asset.symbol !== "BTC" ? "warning" : "neutral"
    }
  ];
}

function buildZones(request: AnalyzeRequest, asset: MarketAsset) {
  const base = request.breakoutPrice && request.breakoutPrice > 0 ? request.breakoutPrice : asset.price;
  const extension = clamp(Math.abs(asset.percentChange24h) / 100, 0.012, 0.055);
  const retestLow = base * (request.direction === "LONG" ? 0.994 : 1.006);
  const retestHigh = base * (request.direction === "LONG" ? 1.006 : 0.994);
  const stop = request.direction === "LONG" ? base * (1 - extension * 1.2) : base * (1 + extension * 1.2);
  const target = request.direction === "LONG" ? base * (1 + extension * 2.2) : base * (1 - extension * 2.2);

  return {
    entryZone: `${formatCurrency(Math.min(retestLow, retestHigh), 6)} - ${formatCurrency(Math.max(retestLow, retestHigh), 6)}`,
    stopLoss: formatCurrency(stop, 6),
    target: formatCurrency(target, 6)
  };
}

function signalFromScores(real: number, fake: number, risk: number): Signal {
  if (fake >= SCORING.criticalTrap || risk >= 74) return "AVOID_TRAP";
  if (real >= SCORING.strongBreakout && risk < 55) return "ENTER_ON_RETEST";
  if (fake >= 44 || risk >= 50) return "WAIT_FOR_RETEST";
  return "MONITOR_ONLY";
}

function riskFromScore(score: number): RiskLevel {
  if (score >= 82) return "CRITICAL";
  if (score >= 64) return "HIGH";
  if (score >= 38) return "MEDIUM";
  return "LOW";
}

function confidenceFromFeatures(features: TrapFeature[], fake: number): TrapAnalysis["confidence"] {
  const decisive = features.filter((feature) => Math.abs(feature.scoreImpact) >= 10).length;
  if (decisive >= 3 || fake >= 76 || fake <= 24) return "High";
  if (decisive >= 1) return "Medium";
  return "Low";
}
