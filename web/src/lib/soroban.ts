import freighter from "@stellar/freighter-api";
import {
  Address,
  Contract,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

export const STROOPS_PER_TOKEN = 10_000_000;

export const TESTNET_CONFIG = {
  contractId: "CD5ZONLVUPJXNF4A6RREEA57PVYAHG445Z3RJHXVO3JUFULLFS6F35CS",
  rpcUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: Networks.TESTNET,
  explorerBase: "https://stellar.expert/explorer/testnet",
  readSourceAccount: "GALNOZUWVF24AVEJCRF3ALBZH4FC24QRBARVYHXRXFKHLJANHJZM7VCH",
  tokens: {
    XLM: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
    USDC: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  },
} as const;

export type TokenSymbol = "XLM" | "USDC";

export interface OnChainRecipient {
  address: string;
  bps: number;
  claimed: number;
}

export interface OnChainStream {
  id: number;
  sender: string;
  token: TokenSymbol;
  tokenContract: string;
  totalAmount: number;
  startTime: number;
  cliffTime: number;
  endTime: number;
  cancellable: boolean;
  cancelled: boolean;
  cancelledAt: number;
  recipients: OnChainRecipient[];
}

const server = new rpc.Server(TESTNET_CONFIG.rpcUrl);

function contractInstance(contractId = TESTNET_CONFIG.contractId) {
  return new Contract(contractId);
}

export function tokenContractToSymbol(tokenContract: string): TokenSymbol {
  if (tokenContract === TESTNET_CONFIG.tokens.USDC) return "USDC";
  return "XLM";
}

export function shortenAddress(addr: string): string {
  if (!addr || addr.length < 14) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export async function isAccountFunded(address: string): Promise<boolean> {
  try {
    await server.getAccount(address);
    return true;
  } catch {
    return false;
  }
}

export async function fundWithFriendbot(address: string): Promise<void> {
  const res = await fetch(
    `https://friendbot.stellar.org/?addr=${encodeURIComponent(address)}`
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      text ? `Friendbot failed: ${text.slice(0, 140)}` : "Friendbot funding request failed."
    );
  }
}

export async function connectFreighter(): Promise<{
  address: string;
  network: string;
}> {
  const conn = await freighter.isConnected();
  if (!conn.isConnected) {
    throw new Error(
      "Freighter browser extension was not detected. Install Freighter and refresh the page."
    );
  }

  const access = await freighter.requestAccess();
  if (access.error) {
    throw new Error(
      typeof access.error === "string"
        ? access.error
        : access.error.message || "Freighter access was declined."
    );
  }
  if (!access.address) {
    throw new Error("No Stellar public key returned by Freighter.");
  }

  const net = await freighter.getNetwork();
  return {
    address: access.address,
    network: net.network || "TESTNET",
  };
}

export async function checkFreighterSession(): Promise<string | null> {
  try {
    const conn = await freighter.isConnected();
    if (!conn.isConnected) return null;
    const allowed = await freighter.isAllowed();
    if (!allowed.isAllowed) return null;
    const addr = await freighter.getAddress();
    return addr.address || null;
  } catch {
    return null;
  }
}

async function signAndSend(preparedXdr: string, signerAddress: string): Promise<string> {
  const signed = await freighter.signTransaction(preparedXdr, {
    networkPassphrase: TESTNET_CONFIG.networkPassphrase,
    address: signerAddress,
  });

  if (signed.error || !signed.signedTxXdr) {
    throw new Error(
      typeof signed.error === "string"
        ? signed.error
        : signed.error?.message || "Transaction signing was cancelled in Freighter."
    );
  }

  const signedTx = TransactionBuilder.fromXDR(
    signed.signedTxXdr,
    TESTNET_CONFIG.networkPassphrase
  );

  const sendRes = await server.sendTransaction(signedTx);
  if (sendRes.status === "ERROR") {
    throw new Error("Soroban RPC rejected the transaction. Check balances and parameters.");
  }

  const hash = sendRes.hash;
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 1200));
    const txRes = await server.getTransaction(hash);
    if (txRes.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return hash;
    }
    if (txRes.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new Error("Transaction failed on Soroban Testnet.");
    }
  }

  return hash;
}

export async function fetchOnChainStream(
  streamId: number,
  sourceAccount: string = TESTNET_CONFIG.readSourceAccount
): Promise<OnChainStream | null> {
  const account = await server.getAccount(sourceAccount);
  const tx = new TransactionBuilder(account, {
    fee: "1000",
    networkPassphrase: TESTNET_CONFIG.networkPassphrase,
  })
    .addOperation(
      contractInstance().call("get_stream", nativeToScVal(BigInt(streamId), { type: "u64" }))
    )
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) {
    return null;
  }

  const raw = scValToNative(sim.result.retval) as Record<string, unknown>;
  const tokenContract = String(raw.token);

  return {
    id: Number(raw.id),
    sender: String(raw.sender),
    token: tokenContractToSymbol(tokenContract),
    tokenContract,
    totalAmount: Number(raw.total_amount) / STROOPS_PER_TOKEN,
    startTime: Number(raw.start_time),
    cliffTime: Number(raw.cliff_time),
    endTime: Number(raw.end_time),
    cancellable: Boolean(raw.cancellable),
    cancelled: Boolean(raw.cancelled),
    cancelledAt: Number(raw.cancelled_at),
    recipients: (raw.recipients as Array<Record<string, unknown>>).map((r) => ({
      address: String(r.address),
      bps: Number(r.bps),
      claimed: Number(r.claimed) / STROOPS_PER_TOKEN,
    })),
  };
}

