# SoroStream Auto-Distributor (Keeper)

Automatically settles vested streams into recipients' wallets using the permissionless `claim_all(stream_id)` contract entrypoint—so recipients never have to open the app or click Claim.

## Run a Single Sweep
```bash
node keeper/auto-distribute.mjs --once
```

## Run Continuously (Every 30 Seconds)
```bash
node keeper/auto-distribute.mjs --interval 30
```

## Environment Variables
- `CONTRACT_ID`: Deployed SoroStream contract ID (defaults to the active Testnet deployment).
- `KEEPER_SOURCE`: Stellar CLI identity paying the tiny XLM network fee (default: `sorostream-admin`).
- `NETWORK`: Stellar network (default: `testnet`).
- `MIN_PAYOUT`: Minimum unclaimed token balance before triggering a mid-stream push (default: `0.5`; completed streams always settle any positive balance).
