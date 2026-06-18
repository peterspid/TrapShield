"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { Blocks, CheckCircle2, Copy, ExternalLink, Loader2, PlugZap, RefreshCw, Send, ShieldCheck, Wallet } from "lucide-react";
import { apiErrorMessage, readApiJson } from "@/lib/client-api";
import { formatNumber, shortAddress } from "@/lib/format";
import type { ChainStatus, DexInspection, TrapAnalysis } from "@/lib/types";

declare global {
  interface Window {
    ethereum?: {
      request<T = unknown>(args: { method: string; params?: unknown[] }): Promise<T>;
    };
  }
}

type ChainState =
  | { status: "loading" }
  | { status: "ready"; data: ChainStatus }
  | { status: "error"; message: string };

type WalletState =
  | { status: "disconnected" }
  | { status: "connected"; address: string; chainId: string }
  | { status: "error"; message: string };

type DexState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; data: DexInspection }
  | { status: "error"; message: string; detail?: string };

type AttestationState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; data: { id: string; hash: string; message: string; payload: unknown }; signature?: string }
  | { status: "error"; message: string };

type TransactionState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; hash: string }
  | { status: "error"; message: string };

const attestationContract = process.env.NEXT_PUBLIC_ATTESTATION_CONTRACT_ADDRESS?.trim();
const recorderConfigured = Boolean(attestationContract && /^0x[a-fA-F0-9]{40}$/.test(attestationContract));
const recorderMethodSelector = "0x6495b822";
const maxClientAnalysisAgeMs = 15 * 60 * 1000;

