import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Clock,
  Code2,
  Coins,
  Copy,
  FastForward,
  Layers,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Wallet,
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

interface StreamEvent {
  id: string;
  label: string;
  detail: string;
  timestamp: number;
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
  events: StreamEvent[];
}

type NavTab = "streams" | "create" | "sdk";
type StreamFilter = "all" | "active" | "completed" | "cancelled";

function computeVestedExact(stream: StreamItem, nowSec: number): number {
  const effective =
    stream.cancelled && stream.cancelledAt < nowSec ? stream.cancelledAt : nowSec;
  if (effective < stream.cliffTime || effective <= stream.startTime) return 0;
  if (effective >= stream.endTime) return stream.totalAmount;
  const elapsed = effective - stream.startTime;
  const duration = stream.endTime - stream.startTime;
  return (stream.totalAmount * elapsed) / duration;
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
  const whole = Math.max(0, Math.floor(sec));
  if (whole === 0) return "0s";
  if (whole < 60) return `${whole}s`;
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return s === 0 ? `${m}m` : `${m}m ${s}s`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>("streams");
  const [network, setNetwork] = useState<"testnet" | "mainnet">("testnet");
  const [walletConnected, setWalletConnected] = useState(true);
  const [simOffsetSec, setSimOffsetSec] = useState(0);
  const [paused, setPaused] = useState(false);
  const [nowSec, setNowSec] = useState(() => Date.now() / 1000);
  const [filter, setFilter] = useState<StreamFilter>("all");
  const [copiedSdk, setCopiedSdk] = useState(false);

  // Smooth 100ms ticker for live fractional streaming accrual
  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => {
      setNowSec(Date.now() / 1000 + simOffsetSec);
    }, 100);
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
        events: [
          { id: "e1", label: "Stream created", detail: "12,000 USDC locked in escrow", timestamp: base },
          { id: "e2", label: "Cliff unlocked", detail: "Linear accrual started (80.0 USDC/s)", timestamp: base + 15 },
        ],
      },
      {
        id: 2,
        label: "Soroban Audit Bounty Split",
        token: "USDC",
        totalAmount: 5000,
        startTime: base - 10,
        cliffTime: base + 65,
        endTime: base + 190,
        cancellable: true,
        cancelled: false,
        cancelledAt: 0,
        recipients: [
          { address: "GAUDIT...4R9T", bps: 5000, claimed: 0 },
          { address: "GREVIEW...8N1Q", bps: 3000, claimed: 0 },
          { address: "GTREAS...2K7V", bps: 2000, claimed: 0 },
        ],
        events: [
          { id: "e3", label: "Stream created", detail: "5,000 USDC locked with 75s cliff", timestamp: base - 10 },
        ],
      },
      {
        id: 3,
        label: "SCF Community Tooling Grant",
        token: "XLM",
        totalAmount: 25000,
        startTime: base - 180,
        cliffTime: base - 150,
        endTime: base - 10,
        cancellable: false,
        cancelled: false,
        cancelledAt: 0,
        recipients: [
          { address: "GBUILD...3P8M", bps: 8000, claimed: 20000 },
          { address: "GOPS...5L2W", bps: 2000, claimed: 2500 },
        ],
        events: [
          { id: "e4", label: "Stream created", detail: "25,000 XLM non-cancellable grant", timestamp: base - 180 },
          { id: "e5", label: "Claimed", detail: "GBUILD...3P8M withdrew 20,000 XLM", timestamp: base - 15 },
        ],
      },
    ];
  });

  const [selectedId, setSelectedId] = useState<number>(1);

  // Create Stream Form State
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
    let flowPerSec = 0;

    for (const s of streams) {
      const v = computeVestedExact(s, nowSec);
      const c = s.recipients.reduce((acc, r) => acc + r.claimed, 0);
      escrowed += s.cancelled ? v : s.totalAmount;
      vested += v;
      claimed += c;
      if (!s.cancelled && nowSec < s.endTime) {
        activeCount += 1;
        if (nowSec >= s.cliffTime) {
          flowPerSec += s.totalAmount / Math.max(1, s.endTime - s.startTime);
        }
      }
    }
    return { escrowed, vested, claimed, activeCount, flowPerSec };
  }, [streams, nowSec]);

  const filteredStreams = useMemo(() => {
    return streams.filter((s) => {
      const status = getStreamStatus(s, nowSec);
      if (filter === "all") return true;
      if (filter === "active") return status.key === "streaming" || status.key === "cliff";
      return status.key === filter;
    });
  }, [streams, filter, nowSec]);

  const selectedStream =
    streams.find((s) => s.id === selectedId) ?? filteredStreams[0] ?? streams[0];

  function handleTimeJump(deltaSec: number) {
    setSimOffsetSec((v) => v + deltaSec);
    setNowSec((n) => n + deltaSec);
  }

  function handleResetClock() {
    setSimOffsetSec(0);
    setNowSec(Date.now() / 1000);
  }

  function applyPreset(preset: "payroll" | "grant" | "bounty") {
    if (preset === "payroll") {
      setLabel("Engineering Payroll Split");
      setToken("USDC");
      setTotalAmount("15000");
      setDurationSec("180");
      setCliffSec("0");
      setCancellable(true);
      setRecipients([
        { address: "GLEAD...9K1A", bps: 5000 },
        { address: "GENG1...3M8C", bps: 3000 },
        { address: "GENG2...7P4D", bps: 2000 },
      ]);
    } else if (preset === "grant") {
      setLabel("SCF Milestone Grant");
      setToken("XLM");
      setTotalAmount("30000");
      setDurationSec("240");
      setCliffSec("45");
      setCancellable(false);
      setRecipients([
        { address: "GTEAM...2A9F", bps: 7500 },
        { address: "GAUDIT...6B1E", bps: 2500 },
      ]);
    } else {
      setLabel("Hackathon Prize Split");
      setToken("USDC");
      setTotalAmount("4000");
      setDurationSec("60");
      setCliffSec("0");
      setCancellable(true);
      setRecipients([
        { address: "GWIN1...1X4Z", bps: 5000 },
        { address: "GWIN2...8Q2Y", bps: 3000 },
        { address: "GWIN3...4R7M", bps: 2000 },
      ]);
    }
    setFormError(null);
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
    const start = Math.floor(nowSec);
    const newId = Math.max(0, ...streams.map((s) => s.id)) + 1;
    const newStream: StreamItem = {
      id: newId,
      label: label.trim() || `Stream #${newId}`,
      token,
      totalAmount: amt,
      startTime: start,
      cliffTime: start + cliff,
      endTime: start + dur,
      cancellable,
      cancelled: false,
      cancelledAt: 0,
      recipients: recipients.map((r) => ({ address: r.address.trim(), bps: r.bps, claimed: 0 })),
      events: [
        {
          id: `e-${Date.now()}`,
          label: "Stream created",
          detail: `${amt.toLocaleString()} ${token} locked across ${recipients.length} recipients`,
          timestamp: start,
        },
      ],
    };
    setStreams((prev) => [newStream, ...prev]);
    setSelectedId(newId);
    setActiveTab("streams");
  }

  function handleClaim(streamId: number, addr: string) {
    setStreams((prev) =>
      prev.map((s) => {
        if (s.id !== streamId) return s;
        const vested = Math.floor(computeVestedExact(s, nowSec));
        let delta = 0;
        const updatedRecipients = s.recipients.map((r) => {
          if (r.address !== addr) return r;
          const share = Math.floor((vested * r.bps) / 10000);
          delta = Math.max(0, share - r.claimed);
          return { ...r, claimed: share };
        });
        if (delta <= 0) return s;
        return {
          ...s,
          recipients: updatedRecipients,
          events: [
            {
              id: `claim-${Date.now()}-${addr}`,
              label: "Claimed",
              detail: `${addr} withdrew ${delta.toLocaleString()} ${s.token}`,
              timestamp: Math.floor(nowSec),
            },
            ...s.events,
          ],
        };
      })
    );
  }

  function handleClaimAll(streamId: number) {
    setStreams((prev) =>
      prev.map((s) => {
        if (s.id !== streamId) return s;
        const vested = Math.floor(computeVestedExact(s, nowSec));
        let totalDelta = 0;
        const updatedRecipients = s.recipients.map((r) => {
          const share = Math.floor((vested * r.bps) / 10000);
          totalDelta += Math.max(0, share - r.claimed);
          return { ...r, claimed: share };
        });
        if (totalDelta <= 0) return s;
        return {
          ...s,
          recipients: updatedRecipients,
          events: [
            {
              id: `claimall-${Date.now()}`,
              label: "Batch claim",
              detail: `Distributed ${totalDelta.toLocaleString()} ${s.token} to all recipients`,
              timestamp: Math.floor(nowSec),
            },
            ...s.events,
          ],
        };
      })
    );
  }

  function handleCancel(streamId: number) {
    setStreams((prev) =>
      prev.map((s) => {
        if (s.id !== streamId || !s.cancellable || s.cancelled) return s;
        const vested = Math.floor(computeVestedExact(s, nowSec));
        const refunded = Math.max(0, s.totalAmount - vested);
        return {
          ...s,
          cancelled: true,
          cancelledAt: nowSec,
          events: [
            {
              id: `cancel-${Date.now()}`,
              label: "Stream cancelled",
              detail: `Refunded ${refunded.toLocaleString()} ${s.token} unvested balance to sender`,
              timestamp: Math.floor(nowSec),
            },
            ...s.events,
          ],
        };
      })
    );
  }

  const sdkSnippet = useMemo(() => {
    const target = selectedStream;
    if (!target) return "";
    return `import { SoroStreamClient, NETWORK_PRESETS } from "@sorostream/sdk";

const client = new SoroStreamClient({
  contractId: "C...", // Deployed SoroStream contract
  ...NETWORK_PRESETS.${network},
});

const tx = await client.buildCreateStreamSplitTx({
  sender: "GCAESAR...7X2K",
  token: "${target.token === "USDC" ? "CUSDC_SAC_ADDRESS" : "CXLM_NATIVE_SAC"}",
  totalAmount: ${target.totalAmount}n,
  startTime: ${Math.floor(target.startTime)},
  cliffTime: ${Math.floor(target.cliffTime)},
  endTime: ${Math.floor(target.endTime)},
  cancellable: ${target.cancellable},
  recipients: [
${target.recipients.map((r) => `    { address: "${r.address}", bps: ${r.bps} }`).join(",\n")}
  ],
});`;
  }, [selectedStream, network]);

  return (
    <div className="app-layout">
      <aside className="rail">
        <div>
          <div className="rail-brand">
            <div className="brand-mark" aria-hidden="true">
              <Waves size={17} strokeWidth={2.4} />
            </div>
            <div>
              <h1>SoroStream</h1>
              <span>Soroban Treasury OS</span>
            </div>
          </div>

          <nav className="rail-nav" aria-label="Primary navigation">
            <button
              type="button"
              className={`nav-item ${activeTab === "streams" ? "active" : ""}`}
              onClick={() => setActiveTab("streams")}
            >
              <span className="nav-item-left">
                <Activity size={15} aria-hidden="true" />
                Streams & Splits
              </span>
              <span className="nav-count">{streams.length}</span>
            </button>

            <button
              type="button"
              className={`nav-item ${activeTab === "create" ? "active" : ""}`}
              onClick={() => setActiveTab("create")}
            >
              <span className="nav-item-left">
                <Plus size={15} aria-hidden="true" />
                Create Stream
              </span>
            </button>

            <button
              type="button"
              className={`nav-item ${activeTab === "sdk" ? "active" : ""}`}
              onClick={() => setActiveTab("sdk")}
            >
              <span className="nav-item-left">
                <Code2 size={15} aria-hidden="true" />
                SDK & Contract
              </span>
            </button>
          </nav>
        </div>

        <div className="rail-footer">
          <div className="field" style={{ marginBottom: 4 }}>
            <label htmlFor="rail-network" style={{ fontSize: "0.72rem" }}>
              Network
            </label>
            <select
              id="rail-network"
              name="network"
              value={network}
              onChange={(e) => setNetwork(e.target.value as "testnet" | "mainnet")}
            >
              <option value="testnet">Stellar Testnet</option>
              <option value="mainnet">Stellar Mainnet</option>
            </select>
          </div>

          <div className="wallet-box">
            <div className="wallet-status">
              <span>{walletConnected ? "Freighter Connected" : "Wallet Disconnected"}</span>
              <Wallet size={13} color={walletConnected ? "#10B981" : "#8E9BB3"} aria-hidden="true" />
            </div>
            <div className="wallet-addr">
              {walletConnected ? "GCAESAR...7X2K" : "Connect to sign tx"}
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              style={{ width: "100%", marginTop: 8 }}
              onClick={() => setWalletConnected((w) => !w)}
            >
              {walletConnected ? "Disconnect" : "Connect Freighter"}
            </button>
          </div>
        </div>
      </aside>

      <div className="stage">
        <header className="stage-header">
          <div className="stage-title">
            <h2>
              {activeTab === "streams" && "Treasury Streams & Revenue Splits"}
              {activeTab === "create" && "Create Programmable Stream"}
              {activeTab === "sdk" && "@sorostream/sdk Integration"}
            </h2>
            <p>
              {activeTab === "streams" &&
                "Real-time Soroban escrow streaming, cliff unlocks, and pro-rata claiming"}
              {activeTab === "create" &&
                "Configure linear vesting, cliff schedules, and multi-recipient basis-point splits"}
              {activeTab === "sdk" &&
                "Ready-to-run TypeScript transaction builder synced to your selected stream"}
            </p>
          </div>

          <div className="stage-actions">
            <div className="clock-bar" role="group" aria-label="Ledger time simulator">
              <span className="clock-label">
                <span className={paused ? "dot-paused" : "dot-live"} aria-hidden="true" />
                {simOffsetSec >= 0 ? `+${simOffsetSec}s` : `${simOffsetSec}s`}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? "Resume simulation clock" : "Pause simulation clock"}
              >
                {paused ? <Play size={12} aria-hidden="true" /> : <Pause size={12} aria-hidden="true" />}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={() => handleTimeJump(30)}
              >
                <FastForward size={12} aria-hidden="true" />
                +30s
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={() => handleTimeJump(120)}
              >
                +2m
              </button>
              {simOffsetSec !== 0 && (
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={handleResetClock}
                  aria-label="Reset simulation time"
                >
                  <RotateCcw size={12} aria-hidden="true" />
                </button>
              )}
            </div>

            {activeTab !== "create" && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setActiveTab("create")}
              >
                <Plus size={14} aria-hidden="true" />
                New Stream
              </button>
            )}
          </div>
        </header>

        <main className="stage-content">
          {activeTab === "streams" && (
            <>
              <section className="hero-metrics" aria-label="Live treasury telemetry">
                <div className="hero-metric">
                  <div className="hero-metric-label">
                    <span>Live Vested Balance</span>
                    <Activity size={14} color="#10B981" aria-hidden="true" />
                  </div>
                  <div className="hero-metric-value" style={{ color: "#6EE7B7" }}>
                    {telemetry.vested.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                  <div className="hero-metric-sub">
                    Streaming +{telemetry.flowPerSec.toFixed(1)} tokens/sec across {telemetry.activeCount} active
                  </div>
                </div>

                <div className="hero-metric">
                  <div className="hero-metric-label">
                    <span>Committed Escrow</span>
                    <ShieldCheck size={14} color="#F59E0B" aria-hidden="true" />
                  </div>
                  <div className="hero-metric-value">{telemetry.escrowed.toLocaleString()}</div>
                  <div className="hero-metric-sub">{streams.length} total contracts</div>
                </div>

                <div className="hero-metric">
                  <div className="hero-metric-label">
                    <span>Claimed to Date</span>
                    <Coins size={14} color="#8B5CF6" aria-hidden="true" />
                  </div>
                  <div className="hero-metric-value">{telemetry.claimed.toLocaleString()}</div>
                  <div className="hero-metric-sub">
                    {Math.max(0, Math.floor(telemetry.vested - telemetry.claimed)).toLocaleString()} ready to claim
                  </div>
                </div>

                <div className="hero-metric">
                  <div className="hero-metric-label">
                    <span>Active Streams</span>
                    <Layers size={14} color="#8E9BB3" aria-hidden="true" />
                  </div>
                  <div className="hero-metric-value">{telemetry.activeCount}</div>
                  <div className="hero-metric-sub">
                    {network === "testnet" ? "Soroban Testnet" : "Soroban Mainnet"}
                  </div>
                </div>
              </section>

              <div className="streams-grid">
                <section className="surface-card" aria-label="Stream directory">
                  <div className="surface-header">
                    <h3 className="surface-title">Streams ({filteredStreams.length})</h3>
                    <div className="filter-tabs" role="tablist" aria-label="Filter streams">
                      {(
                        [
                          { id: "all", label: "All" },
                          { id: "active", label: "Active" },
                          { id: "completed", label: "Done" },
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

                  <div>
                    {filteredStreams.map((stream) => {
                      const vested = computeVestedExact(stream, nowSec);
                      const pct =
                        stream.totalAmount > 0
                          ? Math.min(100, (vested / stream.totalAmount) * 100)
                          : 0;
                      const status = getStreamStatus(stream, nowSec);
                      const isSelected = selectedStream?.id === stream.id;

                      return (
                        <button
                          type="button"
                          key={stream.id}
                          className={`stream-list-item ${isSelected ? "selected" : ""}`}
                          onClick={() => setSelectedId(stream.id)}
                        >
                          <div className="stream-row-top">
                            <span className="stream-row-name">{stream.label}</span>
                            <span className={`status-pill ${status.className}`}>
                              {status.key === "streaming" && <Activity size={10} aria-hidden="true" />}
                              {status.key === "cliff" && <Clock size={10} aria-hidden="true" />}
                              {status.key === "completed" && <CheckCircle2 size={10} aria-hidden="true" />}
                              {status.key === "cancelled" && <XCircle size={10} aria-hidden="true" />}
                              {status.label}
                            </span>
                          </div>

                          <div className="mini-progress-track">
                            <div
                              className="mini-progress-fill"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: stream.cancelled
                                  ? "#EF4444"
                                  : status.key === "completed"
                                    ? "#8B5CF6"
                                    : "#10B981",
                              }}
                            />
                          </div>

                          <div className="stream-row-sub">
                            <span className="mono">
                              {vested.toLocaleString(undefined, {
                                minimumFractionDigits: 1,
                                maximumFractionDigits: 1,
                              })}{" "}
                              / {stream.totalAmount.toLocaleString()} {stream.token}
                            </span>
                            <span>{stream.recipients.length} recipients</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {selectedStream && (
                  <section className="surface-card" aria-label="Selected stream inspector">
                    <div className="surface-header">
                      <h3 className="surface-title">Stream #{selectedStream.id} Inspector</h3>
                      {selectedStream.cancellable &&
                        !selectedStream.cancelled &&
                        nowSec < selectedStream.endTime && (
                          <button
                            type="button"
                            className="btn btn-danger btn-xs"
                            onClick={() => handleCancel(selectedStream.id)}
                          >
                            Cancel & Refund
                          </button>
                        )}
                    </div>

                    <div className="inspector-body">
                      {(() => {
                        const vested = computeVestedExact(selectedStream, nowSec);
                        const vestedFloor = Math.floor(vested);
                        const totalClaimed = selectedStream.recipients.reduce(
                          (a, r) => a + r.claimed,
                          0
                        );
                        const totalClaimable = selectedStream.recipients.reduce((acc, r) => {
                          const entitled = Math.floor((vestedFloor * r.bps) / 10000);
                          return acc + Math.max(0, entitled - r.claimed);
                        }, 0);
                        const duration = Math.max(
                          1,
                          selectedStream.endTime - selectedStream.startTime
                        );
                        const remainingSec = Math.max(0, selectedStream.endTime - nowSec);
                        const ratePerSec = selectedStream.totalAmount / duration;

                        return (
                          <>
                            <div className="inspector-top">
                              <div>
                                <h3>{selectedStream.label}</h3>
                                <div className="inspector-meta">
                                  <span className="mono">{ratePerSec.toFixed(2)} {selectedStream.token}/s</span>
                                  <span>
                                    {selectedStream.cancelled
                                      ? "Cancelled"
                                      : remainingSec > 0
                                        ? `${formatDuration(remainingSec)} remaining`
                                        : "Fully vested"}
                                  </span>
                                  <span>
                                    {selectedStream.cancellable ? "Cancellable" : "Irrevocable"}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="inspector-kpis">
                              <div className="inspector-kpi">
                                <label>Escrowed</label>
                                <strong>
                                  {selectedStream.totalAmount.toLocaleString()} {selectedStream.token}
                                </strong>
                              </div>
                              <div className="inspector-kpi">
                                <label>Live Vested</label>
                                <strong style={{ color: "#6EE7B7" }}>
                                  {vested.toLocaleString(undefined, {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  })}{" "}
                                  {selectedStream.token}
                                </strong>
                              </div>
                              <div className="inspector-kpi">
                                <label>Claimed</label>
                                <strong>
                                  {totalClaimed.toLocaleString()} {selectedStream.token}
                                </strong>
                              </div>
                            </div>

                            <VestingCurve
                              streamId={selectedStream.id}
                              startTime={selectedStream.startTime}
                              cliffTime={selectedStream.cliffTime}
                              endTime={selectedStream.endTime}
                              nowSec={nowSec}
                              cancelled={selectedStream.cancelled}
                              cancelledAt={selectedStream.cancelledAt}
                              totalAmount={selectedStream.totalAmount}
                              vestedAmount={vestedFloor}
                              token={selectedStream.token}
                            />

                            <div className="section-head-sm">
                              <span>Recipient Splits ({selectedStream.recipients.length})</span>
                              <button
                                type="button"
                                className="btn btn-claim btn-xs"
                                disabled={totalClaimable <= 0}
                                onClick={() => handleClaimAll(selectedStream.id)}
                              >
                                Claim All ({totalClaimable.toLocaleString()} {selectedStream.token})
                              </button>
                            </div>

                            <div className="recipient-table">
                              {selectedStream.recipients.map((r, idx) => {
                                const entitled = Math.floor((vestedFloor * r.bps) / 10000);
                                const claimable = Math.max(0, entitled - r.claimed);

                                return (
                                  <div className="recipient-row-card" key={`${r.address}-${idx}`}>
                                    <div className="recipient-info">
                                      <span
                                        className="swatch"
                                        style={{
                                          backgroundColor:
                                            SPLIT_COLORS[idx % SPLIT_COLORS.length],
                                        }}
                                        aria-hidden="true"
                                      />
                                      <span className="mono">{r.address}</span>
                                      <span className="share-badge">
                                        {(r.bps / 100).toFixed(1)}%
                                      </span>
                                    </div>

                                    <div className="recipient-actions">
                                      <div className="claim-figures">
                                        <strong>
                                          {claimable.toLocaleString()} {selectedStream.token}
                                        </strong>
                                        <span>{r.claimed.toLocaleString()} claimed</span>
                                      </div>
                                      <button
                                        type="button"
                                        className="btn btn-claim btn-xs"
                                        disabled={claimable <= 0}
                                        onClick={() => handleClaim(selectedStream.id, r.address)}
                                      >
                                        Claim
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>

                            <div className="section-head-sm">
                              <span>Ledger Activity</span>
                            </div>
                            <div className="event-feed">
                              {selectedStream.events.slice(0, 4).map((ev) => (
                                <div className="event-row" key={ev.id}>
                                  <span>
                                    <strong style={{ color: "#F5F7FC" }}>{ev.label}</strong> —{" "}
                                    {ev.detail}
                                  </span>
                                  <span className="mono" style={{ color: "#56627A" }}>
                                    #{ev.timestamp % 100000}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  </section>
                )}
              </div>
            </>
          )}

          {activeTab === "create" && (
            <>
              <div className="preset-row">
                <button
                  type="button"
                  className="preset-btn"
                  onClick={() => applyPreset("payroll")}
                >
                  <strong>Engineering Payroll</strong>
                  <span>15,000 USDC · 3 recipients · No cliff</span>
                </button>
                <button
                  type="button"
                  className="preset-btn"
                  onClick={() => applyPreset("grant")}
                >
                  <strong>SCF Milestone Grant</strong>
                  <span>30,000 XLM · 45s cliff · Irrevocable</span>
                </button>
                <button
                  type="button"
                  className="preset-btn"
                  onClick={() => applyPreset("bounty")}
                >
                  <strong>Hackathon Prize Split</strong>
                  <span>4,000 USDC · 50/30/20 split</span>
                </button>
              </div>

              <div className="studio-grid">
                <section className="surface-card">
                  <div className="surface-header">
                    <h3 className="surface-title">Stream & Split Parameters</h3>
                  </div>
                  <div className="inspector-body">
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

                      <div className="field">
                        <label htmlFor="recipient-addr-0">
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
                                style={{
                                  backgroundColor: SPLIT_COLORS[idx % SPLIT_COLORS.length],
                                }}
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
                                onClick={() =>
                                  setRecipients(recipients.filter((_, i) => i !== idx))
                                }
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

                      <button type="submit" className="btn btn-primary" style={{ width: "100%" }}>
                        Deploy Stream & Split
                      </button>
                    </form>
                  </div>
                </section>

                <section className="surface-card">
                  <div className="surface-header">
                    <h3 className="surface-title">Schedule Preview</h3>
                  </div>
                  <div className="inspector-body">
                    <VestingCurve
                      streamId={999}
                      startTime={0}
                      cliffTime={Math.max(0, Number(cliffSec) || 0)}
                      endTime={Math.max(1, Number(durationSec) || 120)}
                      nowSec={Math.max(0, Number(cliffSec) || 0)}
                      cancelled={false}
                      cancelledAt={0}
                      totalAmount={Math.max(0, Number(totalAmount) || 0)}
                      vestedAmount={0}
                      token={token}
                    />
                    <div className="inspector-kpis" style={{ marginBottom: 0, borderBottom: "none" }}>
                      <div className="inspector-kpi">
                        <label>Flow Rate</label>
                        <strong>
                          {(
                            (Number(totalAmount) || 0) /
                            Math.max(1, Number(durationSec) || 1)
                          ).toFixed(2)}{" "}
                          {token}/s
                        </strong>
                      </div>
                      <div className="inspector-kpi">
                        <label>Recipients</label>
                        <strong>{recipients.length}</strong>
                      </div>
                      <div className="inspector-kpi">
                        <label>Allocation</label>
                        <strong style={{ color: bpsSum === 10000 ? "#6EE7B7" : "#FCA5A5" }}>
                          {(bpsSum / 100).toFixed(1)}%
                        </strong>
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            </>
          )}

          {activeTab === "sdk" && (
            <section className="surface-card">
              <div className="surface-header">
                <h3 className="surface-title">
                  @sorostream/sdk — Stream #{selectedStream?.id ?? 1}
                </h3>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  onClick={() => {
                    navigator.clipboard?.writeText(sdkSnippet);
                    setCopiedSdk(true);
                    setTimeout(() => setCopiedSdk(false), 1800);
                  }}
                >
                  <Copy size={12} aria-hidden="true" />
                  {copiedSdk ? "Copied" : "Copy snippet"}
                </button>
              </div>
              <div className="inspector-body">
                <pre className="code-block">
                  <code>{sdkSnippet}</code>
                </pre>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
