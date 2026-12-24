#![no_std]

mod errors;
mod types;

#[cfg(test)]
mod test;

use soroban_sdk::{contract, contractimpl, token, Address, Env, Vec};

pub use crate::errors::StreamError;
pub use crate::types::{
    DataKey, RecipientInput, RecipientState, Stream, BPS_DENOMINATOR, INSTANCE_TTL_EXTEND,
    INSTANCE_TTL_THRESHOLD, MAX_RECIPIENTS, PERSISTENT_TTL_EXTEND, PERSISTENT_TTL_THRESHOLD,
};

#[contract]
pub struct SoroStream;

#[contractimpl]
impl SoroStream {
    /// One-time contract initialization. Sets the admin and stream counter.
    pub fn initialize(env: Env, admin: Address) -> Result<(), StreamError> {
        if env.storage().instance().has(&DataKey::Admin) {
            return Err(StreamError::AlreadyInitialized);
        }

        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::NextStreamId, &1u64);
        env.storage()
            .instance()
            .extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_TTL_EXTEND);
        Ok(())
    }

    /// Create a linear vesting/streaming pool that splits payouts across multiple recipients.
    #[allow(clippy::too_many_arguments)]
    pub fn create_stream_split(
        env: Env,
        sender: Address,
        token: Address,
        total_amount: i128,
        start_time: u64,
        cliff_time: u64,
        end_time: u64,
        cancellable: bool,
        recipients: Vec<RecipientInput>,
    ) -> Result<u64, StreamError> {
        sender.require_auth();

        if !env.storage().instance().has(&DataKey::Admin) {
            return Err(StreamError::NotInitialized);
        }
        if total_amount <= 0 {
            return Err(StreamError::InvalidAmount);
        }
        if start_time > cliff_time || cliff_time > end_time || start_time == end_time {
            return Err(StreamError::InvalidTimestamps);
        }
        if recipients.is_empty() {
            return Err(StreamError::EmptyRecipients);
        }
        if recipients.len() > MAX_RECIPIENTS {
            return Err(StreamError::TooManyRecipients);
        }

        let mut bps_sum: u32 = 0;
        let mut recipient_states: Vec<RecipientState> = Vec::new(&env);
        for item in recipients.iter() {
            if item.bps == 0 {
                return Err(StreamError::InvalidBpsSum);
            }
            bps_sum = bps_sum
                .checked_add(item.bps)
                .ok_or(StreamError::Overflow)?;
            recipient_states.push_back(RecipientState {
                address: item.address,
                bps: item.bps,
                claimed: 0,
            });
        }
        if bps_sum as i128 != BPS_DENOMINATOR {
            return Err(StreamError::InvalidBpsSum);
        }

        let stream_id: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextStreamId)
            .unwrap_or(1);
        let next_id = stream_id.checked_add(1).ok_or(StreamError::Overflow)?;

        let stream = Stream {
            id: stream_id,
            sender: sender.clone(),
            token: token.clone(),
            total_amount,
            start_time,
            cliff_time,
            end_time,
            cancellable,
            cancelled: false,
            cancelled_at: 0,
            recipients: recipient_states,
        };

        // Effects before interaction
        env.storage()
            .instance()
            .set(&DataKey::NextStreamId, &next_id);
        env.storage()
            .instance()
            .extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_TTL_EXTEND);

        let key = DataKey::Stream(stream_id);
        env.storage().persistent().set(&key, &stream);
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_TTL_THRESHOLD, PERSISTENT_TTL_EXTEND);

        // Interaction: pull stream funds into contract escrow
        let token_client = token::Client::new(&env, &token);
        token_client.transfer(&sender, &env.current_contract_address(), &total_amount);

        Ok(stream_id)
    }

    /// Returns total vested amount across the whole stream at the current ledger timestamp.
    pub fn vested_amount(env: Env, stream_id: u64) -> Result<i128, StreamError> {
        let stream = load_stream(&env, stream_id)?;
        compute_vested(&stream, env.ledger().timestamp())
    }

    /// Returns currently claimable amount for a specific recipient.
    pub fn claimable_for(
        env: Env,
        stream_id: u64,
        recipient: Address,
    ) -> Result<i128, StreamError> {
        let stream = load_stream(&env, stream_id)?;
        let vested = compute_vested(&stream, env.ledger().timestamp())?;

        for r in stream.recipients.iter() {
            if r.address == recipient {
                let share = recipient_share(vested, r.bps)?;
                return share.checked_sub(r.claimed).ok_or(StreamError::Overflow);
            }
        }
        Err(StreamError::RecipientNotFound)
    }

    /// Permissionlessly settle all currently vested & unclaimed tokens for `recipient`.
    /// Anyone (recipient, sender, or keeper bot) may invoke this; funds always transfer strictly to `recipient`.
    pub fn claim(env: Env, stream_id: u64, recipient: Address) -> Result<i128, StreamError> {
        let key = DataKey::Stream(stream_id);
        let mut stream = load_stream(&env, stream_id)?;
        let vested = compute_vested(&stream, env.ledger().timestamp())?;

        let mut updated_recipients: Vec<RecipientState> = Vec::new(&env);
        let mut payout: i128 = 0;
        let mut found = false;

        for mut r in stream.recipients.iter() {
            if r.address == recipient {
                found = true;
                let share = recipient_share(vested, r.bps)?;
                payout = share.checked_sub(r.claimed).ok_or(StreamError::Overflow)?;
                if payout <= 0 {
                    return Err(StreamError::NothingToClaim);
                }
                r.claimed = share;
            }
            updated_recipients.push_back(r);
        }

        if !found {
            return Err(StreamError::RecipientNotFound);
        }

        // Effects before interaction
        stream.recipients = updated_recipients;
        env.storage().persistent().set(&key, &stream);
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_TTL_THRESHOLD, PERSISTENT_TTL_EXTEND);

        let token_client = token::Client::new(&env, &stream.token);
        token_client.transfer(&env.current_contract_address(), &recipient, &payout);

        Ok(payout)
    }

    /// Permissionlessly distribute all currently vested & unclaimed tokens across every recipient in a single call.
    /// Ideal for sender-triggered payouts or automated keeper bots so recipients receive funds without claiming.
    pub fn claim_all(env: Env, stream_id: u64) -> Result<i128, StreamError> {
        let key = DataKey::Stream(stream_id);
        let mut stream = load_stream(&env, stream_id)?;
        let vested = compute_vested(&stream, env.ledger().timestamp())?;

        let mut updated_recipients: Vec<RecipientState> = Vec::new(&env);
        let mut payouts: Vec<(Address, i128)> = Vec::new(&env);
        let mut total_payout: i128 = 0;

        for mut r in stream.recipients.iter() {
            let share = recipient_share(vested, r.bps)?;
            let delta = share.checked_sub(r.claimed).ok_or(StreamError::Overflow)?;
            if delta > 0 {
                r.claimed = share;
                total_payout = total_payout
                    .checked_add(delta)
                    .ok_or(StreamError::Overflow)?;
                payouts.push_back((r.address.clone(), delta));
            }
            updated_recipients.push_back(r);
        }

        if total_payout <= 0 {
            return Err(StreamError::NothingToClaim);
        }

        // Effects before interactions
        stream.recipients = updated_recipients;
        env.storage().persistent().set(&key, &stream);
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_TTL_THRESHOLD, PERSISTENT_TTL_EXTEND);

        let token_client = token::Client::new(&env, &stream.token);
        let contract_addr = env.current_contract_address();
        for (addr, amount) in payouts.iter() {
            token_client.transfer(&contract_addr, &addr, &amount);
        }

        Ok(total_payout)
    }

    /// Cancel a cancellable stream, refunding unvested tokens to the sender while preserving accrued recipient balances.
    pub fn cancel_stream(env: Env, stream_id: u64) -> Result<(i128, i128), StreamError> {
        let key = DataKey::Stream(stream_id);
        let mut stream = load_stream(&env, stream_id)?;
        stream.sender.require_auth();

        if !stream.cancellable {
            return Err(StreamError::NotCancellable);
        }
        if stream.cancelled {
            return Err(StreamError::AlreadyCancelled);
        }

        let now = env.ledger().timestamp();
        let vested = compute_vested(&stream, now)?;
        let refund = stream
            .total_amount
            .checked_sub(vested)
            .ok_or(StreamError::Overflow)?;

        // Effects before interaction
        stream.cancelled = true;
        stream.cancelled_at = now;
        env.storage().persistent().set(&key, &stream);
        env.storage()
            .persistent()
            .extend_ttl(&key, PERSISTENT_TTL_THRESHOLD, PERSISTENT_TTL_EXTEND);

        if refund > 0 {
            let token_client = token::Client::new(&env, &stream.token);
            token_client.transfer(&env.current_contract_address(), &stream.sender, &refund);
        }

        Ok((vested, refund))
    }

    /// Fetch full stream metadata and recipient states.
    pub fn get_stream(env: Env, stream_id: u64) -> Result<Stream, StreamError> {
        load_stream(&env, stream_id)
    }
}

