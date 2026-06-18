<p align="center">
  <img src="./public/icon-192.png" width="96" alt="TrapShield AI logo" />
</p>

<h1 align="center">TrapShield AI</h1>

<p align="center">
  Crypto breakout-risk workbench for spotting liquidity traps, unsafe execution conditions, and stale on-chain context before a trader enters.
</p>

<p align="center">
  <a href="https://trapshield-ai.vercel.app">Live App</a>
  ·
  <a href="https://youtu.be/QgtQytEX9Ok">Demo Video</a>
  ·
  <a href="./PROJECT.md">Project Brief</a>
</p>

TrapShield AI is a crypto risk workbench for detecting fake breakouts, liquidity traps, and unsafe execution conditions before a trader enters a position.

It does not issue simple buy or sell calls. The app behaves like a risk analyst: it reads live CoinMarketCap market data, scores breakout quality, explains the risk drivers, checks on-chain contract state through RPC, and creates a wallet-signable risk attestation.

![TrapShield AI social preview](./public/og.svg)

## Demo

Watch the product walkthrough:

```text
https://youtu.be/QgtQytEX9Ok
```

Production app:

```text
https://trapshield-ai.vercel.app
```

## What The App Does

- **Market Dashboard**: shows live market cap, 24h volume, BTC dominance, Fear & Greed, lead asset movement, and the highest trap-pressure assets.
- **Scanner**: filters a live CoinMarketCap asset universe by symbol/name and TrapShield risk class.
- **Analyzer**: generates an explainable risk report for a symbol using live CMC quotes, market sentiment, feature scoring, and OpenAI reasoning.
- **On-chain Guard**: reads live RPC chain state, connects a browser wallet, probes EVM token bytecode and ERC-20 metadata, requests CMC DEX token/pool/security context, and creates a signable TrapShield attestation.

## Product Surfaces

| Surface | Purpose | Main signal |
| --- | --- | --- |
| Dashboard | Snapshot of broad market pressure and lead asset conditions | Market cap, volume, BTC dominance, Fear & Greed, trap watchlist |
| Scanner | Live asset universe sorted by TrapShield risk | Breakout score, trap score, risk class |
| Analyzer | Single-symbol explainable report | Signal, probabilities, zones, feature-level reasoning |
| On-chain Guard | Wallet/RPC/token inspection and report attestation | Chain state, contract probe, signable attestation hash |

## Core Outputs

For each analyzed asset, TrapShield returns:

- Signal: `ENTER_ON_RETEST`, `WAIT_FOR_RETEST`, `AVOID_TRAP`, or `MONITOR_ONLY`
- Real breakout probability
- Fake breakout probability
- Risk score and risk level
- Breakout strength
- Entry zone, stop loss, and target
- Feature-level reasoning
- AI narrative when OpenAI is available
- Deterministic fallback reasoning when OpenAI is unavailable
- Server verification hash used by the attestation endpoint
- 15-minute attestation freshness window for wallet-bound reports

## Tech Stack

- **Framework**: Next.js App Router, React, TypeScript
- **UI**: Tailwind CSS v4 tokens, Lucide icons, Recharts
- **Validation**: Zod request schemas on API routes
- **Market data**: CoinMarketCap Pro API
- **AI reasoning**: OpenAI Responses API with structured JSON output and deterministic fallback
- **On-chain checks**: JSON-RPC calls for chain status, bytecode, and ERC-20 metadata
- **Deployment**: Vercel production deployment

## Architecture

```text
Next.js App Router
  |
  |-- UI workbench
  |     |-- Dashboard
  |     |-- Scanner
  |     |-- Analyzer
  |     |-- On-chain Guard
  |
  |-- API routes
  |     |-- /api/market
  |     |-- /api/analyze
  |     |-- /api/dex
  |     |-- /api/health
  |     |-- /api/onchain/status
  |     |-- /api/onchain/attestation
  |
  |-- Services
        |-- CoinMarketCap market and DEX client
        |-- TrapShield scoring engine
        |-- OpenAI structured reasoning layer
        |-- Ethereum RPC chain and token probe
```

