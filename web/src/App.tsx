import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Clock,
  Coins,
  FastForward,
  Layers,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Waves,
  XCircle,
} from "lucide-react";
import { SPLIT_COLORS, SplitBar } from "./components/SplitBar";
import { VestingCurve } from "./components/VestingCurve";

interface Recipient {
  address: string;
  bps: number;
  claimed: number;
}

interface StreamItem {
  id: number;
  label: string;
  token: string;
  totalAmount: number;
  startTime: number;
  cliffTime: number;
  endTime: number;
  cancellable: boolean;
  cancelled: boolean;
  cancelledAt: number;
  recipients: Recipient[];
}

type StreamFilter = "all" | "active" | "completed" | "cancelled";

function computeVested(stream: StreamItem, nowSec: number): number {
  const effective =
    stream.cancelled && stream.cancelledAt < nowSec ? stream.cancelledAt : nowSec;
  if (effective < stream.cliffTime || effective <= stream.startTime) return 0;
  if (effective >= stream.endTime) return stream.totalAmount;
  const elapsed = effective - stream.startTime;
  const duration = stream.endTime - stream.startTime;
  return Math.floor((stream.totalAmount * elapsed) / duration);
}

function getStreamStatus(stream: StreamItem, nowSec: number) {
  if (stream.cancelled) {
    return { key: "cancelled", label: "Cancelled", className: "status-cancelled" };
  }
  if (nowSec >= stream.endTime) {
    return { key: "completed", label: "Completed", className: "status-completed" };
  }
  if (nowSec < stream.cliffTime) {
    return { key: "cliff", label: "Cliff locked", className: "status-cliff" };
  }
  return { key: "streaming", label: "Streaming", className: "status-streaming" };
}

function formatDuration(sec: number): string {
  if (sec <= 0) return "0s";
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s === 0 ? `${m}m` : `${m}m ${s}s`;
}

