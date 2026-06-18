"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowRight, Check, Loader2, Minus, ShieldAlert, X } from "lucide-react";
import { SignalGauge } from "@/components/signal-gauge";
import { RiskPill } from "@/components/status-pill";
import { apiErrorMessage, readApiJson } from "@/lib/client-api";
import { formatCurrency, formatPercent } from "@/lib/format";
import type { AnalyzeRequest, TrapAnalysis, TrapFeature } from "@/lib/types";

const DEFAULT_SYMBOL = "BTC";

type AnalysisState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; data: TrapAnalysis }
  | { status: "error"; message: string; detail?: string };

export function AnalyzerWorkbench() {
  const searchParams = useSearchParams();
  const [symbol, setSymbol] = useState(searchParams.get("symbol") ?? DEFAULT_SYMBOL);
  const [breakoutPrice, setBreakoutPrice] = useState("");
  const [direction, setDirection] = useState<AnalyzeRequest["direction"]>("LONG");
  const [timeframe, setTimeframe] = useState<AnalyzeRequest["timeframe"]>("SWING");
  const [state, setState] = useState<AnalysisState>({ status: "idle" });

  const requestBody = useMemo<AnalyzeRequest>(
    () => ({
      symbol,
      breakoutPrice: breakoutPrice ? Number(breakoutPrice) : undefined,
      direction,
      timeframe
    }),
    [breakoutPrice, direction, symbol, timeframe]
  );

  async function runAnalysis(body = requestBody) {
    setState({ status: "loading" });
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const analysis = await readApiJson<TrapAnalysis>(response, "Analysis failed.");
      try {
        window.localStorage.setItem("trapshield:last-analysis", JSON.stringify(analysis));
      } catch {
        // Analysis remains usable even when browser storage is blocked.
      }
      setState({ status: "ready", data: analysis });
    } catch (error) {
      const { message, detail } = apiErrorMessage(error, "Analysis failed.");
      setState({ status: "error", message, detail });
    }
  }

  useEffect(() => {
    const querySymbol = searchParams.get("symbol");
    if (querySymbol) {
      const body: AnalyzeRequest = {
        symbol: querySymbol,
        direction,
        timeframe
      };
      setSymbol(querySymbol);
      void runAnalysis(body);
    }
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runAnalysis();
  }

  return (
    <div className="page-stack">
      <section className="hero-workbench reveal" style={{ "--i": 0 } as React.CSSProperties}>
        <div className="hero-copy">
          <span className="hero-kicker">Analyzer</span>
          <h1 className="hero-title">Score the breakout before the entry.</h1>
          <p className="hero-lede">
            Submit a symbol and optional breakout level. TrapShield combines CMC quote data, market sentiment,
            volume-to-cap pressure, and AI reasoning into a risk report.
          </p>
        </div>
        <div className="command-panel">
          <div className="command-row">
            <span>model</span>
            <strong>{state.status === "ready" ? state.data.modelStatus : "pending"}</strong>
          </div>
          <div className="command-row">
            <span>latest</span>
            <strong>{state.status === "ready" ? state.data.asset.symbol : "-"}</strong>
          </div>
          <div className="command-row">
            <span>signal</span>
            <strong>{state.status === "ready" ? state.data.signal : "-"}</strong>
          </div>
        </div>
      </section>

      <section className="panel reveal" style={{ "--i": 1 } as React.CSSProperties}>
        <div className="panel-header">
          <div>
            <span className="panel-kicker">Input</span>
            <h2 className="panel-title">Breakout request</h2>
          </div>
        </div>
        <form className="panel-inner" onSubmit={submit} aria-busy={state.status === "loading"}>
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Symbol</span>
              <input
                id="analysis-symbol"
                value={symbol}
                onChange={(event) => setSymbol(event.target.value.toUpperCase())}
                placeholder="BTC"
                required
                aria-required="true"
                aria-describedby="analysis-symbol-help"
              />
              <span id="analysis-symbol-help" className="field-help">Use the CMC ticker.</span>
            </label>

            <label className="field">
              <span className="field-label">Breakout price</span>
              <input
                id="analysis-breakout-price"
                value={breakoutPrice}
                onChange={(event) => setBreakoutPrice(event.target.value)}
                inputMode="decimal"
                placeholder="Optional"
                aria-describedby="analysis-breakout-price-help"
              />
              <span id="analysis-breakout-price-help" className="field-help">Leave blank to use live price.</span>
            </label>

            <label className="field">
              <span className="field-label">Timeframe</span>
              <select
                id="analysis-timeframe"
                value={timeframe}
                onChange={(event) => setTimeframe(event.target.value as AnalyzeRequest["timeframe"])}
                aria-describedby="analysis-timeframe-help"
              >
                <option value="INTRADAY">Intraday</option>
                <option value="SWING">Swing</option>
                <option value="POSITION">Position</option>
              </select>
              <span id="analysis-timeframe-help" className="field-help">Scoring stays conservative.</span>
            </label>

            <div className="field">
              <span className="field-label">Direction</span>
              <div className="segmented" role="group" aria-label="Trade direction">
                <button type="button" aria-pressed={direction === "LONG"} onClick={() => setDirection("LONG")}>
                  Long
                </button>
                <button type="button" aria-pressed={direction === "SHORT"} onClick={() => setDirection("SHORT")}>
                  Short
                </button>
              </div>
              <span className="field-help">Direction only affects zones.</span>
            </div>
          </div>

          <div className="hero-actions" style={{ marginBlockStart: "var(--space-lg)" }}>
            <button
              className="btn btn-primary"
              type="submit"
              disabled={state.status === "loading"}
              title={state.status === "loading" ? "Analysis is running." : undefined}
            >
              {state.status === "loading" ? <Loader2 size={17} aria-hidden="true" /> : <ShieldAlert size={17} aria-hidden="true" />}
              Run TrapShield
            </button>
            <Link className="btn btn-subtle" href="/on-chain">
              On-chain guard
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </form>
      </section>

      {state.status === "error" && (
        <section
          className="alert reveal"
          data-tone="danger"
          role="alert"
          aria-live="assertive"
          style={{ "--i": 2 } as React.CSSProperties}
        >
          <strong>Analysis did not complete.</strong>
          <span>{state.message}</span>
          {state.detail ? <span className="muted">{state.detail}</span> : null}
        </section>
      )}

      {state.status === "ready" && <AnalysisResult analysis={state.data} />}
    </div>
  );
}

