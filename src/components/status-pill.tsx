import type { RiskLevel } from "@/lib/types";

export function RiskPill({ risk }: { risk: RiskLevel }) {
  return (
    <span className="risk-pill" data-risk={risk}>
      {risk}
    </span>
  );
}

export function StatusDot({ state = "ok", label }: { state?: "ok" | "warn" | "danger"; label: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="status-dot"
      data-state={state === "ok" ? undefined : state}
    />
  );
}
