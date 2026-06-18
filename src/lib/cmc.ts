import { scoreMarketAsset } from "@/lib/scoring";
import { probeEvmToken } from "@/lib/onchain";
import { fetchWithTimeout } from "@/lib/fetch-timeout";
import type { DexInspection, FearGreed, GlobalMetrics, MarketAsset, MarketOverview } from "@/lib/types";

const DEFAULT_BASE_URL = "https://pro-api.coinmarketcap.com";
const CACHE_TTL_MS = 60_000;
const MAX_CACHE_ITEMS = 250;

type CmcStatus = {
  timestamp?: string;
  error_code?: number | string;
  error_message?: string | null;
  elapsed?: number;
  credit_count?: number;
};

type CmcResponse<T> = {
  status?: CmcStatus;
  data: T;
};

type CmcListing = {
  id: number;
  name: string;
  symbol: string;
  slug: string;
  cmc_rank: number;
  circulating_supply?: number;
  last_updated: string;
  quote: {
    USD: {
      price: number;
      volume_24h: number;
      volume_change_24h?: number;
      percent_change_1h?: number;
      percent_change_24h?: number;
      percent_change_7d?: number;
      market_cap: number;
      last_updated: string;
    };
  };
};

const cache = new Map<string, { expiresAt: number; value: unknown }>();

export class CmcError extends Error {
  statusCode: number;
  upstreamMessage?: string;

  constructor(message: string, statusCode = 500, upstreamMessage?: string) {
    super(message);
    this.name = "CmcError";
    this.statusCode = statusCode;
    this.upstreamMessage = upstreamMessage;
  }
}

export async function getMarketOverview(limit = 30): Promise<MarketOverview> {
  const safeLimit = Math.min(Math.max(limit, 5), 100);
  const [listingsResult, fearResult, globalResult] = await Promise.allSettled([
    cmcGet<CmcListing[]>("/v1/cryptocurrency/listings/latest", {
      start: "1",
      limit: String(safeLimit),
      convert: "USD",
      sort: "market_cap"
    }),
    getFearGreed(),
    getGlobalMetrics()
  ]);

  if (listingsResult.status === "rejected") {
    throw listingsResult.reason;
  }

  const fearGreed = fearResult.status === "fulfilled" ? fearResult.value : null;
  const globalMetrics = globalResult.status === "fulfilled" ? globalResult.value : null;
  const assets = listingsResult.value.data.map((item) => mapListing(item, fearGreed));
  const degraded = fearResult.status === "rejected" || globalResult.status === "rejected";

  return {
    assets,
    fearGreed,
    globalMetrics,
    status: {
      provider: "coinmarketcap",
      timestamp: listingsResult.value.status?.timestamp ?? new Date().toISOString(),
      creditCount: listingsResult.value.status?.credit_count,
      degraded,
      message: degraded ? "Market list loaded, but one supporting CMC endpoint was unavailable." : undefined
    }
  };
}

export async function getAssetBySymbol(symbol: string): Promise<{
  asset: MarketAsset;
  fearGreed: FearGreed | null;
  globalMetrics: GlobalMetrics | null;
}> {
  const normalized = normalizeSymbol(symbol);
  const [quoteResult, fearResult, globalResult] = await Promise.allSettled([
    getQuoteBySymbol(normalized),
    getFearGreed(),
    getGlobalMetrics()
  ]);

  const fearGreed = fearResult.status === "fulfilled" ? fearResult.value : null;
  const globalMetrics = globalResult.status === "fulfilled" ? globalResult.value : null;

  if (quoteResult.status === "fulfilled") {
    return {
      asset: withFreshScore(quoteResult.value, fearGreed),
      fearGreed,
      globalMetrics
    };
  }

  const overview = await getMarketOverview(100);
  const found = overview.assets.find((asset) => asset.symbol === normalized);
  if (!found) {
    throw new CmcError(`CoinMarketCap did not return ${normalized}. Try a top liquid symbol or check the ticker.`, 404);
  }

  return {
    asset: withFreshScore(found, fearGreed),
    fearGreed,
    globalMetrics
  };
}

export async function getDexInspection(networkSlug: string, contractAddress: string): Promise<DexInspection> {
  const network = networkSlug.trim().toLowerCase() || "ethereum";
  const contract = contractAddress.trim();

  if (!/^0x[a-fA-F0-9]{40}$/.test(contract) && network !== "solana") {
    return {
      contractAddress: contract,
      networkSlug: network,
      chainProbe: null,
      token: null,
      pools: null,
      security: null,
      status: "error",
      message: "Enter a valid EVM contract address, or switch the network slug for non-EVM checks.",
      warnings: ["Contract address did not match the expected EVM format."]
    };
  }

  const params = {
    network_slug: network,
    contract_address: contract
  };

  const [token, pools, security, chainProbe] = await Promise.allSettled([
    cmcGet<unknown>("/v1/dex/token", params),
    cmcGet<unknown>("/v1/dex/token/pools", params),
    cmcGet<unknown>("/v1/dex/security/detail", params),
    network === "solana" ? Promise.resolve(null) : probeEvmToken(contract)
  ]);

  const cmcResults = [token, pools, security];
  const failed = cmcResults.filter((result) => result.status === "rejected");
  const warnings = cmcResults.flatMap((result) => {
    if (result.status === "fulfilled") return [];
    if (result.reason instanceof CmcError) {
      return [result.reason.upstreamMessage ?? result.reason.message];
    }
    return [result.reason instanceof Error ? result.reason.message : "A CMC DEX request failed."];
  });
  const liveProbe = chainProbe.status === "fulfilled" ? chainProbe.value : null;
  if (chainProbe.status === "rejected") {
    warnings.push(chainProbe.reason instanceof Error ? chainProbe.reason.message : "Direct RPC token probe failed.");
  }
  const uniqueWarnings = Array.from(new Set(warnings));

  return {
    contractAddress: contract,
    networkSlug: network,
    chainProbe: liveProbe,
    token: token.status === "fulfilled" ? token.value.data : null,
    pools: pools.status === "fulfilled" ? pools.value.data : null,
    security: security.status === "fulfilled" ? security.value.data : null,
    status: failed.length === 0 && (!liveProbe || liveProbe.status !== "error") ? "ready" : "limited",
    message:
      failed.length === 0
        ? liveProbe
          ? "CMC DEX data loaded and direct RPC probe completed."
          : "CMC DEX token, pool, and security data loaded."
        : liveProbe
          ? "Direct RPC probe completed; one or more CMC DEX endpoints were limited."
          : "One or more CMC DEX endpoints were limited by plan access or upstream availability.",
    warnings: uniqueWarnings
  };
}

