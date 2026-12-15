#!/usr/bin/env node
/**
 * End-to-end HTTP 402 -> Pay -> HTTP 200 -> HTTP 409 anti-replay verification script.
 * Usage:
 *   npm run smoke                         # verifies against running http://127.0.0.1:8787
 *   GATEWAY_URL=http://127.0.0.1:18787 npm run smoke
 */
import assert from 'node:assert/strict';

const baseUrl = (process.env.GATEWAY_URL || 'http://127.0.0.1:8787').replace(/\/$/, '');
const toolId = 'invoice_csv_auditor';
const payload = {
  csv: [
    'invoice_id,vendor,currency,subtotal,tax,cost,total',
    'INV-2026-001,PT Nusantara Coffee,USD,120.00,13.20,72.00,133.20',
    'INV-2026-002,Siam Spice Co,USD,85.00,5.95,48.00,90.95',
    'INV-2026-002,Siam Spice Co,USD,85.00,5.95,48.00,90.95',
  ].join('\n'),
};

async function main() {
  const healthRes = await fetch(`${baseUrl}/health`);
  assert.equal(healthRes.status, 200, 'Expected GET /health -> 200');
  const health = await healthRes.json();
  console.log(`[1/5] GET /health -> 200 | mode=${health.mode} runtime_mode=${health.runtime_mode} target=${health.fiber_target_version}`);

  const challengeRes = await fetch(`${baseUrl}/api/tools/${toolId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  assert.equal(challengeRes.status, 402, 'Expected unauthenticated POST -> 402');
  const wwwAuth = challengeRes.headers.get('www-authenticate') || '';
  assert.ok(wwwAuth.startsWith('L402 macaroon="'), 'Missing WWW-Authenticate: L402 header');
  const challenge = await challengeRes.json();
  console.log(`[2/5] POST /api/tools/${toolId} (no auth) -> 402 | invoice=${challenge.invoice.slice(0, 28)}... price=${challenge.price_ckb} CKB`);

  const payRes = await fetch(`${baseUrl}/api/wallet/pay-invoice`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ invoice: challenge.invoice }),
  });
  assert.equal(payRes.status, 200, 'Expected POST /api/wallet/pay-invoice -> 200');
  const payJson = await payRes.json();
  assert.equal(payJson.payment.status, 'Success');
  assert.ok(payJson.payment.payment_preimage, 'Missing payment_preimage');
  console.log(`[3/5] POST /api/wallet/pay-invoice -> 200 | status=${payJson.payment.status} preimage=${payJson.payment.payment_preimage.slice(0, 14)}...`);

  const authHeader = `L402 ${challenge.macaroon}:${payJson.payment.payment_preimage}`;
  const paidRes = await fetch(`${baseUrl}/api/tools/${toolId}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader,
    },
    body: JSON.stringify(payload),
  });
  assert.equal(paidRes.status, 200, 'Expected authenticated POST -> 200');
  const paidJson = await paidRes.json();
  assert.equal(paidJson.ok, true);
  assert.ok(paidJson.result.summary.anomaly_count >= 1, 'Expected CSV duplicate anomaly detected');
  console.log(`[4/5] POST /api/tools/${toolId} (L402 auth) -> 200 | anomalies=${paidJson.result.summary.anomaly_count} settled_at=${paidJson.receipt.settled_at}`);

  const replayRes = await fetch(`${baseUrl}/api/tools/${toolId}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader,
    },
    body: JSON.stringify(payload),
  });
  assert.equal(replayRes.status, 409, 'Expected replayed L402 token -> 409');
  const replayJson = await replayRes.json();
  assert.equal(replayJson.error, 'replay_detected');
  console.log(`[5/5] POST /api/tools/${toolId} (replay) -> 409 | error=${replayJson.error}`);
  console.log('PASS: Full L402 402 -> Pay -> 200 -> 409 anti-replay cycle verified.');
}

main().catch((err) => {
  console.error(`SMOKE FAILED: ${err.message}`);
  process.exit(1);
});