## Brand Assets

| Asset | File |
| --- | --- |
| Favicon | `public/favicon.svg` |
| App icon | `public/icon-192.png`, `public/icon-512.png` |
| Apple touch icon | `public/apple-touch-icon.png` |
| Open Graph preview | `public/og.svg` |
| Web manifest | `public/site.webmanifest` |

## Data Flow

1. The frontend requests market data from the app’s own API routes.
2. Server-side routes call CoinMarketCap with `X-CMC_PRO_API_KEY`.
3. The scoring engine computes momentum, volume quality, trend agreement, market sentiment, BTC dominance pressure, breakout score, and trap score.
4. The analyzer sends the structured risk facts to OpenAI for a concise reasoning narrative.
5. If OpenAI is unavailable, the deterministic scoring layer still returns a complete report.
6. The on-chain guard reads RPC chain ID, latest block, gas price, deployed bytecode, and ERC-20 metadata.
7. The analyzer seals the report with a dedicated server-side attestation secret.
8. The attestation endpoint verifies the seal, rejects stale reports, binds the payload to the wallet address and live chain block, hashes that context, and returns a wallet-signable message.

## Trust Boundaries

- Provider API keys never leave server-side routes.
- Browser code only sees `NEXT_PUBLIC_*` values and wallet-provider requests.
- Analyzer reports are sealed with `TRAPSHIELD_ATTESTATION_SECRET`.
- Attestations require a connected wallet address and a fresh sealed report.
- In-memory rate limits protect local/serverless instances; production should still use an edge or platform limiter for high-volume traffic.

## On-chain Behavior

TrapShield does not submit trades or move funds.

The current on-chain flow is:

- Read live chain state using `CHAIN_RPC_URL`
- Detect wallet account and chain through `window.ethereum`
- Warn when wallet chain and RPC chain do not match
- Probe contract bytecode with `eth_getCode`
- Read ERC-20 `name`, `symbol`, `decimals`, and `totalSupply` through `eth_call`
- Create a risk attestation payload bound to asset, signal, risk score, wallet address, chain ID, block number, and report expiry
- Ask the wallet to sign the attestation message with `personal_sign`
- Optionally publish the attestation hash through a zero-value wallet transaction to a deployed TrapShield recorder contract

The app rejects forged, tampered, walletless, or stale analysis payloads before creating an attestation. Reports expire after 15 minutes. Wallet signing proves the user signed the report; it is not the same as writing an attestation to a smart contract.
When `NEXT_PUBLIC_ATTESTATION_CONTRACT_ADDRESS` is configured, the on-chain guard can submit the hash to `contracts/TrapShieldAttestation.sol` through `recordAttestation(bytes32)`, which emits an `AttestationRecorded` event.

## CoinMarketCap Integration

The app uses CoinMarketCap Pro API endpoints for:

- `/v1/cryptocurrency/listings/latest`
- `/v2/cryptocurrency/quotes/latest`
- `/v3/fear-and-greed/latest`
- `/v1/global-metrics/quotes/latest`
- `/v1/dex/token`
- `/v1/dex/token/pools`
- `/v1/dex/security/detail`

If a DEX endpoint is limited by plan access or upstream availability, the app still completes the direct RPC probe and reports the CMC limitation clearly.

## Environment

Create `.env.local` from `.env.example`:

```bash
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o-mini
COINMARKETCAP_API_KEY=
COINMARKETCAP_BASE_URL=https://pro-api.coinmarketcap.com
TRAPSHIELD_ATTESTATION_SECRET=replace-with-a-random-32-plus-character-secret
CHAIN_RPC_URL=https://ethereum-rpc.publicnode.com
NEXT_PUBLIC_CHAIN_RPC_URL=https://ethereum-rpc.publicnode.com
NEXT_PUBLIC_DEFAULT_CHAIN_ID=1
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_ATTESTATION_CONTRACT_ADDRESS=
RATE_LIMIT_TRUST_PROXY_HEADERS=false
```

