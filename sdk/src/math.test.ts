import assert from "node:assert/strict";
import test from "node:test";
import {
  computeClaimableFor,
  computeVestedAmount,
  validateRecipients,
} from "./math.js";
import type { Stream } from "./types.js";

test("validateRecipients enforces 10,000 bps sum", () => {
  assert.equal(validateRecipients([]), "At least one recipient is required.");
  assert.match(
    validateRecipients([{ address: "GABC", bps: 5000 }]) ?? "",
    /10,000/
  );
  assert.equal(
    validateRecipients([
      { address: "GABC", bps: 7000 },
      { address: "GDEF", bps: 3000 },
    ]),
    null
  );
});

test("computeVestedAmount and computeClaimableFor match Rust contract math", () => {
  const stream: Stream = {
    id: 1n,
    sender: "GSENDER",
    token: "CUSDC",
    totalAmount: 1000n,
    startTime: 0,
    cliffTime: 20,
    endTime: 100,
    cancellable: true,
    cancelled: false,
    cancelledAt: 0,
    recipients: [
      { address: "GALICE", bps: 7000, claimed: 0n },
      { address: "GBOB", bps: 3000, claimed: 0n },
    ],
  };

  assert.equal(computeVestedAmount(stream, 10), 0n);
  assert.equal(computeVestedAmount(stream, 50), 500n);
  assert.equal(computeClaimableFor(stream, "GALICE", 50), 350n);
  assert.equal(computeClaimableFor(stream, "GBOB", 50), 150n);
  assert.equal(computeVestedAmount(stream, 150), 1000n);
});
