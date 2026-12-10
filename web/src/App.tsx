import { useEffect, useState } from "react";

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

function computeVested(stream: StreamItem, nowSec: number): number {
  const effective =
    stream.cancelled && stream.cancelledAt < nowSec ? stream.cancelledAt : nowSec;
  if (effective < stream.cliffTime || effective <= stream.startTime) return 0;
  if (effective >= stream.endTime) return stream.totalAmount;
  const elapsed = effective - stream.startTime;
  const duration = stream.endTime - stream.startTime;
  return Math.floor((stream.totalAmount * elapsed) / duration);
}

export default function App() {
  const [network, setNetwork] = useState<"testnet" | "mainnet">("testnet");
  const [simOffsetSec, setSimOffsetSec] = useState(0);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const id = setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000) + simOffsetSec);
    }, 1000);
    return () => clearInterval(id);
  }, [simOffsetSec]);

  const [streams, setStreams] = useState<StreamItem[]>(() => {
    const base = Math.floor(Date.now() / 1000) - 35;
    return [
      {
        id: 1,
        label: "Core Contributors Payroll",
        token: "USDC",
        totalAmount: 10000,
        startTime: base,
        cliffTime: base + 10,
        endTime: base + 120,
        cancellable: true,
        cancelled: false,
        cancelledAt: 0,
        recipients: [
          { address: "GALICE...7X2K", bps: 7000, claimed: 0 },
          { address: "GBOB...9M4P", bps: 3000, claimed: 0 },
        ],
      },
    ];
  });

  // Form state
  const [label, setLabel] = useState("Ecosystem Grant Split");
  const [token, setToken] = useState("USDC");
  const [totalAmount, setTotalAmount] = useState("5000");
  const [durationSec, setDurationSec] = useState("120");
  const [cliffSec, setCliffSec] = useState("15");
  const [cancellable, setCancellable] = useState(true);
  const [recipients, setRecipients] = useState([
    { address: "GDEV1...A1B2", bps: 6000 },
    { address: "GTREASURY...C3D4", bps: 4000 },
  ]);
  const [formError, setFormError] = useState<string | null>(null);

  const bpsSum = recipients.reduce((acc, r) => acc + (Number(r.bps) || 0), 0);

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(totalAmount);
    const dur = Number(durationSec);
    const cliff = Number(cliffSec);
    if (!amt || amt <= 0) return setFormError("Amount must be positive.");
    if (!dur || dur <= 0 || cliff > dur) {
      return setFormError("Duration must be > 0 and cliff <= duration.");
    }
    if (bpsSum !== 10000) {
      return setFormError(`Recipient shares must equal 10,000 bps (100%), got ${bpsSum}.`);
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
        recipients: recipients.map((r) => ({ ...r, claimed: 0 })),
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
    <div className="container">
      <header className="header">
        <div className="brand">
          <h1>SoroStream</h1>
          <p>Programmable Token Streaming, Cliff Vesting & Multi-Recipient Splits on Soroban</p>
        </div>
        <div className="controls">
          <select
            value={network}
            onChange={(e) => setNetwork(e.target.value as "testnet" | "mainnet")}
            style={{ width: "auto" }}
          >
            <option value="testnet">Stellar Testnet</option>
            <option value="mainnet">Stellar Mainnet</option>
          </select>
          <button
            className="btn-secondary btn-sm"
            onClick={() => setSimOffsetSec((v) => v + 30)}
          >
            +30s Fast-Forward
          </button>
          <span className="badge">Interactive Simulator</span>
        </div>
      </header>

      <div className="grid">
        <section className="card">
          <h2>Create Stream & Split</h2>
          <form onSubmit={handleCreate}>
            <div className="field">
              <label>Stream Label</label>
              <input value={label} onChange={(e) => setLabel(e.target.value)} />
            </div>

            <div className="row">
              <div className="field">
                <label>Token</label>
                <select value={token} onChange={(e) => setToken(e.target.value)}>
                  <option value="USDC">USDC (SAC)</option>
                  <option value="XLM">XLM (Native)</option>
                </select>
              </div>
              <div className="field">
                <label>Total Amount</label>
                <input
                  type="number"
                  value={totalAmount}
                  onChange={(e) => setTotalAmount(e.target.value)}
                />
              </div>
            </div>

            <div className="row">
              <div className="field">
                <label>Duration (seconds)</label>
                <input
                  type="number"
                  value={durationSec}
                  onChange={(e) => setDurationSec(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Cliff (seconds)</label>
                <input
                  type="number"
                  value={cliffSec}
                  onChange={(e) => setCliffSec(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label>
                Recipients ({bpsSum / 100}% / 100% allocated)
              </label>
              {recipients.map((r, idx) => (
                <div className="recipient-row" key={idx}>
                  <input
                    placeholder="G... address"
                    value={r.address}
                    onChange={(e) => {
                      const next = [...recipients];
                      next[idx].address = e.target.value;
                      setRecipients(next);
                    }}
                  />
                  <input
                    type="number"
                    placeholder="bps"
                    value={r.bps}
                    onChange={(e) => {
                      const next = [...recipients];
                      next[idx].bps = Number(e.target.value);
                      setRecipients(next);
                    }}
                  />
                  <button
                    type="button"
                    className="btn-danger btn-sm"
                    onClick={() =>
                      setRecipients(recipients.filter((_, i) => i !== idx))
                    }
                    disabled={recipients.length <= 1}
                  >
                    ×
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() =>
                  setRecipients([...recipients, { address: "GNEW...ADDR", bps: 0 }])
                }
              >
                + Add Recipient
              </button>
            </div>

            <div className="field" style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                id="cancellable"
                type="checkbox"
                checked={cancellable}
                onChange={(e) => setCancellable(e.target.checked)}
                style={{ width: "auto" }}
              />
              <label htmlFor="cancellable" style={{ margin: 0 }}>
                Sender can cancel & refund unvested balance
              </label>
            </div>

            {formError && <div className="error">{formError}</div>}
            <button type="submit" className="btn-primary">
              Create Stream Split
            </button>
          </form>
        </section>

        <section className="card">
          <h2>Active Streams ({streams.length})</h2>
          {streams.map((s) => {
            const vested = computeVested(s, nowSec);
            const pct = Math.min(100, Math.round((vested / s.totalAmount) * 100));
            const inCliff = nowSec < s.cliffTime && !s.cancelled;

            return (
              <div className="stream-card" key={s.id}>
                <div className="stream-top">
                  <div>
                    <strong>{s.label}</strong>{" "}
                    <span className="muted">#{s.id}</span>
                  </div>
                  <div>
                    {s.cancelled ? (
                      <span className="badge" style={{ color: "var(--red)" }}>
                        Cancelled
                      </span>
                    ) : inCliff ? (
                      <span className="badge" style={{ color: "var(--amber)" }}>
                        In Cliff ({s.cliffTime - nowSec}s)
                      </span>
                    ) : (
                      <span className="badge">{pct}% Vested</span>
                    )}
                  </div>
                </div>

                <div className="muted" style={{ fontSize: "0.85rem" }}>
                  {vested.toLocaleString()} / {s.totalAmount.toLocaleString()} {s.token} vested
                </div>

                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${pct}%` }} />
                </div>

                <div className="split-list">
                  {s.recipients.map((r) => {
                    const share = Math.floor((vested * r.bps) / 10000);
                    const claimable = Math.max(0, share - r.claimed);
                    return (
                      <div className="split-item" key={r.address}>
                        <div>
                          <strong>{r.address}</strong>{" "}
                          <span className="muted">({r.bps / 100}%)</span>
                          <div className="muted" style={{ fontSize: "0.78rem" }}>
                            Claimed: {r.claimed} {s.token} · Claimable: {claimable}{" "}
                            {s.token}
                          </div>
                        </div>
                        <button
                          className="btn-secondary btn-sm"
                          disabled={claimable <= 0}
                          onClick={() => handleClaim(s.id, r.address)}
                        >
                          Claim
                        </button>
                      </div>
                    );
                  })}
                </div>

                {s.cancellable && !s.cancelled && (
                  <div style={{ marginTop: 10, textAlign: "right" }}>
                    <button
                      className="btn-danger btn-sm"
                      onClick={() => handleCancel(s.id)}
                    >
                      Cancel & Refund Unvested ({s.totalAmount - vested} {s.token})
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
}
