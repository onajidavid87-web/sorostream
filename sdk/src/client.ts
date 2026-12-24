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
import { validateRecipients } from "./math.js";
import type {
  CreateStreamSplitParams,
  NetworkName,
  SoroStreamConfig,
  Stream,
} from "./types.js";

export const NETWORK_PRESETS: Record<
  NetworkName,
  { rpcUrl: string; networkPassphrase: string }
> = {
  testnet: {
    rpcUrl: "https://soroban-testnet.stellar.org",
    networkPassphrase: Networks.TESTNET,
  },
  mainnet: {
    rpcUrl: "https://mainnet.sorobanrpc.com",
    networkPassphrase: Networks.PUBLIC,
  },
  futurenet: {
    rpcUrl: "https://rpc-futurenet.stellar.org",
    networkPassphrase: Networks.FUTURENET,
  },
};

export class SoroStreamClient {
  private readonly server: rpc.Server;
  private readonly contract: Contract;
  private readonly networkPassphrase: string;

  constructor(config: SoroStreamConfig) {
    this.server = new rpc.Server(config.rpcUrl);
    this.contract = new Contract(config.contractId);
    this.networkPassphrase = config.networkPassphrase;
  }

  async buildCreateStreamSplitTx(params: CreateStreamSplitParams) {
    const validationError = validateRecipients(params.recipients);
    if (validationError) {
      throw new Error(validationError);
    }

    const account = await this.server.getAccount(params.sender);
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
      networkPassphrase: this.networkPassphrase,
    })
      .addOperation(
        this.contract.call(
          "create_stream_split",
          new Address(params.sender).toScVal(),
          new Address(params.token).toScVal(),
          nativeToScVal(params.totalAmount, { type: "i128" }),
          nativeToScVal(params.startTime, { type: "u64" }),
          nativeToScVal(params.cliffTime, { type: "u64" }),
          nativeToScVal(params.endTime, { type: "u64" }),
          nativeToScVal(params.cancellable, { type: "bool" }),
          recipientsScVal
        )
      )
      .setTimeout(60)
      .build();

    return this.server.prepareTransaction(tx);
  }

  async buildClaimTx(streamId: bigint, recipient: string, caller?: string) {
    const account = await this.server.getAccount(caller ?? recipient);
    const tx = new TransactionBuilder(account, {
      fee: "100000",
      networkPassphrase: this.networkPassphrase,
    })
      .addOperation(
        this.contract.call(
          "claim",
          nativeToScVal(streamId, { type: "u64" }),
          new Address(recipient).toScVal()
        )
      )
      .setTimeout(60)
      .build();

    return this.server.prepareTransaction(tx);
  }

  async buildClaimAllTx(streamId: bigint, caller: string) {
    const account = await this.server.getAccount(caller);
    const tx = new TransactionBuilder(account, {
      fee: "100000",
      networkPassphrase: this.networkPassphrase,
    })
      .addOperation(
        this.contract.call(
          "claim_all",
          nativeToScVal(streamId, { type: "u64" })
        )
      )
      .setTimeout(60)
      .build();

    return this.server.prepareTransaction(tx);
  }

  async buildCancelStreamTx(streamId: bigint, sender: string) {
    const account = await this.server.getAccount(sender);
    const tx = new TransactionBuilder(account, {
      fee: "100000",
      networkPassphrase: this.networkPassphrase,
    })
      .addOperation(
        this.contract.call(
          "cancel_stream",
          nativeToScVal(streamId, { type: "u64" })
        )
      )
      .setTimeout(60)
      .build();

    return this.server.prepareTransaction(tx);
  }

  async getStream(streamId: bigint, sourceAccount: string): Promise<Stream> {
    const account = await this.server.getAccount(sourceAccount);
    const tx = new TransactionBuilder(account, {
      fee: "1000",
      networkPassphrase: this.networkPassphrase,
    })
      .addOperation(
        this.contract.call(
          "get_stream",
          nativeToScVal(streamId, { type: "u64" })
        )
      )
      .setTimeout(30)
      .build();

    const sim = await this.server.simulateTransaction(tx);
    if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) {
      throw new Error("Failed to simulate get_stream");
    }

    const raw = scValToNative(sim.result.retval) as Record<string, unknown>;
    return {
      id: BigInt(raw.id as number | bigint),
      sender: String(raw.sender),
      token: String(raw.token),
      totalAmount: BigInt(raw.total_amount as number | bigint),
      startTime: Number(raw.start_time),
      cliffTime: Number(raw.cliff_time),
      endTime: Number(raw.end_time),
      cancellable: Boolean(raw.cancellable),
      cancelled: Boolean(raw.cancelled),
      cancelledAt: Number(raw.cancelled_at),
      recipients: (raw.recipients as Array<Record<string, unknown>>).map(
        (r) => ({
          address: String(r.address),
          bps: Number(r.bps),
          claimed: BigInt(r.claimed as number | bigint),
        })
      ),
    };
  }
}