export default function App() {
  const [network, setNetwork] = useState<"testnet" | "mainnet">("testnet");
  const [simOffsetSec, setSimOffsetSec] = useState(0);
  const [paused, setPaused] = useState(false);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [filter, setFilter] = useState<StreamFilter>("all");

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000) + simOffsetSec);
    }, 1000);
    return () => clearInterval(id);
  }, [simOffsetSec, paused]);

  const [streams, setStreams] = useState<StreamItem[]>(() => {
    const base = Math.floor(Date.now() / 1000) - 42;
    return [
      {
        id: 1,
        label: "Core Contributors Payroll",
        token: "USDC",
        totalAmount: 12000,
        startTime: base,
        cliffTime: base + 15,
        endTime: base + 150,
        cancellable: true,
        cancelled: false,
        cancelledAt: 0,
        recipients: [
          { address: "GALICE...7X2K", bps: 6500, claimed: 0 },
          { address: "GBOB...9M4P", bps: 3500, claimed: 0 },
        ],
      },
      {
        id: 2,
        label: "Soroban Audit Bounty Split",
        token: "USDC",
        totalAmount: 5000,
        startTime: base - 20,
        cliffTime: base + 60,
        endTime: base + 180,
        cancellable: true,
        cancelled: false,
        cancelledAt: 0,
        recipients: [
          { address: "GAUDIT...4R9T", bps: 5000, claimed: 0 },
          { address: "GREVIEW...8N1Q", bps: 3000, claimed: 0 },
          { address: "GTREAS...2K7V", bps: 2000, claimed: 0 },
        ],
      },
    ];
  });

  // Form state
  const [label, setLabel] = useState("Ecosystem Grant Split");
  const [token, setToken] = useState("USDC");
  const [totalAmount, setTotalAmount] = useState("8000");
  const [durationSec, setDurationSec] = useState("120");
  const [cliffSec, setCliffSec] = useState("15");
  const [cancellable, setCancellable] = useState(true);
  const [recipients, setRecipients] = useState([
    { address: "GDEV1...A1B2", bps: 6000 },
    { address: "GTREASURY...C3D4", bps: 4000 },
  ]);
  const [formError, setFormError] = useState<string | null>(null);

  const bpsSum = recipients.reduce((acc, r) => acc + (Number(r.bps) || 0), 0);

  const telemetry = useMemo(() => {
    let escrowed = 0;
    let vested = 0;
    let claimed = 0;
    let activeCount = 0;

    for (const s of streams) {
      const v = computeVested(s, nowSec);
      const c = s.recipients.reduce((acc, r) => acc + r.claimed, 0);
      escrowed += s.cancelled ? v : s.totalAmount;
      vested += v;
      claimed += c;
      if (!s.cancelled && nowSec < s.endTime) activeCount += 1;
    }
    return { escrowed, vested, claimed, activeCount };
  }, [streams, nowSec]);

  const filteredStreams = useMemo(() => {
    return streams.filter((s) => {
      const status = getStreamStatus(s, nowSec);
      if (filter === "all") return true;
      if (filter === "active") return status.key === "streaming" || status.key === "cliff";
      return status.key === filter;
    });
  }, [streams, filter, nowSec]);

  function handleTimeJump(deltaSec: number) {
    setSimOffsetSec((v) => v + deltaSec);
    setNowSec((n) => n + deltaSec);
  }

  function handleResetClock() {
    setSimOffsetSec(0);
    setNowSec(Math.floor(Date.now() / 1000));
  }

  function distributeEvenly() {
    if (recipients.length === 0) return;
    const base = Math.floor(10000 / recipients.length);
    const remainder = 10000 - base * recipients.length;
    setRecipients(
      recipients.map((r, i) => ({
        ...r,
        bps: i === 0 ? base + remainder : base,
      }))
    );
  }

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(totalAmount);
    const dur = Number(durationSec);
    const cliff = Number(cliffSec);
    if (!amt || amt <= 0) return setFormError("Total amount must be greater than zero.");
    if (!dur || dur <= 0 || cliff < 0 || cliff > dur) {
      return setFormError("Duration must be > 0 and cliff must be between 0 and duration.");
    }
    if (recipients.some((r) => !r.address.trim())) {
      return setFormError("Every recipient requires a Stellar address.");
    }
    if (bpsSum !== 10000) {
      return setFormError(`Recipient shares must equal 10,000 bps (100%), got ${bpsSum} bps.`);
    }

    setFormError(null);
    const start = nowSec;
    setStreams((prev) => [
      {
        id: prev.length + 1,
        label: label.trim() || `Stream #${prev.length + 1}`,
        token,
        totalAmount: amt,
        startTime: start,
        cliffTime: start + cliff,
        endTime: start + dur,
        cancellable,
        cancelled: false,
        cancelledAt: 0,
        recipients: recipients.map((r) => ({ address: r.address.trim(), bps: r.bps, claimed: 0 })),
      },
      ...prev,
    ]);
  }

  function handleClaim(streamId: number, addr: string) {
    setStreams((prev) =>
      prev.map((s) => {
        if (s.id !== streamId) return s;
        const vested = computeVested(s, nowSec);
        return {
          ...s,
          recipients: s.recipients.map((r) => {
            if (r.address !== addr) return r;
            const share = Math.floor((vested * r.bps) / 10000);
            return { ...r, claimed: share };
          }),
        };
      })
    );
  }

  function handleCancel(streamId: number) {
    setStreams((prev) =>
      prev.map((s) =>
        s.id === streamId && s.cancellable && !s.cancelled
          ? { ...s, cancelled: true, cancelledAt: nowSec }
          : s
      )
    );
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <Waves size={18} strokeWidth={2.4} />
          </div>
          <div>
            <h1>SoroStream</h1>
            <p>Programmable token streaming & revenue splits on Soroban</p>
          </div>
        </div>

        <div className="toolbar">
          <div className="clock-pill" title="Simulated ledger timestamp offset">
            <span className={paused ? "dot-paused" : "dot-live"} aria-hidden="true" />
            <span>
              {simOffsetSec >= 0 ? `+${simOffsetSec}s` : `${simOffsetSec}s`} ledger offset
            </span>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? "Resume simulation clock" : "Pause simulation clock"}
          >
            {paused ? <Play size={13} aria-hidden="true" /> : <Pause size={13} aria-hidden="true" />}
            {paused ? "Resume" : "Pause"}
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => handleTimeJump(30)}
          >
            <FastForward size={13} aria-hidden="true" />
            +30s
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => handleTimeJump(120)}
          >
            +2m
          </button>

          {simOffsetSec !== 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleResetClock}
              aria-label="Reset simulation time"
            >
              <RotateCcw size={13} aria-hidden="true" />
              Reset
            </button>
          )}

          <select
            id="network-select"
            name="network"
            aria-label="Stellar network"
            className="select-compact"
            value={network}
            onChange={(e) => setNetwork(e.target.value as "testnet" | "mainnet")}
          >
            <option value="testnet">Stellar Testnet</option>
            <option value="mainnet">Stellar Mainnet</option>
          </select>
        </div>
      </header>

      <section className="telemetry-strip" aria-label="Treasury telemetry">
        <div className="telemetry-cell">
          <div className="telemetry-label">
            <span>Committed Escrow</span>
            <ShieldCheck size={15} color="#F59E0B" aria-hidden="true" />
          </div>
          <div className="telemetry-value">{telemetry.escrowed.toLocaleString()}</div>
          <div className="telemetry-sub">Locked across {streams.length} contracts</div>
        </div>

        <div className="telemetry-cell">
          <div className="telemetry-label">
            <span>Live Vested</span>
            <Activity size={15} color="#10B981" aria-hidden="true" />
          </div>
          <div className="telemetry-value" style={{ color: "#6EE7B7" }}>
            {telemetry.vested.toLocaleString()}
          </div>
          <div className="telemetry-sub">Accruing per second</div>
        </div>

        <div className="telemetry-cell">
          <div className="telemetry-label">
            <span>Claimed to Date</span>
            <Coins size={15} color="#8B5CF6" aria-hidden="true" />
          </div>
          <div className="telemetry-value">{telemetry.claimed.toLocaleString()}</div>
          <div className="telemetry-sub">
            {(telemetry.vested - telemetry.claimed).toLocaleString()} unclaimed vested
          </div>
        </div>

        <div className="telemetry-cell">
          <div className="telemetry-label">
            <span>Active Streams</span>
            <Layers size={15} color="#8F9BB3" aria-hidden="true" />
          </div>
          <div className="telemetry-value">{telemetry.activeCount}</div>
          <div className="telemetry-sub">
            {network === "testnet" ? "Soroban Testnet" : "Soroban Mainnet"}
          </div>
        </div>
      </section>

      <div className="workspace">
        <aside className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              <Plus size={16} color="#F59E0B" aria-hidden="true" />
              New Stream & Split
            </h2>
          </div>

          <form onSubmit={handleCreate}>
            <div className="field">
              <label htmlFor="stream-label">Stream label</label>
              <input
                id="stream-label"
                name="streamLabel"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Core Contributors Payroll"
              />
            </div>

            <div className="row-2">
              <div className="field">
                <label htmlFor="stream-token">Asset</label>
                <select
                  id="stream-token"
                  name="asset"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                >
                  <option value="USDC">USDC (SAC)</option>
                  <option value="XLM">XLM (Native)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="stream-amount">Total amount</label>
                <input
                  id="stream-amount"
                  name="totalAmount"
                  type="number"
                  min="1"
                  value={totalAmount}
                  onChange={(e) => setTotalAmount(e.target.value)}
                />
              </div>
            </div>

            <div className="row-2">
              <div className="field">
                <label htmlFor="stream-duration">Duration (sec)</label>
                <input
                  id="stream-duration"
                  name="durationSec"
                  type="number"
                  min="1"
                  value={durationSec}
                  onChange={(e) => setDurationSec(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="stream-cliff">Cliff (sec)</label>
                <input
                  id="stream-cliff"
                  name="cliffSec"
                  type="number"
                  min="0"
                  value={cliffSec}
                  onChange={(e) => setCliffSec(e.target.value)}
                />
              </div>
            </div>

            <div className="field" style={{ marginBottom: 8 }}>
              <label>
                <span>Recipients ({(bpsSum / 100).toFixed(1)}% / 100%)</span>
                <button type="button" className="btn-link" onClick={distributeEvenly}>
                  Distribute evenly
                </button>
              </label>

              <SplitBar recipients={recipients} />

              <div className="recipient-list">
                {recipients.map((r, idx) => (
                  <div className="recipient-input-row" key={idx}>
                    <span
                      className="swatch"
                      style={{ backgroundColor: SPLIT_COLORS[idx % SPLIT_COLORS.length] }}
                      aria-hidden="true"
                    />
                    <input
                      id={`recipient-addr-${idx}`}
                      name={`recipientAddr${idx}`}
                      aria-label={`Recipient ${idx + 1} address`}
                      className="mono"
                      placeholder="G... address"
                      value={r.address}
                      onChange={(e) => {
                        const next = [...recipients];
                        next[idx] = { ...next[idx], address: e.target.value };
                        setRecipients(next);
                      }}
                    />
                    <div className="bps-input-wrap">
                      <input
                        id={`recipient-bps-${idx}`}
                        name={`recipientBps${idx}`}
                        aria-label={`Recipient ${idx + 1} basis points`}
                        className="mono"
                        type="number"
                        min="1"
                        max="10000"
                        placeholder="bps"
                        value={r.bps}
                        onChange={(e) => {
                          const next = [...recipients];
                          next[idx] = { ...next[idx], bps: Number(e.target.value) };
                          setRecipients(next);
                        }}
                      />
                      <span className="bps-suffix">bps</span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger btn-icon"
                      onClick={() => setRecipients(recipients.filter((_, i) => i !== idx))}
                      disabled={recipients.length <= 1}
                      aria-label={`Remove recipient ${idx + 1}`}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  setRecipients([
                    ...recipients,
                    { address: `GRECIP${recipients.length + 1}...X9Z0`, bps: 0 },
                  ])
                }
              >
                <Plus size={13} aria-hidden="true" />
                Add recipient
              </button>
            </div>

            <label className="checkbox-row" htmlFor="stream-cancellable">
              <input
                id="stream-cancellable"
                name="cancellable"
                type="checkbox"
                checked={cancellable}
                onChange={(e) => setCancellable(e.target.checked)}
              />
              Allow sender to cancel and refund unvested balance
            </label>

            {formError && (
              <div className="error-banner" role="alert">
                {formError}
              </div>
            )}

            <button type="submit" className="btn btn-primary">
              Create Stream & Split
            </button>
          </form>
        </aside>

        <main className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              <Activity size={16} color="#10B981" aria-hidden="true" />
              Streams & Splits ({filteredStreams.length})
            </h2>

            <div className="filter-tabs" role="tablist" aria-label="Filter streams">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "active", label: "Active" },
                  { id: "completed", label: "Completed" },
                  { id: "cancelled", label: "Cancelled" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === tab.id}
                  className={`filter-tab ${filter === tab.id ? "active" : ""}`}
                  onClick={() => setFilter(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredStreams.length === 0 ? (
            <div className="empty-state">
              No streams match the selected filter. Create a new stream on the left or switch filters.
            </div>
          ) : (
            <div className="stream-stack">
              {filteredStreams.map((stream) => {
                const vested = computeVested(stream, nowSec);
                const totalClaimed = stream.recipients.reduce((a, r) => a + r.claimed, 0);
                const status = getStreamStatus(stream, nowSec);
                const duration = Math.max(1, stream.endTime - stream.startTime);
                const remainingSec = Math.max(0, stream.endTime - nowSec);
                const ratePerSec = stream.totalAmount / duration;

                return (
                  <article className="stream-card" key={stream.id}>
                    <div className="stream-top">
                      <div>
                        <div className="stream-title-row">
                          <h3 className="stream-title">{stream.label}</h3>
                          <span className={`status-pill ${status.className}`}>
                            {status.key === "streaming" && <Activity size={11} aria-hidden="true" />}
                            {status.key === "cliff" && <Clock size={11} aria-hidden="true" />}
                            {status.key === "completed" && <CheckCircle2 size={11} aria-hidden="true" />}
                            {status.key === "cancelled" && <XCircle size={11} aria-hidden="true" />}
                            {status.label}
                          </span>
                        </div>
                        <div className="stream-meta">
                          <span>Stream #{stream.id}</span>
                          <span>{ratePerSec.toFixed(1)} {stream.token}/sec</span>
                          <span>
                            {stream.cancelled
                              ? "Halted"
                              : remainingSec > 0
                                ? `${formatDuration(remainingSec)} remaining`
                                : "Fully vested"}
                          </span>
                        </div>
                      </div>

                      {stream.cancellable && !stream.cancelled && nowSec < stream.endTime && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => handleCancel(stream.id)}
                        >
                          Cancel & Refund
                        </button>
                      )}
                    </div>

                    <div className="stream-stats-row">
                      <div className="stat-item">
                        <label>Escrowed</label>
                        <strong>
                          {stream.totalAmount.toLocaleString()} {stream.token}
                        </strong>
                      </div>
                      <div className="stat-item">
                        <label>Vested</label>
                        <strong style={{ color: "#6EE7B7" }}>
                          {vested.toLocaleString()} {stream.token}
                        </strong>
                      </div>
                      <div className="stat-item">
                        <label>Claimed</label>
                        <strong>
                          {totalClaimed.toLocaleString()} {stream.token}
                        </strong>
                      </div>
                    </div>

                    <VestingCurve
                      streamId={stream.id}
                      startTime={stream.startTime}
                      cliffTime={stream.cliffTime}
                      endTime={stream.endTime}
                      nowSec={nowSec}
                      cancelled={stream.cancelled}
                      cancelledAt={stream.cancelledAt}
                      totalAmount={stream.totalAmount}
                      vestedAmount={vested}
                      token={stream.token}
                    />

                    <div className="recipient-table">
                      {stream.recipients.map((r, idx) => {
                        const entitled = Math.floor((vested * r.bps) / 10000);
                        const claimable = Math.max(0, entitled - r.claimed);

                        return (
                          <div className="recipient-row-card" key={`${r.address}-${idx}`}>
                            <div className="recipient-info">
                              <span
                                className="swatch"
                                style={{
                                  backgroundColor: SPLIT_COLORS[idx % SPLIT_COLORS.length],
                                }}
                                aria-hidden="true"
                              />
                              <span className="mono">{r.address}</span>
                              <span className="share-badge">{(r.bps / 100).toFixed(1)}%</span>
                            </div>

                            <div className="recipient-actions">
                              <div className="claim-figures">
                                <strong>
                                  {claimable.toLocaleString()} {stream.token}
                                </strong>
                                <span>{r.claimed.toLocaleString()} claimed</span>
                              </div>
                              <button
                                type="button"
                                className="btn btn-claim btn-sm"
                                disabled={claimable <= 0}
                                onClick={() => handleClaim(stream.id, r.address)}
                              >
                                Claim
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
