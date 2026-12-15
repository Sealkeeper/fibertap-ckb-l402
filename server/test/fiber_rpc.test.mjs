import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FiberRpcClient,
  DemoSandboxChannelEngine,
  FiberBackendAdapter,
  ckbToShannonsHex,
  computeSha256Hex,
} from '../src/fiber_rpc.mjs';

test('ckbToShannonsHex converts CKB to Fiber hex shannons accurately', () => {
  assert.equal(ckbToShannonsHex(0.02), '0x1e8480'); // 2,000,000
  assert.equal(ckbToShannonsHex(0.03), '0x2dc6c0'); // 3,000,000
  assert.equal(ckbToShannonsHex(0.05), '0x4c4b40'); // 5,000,000
});

test('FiberRpcClient aligns with nervos/fiber v0.10.1 & v0.11.0-rc2 RPC payloads using pubkey and Bearer auth', async () => {
  const captured = [];
  const capturedHeaders = [];
  const mockFetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    captured.push(body);
    capturedHeaders.push(init.headers);
    return {
      ok: true,
      json: async () => ({
        jsonrpc: '2.0',
        id: body.id,
        result: { ok: true, method: body.method },
      }),
    };
  };

  const client = new FiberRpcClient('http://127.0.0.1:8227', {
    authToken: 'test-biscuit-token',
    fetchImpl: mockFetch,
  });
  await client.nodeInfo();
  await client.listChannels({ pubkey: '02b6d4e3ab86a2ca2fad6fae0ecb2e1e559e0b911939872a90abdda6d20302be71' });
  await client.newInvoice({ amountCkb: 0.05, description: 'Test Invoice' });
  await client.sendPayment({ invoice: 'fibt1example' });
  await client.getInvoice(`0x${'ab'.repeat(32)}`);

  assert.equal(captured.length, 5);
  assert.equal(capturedHeaders[0].Authorization, 'Bearer test-biscuit-token');
  assert.equal(captured[0].method, 'node_info');
  assert.equal(captured[1].method, 'list_channels');
  assert.ok('pubkey' in captured[1].params[0]);
  assert.equal('peer_id' in captured[1].params[0], false);

  assert.equal(captured[2].method, 'new_invoice');
  assert.equal(captured[2].params[0].amount, '0x4c4b40');
  assert.equal(captured[2].params[0].currency, 'Fibt');

  assert.equal(captured[3].method, 'send_payment');
  assert.equal(captured[3].params[0].invoice, 'fibt1example');

  assert.equal(captured[4].method, 'get_invoice');
  assert.equal(captured[4].params[0].payment_hash, `0x${'ab'.repeat(32)}`);

  await assert.rejects(
    () => client.newInvoice({
      amountCkb: 0.02,
      paymentPreimage: `0x${'11'.repeat(32)}`,
      paymentHash: `0x${'22'.repeat(32)}`,
    }),
    /not both/i,
  );
});

test('DemoSandboxChannelEngine settles deterministic SHA-256 invoice and updates balances', () => {
  const engine = new DemoSandboxChannelEngine({ initialChannelCkb: 100 });
  const inv = engine.newInvoice({ amountCkb: 0.05, description: 'CSV Audit' });
  assert.equal(inv.mode, 'DEMO_SANDBOX_CHANNEL');
  assert.equal(inv.is_simulated, true);
  assert.match(inv.invoice_address, /^fibt1demo/);

  const payment = engine.sendPayment({ invoice: inv.invoice_address });
  assert.equal(payment.status, 'Success');
  assert.equal(computeSha256Hex(payment.payment_preimage), inv.payment_hash);
  assert.equal(payment.local_balance_ckb, 99.95);
  assert.equal(payment.remote_balance_ckb, 0.05);

  const checkInv = engine.getInvoice(inv.payment_hash);
  assert.equal(checkInv.status, 'Received');
});

