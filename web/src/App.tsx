import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Copy,
  ExternalLink,
  Layers,
  Loader2,
  Pause,
  Play,
  Plus,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Wallet,
  Waves,
  X,
} from "lucide-react";
import { SPLIT_COLORS, SplitBar } from "./components/SplitBar";
import { VestingCurve } from "./components/VestingCurve";
import {
  TESTNET_CONFIG,
  checkFreighterSession,
  connectFreighter,
  fetchAllOnChainStreams,
  fundWithFriendbot,
  isAccountFunded,
  shortenAddress,
  submitCancelStream,
  submitClaim,
  submitClaimAll,
  submitCreateStreamSplit,
  type TokenSymbol,
} from "./lib/soroban";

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
  sender?: string;
  token: TokenSymbol;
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
type DataMode = "testnet" | "demo";

interface TxNotice {
  kind: "info" | "success" | "error";
  message: string;
  txHash?: string;
  showFriendbot?: boolean;
}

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
    return { key: "cancelled", label: "Cancelled", className: "pill-cancelled" };
  }
  if (nowSec >= stream.endTime) {
    return { key: "completed", label: "Completed", className: "pill-completed" };
  }
  if (nowSec < stream.cliffTime) {
    return { key: "cliff", label: "Cliff locked", className: "pill-cliff" };
  }
  return { key: "streaming", label: "Streaming", className: "pill-streaming" };
}

function formatDuration(sec: number): string {
  const whole = Math.max(0, Math.floor(sec));
  if (whole === 0) return "0s";
  if (whole < 60) return `${whole}s`;
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  return s === 0 ? `${m}m` : `${m}m ${s}s`;
}

