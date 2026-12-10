import type { RecipientInput, Stream } from "./types.js";

export const BPS_DENOMINATOR = 10_000n;
export const MAX_RECIPIENTS = 20;

/** Validate recipient list and basis points sum (must equal 10,000). */
export function validateRecipients(recipients: RecipientInput[]): string | null {
  if (recipients.length === 0) return "At least one recipient is required.";
  if (recipients.length > MAX_RECIPIENTS) {
    return `Maximum ${MAX_RECIPIENTS} recipients allowed.`;
  }
  let sum = 0;
  for (const r of recipients) {
    if (!Number.isInteger(r.bps) || r.bps <= 0) {
      return "Each recipient must have a positive integer basis-points share.";
    }
    sum += r.bps;
  }
  if (sum !== 10_000) {
    return `Recipient shares must sum to 10,000 bps (100%), got ${sum}.`;
  }
  return null;
}

/** Mirror of the Rust `compute_vested` logic for live UI ticking and previews. */
export function computeVestedAmount(stream: Stream, nowSec: number): bigint {
  const effectiveTime =
    stream.cancelled && stream.cancelledAt < nowSec ? stream.cancelledAt : nowSec;

  if (effectiveTime < stream.cliffTime || effectiveTime <= stream.startTime) {
    return 0n;
  }
  if (effectiveTime >= stream.endTime) {
    return stream.totalAmount;
  }

  const elapsed = BigInt(effectiveTime - stream.startTime);
  const duration = BigInt(stream.endTime - stream.startTime);
  return (stream.totalAmount * elapsed) / duration;
}

/** Mirror of the Rust `claimable_for` calculation for a single recipient. */
export function computeClaimableFor(
  stream: Stream,
  recipientAddress: string,
  nowSec: number
): bigint {
  const recipient = stream.recipients.find((r) => r.address === recipientAddress);
  if (!recipient) return 0n;
  const vested = computeVestedAmount(stream, nowSec);
  const share = (vested * BigInt(recipient.bps)) / BPS_DENOMINATOR;
  return share > recipient.claimed ? share - recipient.claimed : 0n;
}
