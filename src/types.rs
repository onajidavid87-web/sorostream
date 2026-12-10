use soroban_sdk::{contracttype, Address, Vec};

pub const MAX_RECIPIENTS: u32 = 20;
pub const BPS_DENOMINATOR: i128 = 10_000;

pub const INSTANCE_TTL_THRESHOLD: u32 = 17_280; // ~1 day
pub const INSTANCE_TTL_EXTEND: u32 = 518_400; // ~30 days
pub const PERSISTENT_TTL_THRESHOLD: u32 = 17_280;
pub const PERSISTENT_TTL_EXTEND: u32 = 518_400;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Admin,
    NextStreamId,
    Stream(u64),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RecipientInput {
    pub address: Address,
    /// Share of the stream in basis points (10_000 = 100%).
    pub bps: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct RecipientState {
    pub address: Address,
    pub bps: u32,
    pub claimed: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Stream {
    pub id: u64,
    pub sender: Address,
    pub token: Address,
    pub total_amount: i128,
    pub start_time: u64,
    pub cliff_time: u64,
    pub end_time: u64,
    pub cancellable: bool,
    pub cancelled: bool,
    pub cancelled_at: u64,
    pub recipients: Vec<RecipientState>,
}
