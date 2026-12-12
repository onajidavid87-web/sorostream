interface VestingCurveProps {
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

  const W = 400;
  const H = 64;
  const padX = 6;
  const padY = 8;
  const innerW = W - padX * 2;
  const innerH = H - padY * 2;

  const toX = (ratio: number) => padX + ratio * innerW;
  const toY = (valRatio: number) => padY + (1 - valRatio) * innerH;

  const cliffX = toX(cliffRatio);
  const cliffY = toY(cliffRatio);
  const nowX = toX(nowRatio);
  const nowY = toY(nowRatio < cliffRatio ? 0 : nowRatio);

  // Full planned schedule path (with cliff step)
  const schedulePoints =
    cliffRatio > 0
      ? `${toX(0)},${toY(0)} ${cliffX},${toY(0)} ${cliffX},${cliffY} ${toX(1)},${toY(1)}`
      : `${toX(0)},${toY(0)} ${toX(1)},${toY(1)}`;

  // Vested area polygon up to nowX
  let vestedPolygon = "";
  if (nowRatio >= cliffRatio && nowRatio > 0) {
    if (cliffRatio > 0) {
      vestedPolygon = `${cliffX},${toY(0)} ${cliffX},${cliffY} ${nowX},${nowY} ${nowX},${toY(0)}`;
    } else {
      vestedPolygon = `${toX(0)},${toY(0)} ${nowX},${nowY} ${nowX},${toY(0)}`;
    }
  }

  const pct = totalAmount > 0 ? Math.round((vestedAmount / totalAmount) * 100) : 0;

  return (
    <div className="curve-box">
      <div className="curve-caption">
        <span>
          Vesting schedule {cliffTime > startTime ? `(cliff at ${Math.round(cliffRatio * 100)}%)` : "(linear)"}
        </span>
        <span>
          {vestedAmount.toLocaleString()} / {totalAmount.toLocaleString()} {token} ({pct}%)
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        height="64"
        role="img"
        aria-label={`Vesting curve: ${pct}% vested (${vestedAmount} of ${totalAmount} ${token})`}
      >
        <defs>
          <linearGradient id="vestedFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10B981" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#10B981" stopOpacity="0.04" />
          </linearGradient>
        </defs>

        {/* Baseline */}
        <line
          x1={padX}
          y1={toY(0)}
          x2={W - padX}
          y2={toY(0)}
          stroke="#2A374E"
          strokeWidth="1"
        />

        {/* Planned Schedule */}
        <polyline
          fill="none"
          stroke="#475569"
          strokeWidth="1.75"
          strokeDasharray="4 3"
          points={schedulePoints}
        />

        {/* Vested Fill */}
        {vestedPolygon && <polygon points={vestedPolygon} fill="url(#vestedFill)" />}

        {/* Cliff Marker */}
        {cliffRatio > 0 && cliffRatio < 1 && (
          <line
            x1={cliffX}
            y1={padY}
            x2={cliffX}
            y2={toY(0)}
            stroke="#F59E0B"
            strokeWidth="1"
            strokeDasharray="2 2"
          />
        )}

        {/* Current Playhead */}
        <line
          x1={nowX}
          y1={padY}
          x2={nowX}
          y2={toY(0)}
          stroke={cancelled ? "#EF4444" : "#10B981"}
          strokeWidth="1.5"
        />
        <circle
          cx={nowX}
          cy={nowY}
          r="4"
          fill={cancelled ? "#EF4444" : "#10B981"}
          stroke="#0F172A"
          strokeWidth="1.5"
        />
      </svg>
    </div>
  );
}
