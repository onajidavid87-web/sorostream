export const SPLIT_COLORS = [
  "#F59E0B",
  "#8B5CF6",
  "#10B981",
  "#38BDF8",
  "#F472B6",
  "#FB923C",
];

interface SplitBarProps {
  recipients: { address: string; bps: number }[];
}

export function SplitBar({ recipients }: SplitBarProps) {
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
    </div>
  );
}
