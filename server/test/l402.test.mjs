import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { L402Service } from '../src/l402.mjs';
import { computeSha256Hex } from '../src/fiber_rpc.mjs';

function makePreimagePair() {
  const preimage = `0x${crypto.randomBytes(32).toString('hex')}`;
  const paymentHash = computeSha256Hex(preimage);
  return { preimage, paymentHash };
}

test('L402Service mints, verifies, and consumes valid Macaroon + Preimage', () => {
  const l402 = new L402Service({ rootSecret: 'test-secret-key-32-bytes-long-abc' });
  const { preimage, paymentHash } = makePreimagePair();

  const macaroon = l402.mintMacaroon({
    paymentHash,
    service: 'invoice_csv_auditor',
    priceCkb: 0.02,
    ttlSeconds: 120,
  });

  const wwwAuth = l402.buildChallengeHeader({
    macaroon,
    invoice: 'fibt1demo2000000u1pabc',
  });
  assert.match(wwwAuth, /^L402 macaroon="[^"]+", invoice="fibt1[^"]+"$/);

  const authHeader = `L402 ${macaroon}:${preimage}`;
  const res = l402.verifyAndConsume(authHeader, {
    service: 'invoice_csv_auditor',
    priceCkb: 0.02,
  });

  assert.equal(res.ok, true);
  assert.equal(res.payment_hash, paymentHash);
  assert.equal(res.caveats.service, 'invoice_csv_auditor');
  assert.equal(l402.getSpentCount(), 1);
});

test('L402Service rejects tampered Macaroon signature', () => {
  const l402 = new L402Service({ rootSecret: 'test-secret-key-32-bytes-long-abc' });
  const { preimage, paymentHash } = makePreimagePair();
  const macaroon = l402.mintMacaroon({
    paymentHash,
    service: 'invoice_csv_auditor',
    priceCkb: 0.02,
  });

  const [payloadB64, sigB64] = macaroon.split('.');
  const fakePayload = Buffer.from(
    JSON.stringify({
      v: 1,
      payment_hash: paymentHash,
      exp: Math.floor(Date.now() / 1000) + 999,
      caveats: { service: 'api_paywall_proxy', price_ckb: 0.05 },
    }),
    'utf8',
  ).toString('base64url');
  const tampered = `${fakePayload}.${sigB64}`;
  assert.notEqual(fakePayload, payloadB64);

  const res = l402.verifyAndConsume(`L402 ${tampered}:${preimage}`, {
    service: 'api_paywall_proxy',
    priceCkb: 0.05,
  });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'invalid_macaroon_signature');
});

test('L402Service rejects expired Macaroon and Caveat mismatches', () => {
  const l402 = new L402Service({ rootSecret: 'test-secret-key-32-bytes-long-abc' });
  const { preimage, paymentHash } = makePreimagePair();

  const expiredMac = l402.mintMacaroon({
    paymentHash,
    service: 'sea_biz_translator',
    priceCkb: 0.02,
    ttlSeconds: -10,
  });
  const expiredRes = l402.verifyAndConsume(`L402 ${expiredMac}:${preimage}`, {
    service: 'sea_biz_translator',
    priceCkb: 0.02,
  });
  assert.equal(expiredRes.ok, false);
  assert.equal(expiredRes.code, 'macaroon_expired');

  const validMac = l402.mintMacaroon({
    paymentHash,
    service: 'sea_biz_translator',
    priceCkb: 0.02,
    ttlSeconds: 120,
  });
  const wrongService = l402.verifyAndConsume(`L402 ${validMac}:${preimage}`, {
    service: 'api_paywall_proxy',
    priceCkb: 0.02,
  });
  assert.equal(wrongService.ok, false);
  assert.equal(wrongService.code, 'caveat_service_mismatch');

  const lowPrice = l402.verifyAndConsume(`L402 ${validMac}:${preimage}`, {
    service: 'sea_biz_translator',
    priceCkb: 0.05,
  });
  assert.equal(lowPrice.ok, false);
  assert.equal(lowPrice.code, 'caveat_price_insufficient');
});

test('L402Service rejects wrong preimage and blocks replay double-spend', () => {
  const l402 = new L402Service({ rootSecret: 'test-secret-key-32-bytes-long-abc' });
  const { preimage, paymentHash } = makePreimagePair();
  const wrongPreimage = `0x${crypto.randomBytes(32).toString('hex')}`;

  const macaroon = l402.mintMacaroon({
    paymentHash,
    service: 'creator_prompt_guard',
    priceCkb: 0.03,
  });

  const badPreimageRes = l402.verifyAndConsume(`L402 ${macaroon}:${wrongPreimage}`, {
    service: 'creator_prompt_guard',
    priceCkb: 0.03,
  });
  assert.equal(badPreimageRes.ok, false);
  assert.equal(badPreimageRes.code, 'preimage_hash_mismatch');

  const firstUse = l402.verifyAndConsume(`L402 ${macaroon}:${preimage}`, {
    service: 'creator_prompt_guard',
    priceCkb: 0.03,
  });
  assert.equal(firstUse.ok, true);

  const replayUse = l402.verifyAndConsume(`L402 ${macaroon}:${preimage}`, {
    service: 'creator_prompt_guard',
    priceCkb: 0.03,
  });
  assert.equal(replayUse.ok, false);
  assert.equal(replayUse.code, 'replay_detected');
});
