export const SPLIT_COLORS = [
  "#2563EB",
  "#0D9488",
  "#6366F1",
  "#D97706",
  "#E11D48",
  "#0284C7",
];

interface SplitBarProps {
  recipients: { address: string; bps: number }[];
  showLegend?: boolean;
}

export function SplitBar({ recipients, showLegend = false }: SplitBarProps) {
  return (
    <div className="split-bar-wrap">
      <div
        className="split-bar"
        role="img"
        aria-label="Recipient share allocation breakdown"
      >
        {recipients.map((r, idx) => {
          const pct = Math.max(0, Math.min(100, (r.bps || 0) / 100));
          return (
            <div
              key={idx}
              className="split-segment"
              title={`${r.address || `Recipient ${idx + 1}`}: ${pct.toFixed(1)}%`}
              style={{
                width: `${pct}%`,
                backgroundColor: SPLIT_COLORS[idx % SPLIT_COLORS.length],
              }}
            />
          );
        })}
      </div>

      {showLegend && recipients.length > 0 && (
        <div className="split-legend">
          {recipients.map((r, idx) => {
            const pct = Math.max(0, Math.min(100, (r.bps || 0) / 100));
            return (
              <div className="split-legend-item" key={`${r.address}-${idx}`}>
                <span
                  className="swatch"
                  style={{ backgroundColor: SPLIT_COLORS[idx % SPLIT_COLORS.length] }}
                  aria-hidden="true"
                />
                <span className="mono">{r.address || `Recipient ${idx + 1}`}</span>
                <span className="split-legend-pct">{pct.toFixed(1)}%</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