function AnalysisResult({ analysis }: { analysis: TrapAnalysis }) {
  return (
    <section className="work-grid reveal" style={{ "--i": 2 } as React.CSSProperties}>
      <div className="panel">
        <div className="panel-header">
          <div>
            <span className="panel-kicker">{analysis.asset.symbol}</span>
            <h2 className="panel-title">{analysis.signal.replaceAll("_", " ")}</h2>
          </div>
          <RiskPill risk={analysis.riskLevel} />
        </div>
        <div className="panel-inner">
          <SignalGauge value={analysis.fakeBreakoutProbability} label="Trap probability" />
          <div className="zones">
            <div className="zone">
              <span>Real breakout</span>
              <strong>{analysis.realBreakoutProbability}%</strong>
            </div>
            <div className="zone">
              <span>Breakout strength</span>
              <strong>{analysis.breakoutStrength}/100</strong>
            </div>
            <div className="zone">
              <span>Confidence</span>
              <strong>{analysis.confidence}</strong>
            </div>
          </div>
          <div className="alert" style={{ marginBlockStart: "var(--space-lg)" }}>
            <strong>Reasoning</strong>
            <span>{analysis.aiNarrative}</span>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <span className="panel-kicker">Execution zones</span>
            <h2 className="panel-title">{formatCurrency(analysis.asset.price, 6)}</h2>
          </div>
        </div>
        <div className="panel-inner">
          <div className="zones">
            <div className="zone">
              <span>Entry zone</span>
              <strong>{analysis.entryZone}</strong>
            </div>
            <div className="zone">
              <span>Stop loss</span>
              <strong>{analysis.stopLoss}</strong>
            </div>
            <div className="zone">
              <span>Target</span>
              <strong>{analysis.target}</strong>
            </div>
          </div>

          <ul className="feature-list" style={{ marginBlockStart: "var(--space-lg)" }}>
            {analysis.features.map((feature) => (
              <FeatureRow key={feature.key} feature={feature} />
            ))}
          </ul>

          <div className="zones" style={{ marginBlockStart: "var(--space-lg)" }}>
            <div className="zone">
              <span>1h</span>
              <strong>{formatPercent(analysis.asset.percentChange1h)}</strong>
            </div>
            <div className="zone">
              <span>24h</span>
              <strong>{formatPercent(analysis.asset.percentChange24h)}</strong>
            </div>
            <div className="zone">
              <span>7d</span>
              <strong>{formatPercent(analysis.asset.percentChange7d)}</strong>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function FeatureRow({ feature }: { feature: TrapFeature }) {
  const Icon =
    feature.state === "positive" ? Check : feature.state === "danger" ? X : feature.state === "warning" ? AlertTriangle : Minus;

  return (
    <li className="feature-item">
      <span className="feature-icon" data-state={feature.state}>
        <Icon size={16} aria-hidden="true" />
      </span>
      <span>
        <strong>{feature.label}</strong>
        <br />
        <span className="muted">{feature.value}</span>
      </span>
      <span className="mono">{feature.scoreImpact > 0 ? "+" : ""}{feature.scoreImpact}</span>
    </li>
  );
}
