"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Crosshair, Radar, RefreshCw, ShieldAlert } from "lucide-react";
import { MiniTrendChart } from "@/components/mini-trend-chart";
import { RiskPill, StatusDot } from "@/components/status-pill";
import { apiErrorMessage, readApiJson } from "@/lib/client-api";
import { formatCurrency, formatNumber, formatPercent } from "@/lib/format";
import type { MarketOverview } from "@/lib/types";

type LoadState =
  | { status: "loading" }
  | { status: "ready"; data: MarketOverview }
  | { status: "error"; message: string; detail?: string };

export function MarketDashboard() {
  const [state, setState] = useState<LoadState>({ status: "loading" });

  async function loadMarket() {
    setState({ status: "loading" });
    try {
      const response = await fetch("/api/market?limit=30", { cache: "no-store" });
      const data = await readApiJson<MarketOverview>(response, "Market data failed.");
      setState({ status: "ready", data });
    } catch (error) {
      const { message, detail } = apiErrorMessage(error, "Market data failed.");
      setState({ status: "error", message, detail });
    }
  }

  useEffect(() => {
    void loadMarket();
  }, []);

  const topRisk = useMemo(() => {
    if (state.status !== "ready") return [];
    return [...state.data.assets].sort((a, b) => b.trapScore - a.trapScore).slice(0, 5);
  }, [state]);

  const leadAsset = state.status === "ready" ? state.data.assets.find((asset) => asset.symbol === "BTC") ?? state.data.assets[0] : null;

  return (
    <div className="page-stack">
      <section className="hero-workbench reveal" style={{ "--i": 0 } as React.CSSProperties}>
        <div className="hero-copy">
          <span className="hero-kicker">CMC live risk workbench</span>
          <h1 className="hero-title">Detect the trap before the candle confirms it.</h1>
          <p className="hero-lede">
            TrapShield turns live CoinMarketCap data into breakout strength, fake pump probability, risk zones, and
            wallet-ready attestations.
          </p>
          <div className="hero-actions">
            <Link className="btn btn-primary" href="/analyze">
              <Crosshair size={17} aria-hidden="true" />
              Run analysis
            </Link>
            <Link className="btn btn-subtle" href="/scanner">
              <Radar size={17} aria-hidden="true" />
              Open scanner
            </Link>
          </div>
        </div>

        <aside className="command-panel" aria-label="Data provider status">
          <div className="command-row">
            <span>provider</span>
            <strong>CoinMarketCap</strong>
          </div>
          <div className="command-row">
            <span>status</span>
            {state.status === "ready" ? (
              <StatusDot state={state.data.status.degraded ? "warn" : "ok"} label={state.data.status.degraded ? "Degraded" : "Ready"} />
            ) : state.status === "error" ? (
              <StatusDot state="danger" label="Failed" />
            ) : (
              <RefreshCw size={16} aria-label="Loading" />
            )}
          </div>
          <div className="command-row">
            <span>fear/greed</span>
            <strong>{state.status === "ready" && state.data.fearGreed ? state.data.fearGreed.value : "-"}</strong>
          </div>
          <div className="command-row">
            <span>assets</span>
            <strong>{state.status === "ready" ? state.data.assets.length : "-"}</strong>
          </div>
        </aside>
      </section>

      {state.status === "loading" && <DashboardSkeleton />}

      {state.status === "error" && (
        <section
          className="alert reveal"
          data-tone="danger"
          role="alert"
          aria-live="assertive"
          style={{ "--i": 1 } as React.CSSProperties}
        >
          <strong>Market data did not load.</strong>
          <span>{state.message}</span>
          {state.detail ? <span className="muted">{state.detail}</span> : null}
          <button className="btn" type="button" onClick={() => void loadMarket()}>
            <RefreshCw size={16} aria-hidden="true" />
            Retry
          </button>
        </section>
      )}

      {state.status === "ready" && (
        <>
          <section className="panel reveal" style={{ "--i": 1 } as React.CSSProperties}>
            <div className="metric-grid">
              <Metric label="Total market cap" value={formatCurrency(state.data.globalMetrics?.totalMarketCap ?? 0, 2)} />
              <Metric label="24h market volume" value={formatCurrency(state.data.globalMetrics?.totalVolume24h ?? 0, 2)} />
              <Metric label="BTC dominance" value={`${(state.data.globalMetrics?.btcDominance ?? 0).toFixed(2)}%`} />
              <Metric
                label="Fear and greed"
                value={state.data.fearGreed ? `${state.data.fearGreed.value} / ${state.data.fearGreed.classification}` : "-"}
              />
            </div>
          </section>

          <section className="work-grid reveal" style={{ "--i": 2 } as React.CSSProperties}>
            <div className="panel">
              <div className="panel-header">
                <div>
                  <span className="panel-kicker">Lead asset</span>
                  <h2 className="panel-title">{leadAsset ? `${leadAsset.name} risk curve` : "Risk curve"}</h2>
                </div>
                {leadAsset ? <RiskPill risk={leadAsset.riskLevel} /> : null}
              </div>
              <div className="panel-inner">
                {leadAsset ? (
                  <>
                    <MiniTrendChart asset={leadAsset} />
                    <div className="zones">
                      <div className="zone">
                        <span>Price</span>
                        <strong>{formatCurrency(leadAsset.price, 6)}</strong>
                      </div>
                      <div className="zone">
                        <span>24h move</span>
                        <strong>{formatPercent(leadAsset.percentChange24h)}</strong>
                      </div>
                      <div className="zone">
                        <span>Trap score</span>
                        <strong>{leadAsset.trapScore}/100</strong>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="alert">No asset data returned.</div>
                )}
              </div>
            </div>

            <div className="panel">
              <div className="panel-header">
                <div>
                  <span className="panel-kicker">Highest trap pressure</span>
                  <h2 className="panel-title">Top watchlist</h2>
                </div>
                <ShieldAlert color="var(--color-warning)" aria-hidden="true" />
              </div>
              <div className="panel-inner">
                <RiskList assets={topRisk} />
                <Link className="btn btn-subtle" href="/scanner">
                  View scanner
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="metric">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

function RiskList({ assets }: { assets: MarketOverview["assets"] }) {
  return (
    <table className="asset-table">
      <thead>
        <tr>
          <th>Asset</th>
          <th>Price</th>
          <th>24h</th>
          <th>Trap</th>
        </tr>
      </thead>
      <tbody>
        {assets.map((asset) => (
          <tr key={asset.id}>
            <td data-label="Asset">
              <div className="asset-name">
                <strong>{asset.symbol}</strong>
                <span className="muted">{asset.name}</span>
              </div>
            </td>
            <td data-label="Price">{formatCurrency(asset.price, 6)}</td>
            <td data-label="24h">{formatPercent(asset.percentChange24h)}</td>
            <td data-label="Trap">
              <span className="mono">{asset.trapScore}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DashboardSkeleton() {
  return (
    <section
      className="work-grid reveal"
      style={{ "--i": 1 } as React.CSSProperties}
      aria-label="Loading dashboard"
      aria-busy="true"
    >
      <div className="skeleton" />
      <div className="skeleton" />
    </section>
  );
}
