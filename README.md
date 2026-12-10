# SoroStream (`sorostream`)

Unified programmable **token streaming**, **cliff vesting**, and **multi-recipient revenue splits** on Stellar Soroban (`soroban-sdk = "25.0.0"`).

Combines the core models of **SoroSplits** and **Fluxity** with modern Soroban security practices:
- Explicit `require_auth()` on all mutating entrypoints
- Checked arithmetic (`checked_add`, `checked_sub`, `checked_mul`, `checked_div`)
- Typed `StreamError` (`#[contracterror]`) with zero `.unwrap()` panics
- Checks-Effects-Interactions (state updates before token transfers)
- Automatic `extend_ttl()` on instance and persistent storage

## Contract Entrypoints
- `initialize(env, admin)` — One-time guarded setup
- `create_stream_split(env, sender, token, total_amount, start_time, cliff_time, end_time, cancellable, recipients)` — Locks funds and starts a multi-recipient vested stream (basis points summing to `10_000`)
- `vested_amount(env, stream_id)` — Total vested across the stream
- `claimable_for(env, stream_id, recipient)` — Unclaimed vested share for a recipient
- `claim(env, stream_id, recipient)` — Withdraws accrued share
- `cancel_stream(env, stream_id)` — Refunds unvested balance to sender while preserving accrued recipient balances
- `get_stream(env, stream_id)` — Reads stream metadata and recipient states

## Test & Security Scan

```bash
cargo test
soroshield scan . --fail-on low
```
