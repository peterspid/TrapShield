"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Crosshair, RefreshCw, Search } from "lucide-react";
import { RiskPill } from "@/components/status-pill";
import { apiErrorMessage, readApiJson } from "@/lib/client-api";
import { formatCurrency, formatNumber, formatPercent } from "@/lib/format";
import type { MarketOverview, RiskLevel } from "@/lib/types";

type ScannerState =
  | { status: "loading" }
  | { status: "ready"; data: MarketOverview }
  | { status: "error"; message: string; detail?: string };

const riskOptions: Array<RiskLevel | "ALL"> = ["ALL", "LOW", "MEDIUM", "HIGH", "CRITICAL"];

export function MarketScanner() {
  const [state, setState] = useState<ScannerState>({ status: "loading" });
  const [query, setQuery] = useState("");
  const [risk, setRisk] = useState<RiskLevel | "ALL">("ALL");

  async function loadScanner() {
    setState({ status: "loading" });
    try {
      const response = await fetch("/api/market?limit=75", { cache: "no-store" });
      const data = await readApiJson<MarketOverview>(response, "Scanner data failed.");
      setState({ status: "ready", data });
    } catch (error) {
      const { message, detail } = apiErrorMessage(error, "Scanner data failed.");
      setState({ status: "error", message, detail });
    }
  }

  useEffect(() => {
    void loadScanner();
  }, []);

  const filtered = useMemo(() => {
    if (state.status !== "ready") return [];
    const normalized = query.trim().toUpperCase();
    return state.data.assets
      .filter((asset) => {
        const matchesQuery =
          !normalized || asset.symbol.includes(normalized) || asset.name.toUpperCase().includes(normalized);
        const matchesRisk = risk === "ALL" || asset.riskLevel === risk;
        return matchesQuery && matchesRisk;
      })
      .sort((a, b) => b.trapScore - a.trapScore);
  }, [query, risk, state]);

  return (
    <div className="page-stack">
      <section className="hero-workbench reveal" style={{ "--i": 0 } as React.CSSProperties}>
        <div className="hero-copy">
          <span className="hero-kicker">Scanner</span>
          <h1 className="hero-title">Find pressure before the breakout fails.</h1>
          <p className="hero-lede">
            Filter the live CMC market list by ticker and risk class. TrapShield ranks the assets where price extension,
            volume quality, and sentiment are most misaligned.
          </p>
        </div>
        <div className="command-panel">
          <div className="command-row">
            <span>rows</span>
            <strong>{state.status === "ready" ? filtered.length : "-"}</strong>
          </div>
          <div className="command-row">
            <span>sort</span>
            <strong>trap desc</strong>
          </div>
          <div className="command-row">
            <span>source</span>
            <strong>CMC latest</strong>
          </div>
        </div>
      </section>

      <section className="panel reveal" style={{ "--i": 1 } as React.CSSProperties} aria-busy={state.status === "loading"}>
        <div className="panel-header">
          <div>
            <span className="panel-kicker">Live universe</span>
            <h2 className="panel-title">Market risk table</h2>
          </div>
          <button className="btn btn-subtle" type="button" onClick={() => void loadScanner()}>
            <RefreshCw size={16} aria-hidden="true" />
            Refresh
          </button>
        </div>
        <div className="panel-inner">
          <div className="filters">
            <label className="field">
              <span className="field-label">Symbol or name</span>
              <span style={{ position: "relative" }}>
                <input
                  id="scanner-query"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="BTC, ETH, SOL"
                  aria-describedby="scanner-query-help"
                />
                <Search
                  size={16}
                  aria-hidden="true"
                  style={{ position: "absolute", right: "1rem", top: "50%", transform: "translateY(-50%)" }}
                />
              </span>
              <span id="scanner-query-help" className="field-help">Search runs locally after CMC data loads.</span>
            </label>
            <label className="field">
              <span className="field-label">Risk class</span>
              <select
                id="scanner-risk"
                value={risk}
                onChange={(event) => setRisk(event.target.value as RiskLevel | "ALL")}
                aria-describedby="scanner-risk-help"
              >
                {riskOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              <span id="scanner-risk-help" className="field-help">Risk comes from the TrapShield scoring engine.</span>
            </label>
          </div>
        </div>

        {state.status === "loading" && <div className="panel-inner"><div className="skeleton" /></div>}

        {state.status === "error" && (
          <div className="panel-inner">
            <div className="alert" data-tone="danger" role="alert" aria-live="assertive">
              <strong>Scanner data did not load.</strong>
              <span>{state.message}</span>
              {state.detail ? <span className="muted">{state.detail}</span> : null}
            </div>
          </div>
        )}

        {state.status === "ready" && (
          <table className="asset-table">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Asset</th>
                <th>Price</th>
                <th>Volume</th>
                <th>24h</th>
                <th>Breakout</th>
                <th>Trap</th>
                <th>Risk</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((asset) => (
                <tr key={asset.id}>
                  <td data-label="Rank" className="mono">
                    #{asset.cmcRank}
                  </td>
                  <td data-label="Asset">
                    <div className="asset-name">
                      <strong>{asset.symbol}</strong>
                      <span className="muted">{asset.name}</span>
                    </div>
                  </td>
                  <td data-label="Price">{formatCurrency(asset.price, 6)}</td>
                  <td data-label="Volume">{formatNumber(asset.volume24h)}</td>
                  <td data-label="24h">{formatPercent(asset.percentChange24h)}</td>
                  <td data-label="Breakout" className="mono">
                    {asset.breakoutScore}
                  </td>
                  <td data-label="Trap" className="mono">
                    {asset.trapScore}
                  </td>
                  <td data-label="Risk">
                    <RiskPill risk={asset.riskLevel} />
                  </td>
                  <td data-label="Action">
                    <Link className="btn btn-subtle" href={`/analyze?symbol=${asset.symbol}`}>
                      <Crosshair size={15} aria-hidden="true" />
                      Analyze
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
