interface VestingCurveProps {
  streamId: number;
  startTime: number;
  cliffTime: number;
  endTime: number;
  nowSec: number;
  cancelled: boolean;
  cancelledAt: number;
  totalAmount: number;
  vestedAmount: number;
  token: string;
}

export function VestingCurve({
  streamId,
  startTime,
  cliffTime,
  endTime,
  nowSec,
  cancelled,
  cancelledAt,
  totalAmount,
  vestedAmount,
  token,
}: VestingCurveProps) {
  const duration = Math.max(1, endTime - startTime);
  const effectiveNow = cancelled && cancelledAt < nowSec ? cancelledAt : nowSec;
  const clampedNow = Math.min(Math.max(effectiveNow, startTime), endTime);

  const cliffRatio = Math.min(Math.max((cliffTime - startTime) / duration, 0), 1);
  const nowRatio = Math.min(Math.max((clampedNow - startTime) / duration, 0), 1);

  const W = 600;
  const H = 68;
  const padY = 6;
  const innerH = H - padY * 2;

  const toX = (ratio: number) => ratio * W;
  const toY = (valRatio: number) => padY + (1 - valRatio) * innerH;

  const cliffX = toX(cliffRatio);
  const cliffY = toY(cliffRatio);
  const nowX = toX(nowRatio);
  const nowY = toY(nowRatio < cliffRatio ? 0 : nowRatio);

  const schedulePoints =
    cliffRatio > 0
      ? `${toX(0)},${toY(0)} ${cliffX},${toY(0)} ${cliffX},${cliffY} ${toX(1)},${toY(1)}`
      : `${toX(0)},${toY(0)} ${toX(1)},${toY(1)}`;

  let vestedPolygon = "";
  if (nowRatio >= cliffRatio && nowRatio > 0) {
    if (cliffRatio > 0) {
      vestedPolygon = `${cliffX},${toY(0)} ${cliffX},${cliffY} ${nowX},${nowY} ${nowX},${toY(0)}`;
    } else {
      vestedPolygon = `${toX(0)},${toY(0)} ${nowX},${nowY} ${nowX},${toY(0)}`;
    }
  }

  const pct = totalAmount > 0 ? Math.round((vestedAmount / totalAmount) * 100) : 0;
  const gradId = `vestedFill-${streamId}`;

  return (
    <div className="curve-box">
      <div className="curve-caption">
        <span>
          {cliffTime > startTime
            ? `Cliff unlock at ${Math.round(cliffRatio * 100)}%`
            : "Linear continuous stream"}
        </span>
        <span className="mono">
          {vestedAmount.toLocaleString()} / {totalAmount.toLocaleString()} {token} ({pct}%)
        </span>
      </div>
      <div className="curve-svg-wrap">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          style={{ width: "100%", height: "64px", display: "block" }}
          role="img"
          aria-label={`Vesting curve: ${pct}% vested (${vestedAmount} of ${totalAmount} ${token})`}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10B981" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0.03" />
            </linearGradient>
          </defs>

          <line
            x1="0"
            y1={toY(0)}
            x2={W}
            y2={toY(0)}
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="1"
          />

          <polyline
            fill="none"
            stroke="#475569"
            strokeWidth="1.5"
            strokeDasharray="5 4"
            vectorEffect="non-scaling-stroke"
            points={schedulePoints}
          />

          {vestedPolygon && <polygon points={vestedPolygon} fill={`url(#${gradId})`} />}

          {cliffRatio > 0 && cliffRatio < 1 && (
            <line
              x1={cliffX}
              y1={0}
              x2={cliffX}
              y2={H}
              stroke="#F59E0B"
              strokeWidth="1.25"
              strokeDasharray="3 3"
              vectorEffect="non-scaling-stroke"
            />
          )}

          <line
            x1={nowX}
            y1={0}
            x2={nowX}
            y2={H}
            stroke={cancelled ? "#EF4444" : "#10B981"}
            strokeWidth="1.75"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <div className="curve-axis">
          <span>Start</span>
          {cliffRatio > 0 && cliffRatio < 1 && (
            <span style={{ color: "#F59E0B" }}>Cliff ({Math.round(cliffRatio * 100)}%)</span>
          )}
          <span>End</span>
        </div>
      </div>
    </div>
  );
}