function formatAmount(val: number, decimals = 2): string {
  return val.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function TokenBadge({ token }: { token: TokenSymbol }) {
  return (
    <span
      className={`token-badge ${token === "USDC" ? "token-usdc" : "token-xlm"}`}
      aria-hidden="true"
    >
      {token === "USDC" ? "$" : "✦"}
    </span>
  );
}

function createInitialDemoStreams(): StreamItem[] {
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
        {
          id: "e1",
          label: "Stream created",
          detail: "12,000 USDC locked in Soroban escrow",
          timestamp: base,
        },
        {
          id: "e2",
          label: "Cliff unlocked",
          detail: "Linear accrual started at 80.0 USDC/s",
          timestamp: base + 15,
        },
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
        {
          id: "e3",
          label: "Stream created",
          detail: "5,000 USDC locked with 75s cliff",
          timestamp: base - 10,
        },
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
        {
          id: "e4",
          label: "Stream created",
          detail: "25,000 XLM irrevocable grant",
          timestamp: base - 180,
        },
        {
          id: "e5",
          label: "Withdrawal settled",
          detail: "GBUILD...3P8M claimed 20,000 XLM",
          timestamp: base - 15,
        },
      ],
    },
  ];
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>("streams");
  const [mode, setMode] = useState<DataMode>("testnet");
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [clockOpen, setClockOpen] = useState(false);
  const [simOffsetSec, setSimOffsetSec] = useState(0);
  const [paused, setPaused] = useState(false);
  const [nowSec, setNowSec] = useState(() => Date.now() / 1000);
  const [filter, setFilter] = useState<StreamFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedSdk, setCopiedSdk] = useState(false);

  const [demoStreams, setDemoStreams] = useState<StreamItem[]>(createInitialDemoStreams);
  const [liveStreams, setLiveStreams] = useState<StreamItem[]>([]);
  const [loadingStreams, setLoadingStreams] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<TxNotice | null>(null);
  const [localLabels, setLocalLabels] = useState<Record<number, string>>({
    1: "Testnet Genesis Stream",
  });

  const streams = mode === "testnet" ? liveStreams : demoStreams;
  const [selectedId, setSelectedId] = useState<number>(0);

  // Create form state (defaults to XLM for easy Friendbot testing)
  const [label, setLabel] = useState("Contributor XLM Stream");
  const [token, setToken] = useState<TokenSymbol>("XLM");
  const [totalAmount, setTotalAmount] = useState("25");
  const [durationSec, setDurationSec] = useState("300");
  const [cliffSec, setCliffSec] = useState("15");
  const [cancellable, setCancellable] = useState(true);
  const [recipients, setRecipients] = useState<{ address: string; bps: number }[]>([
    { address: TESTNET_CONFIG.readSourceAccount, bps: 10000 },
  ]);
  const [formError, setFormError] = useState<string | null>(null);

  const bpsSum = recipients.reduce((acc, r) => acc + (Number(r.bps) || 0), 0);

  // Tick local clock for live vesting accrual display
  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => {
      setNowSec(Date.now() / 1000 + (mode === "demo" ? simOffsetSec : 0));
    }, 150);
    return () => clearInterval(id);
  }, [simOffsetSec, paused, mode]);

  // Auto-detect existing Freighter permission on load
  useEffect(() => {
    checkFreighterSession().then(async (addr) => {
      if (addr) {
        setWalletAddress(addr);
        setRecipients((prev) =>
          prev.length === 1 && prev[0].address === TESTNET_CONFIG.readSourceAccount
            ? [{ address: addr, bps: 10000 }]
            : prev
        );
        const funded = await isAccountFunded(addr);
        if (!funded) {
          setNotice({
            kind: "info",
            message: `Connected ${shortenAddress(addr)}, but this account isn't funded on Stellar Testnet yet.`,
            showFriendbot: true,
          });
        }
      }
    });
  }, []);

  // Load real on-chain Testnet streams (always simulate using funded read account)
  const loadTestnetStreams = useCallback(async () => {
    setLoadingStreams(true);
    try {
      const chainStreams = await fetchAllOnChainStreams(TESTNET_CONFIG.readSourceAccount);
      const mapped: StreamItem[] = chainStreams.map((cs) => ({
        id: cs.id,
        label: localLabels[cs.id] || `Soroban Stream #${cs.id}`,
        sender: cs.sender,
        token: cs.token,
        totalAmount: cs.totalAmount,
        startTime: cs.startTime,
        cliffTime: cs.cliffTime,
        endTime: cs.endTime,
        cancellable: cs.cancellable,
        cancelled: cs.cancelled,
        cancelledAt: cs.cancelledAt,
        recipients: cs.recipients,
        events: [
          {
            id: `chain-create-${cs.id}`,
            label: "On-chain escrow active",
            detail: `${cs.totalAmount.toLocaleString()} ${cs.token} locked by ${shortenAddress(cs.sender)}`,
            timestamp: cs.startTime,
          },
          ...(cs.cancelled
            ? [
                {
                  id: `chain-cancel-${cs.id}`,
                  label: "Stream cancelled",
                  detail: "Unvested balance refunded on-chain",
                  timestamp: cs.cancelledAt,
                },
              ]
            : []),
        ],
      }));
      setLiveStreams(mapped);
      if (mapped.length > 0) {
        setSelectedId((prev) => (mapped.some((m) => m.id === prev) ? prev : mapped[0].id));
      }
    } catch (err) {
      setNotice({
        kind: "error",
        message:
          err instanceof Error
            ? `Could not load Testnet streams: ${err.message}`
            : "Could not load Testnet streams from Soroban RPC.",
      });
    } finally {
      setLoadingStreams(false);
    }
  }, [localLabels]);

  useEffect(() => {
    if (mode === "testnet") {
      loadTestnetStreams();
    }
  }, [mode, loadTestnetStreams]);

  async function handleFundWallet() {
    if (!walletAddress) return;
    setSubmitting(true);
    setNotice({
      kind: "info",
      message: `Funding ${shortenAddress(walletAddress)} with 10,000 Testnet XLM via Friendbot...`,
    });
    try {
      await fundWithFriendbot(walletAddress);
      setNotice({
        kind: "success",
        message: `Funded ${shortenAddress(walletAddress)} on Stellar Testnet. You can now create and claim streams.`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        message: err instanceof Error ? err.message : "Friendbot funding failed.",
        showFriendbot: true,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConnectWallet() {
    if (walletAddress) {
      setWalletAddress(null);
      setNotice({ kind: "info", message: "Wallet disconnected from this session." });
      return;
    }
    try {
      const { address, network } = await connectFreighter();
      setWalletAddress(address);
      setRecipients((prev) =>
        prev.length === 1 && prev[0].address === TESTNET_CONFIG.readSourceAccount
          ? [{ address, bps: 10000 }]
          : prev
      );
      const funded = await isAccountFunded(address);
      if (!funded) {
        setNotice({
          kind: "info",
          message: `Connected ${shortenAddress(address)}, but this account isn't funded on Stellar Testnet yet.`,
          showFriendbot: true,
        });
      } else if (network && network.toUpperCase() !== "TESTNET") {
        setNotice({
          kind: "info",
          message: `Connected ${shortenAddress(address)}, but Freighter is on ${network}. Switch Freighter to TESTNET before signing.`,
        });
      } else {
        setNotice({
          kind: "success",
          message: `Connected Freighter wallet ${shortenAddress(address)} on Testnet.`,
        });
      }
    } catch (err) {
      setNotice({
        kind: "error",
        message: err instanceof Error ? err.message : "Failed to connect Freighter.",
      });
    }
  }

  const telemetry = useMemo(() => {
    let usdcVested = 0;
    let xlmVested = 0;
    let usdcEscrow = 0;
    let xlmEscrow = 0;
    let usdcClaimed = 0;
    let xlmClaimed = 0;
    let activeCount = 0;
    let usdcFlow = 0;
    let xlmFlow = 0;

    for (const s of streams) {
      const v = computeVestedExact(s, nowSec);
      const c = s.recipients.reduce((acc, r) => acc + r.claimed, 0);
      const committed = s.cancelled ? v : s.totalAmount;

      if (s.token === "USDC") {
        usdcVested += v;
        usdcEscrow += committed;
        usdcClaimed += c;
      } else {
        xlmVested += v;
        xlmEscrow += committed;
        xlmClaimed += c;
      }

      if (!s.cancelled && nowSec < s.endTime) {
        activeCount += 1;
        if (nowSec >= s.cliffTime) {
          const rate = s.totalAmount / Math.max(1, s.endTime - s.startTime);
          if (s.token === "USDC") usdcFlow += rate;
          else xlmFlow += rate;
        }
      }
    }

    return {
      usdcVested,
      xlmVested,
      usdcEscrow,
      xlmEscrow,
      usdcClaimed,
      xlmClaimed,
      activeCount,
      usdcFlow,
      xlmFlow,
    };
  }, [streams, nowSec]);

  const filteredStreams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return streams.filter((s) => {
      const status = getStreamStatus(s, nowSec);
      const matchesFilter =
        filter === "all" ||
        (filter === "active"
          ? status.key === "streaming" || status.key === "cliff"
          : status.key === filter);
      if (!matchesFilter) return false;
      if (!q) return true;
      return (
        s.label.toLowerCase().includes(q) ||
        s.token.toLowerCase().includes(q) ||
        s.recipients.some((r) => r.address.toLowerCase().includes(q))
      );
    });
  }, [streams, filter, nowSec, searchQuery]);

  const selectedStream =
    filteredStreams.find((s) => s.id === selectedId) ?? filteredStreams[0] ?? null;

  function handleTimeJump(deltaSec: number) {
    setSimOffsetSec((v) => v + deltaSec);
    setNowSec((n) => n + deltaSec);
  }

  function handleResetClock() {
    setSimOffsetSec(0);
    setNowSec(Date.now() / 1000);
  }

  function applyPreset(preset: "payroll" | "grant" | "bounty") {
    const fallbackAddr = walletAddress || TESTNET_CONFIG.readSourceAccount;
    if (preset === "payroll") {
      setLabel("Contributor XLM Payroll");
      setToken("XLM");
      setTotalAmount("50");
      setDurationSec("300");
      setCliffSec("0");
      setCancellable(true);
      setRecipients([
        { address: fallbackAddr, bps: 7000 },
        { address: TESTNET_CONFIG.readSourceAccount, bps: 3000 },
      ]);
    } else if (preset === "grant") {
      setLabel("SCF Milestone Grant");
      setToken("XLM");
      setTotalAmount("100");
      setDurationSec("600");
      setCliffSec("60");
      setCancellable(false);
      setRecipients([{ address: fallbackAddr, bps: 10000 }]);
    } else {
      setLabel("USDC Bounty Split");
      setToken("USDC");
      setTotalAmount("25");
      setDurationSec("180");
      setCliffSec("0");
      setCancellable(true);
      setRecipients([{ address: fallbackAddr, bps: 10000 }]);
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

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(totalAmount);
    const dur = Number(durationSec);
    const cliff = Number(cliffSec);
    if (!amt || amt <= 0) return setFormError("Total amount must be greater than zero.");
    if (!dur || dur <= 0 || cliff < 0 || cliff > dur) {
      return setFormError("Duration must be greater than 0 and cliff cannot exceed duration.");
    }
    if (recipients.some((r) => !r.address.trim())) {
      return setFormError("Every recipient requires a Stellar address.");
    }
    if (bpsSum !== 10000) {
      return setFormError(`Recipient shares must equal 10,000 bps (100%), currently ${bpsSum} bps.`);
    }

    setFormError(null);

    if (mode === "testnet") {
      if (!walletAddress) {
        setFormError("Connect your Freighter wallet in the sidebar to sign on Stellar Testnet.");
        return;
      }
      if (recipients.some((r) => !r.address.trim().startsWith("G") || r.address.trim().length !== 56)) {
        setFormError("In Live Testnet mode, each recipient must be a valid 56-character Stellar G... address.");
        return;
      }

      setSubmitting(true);
      setNotice({ kind: "info", message: "Preparing create_stream_split transaction for Freighter..." });
      try {
        const { hash } = await submitCreateStreamSplit({
          sender: walletAddress,
          token,
          totalAmount: amt,
          durationSec: dur,
          cliffSec: cliff,
          cancellable,
          recipients: recipients.map((r) => ({ address: r.address.trim(), bps: r.bps })),
        });
        const nextEstimatedId = Math.max(0, ...liveStreams.map((s) => s.id)) + 1;
        if (label.trim()) {
          setLocalLabels((prev) => ({ ...prev, [nextEstimatedId]: label.trim() }));
        }
        setNotice({
          kind: "success",
          message: `Stream created on Stellar Testnet (${amt} ${token} escrowed).`,
          txHash: hash,
        });
        await loadTestnetStreams();
        setActiveTab("streams");
      } catch (err) {
        setNotice({
          kind: "error",
          message: err instanceof Error ? err.message : "Transaction failed.",
        });
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Demo mode
    const start = Math.floor(nowSec);
    const newId = Math.max(0, ...demoStreams.map((s) => s.id)) + 1;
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
    setDemoStreams((prev) => [newStream, ...prev]);
    setSelectedId(newId);
    setActiveTab("streams");
  }

  async function handleClaim(streamId: number, addr: string) {
    if (mode === "testnet") {
      if (!walletAddress) {
        setNotice({
          kind: "error",
          message: "Connect your Freighter wallet to push or claim payouts on Testnet.",
        });
        return;
      }
      setSubmitting(true);
      setNotice({
        kind: "info",
        message: `Pushing vested payout to ${shortenAddress(addr)} on Stream #${streamId}...`,
      });
      try {
        const { hash } = await submitClaim({
          streamId,
          recipient: addr,
          caller: walletAddress,
        });
        setNotice({
          kind: "success",
          message: `Payout settled directly to ${shortenAddress(addr)} on Stellar Testnet.`,
          txHash: hash,
        });
        await loadTestnetStreams();
      } catch (err) {
        setNotice({
          kind: "error",
          message: err instanceof Error ? err.message : "Claim transaction failed.",
        });
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setDemoStreams((prev) =>
      prev.map((s) => {
        if (s.id !== streamId) return s;
        const vested = computeVestedExact(s, nowSec);
        let delta = 0;
        const updatedRecipients = s.recipients.map((r) => {
          if (r.address !== addr) return r;
          const share = (vested * r.bps) / 10000;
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
              label: "Withdrawal settled",
              detail: `${shortenAddress(addr)} claimed ${formatAmount(delta)} ${s.token}`,
              timestamp: Math.floor(nowSec),
            },
            ...s.events,
          ],
        };
      })
    );
  }

  async function handleDistributeAll(streamId: number) {
    if (mode === "testnet") {
      if (!walletAddress) {
        setNotice({
          kind: "error",
          message: "Connect your Freighter wallet to distribute payouts on Testnet.",
        });
        return;
      }
      setSubmitting(true);
      setNotice({
        kind: "info",
        message: `Distributing vested funds to all recipients on Stream #${streamId}...`,
      });
      try {
        const { hash } = await submitClaimAll({
          streamId,
          caller: walletAddress,
        });
        setNotice({
          kind: "success",
          message: `Distributed all vested funds directly to recipients on Stream #${streamId}.`,
          txHash: hash,
        });
        await loadTestnetStreams();
      } catch (err) {
        setNotice({
          kind: "error",
          message: err instanceof Error ? err.message : "Distribute all transaction failed.",
        });
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setDemoStreams((prev) =>
      prev.map((s) => {
        if (s.id !== streamId) return s;
        const vested = computeVestedExact(s, nowSec);
        let totalDelta = 0;
        const updatedRecipients = s.recipients.map((r) => {
          const share = (vested * r.bps) / 10000;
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
              label: "Batch payout",
              detail: `Distributed ${formatAmount(totalDelta)} ${s.token} across recipients`,
              timestamp: Math.floor(nowSec),
            },
            ...s.events,
          ],
        };
      })
    );
  }

  async function handleCancel(streamId: number) {
    if (mode === "testnet") {
      if (!walletAddress) {
        setNotice({ kind: "error", message: "Connect your Freighter wallet to cancel a stream." });
        return;
      }
      const target = liveStreams.find((s) => s.id === streamId);
      if (target?.sender && target.sender !== walletAddress) {
        setNotice({
          kind: "error",
          message: `Only stream sender ${shortenAddress(target.sender)} can cancel Stream #${streamId}.`,
        });
        return;
      }
      setSubmitting(true);
      setNotice({ kind: "info", message: `Submitting cancel_stream(${streamId}) to Testnet...` });
      try {
        const { hash } = await submitCancelStream({ streamId, sender: walletAddress });
        setNotice({
          kind: "success",
          message: `Stream #${streamId} cancelled and unvested balance refunded.`,
          txHash: hash,
        });
        await loadTestnetStreams();
      } catch (err) {
        setNotice({
          kind: "error",
          message: err instanceof Error ? err.message : "Cancel transaction failed.",
        });
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setDemoStreams((prev) =>
      prev.map((s) => {
        if (s.id !== streamId || !s.cancellable || s.cancelled) return s;
        const vested = computeVestedExact(s, nowSec);
        const refunded = Math.max(0, s.totalAmount - vested);
        return {
          ...s,
          cancelled: true,
          cancelledAt: nowSec,
          events: [
            {
              id: `cancel-${Date.now()}`,
              label: "Stream cancelled",
              detail: `Refunded ${formatAmount(refunded)} ${s.token} unvested balance`,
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
    const tokenAddr =
      target?.token === "USDC" ? TESTNET_CONFIG.tokens.USDC : TESTNET_CONFIG.tokens.XLM;
    const sender = walletAddress || target?.sender || TESTNET_CONFIG.readSourceAccount;
    const totalStroops = Math.round((target?.totalAmount ?? 100) * 10_000_000);
    const recips = target?.recipients ?? [{ address: sender, bps: 10000 }];

    return `import { SoroStreamClient, NETWORK_PRESETS } from "@sorostream/sdk";

const client = new SoroStreamClient({
  contractId: "${TESTNET_CONFIG.contractId}",
  ...NETWORK_PRESETS.testnet,
});

const tx = await client.buildCreateStreamSplitTx({
  sender: "${sender}",
  token: "${tokenAddr}",
  totalAmount: ${totalStroops}n, // ${target?.totalAmount ?? 100} ${target?.token ?? "XLM"} (7 decimals)
  startTime: ${Math.floor(target?.startTime ?? Date.now() / 1000)},
  cliffTime: ${Math.floor(target?.cliffTime ?? Date.now() / 1000 + 30)},
  endTime: ${Math.floor(target?.endTime ?? Date.now() / 1000 + 3600)},
  cancellable: ${target?.cancellable ?? true},
  recipients: [
${recips.map((r) => `    { address: "${r.address}", bps: ${r.bps} }`).join(",\n")}
  ],
});`;
  }, [selectedStream, walletAddress]);

  const previewAmt = Math.max(0, Number(totalAmount) || 0);
  const previewDur = Math.max(1, Number(durationSec) || 1);
  const previewCliff = Math.max(0, Math.min(previewDur, Number(cliffSec) || 0));
  const previewRate = previewAmt / previewDur;

  const primaryAsset = mode === "testnet" && telemetry.usdcEscrow === 0 ? "XLM" : "USDC";

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Workspace navigation">
        <div className="sidebar-top">
          <div className="brand-lockup">
            <div className="brand-left">
              <div className="brand-mark" aria-hidden="true">
                <Waves size={15} strokeWidth={2.4} />
              </div>
              <span className="brand-name">SoroStream</span>
            </div>
            <span className="brand-tag">Soroban</span>
          </div>

          <nav className="sidebar-nav" aria-label="Primary sections">
            <button
              type="button"
              className={`nav-item ${activeTab === "streams" ? "active" : ""}`}
              onClick={() => setActiveTab("streams")}
            >
              <span className="nav-item-left">
                <Layers size={16} aria-hidden="true" />
                Streams
              </span>
              <span className="nav-count">{streams.length}</span>
            </button>

            <button
              type="button"
              className={`nav-item ${activeTab === "create" ? "active" : ""}`}
              onClick={() => setActiveTab("create")}
            >
              <span className="nav-item-left">
                <PlusCircle size={16} aria-hidden="true" />
                Create stream
              </span>
            </button>

            <button
              type="button"
              className={`nav-item ${activeTab === "sdk" ? "active" : ""}`}
              onClick={() => setActiveTab("sdk")}
            >
              <span className="nav-item-left">
                <Code2 size={16} aria-hidden="true" />
                SDK & contract
              </span>
            </button>
          </nav>
        </div>

        <div className="sidebar-footer">
          {mode === "demo" && (
            <div className="clock-drawer">
              <button
                type="button"
                className="clock-toggle"
                aria-expanded={clockOpen}
                onClick={() => setClockOpen((o) => !o)}
              >
                <span className="clock-toggle-left">
                  <Clock size={13} aria-hidden="true" />
                  Preview clock
                </span>
                <span className="clock-toggle-left mono" style={{ fontSize: "0.72rem" }}>
                  <span className={paused ? "dot-paused" : "dot-live"} aria-hidden="true" />
                  {simOffsetSec >= 0 ? `+${simOffsetSec}s` : `${simOffsetSec}s`}
                  {clockOpen ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
                </span>
              </button>

              {clockOpen && (
                <div className="clock-body">
                  <p className="clock-hint">
                    Advance local demo time to preview cliff unlocks and claims.
                  </p>
                  <div className="clock-grid">
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() => setPaused((p) => !p)}
                    >
                      {paused ? <Play size={11} /> : <Pause size={11} />}
                      {paused ? "Resume" : "Pause"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() => handleTimeJump(30)}
                    >
                      +30s
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() => handleTimeJump(120)}
                    >
                      +2m
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs"
                      disabled={simOffsetSec === 0}
                      onClick={handleResetClock}
                    >
                      <RotateCcw size={11} />
                      Reset
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="network-switch" role="group" aria-label="Data source mode">
            <button
              type="button"
              className={`network-opt ${mode === "testnet" ? "active" : ""}`}
              aria-pressed={mode === "testnet"}
              onClick={() => {
                setMode("testnet");
                setSimOffsetSec(0);
              }}
            >
              <span className="net-dot net-dot-main" aria-hidden="true" />
              Testnet
            </button>
            <button
              type="button"
              className={`network-opt ${mode === "demo" ? "active" : ""}`}
              aria-pressed={mode === "demo"}
              onClick={() => setMode("demo")}
            >
              <span className="net-dot net-dot-test" aria-hidden="true" />
              Demo
            </button>
          </div>

          <button type="button" className="wallet-card" onClick={handleConnectWallet}>
            <div className="wallet-meta">
              <span className="wallet-label">
                <span
                  className={walletAddress ? "dot-live" : "dot-paused"}
                  aria-hidden="true"
                />
                {walletAddress ? "Freighter connected" : "Freighter wallet"}
              </span>
              <span className="wallet-addr mono">
                {walletAddress ? shortenAddress(walletAddress) : "Connect wallet"}
              </span>
            </div>
            <Wallet size={15} color="#6b7280" aria-hidden="true" />
          </button>
        </div>
      </aside>

      <main className="main-content">
        <div className="main-inner">
          {notice && (
            <div className={`tx-banner ${notice.kind}`} role="status">
              <span>{notice.message}</span>
              <div className="tx-banner-actions">
                {notice.showFriendbot && walletAddress && (
                  <button
                    type="button"
                    className="btn btn-primary btn-xs"
                    disabled={submitting}
                    onClick={handleFundWallet}
                  >
                    {submitting ? "Funding..." : "Fund with Friendbot"}
                  </button>
                )}
                {notice.txHash && (
                  <a
                    className="tx-link"
                    href={`${TESTNET_CONFIG.explorerBase}/tx/${notice.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Stellar Expert
                    <ExternalLink size={12} />
                  </a>
                )}
                <button
                  type="button"
                  className="btn-link"
                  style={{ color: "inherit" }}
                  aria-label="Dismiss notification"
                  onClick={() => setNotice(null)}
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          )}

          {activeTab === "streams" && (
            <>
              <div className="page-header">
                <div>
                  <h1 className="page-title">Treasury Streams</h1>
                  <p className="page-subtitle">
                    {mode === "testnet"
                      ? `Live on Stellar Testnet · Contract ${shortenAddress(TESTNET_CONFIG.contractId)}`
                      : "Local demo preview with simulated ledger time."}
                  </p>
                </div>
                <div className="header-actions">
                  {mode === "testnet" && (
                    <button
                      type="button"
                      className="btn"
                      disabled={loadingStreams}
                      onClick={loadTestnetStreams}
                    >
                      <RefreshCw
                        size={14}
                        className={loadingStreams ? "spin" : ""}
                        aria-hidden="true"
                      />
                      Refresh
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setActiveTab("create")}
                  >
                    <Plus size={15} aria-hidden="true" />
                    New stream
                  </button>
                </div>
              </div>

              <section className="kpi-grid" aria-label="Treasury overview">
                <div className="kpi-card">
                  <div className="kpi-top">
                    <span className="kpi-label">Live vested ({primaryAsset})</span>
                  </div>
                  <div className="kpi-value accent">
                    {formatAmount(
                      primaryAsset === "XLM" ? telemetry.xlmVested : telemetry.usdcVested,
                      2
                    )}
                  </div>
                  <div className="kpi-sub">
                    {primaryAsset === "XLM"
                      ? `+ ${formatAmount(telemetry.usdcVested, 2)} USDC vested`
                      : `+ ${formatAmount(telemetry.xlmVested, 0)} XLM vested`}
                  </div>
                </div>

                <div className="kpi-card">
                  <div className="kpi-top">
                    <span className="kpi-label">Committed escrow</span>
                  </div>
                  <div className="kpi-value">
                    {(primaryAsset === "XLM"
                      ? telemetry.xlmEscrow
                      : telemetry.usdcEscrow
                    ).toLocaleString()}{" "}
                    {primaryAsset}
                  </div>
                  <div className="kpi-sub">
                    {primaryAsset === "XLM"
                      ? `+ ${telemetry.usdcEscrow.toLocaleString()} USDC locked`
                      : `+ ${telemetry.xlmEscrow.toLocaleString()} XLM locked`}
                  </div>
                </div>

                <div className="kpi-card">
                  <div className="kpi-top">
                    <span className="kpi-label">Claimed to date</span>
                  </div>
                  <div className="kpi-value">
                    {formatAmount(telemetry.xlmClaimed, 2)} XLM
                  </div>
                  <div className="kpi-sub">
                    {formatAmount(telemetry.usdcClaimed, 2)} USDC withdrawn
                  </div>
                </div>

                <div className="kpi-card">
                  <div className="kpi-top">
                    <span className="kpi-label">Active outflow</span>
                  </div>
                  <div className="kpi-value emerald">
                    +
                    {(primaryAsset === "XLM" ? telemetry.xlmFlow : telemetry.usdcFlow).toFixed(3)}{" "}
                    {primaryAsset}/s
                  </div>
                  <div className="kpi-sub">
                    {telemetry.activeCount} active{" "}
                    {telemetry.activeCount === 1 ? "stream" : "streams"}
                  </div>
                </div>
              </section>

              <div className="workspace">
                <section className="panel" aria-label="Streams list">
                  <div className="panel-header">
                    <h2 className="panel-title">
                      {mode === "testnet" ? "Testnet streams" : "Demo streams"}
                    </h2>
                    <span className="nav-count">{filteredStreams.length}</span>
                  </div>

                  <div className="list-controls">
                    <div className="search-wrap">
                      <Search size={14} aria-hidden="true" />
                      <input
                        type="search"
                        className="search-input"
                        placeholder="Search streams, assets, or addresses..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        aria-label="Search streams"
                      />
                    </div>

                    <div className="filter-pills" role="tablist" aria-label="Filter streams">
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
                          className={`filter-pill ${filter === tab.id ? "active" : ""}`}
                          onClick={() => setFilter(tab.id)}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="stream-list">
                    {loadingStreams && streams.length === 0 ? (
                      <div className="empty-state">Loading streams from Soroban Testnet...</div>
                    ) : filteredStreams.length === 0 ? (
                      <div className="empty-state">No streams match your current filter.</div>
                    ) : (
                      filteredStreams.map((stream) => {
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
                            className={`stream-row ${isSelected ? "selected" : ""}`}
                            onClick={() => setSelectedId(stream.id)}
                          >
                            <div className="stream-row-top">
                              <div className="stream-title-wrap">
                                <TokenBadge token={stream.token} />
                                <div className="stream-name-col">
                                  <span className="stream-name">{stream.label}</span>
                                  <span className="stream-meta-small">
                                    {stream.recipients.length}{" "}
                                    {stream.recipients.length === 1 ? "recipient" : "recipients"} ·{" "}
                                    {stream.cancellable ? "Cancellable" : "Irrevocable"}
                                  </span>
                                </div>
                              </div>
                              <span className={`pill ${status.className}`}>{status.label}</span>
                            </div>

                            <div className="progress-track">
                              <div
                                className="progress-fill"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: stream.cancelled
                                    ? "var(--danger)"
                                    : status.key === "completed"
                                      ? "var(--indigo)"
                                      : "var(--accent)",
                                }}
                              />
                            </div>

                            <div className="stream-row-bottom">
                              <span className="tabular" style={{ fontWeight: 600 }}>
                                {formatAmount(vested, 2)} / {stream.totalAmount.toLocaleString()}{" "}
                                {stream.token}
                              </span>
                              <span className="tabular" style={{ color: "var(--ink-muted)" }}>
                                {Math.round(pct)}%
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </section>

                {selectedStream && (
                  <section className="panel" aria-label="Stream inspector">
                    <div className="panel-header">
                      <h2 className="panel-title">Stream #{selectedStream.id}</h2>
                      {selectedStream.cancellable &&
                        !selectedStream.cancelled &&
                        nowSec < selectedStream.endTime && (
                          <button
                            type="button"
                            className="btn btn-danger btn-xs"
                            disabled={submitting}
                            onClick={() => handleCancel(selectedStream.id)}
                          >
                            Cancel & refund
                          </button>
                        )}
                    </div>

                    <div className="detail-body">
                      {(() => {
                        const vested = computeVestedExact(selectedStream, nowSec);
                        const totalClaimed = selectedStream.recipients.reduce(
                          (a, r) => a + r.claimed,
                          0
                        );
                        const totalClaimable = selectedStream.recipients.reduce((acc, r) => {
                          const entitled = (vested * r.bps) / 10000;
                          return acc + Math.max(0, entitled - r.claimed);
                        }, 0);
                        const duration = Math.max(
                          1,
                          selectedStream.endTime - selectedStream.startTime
                        );
                        const remainingSec = Math.max(0, selectedStream.endTime - nowSec);
                        const ratePerSec = selectedStream.totalAmount / duration;
                        const status = getStreamStatus(selectedStream, nowSec);

                        return (
                          <>
                            <div className="detail-hero">
                              <div className="detail-hero-left">
                                <TokenBadge token={selectedStream.token} />
                                <div>
                                  <h2 className="detail-title">{selectedStream.label}</h2>
                                  <div className="detail-meta-row">
                                    <span className="tabular" style={{ fontWeight: 600 }}>
                                      {ratePerSec.toFixed(4)} {selectedStream.token}/s
                                    </span>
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
                              <span className={`pill ${status.className}`}>{status.label}</span>
                            </div>

                            <div className="detail-stat-band">
                              <div className="detail-stat">
                                <label>Total escrowed</label>
                                <strong>
                                  {selectedStream.totalAmount.toLocaleString()}{" "}
                                  {selectedStream.token}
                                </strong>
                              </div>
                              <div className="detail-stat">
                                <label>Vested so far</label>
                                <strong style={{ color: "var(--accent)" }}>
                                  {formatAmount(vested, 3)} {selectedStream.token}
                                </strong>
                              </div>
                              <div className="detail-stat">
                                <label>Claimed</label>
                                <strong>
                                  {formatAmount(totalClaimed, 2)} {selectedStream.token}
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
                              vestedAmount={Number(vested.toFixed(2))}
                              token={selectedStream.token}
                            />

                            <div className="section-bar">
                              <h3>Recipients ({selectedStream.recipients.length})</h3>
                              <button
                                type="button"
                                className="btn btn-claim btn-xs"
                                disabled={totalClaimable <= 0 || submitting}
                                onClick={() => handleDistributeAll(selectedStream.id)}
                              >
                                Distribute all ({formatAmount(totalClaimable, 2)}{" "}
                                {selectedStream.token})
                              </button>
                            </div>

                            <SplitBar recipients={selectedStream.recipients} />

                            <div className="recipient-table">
                              <div className="recipient-table-head">
                                <span>Recipient</span>
                                <span>Share</span>
                                <span className="num-right">Claimable</span>
                                <span className="num-right">Action</span>
                              </div>
                              {selectedStream.recipients.map((r, idx) => {
                                const entitled = (vested * r.bps) / 10000;
                                const claimable = Math.max(0, entitled - r.claimed);

                                return (
                                  <div
                                    className="recipient-table-row"
                                    key={`${r.address}-${idx}`}
                                  >
                                    <div className="recipient-addr-cell">
                                      <span
                                        className="swatch"
                                        style={{
                                          backgroundColor:
                                            SPLIT_COLORS[idx % SPLIT_COLORS.length],
                                        }}
                                        aria-hidden="true"
                                      />
                                      <span className="mono" title={r.address}>
                                        {shortenAddress(r.address)}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="share-chip">
                                        {(r.bps / 100).toFixed(1)}%
                                      </span>
                                    </div>
                                    <div className="claim-stack">
                                      <strong>
                                        {formatAmount(claimable, 3)} {selectedStream.token}
                                      </strong>
                                      <span>{formatAmount(r.claimed, 2)} claimed</span>
                                    </div>
                                    <div className="num-right">
                                      <button
                                        type="button"
                                        className="btn btn-claim btn-xs"
                                        disabled={claimable <= 0 || submitting}
                                        onClick={() => handleClaim(selectedStream.id, r.address)}
                                      >
                                        Claim
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>

                            <div className="section-bar">
                              <h3>Recent activity</h3>
                            </div>
                            <div className="timeline">
                              {selectedStream.events.slice(0, 4).map((ev) => (
                                <div className="timeline-item" key={ev.id}>
                                  <div className="timeline-left">
                                    <span className="timeline-dot" aria-hidden="true" />
                                    <div className="timeline-text">
                                      <strong>{ev.label}</strong> <span>— {ev.detail}</span>
                                    </div>
                                  </div>
                                  <span className="timeline-ledger mono">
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
              <div className="page-header">
                <div>
                  <h1 className="page-title">Create Stream</h1>
                  <p className="page-subtitle">
                    {mode === "testnet"
                      ? "Sign with Freighter to lock real Testnet XLM or USDC into Soroban escrow."
                      : "Configure a simulated stream in local demo mode."}
                  </p>
                </div>
              </div>

              <div className="preset-grid">
                <button
                  type="button"
                  className="preset-card"
                  onClick={() => applyPreset("payroll")}
                >
                  <strong>Contributor XLM payroll</strong>
                  <span>50 XLM · 5m · 70/30 split</span>
                </button>
                <button
                  type="button"
                  className="preset-card"
                  onClick={() => applyPreset("grant")}
                >
                  <strong>SCF milestone grant</strong>
                  <span>100 XLM · 10m · 60s cliff</span>
                </button>
                <button
                  type="button"
                  className="preset-card"
                  onClick={() => applyPreset("bounty")}
                >
                  <strong>USDC bounty split</strong>
                  <span>25 USDC · 3m · Cancellable</span>
                </button>
              </div>

              <div className="create-layout">
                <section className="panel">
                  <div className="panel-header">
                    <h2 className="panel-title">Stream configuration</h2>
                  </div>
                  <div className="detail-body">
                    <form className="form-stack" onSubmit={handleCreate}>
                      <div className="field">
                        <label htmlFor="stream-label">Stream name (local label)</label>
                        <input
                          id="stream-label"
                          name="streamLabel"
                          value={label}
                          onChange={(e) => setLabel(e.target.value)}
                        />
                      </div>

                      <div className="row-2">
                        <div className="field">
                          <label htmlFor="stream-token">Asset</label>
                          <select
                            id="stream-token"
                            name="asset"
                            value={token}
                            onChange={(e) => setToken(e.target.value as TokenSymbol)}
                          >
                            <option value="XLM">XLM (Native Testnet SAC)</option>
                            <option value="USDC">USDC (Testnet SAC)</option>
                          </select>
                        </div>
                        <div className="field">
                          <label htmlFor="stream-amount">Total escrow amount</label>
                          <input
                            id="stream-amount"
                            name="totalAmount"
                            type="number"
                            step="any"
                            min="0.1"
                            value={totalAmount}
                            onChange={(e) => setTotalAmount(e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="row-2">
                        <div className="field">
                          <label htmlFor="stream-duration">Duration (seconds)</label>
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
                          <label htmlFor="stream-cliff">Cliff delay (seconds)</label>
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
                          <button
                            type="button"
                            className="btn-link"
                            onClick={distributeEvenly}
                          >
                            Split evenly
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
                                placeholder="G..."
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

                        <div style={{ marginTop: "4px" }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() =>
                              setRecipients([
                                ...recipients,
                                { address: TESTNET_CONFIG.readSourceAccount, bps: 0 },
                              ])
                            }
                          >
                            <Plus size={13} aria-hidden="true" />
                            Add recipient
                          </button>
                        </div>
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

                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={submitting}
                        style={{ width: "100%" }}
                      >
                        {submitting && <Loader2 size={14} className="spin" aria-hidden="true" />}
                        {submitting
                          ? "Awaiting Freighter & Testnet confirmation..."
                          : mode === "testnet"
                            ? "Sign & create stream on Testnet"
                            : "Create demo stream"}
                      </button>
                    </form>
                  </div>
                </section>

                <section className="panel sticky-preview" aria-label="Live stream preview">
                  <div className="panel-header">
                    <h2 className="panel-title">Live preview</h2>
                    <span className="pill pill-streaming">
                      {mode === "testnet" ? "Testnet" : "Demo"}
                    </span>
                  </div>
                  <div className="detail-body">
                    <VestingCurve
                      streamId={999}
                      startTime={0}
                      cliffTime={previewCliff}
                      endTime={previewDur}
                      nowSec={Math.min(previewDur, Math.max(previewCliff, previewDur * 0.45))}
                      cancelled={false}
                      cancelledAt={0}
                      totalAmount={previewAmt}
                      vestedAmount={Number((previewAmt * 0.45).toFixed(2))}
                      token={token}
                      compact
                    />

                    <div className="preview-kv-list">
                      <div className="preview-kv">
                        <span>Stream name</span>
                        <strong>{label.trim() || "Untitled stream"}</strong>
                      </div>
                      <div className="preview-kv">
                        <span>Total deposit</span>
                        <strong className="tabular">
                          {previewAmt.toLocaleString()} {token}
                        </strong>
                      </div>
                      <div className="preview-kv">
                        <span>Flow rate</span>
                        <strong className="tabular">
                          {previewRate.toFixed(4)} {token}/s
                        </strong>
                      </div>
                      <div className="preview-kv">
                        <span>Duration / Cliff</span>
                        <strong className="tabular">
                          {formatDuration(previewDur)} /{" "}
                          {previewCliff > 0 ? formatDuration(previewCliff) : "None"}
                        </strong>
                      </div>
                      <div className="preview-kv">
                        <span>Allocation total</span>
                        <strong
                          className="tabular"
                          style={{ color: bpsSum === 10000 ? "var(--emerald)" : "var(--danger)" }}
                        >
                          {(bpsSum / 100).toFixed(1)}% ({bpsSum} bps)
                        </strong>
                      </div>
                      <div className="preview-kv">
                        <span>Cancellation</span>
                        <strong>{cancellable ? "Sender cancellable" : "Irrevocable"}</strong>
                      </div>
                    </div>

                    <SplitBar
                      recipients={recipients.map((r) => ({
                        address: shortenAddress(r.address),
                        bps: r.bps,
                      }))}
                      showLegend
                    />
                  </div>
                </section>
              </div>
            </>
          )}

          {activeTab === "sdk" && (
            <>
              <div className="page-header">
                <div>
                  <h1 className="page-title">SDK & Contract</h1>
                  <p className="page-subtitle">
                    Deployed Soroban Testnet contract and TypeScript transaction builder for{" "}
                    <code className="mono">@sorostream/sdk</code>.
                  </p>
                </div>
                <a
                  className="btn"
                  href={`${TESTNET_CONFIG.explorerBase}/contract/${TESTNET_CONFIG.contractId}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  View on Stellar Expert
                  <ExternalLink size={14} aria-hidden="true" />
                </a>
              </div>

              <div className="sdk-layout">
                <section className="panel">
                  <div className="panel-header">
                    <h2 className="panel-title">Deployed contract</h2>
                  </div>
                  <div className="detail-body">
                    <div className="preview-kv-list">
                      <div className="preview-kv">
                        <span>Network</span>
                        <strong>Stellar Testnet</strong>
                      </div>
                      <div className="preview-kv">
                        <span>Contract ID</span>
                        <strong className="mono" title={TESTNET_CONFIG.contractId}>
                          {shortenAddress(TESTNET_CONFIG.contractId)}
                        </strong>
                      </div>
                      <div className="preview-kv">
                        <span>Native XLM SAC</span>
                        <strong className="mono" title={TESTNET_CONFIG.tokens.XLM}>
                          {shortenAddress(TESTNET_CONFIG.tokens.XLM)}
                        </strong>
                      </div>
                      <div className="preview-kv">
                        <span>Precision</span>
                        <strong>10,000 bps (0.01%)</strong>
                      </div>
                    </div>

                    <div className="method-list">
                      <div className="method-item">
                        <code>create_stream_split(...)</code>
                        <span>Locks SAC tokens and initializes multi-recipient linear vesting.</span>
                      </div>
                      <div className="method-item">
                        <code>claim(stream_id, recipient)</code>
                        <span>Permissionlessly settles accrued share directly to recipient.</span>
                      </div>
                      <div className="method-item">
                        <code>claim_all(stream_id)</code>
                        <span>Batch-distributes vested funds to every recipient in one call.</span>
                      </div>
                      <div className="method-item">
                        <code>cancel_stream(stream_id)</code>
                        <span>Halts vesting and refunds unvested balance to sender.</span>
                      </div>
                      <div className="method-item">
                        <code>get_stream(stream_id)</code>
                        <span>Read-only ledger query returning full stream & recipient state.</span>
                      </div>
                    </div>
                  </div>
                </section>

                <section className="panel">
                  <div className="panel-header">
                    <h2 className="panel-title">Transaction builder</h2>
                    <div className="sdk-controls">
                      {streams.length > 0 && (
                        <select
                          className="sdk-select"
                          aria-label="Select stream for SDK snippet"
                          value={selectedStream?.id ?? streams[0].id}
                          onChange={(e) => setSelectedId(Number(e.target.value))}
                        >
                          {streams.map((s) => (
                            <option key={s.id} value={s.id}>
                              #{s.id} {s.label}
                            </option>
                          ))}
                        </select>
                      )}

                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          navigator.clipboard?.writeText(sdkSnippet);
                          setCopiedSdk(true);
                          setTimeout(() => setCopiedSdk(false), 1500);
                        }}
                      >
                        {copiedSdk ? <Check size={13} /> : <Copy size={13} />}
                        {copiedSdk ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>
                  <div className="detail-body">
                    <pre className="code-block">
                      <code>{sdkSnippet}</code>
                    </pre>
                  </div>
                </section>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