test('FiberBackendAdapter switches between LIVE_FNN_RPC and honest DEMO_SANDBOX_CHANNEL fallback', async () => {
  const unreachableAdapter = new FiberBackendAdapter({
    merchantRpcUrl: 'http://127.0.0.1:59999',
    clientRpcUrl: 'http://127.0.0.1:59998',
    fetchImpl: async () => {
      throw new Error('ECONNREFUSED');
    },
  });
  const fallbackStatus = await unreachableAdapter.getStatus();
  assert.equal(fallbackStatus.mode, 'DEMO_SANDBOX_CHANNEL');
  assert.equal(fallbackStatus.is_simulated, true);

  const liveMockFetch = async (_url, init) => {
    const req = JSON.parse(init.body);
    if (req.method === 'node_info') {
      return {
        ok: true,
        json: async () => ({ jsonrpc: '2.0', id: req.id, result: { version: '0.10.1', pubkey: '02abc' } }),
      };
    }
    if (req.method === 'list_channels') {
      return {
        ok: true,
        json: async () => ({
          jsonrpc: '2.0',
          id: req.id,
          result: { channels: [{ channel_id: '0x01', local_balance: '0x174876e800', remote_balance: '0x0' }] },
        }),
      };
    }
    return { ok: true, json: async () => ({ jsonrpc: '2.0', id: req.id, result: {} }) };
  };

  const liveAdapter = new FiberBackendAdapter({
    merchantRpcUrl: 'http://127.0.0.1:8229',
    clientRpcUrl: 'http://127.0.0.1:8227',
    fetchImpl: liveMockFetch,
  });
  const liveStatus = await liveAdapter.getStatus();
  assert.equal(liveStatus.mode, 'LIVE_FNN_RPC');
  assert.equal(liveStatus.runtime_mode, 'live-fiber-rpc');
  assert.equal(liveStatus.rpc_scope, 'local-node');
  assert.equal(liveStatus.is_simulated, false);
  assert.equal(liveStatus.channels[0].local_balance_ckb, 1000);
});

test('FiberBackendAdapter supports Fiber v0.11.0-rc2 Hosted LSP tenant scope and external-wallet guard', async () => {
  let capturedInvoiceParam = null;
  let capturedAuth = '';
  const lspTenantFetch = async (_url, init) => {
    capturedAuth = init.headers.Authorization || '';
    const req = JSON.parse(init.body);
    if (req.method === 'node_info') {
      return {
        ok: true,
        json: async () => ({
          jsonrpc: '2.0',
          id: req.id,
          error: { code: -32999, message: 'Unauthorized' },
        }),
      };
    }
    if (req.method === 'list_channels') {
      return {
        ok: true,
        json: async () => ({
          jsonrpc: '2.0',
          id: req.id,
          result: { channels: [{ channel_id: '0x02', local_balance: '0x0', remote_balance: '0x174876e800' }] },
        }),
      };
    }
    if (req.method === 'new_invoice') {
      capturedInvoiceParam = req.params[0];
      const paymentHash = computeSha256Hex(req.params[0].payment_preimage);
      return {
        ok: true,
        json: async () => ({
          jsonrpc: '2.0',
          id: req.id,
          result: {
            invoice_address: 'fibt1lsp011rc2example',
            invoice: { data: { payment_hash: paymentHash } },
          },
        }),
      };
    }
    return { ok: true, json: async () => ({ jsonrpc: '2.0', id: req.id, result: {} }) };
  };

  const lspAdapter = new FiberBackendAdapter({
    rpcUrl: 'http://127.0.0.1:8227',
    authToken: 'tenant-biscuit-token',
    fetchImpl: lspTenantFetch,
  });

  const status = await lspAdapter.getStatus();
  assert.equal(status.mode, 'LIVE_FNN_RPC');
  assert.equal(status.runtime_mode, 'live-fiber-rpc');
  assert.equal(status.rpc_scope, 'hosted-lsp-tenant');
  assert.equal(status.is_simulated, false);
  assert.equal(capturedAuth, 'Bearer tenant-biscuit-token');

  const inv = await lspAdapter.createInvoice({ amountCkb: 0.02, description: 'LSP Tool Call' });
  assert.equal(inv.rpc_scope, 'hosted-lsp-tenant');
  assert.ok(capturedInvoiceParam.payment_preimage, 'Hosted LSP tenant invoice must include payment_preimage');
  assert.equal(inv.payment_hash, computeSha256Hex(capturedInvoiceParam.payment_preimage));

  await assert.rejects(
    () => lspAdapter.payInvoice({ invoice: inv.invoice_address }),
    /without FIBER_CLIENT_RPC/i,
  );
});
