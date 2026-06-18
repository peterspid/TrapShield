# TrapShield AI

TrapShield AI is a crypto market risk workbench for detecting fake breakouts, liquidity traps, and unsafe on-chain execution conditions before a trader enters.

## Product Goal

The app does not issue simple buy or sell calls. It behaves like a risk analyst:

- Fetch live market data from CoinMarketCap on the server.
- Score breakout strength, trap probability, market pressure, and execution risk.
- Explain the signal with deterministic features plus an optional OpenAI reasoning layer.
- Expose a separate on-chain guard for wallet state, live RPC status, and DEX token/security checks when a contract address is supplied.

## Main Workflows

1. **Dashboard**
   View live market conditions, CMC status, fear and greed, BTC dominance, and the current highest-risk assets.

2. **Scanner**
   Filter a live CMC market list by symbol and risk class. Use it to find assets where price action, volume, and sentiment are misaligned.

3. **Analyzer**
   Submit an asset symbol, breakout price, and strategy direction. TrapShield returns:
   - Signal
   - Real breakout probability
   - Fake breakout probability
   - Risk score
   - Entry, stop, and target zones
   - Feature-level reasoning
   - AI narrative when the OpenAI API is available

4. **On-chain Guard**
   Read live chain status from an RPC endpoint, connect a browser wallet, inspect a DEX contract through CoinMarketCap DEX endpoints, generate a signable TrapShield attestation for the latest risk decision, and optionally publish the attestation hash to the TrapShield recorder contract.

## Production Notes

- CoinMarketCap and OpenAI keys stay server-side in `.env.local`.
- The browser only sees public RPC configuration and wallet-provider requests.
- CMC API calls use the production `https://pro-api.coinmarketcap.com` base URL and the `X-CMC_PRO_API_KEY` header.
- If a CMC plan does not permit a DEX endpoint, the UI reports the upstream limitation instead of showing fabricated data.
- If OpenAI is unavailable, deterministic scoring still returns a complete risk report.
- Analyzer reports are sealed server-side before they can be used for wallet attestations.
- API routes validate malformed input locally and include basic in-memory rate limits.
- `contracts/TrapShieldAttestation.sol` provides the optional on-chain event recorder for published attestation hashes.

## Environment

Copy `.env.example` to `.env.local` and set:

- `OPENAI_API_KEY`
- `OPENAI_MODEL`
- `COINMARKETCAP_API_KEY`
- `TRAPSHIELD_ATTESTATION_SECRET`
- `CHAIN_RPC_URL`
- `NEXT_PUBLIC_CHAIN_RPC_URL`
- `NEXT_PUBLIC_DEFAULT_CHAIN_ID`
- `NEXT_PUBLIC_ATTESTATION_CONTRACT_ADDRESS`