fn load_stream(env: &Env, stream_id: u64) -> Result<Stream, StreamError> {
    env.storage()
        .persistent()
        .get(&DataKey::Stream(stream_id))
        .ok_or(StreamError::StreamNotFound)
}

fn compute_vested(stream: &Stream, now: u64) -> Result<i128, StreamError> {
    let effective_time = if stream.cancelled && stream.cancelled_at < now {
        stream.cancelled_at
    } else {
        now
    };

    if effective_time < stream.cliff_time || effective_time <= stream.start_time {
        return Ok(0);
    }
    if effective_time >= stream.end_time {
        return Ok(stream.total_amount);
    }

    let elapsed = effective_time
        .checked_sub(stream.start_time)
        .ok_or(StreamError::Overflow)? as i128;
    let duration = stream
        .end_time
        .checked_sub(stream.start_time)
        .ok_or(StreamError::Overflow)? as i128;

    stream
        .total_amount
        .checked_mul(elapsed)
        .ok_or(StreamError::Overflow)?
        .checked_div(duration)
        .ok_or(StreamError::Overflow)
}

fn recipient_share(vested: i128, bps: u32) -> Result<i128, StreamError> {
    vested
        .checked_mul(bps as i128)
        .ok_or(StreamError::Overflow)?
        .checked_div(BPS_DENOMINATOR)
        .ok_or(StreamError::Overflow)
}
