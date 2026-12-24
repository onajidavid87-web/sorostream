use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::{Client as TokenClient, StellarAssetClient},
    vec, Address, Env,
};

use crate::{RecipientInput, SoroStream, SoroStreamClient, StreamError};

fn setup<'a>(
    env: &'a Env,
) -> (
    SoroStreamClient<'a>,
    Address,
    Address,
    Address,
    Address,
    TokenClient<'a>,
    StellarAssetClient<'a>,
) {
    env.mock_all_auths();

    let contract_id = env.register(SoroStream, ());
    let client = SoroStreamClient::new(env, &contract_id);

    let admin = Address::generate(env);
    let sender = Address::generate(env);
    let alice = Address::generate(env);
    let bob = Address::generate(env);

    let token_admin = Address::generate(env);
    let token_contract = env.register_stellar_asset_contract_v2(token_admin);
    let token_id = token_contract.address();
    let token_client = TokenClient::new(env, &token_id);
    let token_sac = StellarAssetClient::new(env, &token_id);

    client.initialize(&admin);
    token_sac.mint(&sender, &10_000);

    (client, sender, alice, bob, token_id, token_client, token_sac)
}

#[test]
fn initialize_rejects_second_call() {
    let env = Env::default();
    let (client, _, _, _, _, _, _) = setup(&env);
    let other = Address::generate(&env);

    let res = client.try_initialize(&other);
    assert_eq!(res, Err(Ok(StreamError::AlreadyInitialized)));
}

#[test]
fn create_stream_split_validates_bps_and_timestamps() {
    let env = Env::default();
    let (client, sender, alice, bob, token_id, _, _) = setup(&env);

    let bad_bps = vec![
        &env,
        RecipientInput {
            address: alice.clone(),
            bps: 5_000,
        },
        RecipientInput {
            address: bob.clone(),
            bps: 4_000,
        },
    ];
    assert_eq!(
        client.try_create_stream_split(&sender, &token_id, &1_000, &10, &20, &100, &true, &bad_bps),
        Err(Ok(StreamError::InvalidBpsSum))
    );

    let good_bps = vec![
        &env,
        RecipientInput {
            address: alice,
            bps: 10_000,
        },
    ];
    assert_eq!(
        client.try_create_stream_split(&sender, &token_id, &1_000, &50, &20, &100, &true, &good_bps),
        Err(Ok(StreamError::InvalidTimestamps))
    );
}

#[test]
fn cliff_vesting_and_multi_recipient_split_claims() {
    let env = Env::default();
    let (client, sender, alice, bob, token_id, token, _) = setup(&env);

    let recipients = vec![
        &env,
        RecipientInput {
            address: alice.clone(),
            bps: 7_000,
        },
        RecipientInput {
            address: bob.clone(),
            bps: 3_000,
        },
    ];

    let stream_id = client.create_stream_split(
        &sender,
        &token_id,
        &1_000,
        &0,
        &20,
        &100,
        &true,
        &recipients,
    );
    assert_eq!(stream_id, 1);

    // Before cliff (t = 10): 0 vested
    env.ledger().with_mut(|l| l.timestamp = 10);
    assert_eq!(client.vested_amount(&stream_id), 0);
    assert_eq!(client.claimable_for(&stream_id, &alice), 0);

    // Halfway (t = 50): 500 vested -> Alice 350, Bob 150
    env.ledger().with_mut(|l| l.timestamp = 50);
    assert_eq!(client.vested_amount(&stream_id), 500);
    assert_eq!(client.claim(&stream_id, &alice), 350);
    assert_eq!(client.claim(&stream_id, &bob), 150);
    assert_eq!(token.balance(&alice), 350);
    assert_eq!(token.balance(&bob), 150);

    // End (t = 120): remaining 350 & 150
    env.ledger().with_mut(|l| l.timestamp = 120);
    assert_eq!(client.claim(&stream_id, &alice), 350);
    assert_eq!(client.claim(&stream_id, &bob), 150);
    assert_eq!(token.balance(&alice), 700);
    assert_eq!(token.balance(&bob), 300);
}

#[test]
fn cancel_stream_refunds_unvested_and_preserves_vested_claims() {
    let env = Env::default();
    let (client, sender, alice, bob, token_id, token, _) = setup(&env);

    let recipients = vec![
        &env,
        RecipientInput {
            address: alice.clone(),
            bps: 7_000,
        },
        RecipientInput {
            address: bob.clone(),
            bps: 3_000,
        },
    ];

    let stream_id = client.create_stream_split(
        &sender,
        &token_id,
        &1_000,
        &0,
        &0,
        &100,
        &true,
        &recipients,
    );
    assert_eq!(token.balance(&sender), 9_000);

    // Cancel at t = 40: 400 vested, 600 refunded
    env.ledger().with_mut(|l| l.timestamp = 40);
    let (vested, refund) = client.cancel_stream(&stream_id);
    assert_eq!(vested, 400);
    assert_eq!(refund, 600);
    assert_eq!(token.balance(&sender), 9_600);

    // Even later at t = 90, recipients can only claim the 400 vested at cancel time
    env.ledger().with_mut(|l| l.timestamp = 90);
    assert_eq!(client.claim(&stream_id, &alice), 280);
    assert_eq!(client.claim(&stream_id, &bob), 120);
    assert_eq!(token.balance(&alice), 280);
    assert_eq!(token.balance(&bob), 120);
}

#[test]
fn permissionless_claim_all_distributes_to_every_recipient() {
    let env = Env::default();
    let (client, sender, alice, bob, token_id, token, _) = setup(&env);

    let recipients = vec![
        &env,
        RecipientInput {
            address: alice.clone(),
            bps: 6_000,
        },
        RecipientInput {
            address: bob.clone(),
            bps: 4_000,
        },
    ];

    let stream_id = client.create_stream_split(
        &sender,
        &token_id,
        &1_000,
        &0,
        &0,
        &100,
        &false,
        &recipients,
    );

    // At t = 50: 500 vested -> claim_all pushes 300 to Alice and 200 to Bob in one call
    env.ledger().with_mut(|l| l.timestamp = 50);
    assert_eq!(client.claim_all(&stream_id), 500);
    assert_eq!(token.balance(&alice), 300);
    assert_eq!(token.balance(&bob), 200);

    // Calling again immediately with nothing newly vested returns NothingToClaim
    assert_eq!(
        client.try_claim_all(&stream_id),
        Err(Ok(StreamError::NothingToClaim))
    );

    // At t = 100: remaining 500 distributed cleanly
    env.ledger().with_mut(|l| l.timestamp = 100);
    assert_eq!(client.claim_all(&stream_id), 500);
    assert_eq!(token.balance(&alice), 600);
    assert_eq!(token.balance(&bob), 400);
}
