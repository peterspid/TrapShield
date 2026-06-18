import assert from "node:assert/strict";
import test from "node:test";
import { POST as analyzePost } from "../src/app/api/analyze/route";
import { GET as dexGet } from "../src/app/api/dex/route";
import { GET as marketGet } from "../src/app/api/market/route";
import { GET as healthGet } from "../src/app/api/health/route";
import { POST as attestationPost } from "../src/app/api/onchain/attestation/route";
import { checkRateLimit } from "../src/lib/rate-limit";
import { sealTrapAnalysis, verifyTrapAnalysis } from "../src/lib/onchain";
import type { TrapAnalysis } from "../src/lib/types";

process.env.TRAPSHIELD_ATTESTATION_SECRET = "test-attestation-secret-with-32-characters";
delete process.env.RATE_LIMIT_TRUST_PROXY_HEADERS;

test("market route rejects invalid limits before provider calls", async () => {
  const response = await marketGet(new Request("http://test.local/api/market?limit=abc"));
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.error, "Market limit was invalid.");
});

test("health route exposes configuration status without secrets", async () => {
  const response = await healthGet();
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.status, "ok");
  assert.equal(typeof body.services.coinMarketCapConfigured, "boolean");
  assert.equal(JSON.stringify(body).includes("sk-"), false);
});

test("analyze route rejects symbols that sanitize to empty", async () => {
  const response = await analyzePost(
    new Request("http://test.local/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ symbol: "___", direction: "LONG", timeframe: "SWING" })
    })
  );
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.error, "Analyze request was invalid.");
});

test("dex route rejects invalid EVM contracts with an HTTP error", async () => {
  const response = await dexGet(new Request("http://test.local/api/dex?network=ethereum&contract=abc"));
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.error, "Contract address was invalid.");
});

test("analysis sealing detects tampering", () => {
  const sealed = sealTrapAnalysis(makeAnalysis());
  const tampered = { ...sealed, riskScore: sealed.riskScore + 1 };

  assert.equal(verifyTrapAnalysis(sealed), true);
  assert.equal(verifyTrapAnalysis(tampered), false);
});

test("attestation route rejects forged minimal analysis payloads", async () => {
  const response = await attestationPost(
    new Request("http://test.local/api/onchain/attestation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        analysis: { asset: { symbol: "FAKE" }, signal: "ENTER_ON_RETEST", fakeBreakoutProbability: 1 },
        walletAddress: "0x0000000000000000000000000000000000000000"
      })
    })
  );

  assert.equal(response.status, 400);
});

test("attestation route rejects a tampered sealed analysis", async () => {
  const sealed = sealTrapAnalysis(makeAnalysis());
  const response = await attestationPost(
    new Request("http://test.local/api/onchain/attestation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        analysis: { ...sealed, riskScore: 99 },
        walletAddress: "0x0000000000000000000000000000000000000000"
      })
    })
  );
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.error, "TrapShield analysis verification failed.");
});

test("attestation route requires a wallet-bound analysis", async () => {
  const sealed = sealTrapAnalysis(makeAnalysis());
  const response = await attestationPost(
    new Request("http://test.local/api/onchain/attestation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ analysis: sealed })
    })
  );
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.error, "Attestation request was invalid.");
});

test("attestation route rejects stale sealed analyses", async () => {
  const sealed = sealTrapAnalysis(makeAnalysis(new Date(Date.now() - 20 * 60 * 1000).toISOString()));
  const response = await attestationPost(
    new Request("http://test.local/api/onchain/attestation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        analysis: sealed,
        walletAddress: "0x0000000000000000000000000000000000000000"
      })
    })
  );
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.error, "TrapShield analysis verification failed.");
});

test("default rate limiter ignores spoofed proxy headers", () => {
  const prefix = `spoof-test-${Date.now()}`;
  const first = checkRateLimit(
    new Request("http://test.local/api/dex", {
      headers: { "x-forwarded-for": "203.0.113.10", "user-agent": "node-test" }
    }),
    { keyPrefix: prefix, limit: 1, windowMs: 60_000 }
  );
  const second = checkRateLimit(
    new Request("http://test.local/api/dex", {
      headers: { "x-forwarded-for": "203.0.113.11", "user-agent": "node-test" }
    }),
    { keyPrefix: prefix, limit: 1, windowMs: 60_000 }
  );

  assert.equal(first.ok, true);
  assert.equal(second.ok, false);
});

function makeAnalysis(generatedAt = new Date().toISOString()): TrapAnalysis {
  return {
    analysisId: "unsealed",
    verificationHash: "unsealed",
    asset: {
      id: 1,
      name: "Bitcoin",
      symbol: "BTC",
      slug: "bitcoin",
      cmcRank: 1,
      price: 100000,
      volume24h: 1_000_000_000,
      marketCap: 2_000_000_000_000,
      circulatingSupply: 19_000_000,
      percentChange1h: 1,
      percentChange24h: 2,
      percentChange7d: 3,
      volumeChange24h: 4,
      lastUpdated: "2026-06-18T00:00:00.000Z",
      trapScore: 30,
      breakoutScore: 70,
      riskLevel: "LOW"
    },
    signal: "ENTER_ON_RETEST",
    realBreakoutProbability: 70,
    fakeBreakoutProbability: 30,
    confidence: "High",
    riskLevel: "LOW",
    riskScore: 30,
    breakoutStrength: 70,
    entryZone: "$99,000 - $101,000",
    stopLoss: "$95,000",
    target: "$110,000",
    features: [
      {
        key: "volume_quality",
        label: "Volume quality",
        value: "8% of market cap",
        scoreImpact: -10,
        state: "positive"
      }
    ],
    reasoning: ["Volume quality: 8% of market cap"],
    aiNarrative: "BTC has enough confirmation to plan a retest entry with a defined invalidation level.",
    modelStatus: "deterministic-fallback",
    generatedAt
  };
}
