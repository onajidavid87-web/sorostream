use soroban_sdk::contracterror;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum StreamError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    InvalidAmount = 3,
    InvalidTimestamps = 4,
    EmptyRecipients = 5,
    TooManyRecipients = 6,
    InvalidBpsSum = 7,
    StreamNotFound = 8,
    RecipientNotFound = 9,
    NothingToClaim = 10,
    NotCancellable = 11,
    AlreadyCancelled = 12,
    Overflow = 13,
}
