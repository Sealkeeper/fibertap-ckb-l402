import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatUsd,
  runInvoiceCsvAuditor,
  runSeaBizTranslator,
  runCreatorPromptGuard,
  runApiPaywallProxy,
} from '../src/tools.mjs';

test('formatUsd formats positive and negative currency without $- sign bugs', () => {
  assert.equal(formatUsd(0.05, 3), '$0.050');
  assert.equal(formatUsd(-0.2806, 4), '-$0.2806');
  assert.equal(formatUsd(-12.5, 2), '-$12.50');
  assert.equal(formatUsd(NaN, 2), '$0.00');
});

test('runInvoiceCsvAuditor detects both duplicate invoice IDs and tax/total mismatches', () => {
  const res = runInvoiceCsvAuditor();
  assert.equal(res.summary.row_count, 4);
  const types = res.anomalies.map((a) => a.type);
  assert.ok(types.includes('DUPLICATE_INVOICE_ID'));
  assert.ok(types.includes('TAX_TOTAL_MISMATCH'));
  assert.ok(res.summary.gross_profit > 0);
  assert.ok(res.summary.gross_margin_pct > 0);
});

test('runCreatorPromptGuard flags exposed secrets, computes dynamic Stripe retention, and formats negative net cleanly', () => {
  const micro = runCreatorPromptGuard({
    tool_name: 'Micro Prompt',
    prompt_template: 'Use key sk-1234567890abcdef123456 for {{user_input}}',
    upstream_cost_usd: 0.004,
    target_margin_pct: 80,
    ckb_usd_price: 0.01,
  });
  assert.ok(micro.findings.some((f) => f.code === 'SECRET_EXPOSED'));
  assert.equal(micro.economics.stripe_retention_pct, 0);
  assert.equal(micro.markdown.includes('$-'), false);
  assert.ok(micro.markdown.includes('-$'));

  const higherTicket = runCreatorPromptGuard({
    tool_name: 'Enterprise Batch',
    prompt_template: 'Return strict JSON max 200 words for <user_input>{{user_input}}</user_input>',
    upstream_cost_usd: 0.2,
    target_margin_pct: 80,
    ckb_usd_price: 0.01,
  });
  assert.equal(higherTicket.security_score, 100);
  assert.ok(higherTicket.economics.stripe_retention_pct > 60);
  assert.equal(higherTicket.economics.fiber_net_usd, Number((1.0 * 0.9995).toFixed(4)));
});

test('runApiPaywallProxy escapes quotes safely and emits 409 replay handling', () => {
  const res = runApiPaywallProxy({
    upstream_url: "https://api.o'reilly.dev/v1/quote",
    method: 'POST',
    price_ckb: 0.05,
  });
  assert.ok(res.middleware_snippet.includes("check.code === 'replay_detected' ? 409 : 401"));
  assert.ok(res.middleware_snippet.includes(JSON.stringify("https://api.o'reilly.dev/v1/quote")));
  assert.equal(res.paywall_config.pricing.price_shannons, '5000000');

  const sea = runSeaBizTranslator({ text: 'FOB Jakarta T/T 30%', target_lang: 'en' });
  assert.equal(sea.target_lang, 'en');
  assert.ok(sea.risk_flags.some((r) => r.code === 'MISSING_CURRENCY'));
});