Only `NEXT_PUBLIC_*` values are exposed to the browser. OpenAI and CoinMarketCap keys stay server-side.
Set `TRAPSHIELD_ATTESTATION_SECRET` to a dedicated long random value in every environment; TrapShield no longer falls back to provider API keys for report sealing. Keep `RATE_LIMIT_TRUST_PROXY_HEADERS=false` unless your hosting platform overwrites proxy IP headers before requests reach the app.

## Local Development

Install dependencies:

```bash
npm install
```

Run the app:

```bash
npm run dev
```

Open:

```text
http://localhost:3000
```

If port `3000` is busy, run:

```bash
npm run dev -- --port 3010
```

## Production Deployment

Current Vercel production URL:

```text
https://trapshield-ai.vercel.app
```

Production environment variables are managed in Vercel. Keep `TRAPSHIELD_ATTESTATION_SECRET`, `OPENAI_API_KEY`, `COINMARKETCAP_API_KEY`, and `CHAIN_RPC_URL` configured in the Production environment before deploying.

## Verification

Run production checks:

```bash
npm run check
```

`npm run check` runs TypeScript, API hardening tests, a production build, and a production dependency audit. The same gate is configured in `.github/workflows/ci.yml` for GitHub Actions.

Check live API routes:

```bash
curl "http://localhost:3010/api/market?limit=5"
curl -X POST "http://localhost:3010/api/analyze" \
  -H "Content-Type: application/json" \
  -d "{\"symbol\":\"BTC\",\"direction\":\"LONG\",\"timeframe\":\"SWING\"}"
curl "http://localhost:3010/api/onchain/status"
curl "http://localhost:3010/api/health"
```

Check a live Ethereum contract probe:

```bash
curl "http://localhost:3010/api/dex?network=ethereum&contract=0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2"
```

## Project Structure

```text
src/app
  api/                  Server API routes
  analyze/              Analyzer route
  on-chain/             On-chain guard route
  scanner/              Market scanner route

src/components
  app-shell.tsx         Navigation and footer shell
  market-dashboard.tsx  Live dashboard
  market-scanner.tsx    Scanner table and filters
  analyzer-workbench.tsx
  onchain-workbench.tsx

src/lib
  cmc.ts                CoinMarketCap client
  scoring.ts            TrapShield risk engine
  openai.ts             Structured reasoning call
  onchain.ts            RPC status, token probe, attestation hash
  types.ts              Shared domain types

contracts
  TrapShieldAttestation.sol  Optional on-chain recorder for attestation hashes
```

## Production Notes

- Keep `.env.local` out of git.
- Use a dedicated `TRAPSHIELD_ATTESTATION_SECRET` with at least 32 characters; do not reuse provider API keys.
- Use a production RPC provider for reliability before deployment.
- Deploy `contracts/TrapShieldAttestation.sol` and set `NEXT_PUBLIC_ATTESTATION_CONTRACT_ADDRESS` to enable wallet-published on-chain attestations.
- CoinMarketCap DEX endpoint access depends on the active CMC plan.
- API routes include local validation, provider timeouts, and in-memory rate limits. The default limiter ignores spoofable proxy headers; enable `RATE_LIMIT_TRUST_PROXY_HEADERS=true` only behind a trusted proxy, and use an edge or platform rate limiter for multi-instance deployments.
- Security headers are configured in `next.config.mjs`; production CSP removes `unsafe-eval`, limits browser connections to the app origin, and sets HSTS. Set `NEXT_PUBLIC_SITE_URL` to the deployed origin before launch.
- The analyzer is a risk filter, not financial advice or automated trade execution.
- Wallet signing proves the user saw and signed a fresh wallet-bound risk report; it is not the same as submitting an on-chain transaction.