export async function fetchAllOnChainStreams(
  sourceAccount: string = TESTNET_CONFIG.readSourceAccount,
  maxStreams = 25
): Promise<OnChainStream[]> {
  const results: OnChainStream[] = [];
  for (let id = 1; id <= maxStreams; id++) {
    const stream = await fetchOnChainStream(id, sourceAccount);
    if (!stream) break;
    results.push(stream);
  }
  return results.reverse();
}

export async function submitCreateStreamSplit(params: {
  sender: string;
  token: TokenSymbol;
  totalAmount: number;
  durationSec: number;
  cliffSec: number;
  cancellable: boolean;
  recipients: { address: string; bps: number }[];
}): Promise<{ hash: string }> {
  const account = await server.getAccount(params.sender);
  const now = Math.floor(Date.now() / 1000);
  const startTime = now;
  const cliffTime = now + params.cliffSec;
  const endTime = now + params.durationSec;
  const totalStroops = BigInt(Math.round(params.totalAmount * STROOPS_PER_TOKEN));
  const tokenAddress = TESTNET_CONFIG.tokens[params.token];

  const recipientsScVal = xdr.ScVal.scvVec(
    params.recipients.map((r) =>
      xdr.ScVal.scvMap([
        new xdr.ScMapEntry({
          key: xdr.ScVal.scvSymbol("address"),
          val: new Address(r.address).toScVal(),
        }),
        new xdr.ScMapEntry({
          key: xdr.ScVal.scvSymbol("bps"),
          val: nativeToScVal(r.bps, { type: "u32" }),
        }),
      ])
    )
  );

  const tx = new TransactionBuilder(account, {
    fee: "100000",
    networkPassphrase: TESTNET_CONFIG.networkPassphrase,
  })
    .addOperation(
      contractInstance().call(
        "create_stream_split",
        new Address(params.sender).toScVal(),
        new Address(tokenAddress).toScVal(),
        nativeToScVal(totalStroops, { type: "i128" }),
        nativeToScVal(BigInt(startTime), { type: "u64" }),
        nativeToScVal(BigInt(cliffTime), { type: "u64" }),
        nativeToScVal(BigInt(endTime), { type: "u64" }),
        nativeToScVal(params.cancellable, { type: "bool" }),
        recipientsScVal
      )
    )
    .setTimeout(60)
    .build();

  const prepared = await server.prepareTransaction(tx);
  const hash = await signAndSend(prepared.toXDR(), params.sender);
  return { hash };
}

export async function submitClaim(params: {
  streamId: number;
  recipient: string;
  caller: string;
}): Promise<{ hash: string }> {
  const account = await server.getAccount(params.caller);
  const tx = new TransactionBuilder(account, {
    fee: "100000",
    networkPassphrase: TESTNET_CONFIG.networkPassphrase,
  })
    .addOperation(
      contractInstance().call(
        "claim",
        nativeToScVal(BigInt(params.streamId), { type: "u64" }),
        new Address(params.recipient).toScVal()
      )
    )
    .setTimeout(60)
    .build();

  const prepared = await server.prepareTransaction(tx);
  const hash = await signAndSend(prepared.toXDR(), params.caller);
  return { hash };
}

export async function submitClaimAll(params: {
  streamId: number;
  caller: string;
}): Promise<{ hash: string }> {
  const account = await server.getAccount(params.caller);
  const tx = new TransactionBuilder(account, {
    fee: "100000",
    networkPassphrase: TESTNET_CONFIG.networkPassphrase,
  })
    .addOperation(
      contractInstance().call(
        "claim_all",
        nativeToScVal(BigInt(params.streamId), { type: "u64" })
      )
    )
    .setTimeout(60)
    .build();

  const prepared = await server.prepareTransaction(tx);
  const hash = await signAndSend(prepared.toXDR(), params.caller);
  return { hash };
}

export async function submitCancelStream(params: {
  streamId: number;
  sender: string;
}): Promise<{ hash: string }> {
  const account = await server.getAccount(params.sender);
  const tx = new TransactionBuilder(account, {
    fee: "100000",
    networkPassphrase: TESTNET_CONFIG.networkPassphrase,
  })
    .addOperation(
      contractInstance().call(
        "cancel_stream",
        nativeToScVal(BigInt(params.streamId), { type: "u64" })
      )
    )
    .setTimeout(60)
    .build();

  const prepared = await server.prepareTransaction(tx);
  const hash = await signAndSend(prepared.toXDR(), params.sender);
  return { hash };
}