export function OnchainWorkbench() {
  const [chain, setChain] = useState<ChainState>({ status: "loading" });
  const [wallet, setWallet] = useState<WalletState>({ status: "disconnected" });
  const [network, setNetwork] = useState("ethereum");
  const [contract, setContract] = useState("");
  const [dex, setDex] = useState<DexState>({ status: "idle" });
  const [analysis, setAnalysis] = useState<TrapAnalysis | null>(null);
  const [attestation, setAttestation] = useState<AttestationState>({ status: "idle" });
  const [transaction, setTransaction] = useState<TransactionState>({ status: "idle" });
  const walletChainMismatch =
    wallet.status === "connected" && chain.status === "ready" && wallet.chainId !== chain.data.chainId;

  async function loadChain() {
    setChain({ status: "loading" });
    try {
      const response = await fetch("/api/onchain/status", { cache: "no-store" });
      const data = await readApiJson<ChainStatus>(response, "RPC status failed.");
      setChain({ status: "ready", data });
    } catch (error) {
      setChain({ status: "error", message: apiErrorMessage(error, "RPC status failed.").message });
    }
  }

  async function connectWallet() {
    if (!window.ethereum) {
      setWallet({ status: "error", message: "No browser wallet was detected." });
      return;
    }

    try {
      const accounts = await window.ethereum.request<string[]>({ method: "eth_requestAccounts" });
      const chainId = await window.ethereum.request<string>({ method: "eth_chainId" });
      if (!accounts[0]) {
        setWallet({ status: "error", message: "Wallet did not return an account." });
        return;
      }
      setWallet({ status: "connected", address: accounts[0], chainId: String(Number.parseInt(chainId, 16)) });
    } catch (error) {
      setWallet({ status: "error", message: error instanceof Error ? error.message : "Wallet connection failed." });
    }
  }

  async function inspectDex(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDex({ status: "loading" });
    try {
      const params = new URLSearchParams({ network, contract });
      const response = await fetch(`/api/dex?${params.toString()}`, { cache: "no-store" });
      const data = await readApiJson<DexInspection>(response, "DEX inspection failed.");
      setDex({ status: "ready", data });
    } catch (error) {
      const { message, detail } = apiErrorMessage(error, "DEX inspection failed.");
      setDex({ status: "error", message, detail });
    }
  }

  async function createAttestation() {
    if (!analysis) {
      setAttestation({ status: "error", message: "Run an analysis before creating an attestation." });
      return;
    }
    if (!isSealedAnalysis(analysis) || !isFreshClientAnalysis(analysis)) {
      setAttestation({ status: "error", message: "Run a fresh analysis before creating an attestation." });
      return;
    }
    if (wallet.status !== "connected") {
      setAttestation({ status: "error", message: "Connect a wallet before creating an attestation." });
      return;
    }
    setAttestation({ status: "loading" });
    try {
      const response = await fetch("/api/onchain/attestation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          analysis,
          walletAddress: wallet.address
        })
      });
      const data = await readApiJson<{ id: string; hash: string; message: string; payload: unknown }>(
        response,
        "Attestation failed."
      );
      setTransaction({ status: "idle" });
      setAttestation({ status: "ready", data });
    } catch (error) {
      setAttestation({ status: "error", message: apiErrorMessage(error, "Attestation failed.").message });
    }
  }

  async function signAttestation() {
    if (!window.ethereum || wallet.status !== "connected" || attestation.status !== "ready") return;
    try {
      const signature = await window.ethereum.request<string>({
        method: "personal_sign",
        params: [toHex(attestation.data.message), wallet.address]
      });
      setAttestation({ ...attestation, signature });
    } catch (error) {
      setAttestation({ status: "error", message: error instanceof Error ? error.message : "Wallet signature failed." });
    }
  }

  async function copyHash() {
    if (attestation.status !== "ready") return;
    await navigator.clipboard.writeText(attestation.data.hash).catch(() => {
      setAttestation({ status: "error", message: "Clipboard copy failed." });
    });
  }

  async function publishOnchain() {
    if (!window.ethereum || wallet.status !== "connected" || attestation.status !== "ready") {
      setTransaction({ status: "error", message: "Connect a wallet and create an attestation first." });
      return;
    }
    if (walletChainMismatch) {
      setTransaction({ status: "error", message: "Switch the wallet to the RPC chain before publishing." });
      return;
    }
    if (!recorderConfigured || !attestationContract) {
      setTransaction({ status: "error", message: "Deploy the TrapShield recorder contract and set its address first." });
      return;
    }

    try {
      setTransaction({ status: "loading" });
      const hash = await window.ethereum.request<string>({
        method: "eth_sendTransaction",
        params: [
          {
            from: wallet.address,
            to: attestationContract,
            value: "0x0",
            data: encodeRecordAttestationCall(attestation.data.hash)
          }
        ]
      });
      setTransaction({ status: "ready", hash });
    } catch (error) {
      setTransaction({ status: "error", message: error instanceof Error ? error.message : "On-chain publish failed." });
    }
  }

  useEffect(() => {
    void loadChain();
    const saved = window.localStorage.getItem("trapshield:last-analysis");
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as TrapAnalysis;
        setAnalysis(isSealedAnalysis(parsed) ? parsed : null);
      } catch {
        setAnalysis(null);
      }
    }
  }, []);

  return (
    <div className="page-stack">
      <section className="hero-workbench reveal" style={{ "--i": 0 } as React.CSSProperties}>
        <div className="hero-copy">
          <span className="hero-kicker">On-chain guard</span>
          <h1 className="hero-title">Bind the risk report to a wallet action.</h1>
          <p className="hero-lede">
            Check live chain conditions, inspect a token contract through CMC DEX data, and sign a TrapShield risk
            attestation before execution.
          </p>
          <div className="hero-actions">
            <button className="btn btn-primary" type="button" onClick={() => void connectWallet()}>
              <Wallet size={17} aria-hidden="true" />
              {wallet.status === "connected" ? shortAddress(wallet.address) : "Connect wallet"}
            </button>
            <button className="btn btn-subtle" type="button" onClick={() => void loadChain()}>
              <RefreshCw size={16} aria-hidden="true" />
              Refresh RPC
            </button>
          </div>
        </div>

        <div className="command-panel">
          <div className="command-row">
            <span>chain</span>
            <strong>{chain.status === "ready" ? chain.data.chainId : "-"}</strong>
          </div>
          <div className="command-row">
            <span>block</span>
            <strong>{chain.status === "ready" ? chain.data.blockNumber : "-"}</strong>
          </div>
          <div className="command-row">
            <span>gas</span>
            <strong>{chain.status === "ready" ? `${chain.data.gasPriceGwei} gwei` : "-"}</strong>
          </div>
        </div>
      </section>

      {wallet.status === "error" ? (
        <section className="alert" data-tone="danger" role="alert" aria-live="assertive">
          <strong>Wallet did not connect.</strong>
          <span>{wallet.message}</span>
        </section>
      ) : null}

      {walletChainMismatch ? (
        <section className="alert" data-tone="danger" role="alert" aria-live="assertive">
          <strong>Wallet network mismatch.</strong>
          <span>
            Wallet chain {wallet.chainId} does not match the RPC chain {chain.data.chainId}. Switch the wallet network before
            signing a TrapShield attestation.
          </span>
        </section>
      ) : null}

      <section className="work-grid reveal" style={{ "--i": 1 } as React.CSSProperties}>
        <div className="panel">
          <div className="panel-header">
            <div>
              <span className="panel-kicker">Live RPC</span>
              <h2 className="panel-title">Execution state</h2>
            </div>
            <PlugZap color="var(--color-accent)" aria-hidden="true" />
          </div>
          <div className="panel-inner">
            {chain.status === "loading" ? <div className="skeleton" /> : null}
            {chain.status === "error" ? (
              <div className="alert" data-tone="danger" role="alert" aria-live="assertive">
                <strong>RPC status failed.</strong>
                <span>{chain.message}</span>
              </div>
            ) : null}
            {chain.status === "ready" ? (
              <div className="zones">
                <div className="zone">
                  <span>Chain ID</span>
                  <strong>{chain.data.chainId}</strong>
                </div>
                <div className="zone">
                  <span>Latest block</span>
                  <strong>{chain.data.blockNumber}</strong>
                </div>
                <div className="zone">
                  <span>Gas price</span>
                  <strong>{chain.data.gasPriceGwei} gwei</strong>
                </div>
                <div className="zone">
                  <span>RPC</span>
                  <strong>{chain.data.rpcUrl}</strong>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div>
              <span className="panel-kicker">Wallet</span>
              <h2 className="panel-title">{wallet.status === "connected" ? shortAddress(wallet.address) : "Not connected"}</h2>
            </div>
            <Wallet color="var(--color-accent)" aria-hidden="true" />
          </div>
          <div className="panel-inner">
            <div className="zones">
              <div className="zone">
                <span>Address</span>
                <strong>{wallet.status === "connected" ? shortAddress(wallet.address) : "-"}</strong>
              </div>
              <div className="zone">
                <span>Wallet chain</span>
                <strong>{wallet.status === "connected" ? wallet.chainId : "-"}</strong>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="panel reveal" style={{ "--i": 2 } as React.CSSProperties}>
        <div className="panel-header">
          <div>
            <span className="panel-kicker">CMC DEX</span>
            <h2 className="panel-title">Token contract inspection</h2>
          </div>
          <Blocks color="var(--color-accent)" aria-hidden="true" />
        </div>
        <form className="panel-inner" onSubmit={inspectDex} aria-busy={dex.status === "loading"}>
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Network slug</span>
              <input
                id="dex-network"
                value={network}
                onChange={(event) => setNetwork(event.target.value)}
                placeholder="ethereum"
                aria-describedby="dex-network-help"
              />
              <span id="dex-network-help" className="field-help">CMC network slug.</span>
            </label>
            <label className="field">
              <span className="field-label">Contract address</span>
              <input
                id="dex-contract"
                value={contract}
                onChange={(event) => setContract(event.target.value)}
                placeholder="0x..."
                aria-describedby="dex-contract-help"
              />
              <span id="dex-contract-help" className="field-help">Used for direct RPC bytecode checks and CMC DEX context.</span>
            </label>
          </div>
          <div className="hero-actions" style={{ marginBlockStart: "var(--space-lg)" }}>
            <button
              className="btn btn-primary"
              type="submit"
              disabled={dex.status === "loading"}
              title={dex.status === "loading" ? "Token inspection is running." : undefined}
            >
              {dex.status === "loading" ? <Loader2 size={17} aria-hidden="true" /> : <ShieldCheck size={17} aria-hidden="true" />}
              Inspect token
            </button>
          </div>
        </form>

        {dex.status === "error" ? (
          <div className="panel-inner">
            <div className="alert" data-tone="danger" role="alert" aria-live="assertive">
              <strong>DEX inspection did not complete.</strong>
              <span>{dex.message}</span>
              {dex.detail ? <span className="muted">{dex.detail}</span> : null}
            </div>
          </div>
        ) : null}

        {dex.status === "ready" ? (
          <div className="panel-inner">
            <div className="alert">
              <strong>{dex.data.status === "ready" ? "Contract inspection completed." : "Contract inspection is partially limited."}</strong>
              <span>{dex.data.message}</span>
            </div>
            <DexInspectionSummary inspection={dex.data} />
          </div>
        ) : null}
      </section>

      <section className="panel reveal" style={{ "--i": 3 } as React.CSSProperties}>
        <div className="panel-header">
          <div>
            <span className="panel-kicker">Attestation</span>
            <h2 className="panel-title">{analysis ? `${analysis.asset.symbol} ${analysis.signal}` : "No analysis loaded"}</h2>
          </div>
          <ShieldCheck color="var(--color-accent)" aria-hidden="true" />
        </div>
        <div className="panel-inner">
          {analysis ? (
            <div className="zones">
              <div className="zone">
                <span>Trap probability</span>
                <strong>{analysis.fakeBreakoutProbability}%</strong>
              </div>
              <div className="zone">
                <span>Risk score</span>
                <strong>{analysis.riskScore}/100</strong>
              </div>
              <div className="zone">
                <span>Generated</span>
                <strong>{new Date(analysis.generatedAt).toLocaleString()}</strong>
              </div>
            </div>
          ) : (
            <div className="alert">
              <strong>Run an analyzer report first.</strong>
              <span>The latest TrapShield report becomes the payload for a wallet signature.</span>
              <Link className="btn btn-subtle" href="/analyze">
                Open analyzer
                <ExternalLink size={16} aria-hidden="true" />
              </Link>
            </div>
          )}

          <div className="hero-actions" style={{ marginBlockStart: "var(--space-lg)" }}>
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => void createAttestation()}
              disabled={!analysis || wallet.status !== "connected" || attestation.status === "loading"}
              title={wallet.status !== "connected" ? "Connect a wallet before creating an attestation." : undefined}
            >
              {attestation.status === "loading" ? <Loader2 size={17} aria-hidden="true" /> : <ShieldCheck size={17} aria-hidden="true" />}
              Create attestation
            </button>
            <button
              className="btn btn-subtle"
              type="button"
              onClick={() => void signAttestation()}
              disabled={wallet.status !== "connected" || attestation.status !== "ready" || walletChainMismatch}
            >
              <Wallet size={17} aria-hidden="true" />
              Sign message
            </button>
          </div>

          {attestation.status === "error" ? (
            <div
              className="alert"
              data-tone="danger"
              role="alert"
              aria-live="assertive"
              style={{ marginBlockStart: "var(--space-lg)" }}
            >
              <strong>Attestation failed.</strong>
              <span>{attestation.message}</span>
            </div>
          ) : null}

          {attestation.status === "ready" ? (
            <div className="alert" style={{ marginBlockStart: "var(--space-lg)" }}>
              <strong>{attestation.data.id}</strong>
              <span className="mono">{attestation.data.hash}</span>
              <div className="hero-actions">
                <button className="copy-action" type="button" onClick={() => void copyHash()}>
                  <Copy size={15} aria-hidden="true" />
                  Copy hash
                </button>
                <button
                  className="copy-action"
                  type="button"
                  onClick={() => void publishOnchain()}
                  disabled={transaction.status === "loading" || wallet.status !== "connected" || walletChainMismatch || !recorderConfigured}
                  title={!recorderConfigured ? "Deploy the TrapShield recorder contract and set the recorder address." : undefined}
                >
                  {transaction.status === "loading" ? <Loader2 size={15} aria-hidden="true" /> : <Send size={15} aria-hidden="true" />}
                  Publish on-chain
                </button>
              </div>
              {attestation.signature ? (
                <span className="mono">Signature: {shortAddress(attestation.signature)}</span>
              ) : null}
              {!recorderConfigured ? (
                <span className="muted">Deploy the recorder contract to enable on-chain hash publication.</span>
              ) : null}
              {transaction.status === "ready" ? <span className="mono">Transaction: {shortAddress(transaction.hash)}</span> : null}
              {transaction.status === "error" ? <span className="muted">{transaction.message}</span> : null}
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}

function toHex(message: string) {
  return `0x${Array.from(new TextEncoder().encode(message))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")}`;
}

function isSealedAnalysis(value: TrapAnalysis | null): value is TrapAnalysis {
  return Boolean(
    value &&
      /^trap-analysis-[a-f0-9]{16}$/.test(value.analysisId) &&
      /^0x[a-f0-9]{64}$/.test(value.verificationHash)
  );
}

function isFreshClientAnalysis(analysis: TrapAnalysis) {
  const generatedAtMs = Date.parse(analysis.generatedAt);
  if (!Number.isFinite(generatedAtMs)) return false;
  return Date.now() - generatedAtMs <= maxClientAnalysisAgeMs;
}

function encodeRecordAttestationCall(hash: string) {
  return `${recorderMethodSelector}${hash.replace(/^0x/, "")}`;
}

function DexInspectionSummary({ inspection }: { inspection: DexInspection }) {
  const probe = inspection.chainProbe;

  return (
    <div className="page-stack" style={{ gap: "var(--space-lg)", marginBlockStart: "var(--space-lg)" }}>
      <div className="zones">
        <div className="zone">
          <span>Direct RPC</span>
          <strong>{probe ? probe.status : "not available"}</strong>
        </div>
        <div className="zone">
          <span>Bytecode</span>
          <strong>{probe?.hasCode ? `${formatNumber(probe.codeSizeBytes, 0)} bytes` : "not found"}</strong>
        </div>
        <div className="zone">
          <span>Token</span>
          <strong>{probe?.symbol ?? probe?.name ?? "unresolved"}</strong>
        </div>
        <div className="zone">
          <span>Decimals</span>
          <strong>{probe?.decimals ?? "unresolved"}</strong>
        </div>
      </div>

      {probe ? (
        <ul className="feature-list" aria-label="Direct RPC token checks">
          <InspectionRow label="Contract bytecode" value={probe.message} ready={probe.hasCode} />
          <InspectionRow label="ERC-20 name" value={probe.name ?? "Name call unavailable"} ready={Boolean(probe.name)} />
          <InspectionRow label="ERC-20 symbol" value={probe.symbol ?? "Symbol call unavailable"} ready={Boolean(probe.symbol)} />
          <InspectionRow
            label="Total supply"
            value={probe.totalSupply ? `${probe.totalSupply} raw units` : "Supply call unavailable"}
            ready={Boolean(probe.totalSupply)}
          />
        </ul>
      ) : null}

      <div className="zones">
        <div className="zone">
          <span>CMC token details</span>
          <strong>{inspection.token ? "loaded" : "limited"}</strong>
        </div>
        <div className="zone">
          <span>CMC pools</span>
          <strong>{inspection.pools ? "loaded" : "limited"}</strong>
        </div>
        <div className="zone">
          <span>CMC security</span>
          <strong>{inspection.security ? "loaded" : "limited"}</strong>
        </div>
      </div>

      {inspection.warnings.length > 0 ? (
        <div className="alert" data-tone="danger" role="alert" aria-live="polite">
          <strong>Limited upstream coverage</strong>
          {inspection.warnings.slice(0, 3).map((warning, index) => (
            <span key={`${warning}-${index}`}>{warning}</span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function InspectionRow({ label, value, ready }: { label: string; value: string; ready: boolean }) {
  return (
    <li className="feature-item">
      <span className="feature-icon" data-state={ready ? "positive" : "warning"}>
        <CheckCircle2 size={16} aria-hidden="true" />
      </span>
      <span>
        <strong>{label}</strong>
        <br />
        <span className="muted">{value}</span>
      </span>
      <span className="mono">{ready ? "OK" : "CHECK"}</span>
    </li>
  );
}