function withFreshScore(asset: MarketAsset, fearGreed: FearGreed | null): MarketAsset {
  const scored = scoreMarketAsset(asset, fearGreed);
  return {
    ...asset,
    ...scored
  };
}

async function getQuoteBySymbol(symbol: string): Promise<MarketAsset> {
  const result = await cmcGet<Record<string, CmcListing[] | CmcListing>>("/v2/cryptocurrency/quotes/latest", {
    symbol,
    convert: "USD"
  });
  const item = result.data[symbol];
  const listing = Array.isArray(item) ? item[0] : item;

  if (!listing) {
    throw new CmcError(`No quote returned for ${symbol}.`, 404);
  }

  return mapListing(listing, null);
}

async function getFearGreed(): Promise<FearGreed> {
  const response = await cmcGet<{
    value: number;
    value_classification: string;
    update_time?: string;
    timestamp?: string;
  }>("/v3/fear-and-greed/latest", {});

  return {
    value: Number(response.data.value),
    classification: response.data.value_classification,
    lastUpdated: response.data.update_time ?? response.data.timestamp ?? response.status?.timestamp ?? new Date().toISOString()
  };
}

async function getGlobalMetrics(): Promise<GlobalMetrics> {
  const response = await cmcGet<{
    quote: {
      USD: {
        total_market_cap: number;
        total_volume_24h: number;
        altcoin_volume_24h?: number;
      };
    };
    btc_dominance: number;
    eth_dominance: number;
    last_updated?: string;
  }>("/v1/global-metrics/quotes/latest", { convert: "USD" });

  return {
    btcDominance: Number(response.data.btc_dominance),
    ethDominance: Number(response.data.eth_dominance),
    totalMarketCap: Number(response.data.quote.USD.total_market_cap),
    totalVolume24h: Number(response.data.quote.USD.total_volume_24h),
    altcoinVolume24h: response.data.quote.USD.altcoin_volume_24h,
    lastUpdated: response.data.last_updated ?? response.status?.timestamp ?? new Date().toISOString()
  };
}

function mapListing(item: CmcListing, fearGreed: FearGreed | null): MarketAsset {
  const usd = item.quote.USD;
  const base = {
    id: item.id,
    name: item.name,
    symbol: item.symbol,
    slug: item.slug,
    cmcRank: item.cmc_rank,
    price: Number(usd.price),
    volume24h: Number(usd.volume_24h),
    marketCap: Number(usd.market_cap),
    circulatingSupply: item.circulating_supply,
    percentChange1h: Number(usd.percent_change_1h ?? 0),
    percentChange24h: Number(usd.percent_change_24h ?? 0),
    percentChange7d: Number(usd.percent_change_7d ?? 0),
    volumeChange24h: usd.volume_change_24h,
    lastUpdated: usd.last_updated ?? item.last_updated
  };
  const score = scoreMarketAsset(base, fearGreed);

  return {
    ...base,
    ...score
  };
}

async function cmcGet<T>(path: string, params: Record<string, string>) {
  const query = new URLSearchParams(params);
  const cacheKey = `${path}?${query.toString()}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value as CmcResponse<T>;
  }

  const apiKey = process.env.COINMARKETCAP_API_KEY;
  if (!apiKey) {
    throw new CmcError("CoinMarketCap API key is missing. Set COINMARKETCAP_API_KEY in .env.local.", 500);
  }

  const baseUrl = process.env.COINMARKETCAP_BASE_URL ?? DEFAULT_BASE_URL;
  const url = new URL(path, baseUrl);
  url.search = query.toString();

  const response = await fetchWithTimeout(url, {
    headers: {
      Accept: "application/json",
      "X-CMC_PRO_API_KEY": apiKey
    },
    next: { revalidate: 60 }
  });
  const payload = (await response.json().catch(() => null)) as CmcResponse<T> | null;

  if (!response.ok || !payload) {
    throw new CmcError(
      `CoinMarketCap request failed for ${path}.`,
      response.status,
      payload?.status?.error_message ?? response.statusText
    );
  }

  const cmcErrorCode = Number(payload.status?.error_code ?? 0);
  if (cmcErrorCode !== 0) {
    throw new CmcError(
      `CoinMarketCap returned an error for ${path}.`,
      502,
      payload.status?.error_message ?? "Unknown CMC error"
    );
  }

  cache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    value: payload
  });
  pruneCache();

  return payload;
}

function normalizeSymbol(symbol: string) {
  return symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
}

function pruneCache() {
  const now = Date.now();
  for (const [key, item] of cache) {
    if (item.expiresAt <= now || cache.size > MAX_CACHE_ITEMS) {
      cache.delete(key);
    }
  }
}
