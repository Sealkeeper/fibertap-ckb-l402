import test from 'node:test';
import assert from 'node:assert/strict';
import { createFiberTapGateway } from '../src/gateway.mjs';

async function startTestServer() {
  const { server } = createFiberTapGateway({
    rootSecret: 'integration-test-secret-32-bytes-1234',
    initialChannelCkb: 500,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test('Gateway end-to-end L402 flow across all 4 micro-tools and anti-replay rejection', async () => {
  const ctx = await startTestServer();
  try {
    const healthRes = await fetch(`${ctx.baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-fibertap-runtime-mode'), 'local-sandbox');
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.mode, 'DEMO_SANDBOX_CHANNEL');
    assert.equal(health.runtime_mode, 'local-sandbox');
    assert.equal(health.rpc_scope, 'sandbox');
    assert.equal(health.is_simulated, true);
    assert.equal(health.fiber_target_version, 'v0.11.0-rc2');
    assert.equal(health.tools_count, 4);

    const catalogRes = await fetch(`${ctx.baseUrl}/api/tools`);
    assert.equal(catalogRes.status, 200);
    const catalog = await catalogRes.json();
    assert.equal(catalog.tools.length, 4);

    const testPayloads = {
      invoice_csv_auditor: {
        csv: [
          'invoice_id,vendor,currency,subtotal,tax,cost,total',
          'INV-101,Garuda Roasters,USD,100,11,60,111',
          'INV-101,Garuda Roasters,USD,100,11,60,111',
        ].join('\n'),
      },
      sea_biz_translator: {
        text: 'Payment 50% T/T under CIF Port Klang with Halal and SST declaration.',
        target_lang: 'ms',
      },
      creator_prompt_guard: {
        tool_name: 'Batik SKU Copywriter',
        prompt_template: 'Translate {{user_input}} to EN.',
        upstream_cost_usd: 0.005,
        target_margin_pct: 75,
        ckb_usd_price: 0.01,
      },
      api_paywall_proxy: {
        upstream_url: 'https://api.sea-fx.dev/quote',
        method: 'POST',
        price_ckb: 0.05,
        sample_payload: { pair: 'USD/IDR' },
      },
    };

    let lastPaidCredential = null;

    for (const tool of catalog.tools) {
      // 1. Unauthenticated call -> HTTP 402 + WWW-Authenticate
      const challengeRes = await fetch(`${ctx.baseUrl}/api/tools/${tool.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(testPayloads[tool.id]),
      });
      assert.equal(challengeRes.status, 402);
      const wwwAuth = challengeRes.headers.get('www-authenticate');
      assert.ok(wwwAuth && wwwAuth.startsWith('L402 macaroon="'));
      const challenge = await challengeRes.json();
      assert.equal(challenge.tool_id, tool.id);
      assert.match(challenge.invoice, /^fibt1/);

      // 2. Pay invoice via client Fiber wallet endpoint
      const payRes = await fetch(`${ctx.baseUrl}/api/wallet/pay-invoice`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoice: challenge.invoice }),
      });
      assert.equal(payRes.status, 200);
      const payJson = await payRes.json();
      assert.equal(payJson.payment.status, 'Success');
      assert.ok(payJson.payment.payment_preimage);

      // 3. Re-submit with L402 Authorization -> HTTP 200 + tool output
      const credential = `L402 ${challenge.macaroon}:${payJson.payment.payment_preimage}`;
      lastPaidCredential = { toolId: tool.id, credential, payload: testPayloads[tool.id] };

      const okRes = await fetch(`${ctx.baseUrl}/api/tools/${tool.id}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: credential,
        },
        body: JSON.stringify(testPayloads[tool.id]),
      });
      assert.equal(okRes.status, 200);
      const okJson = await okRes.json();
      assert.equal(okJson.ok, true);
      assert.equal(okJson.receipt.tool_id, tool.id);
      assert.equal(okJson.result.tool, tool.id);
      assert.ok(okJson.result.markdown.length > 20);
    }

    // 4. Replay attack with already-spent L402 token -> HTTP 409 replay_detected
    const replayRes = await fetch(`${ctx.baseUrl}/api/tools/${lastPaidCredential.toolId}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: lastPaidCredential.credential,
      },
      body: JSON.stringify(lastPaidCredential.payload),
    });
    assert.equal(replayRes.status, 409);
    const replayJson = await replayRes.json();
    assert.equal(replayJson.error, 'replay_detected');

    // 5. Channel status reflects 4 settled micro-payments (0.02+0.02+0.03+0.05 = 0.12 CKB)
    const channelRes = await fetch(`${ctx.baseUrl}/api/channel/status`);
    const channelJson = await channelRes.json();
    assert.equal(channelJson.channels[0].settled_payments, 4);
    assert.equal(channelJson.channels[0].remote_balance_ckb, 0.12);
    assert.equal(channelJson.channels[0].local_balance_ckb, 499.88);
  } finally {
    await ctx.close();
  }
});

test('Gateway enforces failure boundaries (401 bad L402, 404 unknown tool, 400 malformed JSON & missing invoice)', async () => {
  const ctx = await startTestServer();
  try {
    const unknownRes = await fetch(`${ctx.baseUrl}/api/tools/nonexistent_tool`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(unknownRes.status, 404);
    assert.equal((await unknownRes.json()).error, 'tool_not_found');

    const badAuthRes = await fetch(`${ctx.baseUrl}/api/tools/invoice_csv_auditor`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'L402 tampered.signature:0x0000000000000000000000000000000000000000000000000000000000000000',
      },
      body: '{}',
    });
    assert.equal(badAuthRes.status, 401);
    assert.equal((await badAuthRes.json()).error, 'invalid_macaroon_signature');

    const missingInvRes = await fetch(`${ctx.baseUrl}/api/wallet/pay-invoice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(missingInvRes.status, 400);
    assert.equal((await missingInvRes.json()).error, 'missing_invoice');

    const badJsonRes = await fetch(`${ctx.baseUrl}/api/wallet/pay-invoice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-valid-json',
    });
    assert.equal(badJsonRes.status, 400);
    assert.equal((await badJsonRes.json()).error, 'bad_request');
  } finally {
    await ctx.close();
  }
});
