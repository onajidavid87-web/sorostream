#!/usr/bin/env node
/**
 * SoroStream Auto-Distributor (Keeper)
 *
 * Watches all active/completed streams on the SoroStream Soroban contract and
 * permissionlessly invokes `claim_all(stream_id)` whenever vested funds are ready,
 * so recipients receive XLM/USDC directly in their wallets without clicking Claim.
 *
 * Usage:
 *   node keeper/auto-distribute.mjs --once
 *   node keeper/auto-distribute.mjs --interval 30
 *
 * Env overrides:
 *   CONTRACT_ID      Deployed SoroStream contract ID
 *   KEEPER_SOURCE    Stellar CLI identity alias (default: sorostream-admin)
 *   NETWORK          Stellar network (default: testnet)
 *   MIN_PAYOUT       Minimum unclaimed tokens before auto-pushing (default: 0.5)
 */

import { execFileSync } from "node:child_process";

const STROOPS = 10_000_000;
const CONTRACT_ID =
  process.env.CONTRACT_ID ||
  "CD5ZONLVUPJXNF4A6RREEA57PVYAHG445Z3RJHXVO3JUFULLFS6F35CS";
const KEEPER_SOURCE = process.env.KEEPER_SOURCE || "sorostream-admin";
const NETWORK = process.env.NETWORK || "testnet";
const MIN_PAYOUT = Number(process.env.MIN_PAYOUT ?? "0.5");

const args = process.argv.slice(2);
const runOnce = args.includes("--once");
const intervalIdx = args.indexOf("--interval");
const intervalSec =
  intervalIdx !== -1 && args[intervalIdx + 1]
    ? Math.max(5, Number(args[intervalIdx + 1]))
    : 30;

function stellarInvoke(methodArgs, readOnly = false) {
  const cliArgs = [
    "contract",
    "invoke",
    "--id",
    CONTRACT_ID,
    "--source",
    KEEPER_SOURCE,
    "--network",
    NETWORK,
  ];
  if (readOnly) {
    cliArgs.push("--send=no");
  }
  cliArgs.push("--", ...methodArgs);

  return execFileSync("stellar", cliArgs, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function computeVested(stream, nowSec) {
  const effective =
    stream.cancelled && stream.cancelled_at < nowSec
      ? stream.cancelled_at
      : nowSec;
  if (effective < stream.cliff_time || effective <= stream.start_time) return 0;
  if (effective >= stream.end_time) return Number(stream.total_amount);
  const elapsed = effective - stream.start_time;
  const duration = stream.end_time - stream.start_time;
  return Math.floor((Number(stream.total_amount) * elapsed) / duration);
}

function computeTotalClaimable(stream, nowSec) {
  const vested = computeVested(stream, nowSec);
  let total = 0;
  for (const r of stream.recipients) {
    const share = Math.floor((vested * Number(r.bps)) / 10000);
    const claimed = Number(r.claimed);
    if (share > claimed) {
      total += share - claimed;
    }
  }
  return total;
}

function sweep() {
  const nowSec = Math.floor(Date.now() / 1000);
  console.log(
    `[${new Date().toISOString()}] Sweeping ${CONTRACT_ID.slice(0, 6)}...${CONTRACT_ID.slice(-4)} on ${NETWORK}`
  );

  for (let id = 1; id <= 50; id++) {
    let raw;
    try {
      raw = stellarInvoke(["get_stream", "--stream_id", String(id)], true);
    } catch {
      break;
    }

    let stream;
    try {
      stream = JSON.parse(raw);
    } catch {
      break;
    }

    const claimableStroops = computeTotalClaimable(stream, nowSec);
    const claimableTokens = claimableStroops / STROOPS;
    const isCompleted = nowSec >= stream.end_time || stream.cancelled;

    if (claimableStroops <= 0) {
      continue;
    }

    if (!isCompleted && claimableTokens < MIN_PAYOUT) {
      console.log(
        `  Stream #${id}: ${claimableTokens.toFixed(4)} tokens vested (< ${MIN_PAYOUT} threshold), skipping`
      );
      continue;
    }

    console.log(
      `  Stream #${id}: auto-distributing ${claimableTokens.toFixed(4)} tokens to ${stream.recipients.length} recipient(s)...`
    );
    try {
      const paidRaw = stellarInvoke(["claim_all", "--stream_id", String(id)], false);
      const paid = Number(paidRaw.replace(/"/g, "")) / STROOPS;
      console.log(
        `  ✅ Stream #${id}: pushed ${paid.toFixed(4)} tokens straight to recipient wallets.`
      );
    } catch (err) {
      console.error(
        `  ⚠️  Stream #${id}: claim_all failed:`,
        err instanceof Error ? err.message.split("\n")[0] : String(err)
      );
    }
  }
}

sweep();
if (!runOnce) {
  console.log(`Watching every ${intervalSec}s (Ctrl+C to stop)...`);
  setInterval(sweep, intervalSec * 1000);
}
