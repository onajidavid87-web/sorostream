export type NetworkName = "testnet" | "mainnet" | "futurenet";

export interface RecipientInput {
  address: string;
  /** Share in basis points (10_000 = 100%). */
  bps: number;
}

export interface RecipientState extends RecipientInput {
  claimed: bigint;
}

export interface Stream {
  id: bigint;
  sender: string;
  token: string;
  totalAmount: bigint;
  startTime: number;
  cliffTime: number;
  endTime: number;
  cancellable: boolean;
  cancelled: boolean;
  cancelledAt: number;
  recipients: RecipientState[];
}

export interface CreateStreamSplitParams {
  sender: string;
  token: string;
  totalAmount: bigint;
  startTime: number;
  cliffTime: number;
  endTime: number;
  cancellable: boolean;
  recipients: RecipientInput[];
}

export interface SoroStreamConfig {
  contractId: string;
  rpcUrl: string;
  networkPassphrase: string;
}
