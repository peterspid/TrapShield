export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type Signal =
  | "ENTER_ON_RETEST"
  | "WAIT_FOR_RETEST"
  | "AVOID_TRAP"
  | "MONITOR_ONLY";

export type MarketAsset = {
  id: number;
  name: string;
  symbol: string;
  slug: string;
  cmcRank: number;
  price: number;
  volume24h: number;
  marketCap: number;
  circulatingSupply?: number;
  percentChange1h: number;
  percentChange24h: number;
  percentChange7d: number;
  volumeChange24h?: number;
  lastUpdated: string;
  trapScore: number;
  breakoutScore: number;
  riskLevel: RiskLevel;
};

export type FearGreed = {
  value: number;
  classification: string;
  lastUpdated: string;
};

export type GlobalMetrics = {
  btcDominance: number;
  ethDominance: number;
  totalMarketCap: number;
  totalVolume24h: number;
  altcoinVolume24h?: number;
  lastUpdated: string;
};

export type MarketOverview = {
  assets: MarketAsset[];
  fearGreed: FearGreed | null;
  globalMetrics: GlobalMetrics | null;
  status: {
    provider: "coinmarketcap";
    timestamp: string;
    creditCount?: number;
    degraded: boolean;
    message?: string;
  };
};

export type AnalyzeRequest = {
  symbol: string;
  breakoutPrice?: number;
  direction: "LONG" | "SHORT";
  timeframe: "INTRADAY" | "SWING" | "POSITION";
  walletAddress?: string;
};

export type TrapFeature = {
  key: string;
  label: string;
  value: string;
  scoreImpact: number;
  state: "positive" | "warning" | "danger" | "neutral";
};

export type TrapAnalysis = {
  analysisId: string;
  verificationHash: string;
  asset: MarketAsset;
  signal: Signal;
  realBreakoutProbability: number;
  fakeBreakoutProbability: number;
  confidence: "Low" | "Medium" | "High";
  riskLevel: RiskLevel;
  riskScore: number;
  breakoutStrength: number;
  entryZone: string;
  stopLoss: string;
  target: string;
  features: TrapFeature[];
  reasoning: string[];
  aiNarrative: string;
  modelStatus: "openai" | "deterministic-fallback";
  generatedAt: string;
};

export type DexInspection = {
  contractAddress: string;
  networkSlug: string;
  chainProbe: OnchainTokenProbe | null;
  token: unknown | null;
  pools: unknown | null;
  security: unknown | null;
  status: "ready" | "limited" | "error";
  message: string;
  warnings: string[];
};

export type ChainStatus = {
  chainId: string;
  blockNumber: number;
  gasPriceGwei: number;
  rpcUrl: string;
  checkedAt: string;
};

export type OnchainTokenProbe = {
  contractAddress: string;
  chainId: string;
  hasCode: boolean;
  codeSizeBytes: number;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  totalSupply: string | null;
  checkedAt: string;
  status: "ready" | "limited" | "error";
  message: string;
};
