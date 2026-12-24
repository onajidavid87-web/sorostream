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
  compact?: boolean;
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
  compact = false,
}: VestingCurveProps) {
  const duration = Math.max(1, endTime - startTime);
  const effectiveNow = cancelled && cancelledAt < nowSec ? cancelledAt : nowSec;
  const clampedNow = Math.min(Math.max(effectiveNow, startTime), endTime);

  const cliffRatio = Math.min(Math.max((cliffTime - startTime) / duration, 0), 1);
  const nowRatio = Math.min(Math.max((clampedNow - startTime) / duration, 0), 1);
  const vestedValRatio = nowRatio < cliffRatio ? 0 : nowRatio;

  const W = 640;
  const H = compact ? 96 : 128;
  const padX = 8;
  const padTop = 14;
  const padBottom = 10;
  const innerW = W - padX * 2;
  const innerH = H - padTop - padBottom;

  const toX = (ratio: number) => padX + ratio * innerW;
  const toY = (valRatio: number) => padTop + (1 - valRatio) * innerH;

  const cliffX = toX(cliffRatio);
  const cliffY = toY(cliffRatio);
  const nowX = toX(nowRatio);
  const nowY = toY(vestedValRatio);

  const schedulePoints =
    cliffRatio > 0
      ? `${toX(0)},${toY(0)} ${cliffX},${toY(0)} ${cliffX},${cliffY} ${toX(1)},${toY(1)}`
      : `${toX(0)},${toY(0)} ${toX(1)},${toY(1)}`;

  let vestedLinePoints = "";
  let vestedPolygon = "";

  if (nowRatio >= cliffRatio && nowRatio > 0) {
    if (cliffRatio > 0) {
      vestedLinePoints = `${toX(0)},${toY(0)} ${cliffX},${toY(0)} ${cliffX},${cliffY} ${nowX},${nowY}`;
      vestedPolygon = `${cliffX},${toY(0)} ${cliffX},${cliffY} ${nowX},${nowY} ${nowX},${toY(0)}`;
    } else {
      vestedLinePoints = `${toX(0)},${toY(0)} ${nowX},${nowY}`;
      vestedPolygon = `${toX(0)},${toY(0)} ${nowX},${nowY} ${nowX},${toY(0)}`;
    }
  } else if (nowRatio > 0) {
    vestedLinePoints = `${toX(0)},${toY(0)} ${nowX},${toY(0)}`;
  }

  const pct = totalAmount > 0 ? Math.min(100, Math.round((vestedAmount / totalAmount) * 100)) : 0;
  const gradId = `vestedGrad-${streamId}-${compact ? "c" : "f"}`;
  const strokeColor = cancelled ? "#DC2626" : "#2563EB";
  const stopColor = cancelled ? "#DC2626" : "#2563EB";

  return (
    <div className="curve-card">
      <div className="curve-top">
        <div className="curve-title-group">
          <span className="curve-heading">Vesting schedule</span>
          <span className="curve-sub">
            {cliffTime > startTime
              ? `Cliff unlocks at ${Math.round(cliffRatio * 100)}%`
              : "Continuous linear accrual"}
          </span>
        </div>
        <div className="curve-figure">
          <span className="curve-pct">{pct}%</span>
          <span className="curve-amount">
            {vestedAmount.toLocaleString()} / {totalAmount.toLocaleString()} {token}
          </span>
        </div>
      </div>

      <div className="curve-canvas">
        <div className="curve-plot" style={{ height: compact ? "92px" : "124px" }}>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            style={{ width: "100%", height: "100%", display: "block" }}
            role="img"
            aria-label={`Vesting curve: ${pct}% vested (${vestedAmount} of ${totalAmount} ${token})`}
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={stopColor} stopOpacity="0.22" />
                <stop offset="100%" stopColor={stopColor} stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Subtle horizontal reference lines */}
            {[0, 0.5, 1].map((level) => (
              <line
                key={level}
                x1={padX}
                y1={toY(level)}
                x2={W - padX}
                y2={toY(level)}
                stroke={level === 0 ? "#E5E7EB" : "#F1F5F9"}
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
            ))}

            {/* Projected full schedule */}
            <polyline
              fill="none"
              stroke="#CBD5E1"
              strokeWidth="1.75"
              strokeDasharray="5 4"
              vectorEffect="non-scaling-stroke"
              points={schedulePoints}
            />

            {/* Vested area fill */}
            {vestedPolygon && <polygon points={vestedPolygon} fill={`url(#${gradId})`} />}

            {/* Vested solid trajectory */}
            {vestedLinePoints && (
              <polyline
                fill="none"
                stroke={strokeColor}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                points={vestedLinePoints}
              />
            )}

            {/* Cliff marker */}
            {cliffRatio > 0 && cliffRatio < 1 && (
              <line
                x1={cliffX}
                y1={padTop - 4}
                x2={cliffX}
                y2={H - padBottom}
                stroke="#D97706"
                strokeWidth="1.25"
                strokeDasharray="3 3"
                vectorEffect="non-scaling-stroke"
              />
            )}

            {/* Current time cursor */}
            <line
              x1={nowX}
              y1={padTop - 4}
              x2={nowX}
              y2={H - padBottom}
              stroke={strokeColor}
              strokeOpacity="0.35"
              strokeWidth="1.25"
              vectorEffect="non-scaling-stroke"
            />
          </svg>

          <span
            className={`curve-now-dot ${cancelled ? "cancelled" : ""}`}
            style={{
              left: `${(nowX / W) * 100}%`,
              top: `${(nowY / H) * 100}%`,
            }}
            aria-hidden="true"
          />
        </div>

        <div className="curve-axis">
          <span>Start</span>
          {cliffRatio > 0 && cliffRatio < 1 && (
            <span
              className="curve-axis-cliff"
              style={{
                left: `${Math.max(12, Math.min(86, (cliffX / W) * 100))}%`,
              }}
            >
              Cliff ({Math.round(cliffRatio * 100)}%)
            </span>
          )}
          <span>End</span>
        </div>
      </div>
    </div>
  );
}
