export function SignalGauge({ value, label }: { value: number; label: string }) {
  const safeValue = Math.max(0, Math.min(100, value));

  return (
    <div className="gauge" aria-label={`${label}: ${safeValue}%`}>
      <div className="gauge-ring" style={{ "--value": safeValue } as React.CSSProperties}>
        <div className="gauge-core">
          <div>
            <strong>{safeValue}%</strong>
            <span>{label}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
