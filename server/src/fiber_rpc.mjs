import crypto from 'node:crypto';

export const SHANNONS_PER_CKB = 100_000_000n;
export const DEFAULT_FIBER_VERSION = 'v0.10.1';
export const DEFAULT_CURRENCY = 'Fibt';

/**
 * 将 CKB 浮点/字符串金额转换为 shannons 十六进制数量字符串（0x...）。
 * 1 CKB = 100,000,000 shannons。
 */
export function ckbToShannons(ckbAmount) {
  const num = Number(ckbAmount);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error(`Invalid CKB amount: ${ckbAmount}`);
  }
  const shannons = BigInt(Math.round(num * 100_000_000));
  if (shannons <= 0n) {
    throw new Error(`CKB amount too small (< 1 shannon): ${ckbAmount}`);
  }
  return shannons;
}

export function ckbToShannonsHex(ckbAmount) {
  return `0x${ckbToShannons(ckbAmount).toString(16)}`;
}

export function shannonsToCkb(shannonsInput) {
  const val = typeof shannonsInput === 'bigint'
    ? shannonsInput
    : BigInt(shannonsInput ?? 0);
  return Number(val) / 100_000_000;
}

export function normalizeHex32(hexValue) {
  const cleaned = String(hexValue || '').trim().toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{64}$/.test(cleaned)) {
    throw new Error('Expected 32-byte hex string');
  }
  return `0x${cleaned}`;
}

export function computeSha256Hex(hexInput) {
  const cleaned = String(hexInput || '').trim().toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]+$/.test(cleaned) || cleaned.length % 2 !== 0) {
    throw new Error('Invalid hex input for SHA-256');
  }
  const digest = crypto.createHash('sha256').update(Buffer.from(cleaned, 'hex')).digest('hex');
  return `0x${digest}`;
}

/**
 * 严格对齐 nervos/fiber:v0.10.1 JSON-RPC 2.0 规范的客户端。
 * 注意：v0.8.0+ 与 v0.10.1 中节点标识参数已统一为 `pubkey`（弃用旧版 `peer_id`）。
 */
export class FiberRpcClient {
  constructor(rpcUrl, options = {}) {
    this.rpcUrl = rpcUrl ? String(rpcUrl).replace(/\/$/, '') : '';
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.role = options.role ?? 'node';
    this.currency = options.currency ?? DEFAULT_CURRENCY;
    this._requestId = 1;
  }

  async call(method, params = []) {
    if (!this.rpcUrl) {
      throw new Error(`FiberRpcClient(${this.role}): rpcUrl is not configured`);
    }
    const id = this._requestId++;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchImpl(this.rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id,
          method,
          params,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`RPC HTTP ${response.status} from ${this.rpcUrl} on ${method}`);
      }
      const payload = await response.json();
      if (payload.error) {
        const msg = payload.error.message || JSON.stringify(payload.error);
        throw new Error(`Fiber RPC ${method} error (${payload.error.code}): ${msg}`);
      }
      return payload.result;
    } finally {
      clearTimeout(timer);
    }
  }

  async nodeInfo() {
    return this.call('node_info', []);
  }

  async listChannels({ pubkey, includeClosed = false } = {}) {
    const param = { include_closed: Boolean(includeClosed) };
    if (pubkey) {
      param.pubkey = pubkey;
    }
    return this.call('list_channels', [param]);
  }

  async newInvoice({
    amountCkb,
    amountShannonsHex,
    description = 'FiberTap L402 Micro-Payment',
    expirySeconds = 300,
    currency = this.currency,
    paymentPreimage,
    hashAlgorithm = 'sha256',
  }) {
    const amount = amountShannonsHex || ckbToShannonsHex(amountCkb);
    const param = {
      amount,
      currency,
      description,
      expiry: `0x${Number(expirySeconds).toString(16)}`,
      hash_algorithm: hashAlgorithm,
    };
    if (paymentPreimage) {
      param.payment_preimage = normalizeHex32(paymentPreimage);
    }
    return this.call('new_invoice', [param]);
  }

  async sendPayment({ invoice, targetPubkey, amountShannonsHex, paymentHash, dryRun = false }) {
    const param = {};
    if (invoice) {
      param.invoice = invoice;
    }
    if (targetPubkey) {
      param.target_pubkey = targetPubkey;
    }
    if (amountShannonsHex) {
      param.amount = amountShannonsHex;
    }
    if (paymentHash) {
      param.payment_hash = normalizeHex32(paymentHash);
    }
    if (dryRun) {
      param.dry_run = true;
    }
    return this.call('send_payment', [param]);
  }

  async getInvoice(paymentHash) {
    return this.call('get_invoice', [{ payment_hash: normalizeHex32(paymentHash) }]);
  }
}

/**
 * 确定性 SHA-256 (payment_hash, preimage) 通道沙盒引擎。
 * 仅在未连接本地 fnn 节点时启用，并在所有返回值中诚实标记 DEMO_SANDBOX_CHANNEL。
 */
export class DemoSandboxChannelEngine {
  constructor(options = {}) {
    const initialCkb = Number(options.initialChannelCkb ?? 1000);
    const totalShannons = ckbToShannons(initialCkb);
    this.mode = 'DEMO_SANDBOX_CHANNEL';
    this.isSimulated = true;
    this.currency = options.currency ?? DEFAULT_CURRENCY;
    this.channelId = `0x${crypto.createHash('sha256').update('fibertap-demo-channel-v1').digest('hex')}`;
    this.clientPubkey = '02f1b37a9c114e2d8a04b6e19a7c2b93e40123456789abcdef0123456789demo01';
    this.merchantPubkey = '03a8c91d44029e5b77c210e8490ab11cd3f56789abcdef0123456789abcdemo02';
    this.clientLocalBalance = totalShannons;
    this.merchantLocalBalance = 0n;
    this.settledCount = 0;
    this.invoices = new Map();
  }

  nodeInfo(role = 'merchant') {
    const pubkey = role === 'client' ? this.clientPubkey : this.merchantPubkey;
    return {
      version: `${DEFAULT_FIBER_VERSION} (DEMO_SANDBOX_CHANNEL)`,
      pubkey,
      node_name: role === 'client' ? 'fibertap-sandbox-client' : 'fibertap-sandbox-merchant',
      chain_hash: '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606',
      open_channel_auto_accept_min_ckb_funding_amount: '0x174876e800',
      mode: this.mode,
      is_simulated: true,
    };
  }

  listChannels() {
    return {
      mode: this.mode,
      is_simulated: true,
      channels: [
        {
          channel_id: this.channelId,
          pubkey: this.clientPubkey,
          counterparty_pubkey: this.merchantPubkey,
          state: { state_name: 'CHANNEL_READY' },
          local_balance: `0x${this.clientLocalBalance.toString(16)}`,
          remote_balance: `0x${this.merchantLocalBalance.toString(16)}`,
          local_balance_ckb: shannonsToCkb(this.clientLocalBalance),
          remote_balance_ckb: shannonsToCkb(this.merchantLocalBalance),
          settled_payments: this.settledCount,
          is_public: false,
          mode: this.mode,
        },
      ],
    };
  }

  newInvoice({ amountCkb, description = 'FiberTap L402 Micro-Payment', expirySeconds = 300 }) {
    const preimageBytes = crypto.randomBytes(32);
    const preimage = `0x${preimageBytes.toString('hex')}`;
    const paymentHash = computeSha256Hex(preimage);
    const amountShannons = ckbToShannons(amountCkb);
    const shortTag = paymentHash.slice(2, 18);
    const invoiceAddress = `fibt1demo${amountShannons.toString()}u1p${shortTag}fibertap`;
    const expiresAt = Date.now() + Number(expirySeconds) * 1000;

    const record = {
      invoice_address: invoiceAddress,
      payment_hash: paymentHash,
      preimage,
      amount_shannons: amountShannons,
      amount_hex: `0x${amountShannons.toString(16)}`,
      amount_ckb: Number(amountCkb),
      currency: this.currency,
      description,
      status: 'Open',
      created_at: new Date().toISOString(),
      expires_at: new Date(expiresAt).toISOString(),
      expires_at_ms: expiresAt,
      mode: this.mode,
      is_simulated: true,
    };

    this.invoices.set(paymentHash, record);
    this.invoices.set(invoiceAddress, record);

    return {
      invoice_address: invoiceAddress,
      invoice: {
        currency: this.currency,
        amount: record.amount_hex,
        data: {
          payment_hash: paymentHash,
          description,
        },
      },
      payment_hash: paymentHash,
      amount_ckb: record.amount_ckb,
      amount_shannons: amountShannons.toString(),
      expires_at: record.expires_at,
      mode: this.mode,
      is_simulated: true,
    };
  }

  sendPayment({ invoice }) {
    const start = Date.now();
    const record = this.invoices.get(invoice);
    if (!record) {
      throw new Error(`Sandbox invoice not found: ${invoice}`);
    }
    if (Date.now() > record.expires_at_ms) {
      record.status = 'Expired';
      throw new Error('Sandbox invoice expired');
    }
    if (record.status === 'Received') {
      return {
        payment_hash: record.payment_hash,
        payment_preimage: record.preimage,
        status: 'Success',
        fee: '0x0',
        latency_ms: Math.max(4, Date.now() - start),
        mode: this.mode,
        is_simulated: true,
      };
    }
    if (this.clientLocalBalance < record.amount_shannons) {
      throw new Error('Insufficient sandbox channel local_balance');
    }

    this.clientLocalBalance -= record.amount_shannons;
    this.merchantLocalBalance += record.amount_shannons;
    this.settledCount += 1;
    record.status = 'Received';
    record.paid_at = new Date().toISOString();

    return {
      payment_hash: record.payment_hash,
      payment_preimage: record.preimage,
      status: 'Success',
      fee: '0x0',
      amount_ckb: record.amount_ckb,
      latency_ms: Math.max(6, Date.now() - start),
      channel_id: this.channelId,
      local_balance_ckb: shannonsToCkb(this.clientLocalBalance),
      remote_balance_ckb: shannonsToCkb(this.merchantLocalBalance),
      mode: this.mode,
      is_simulated: true,
    };
  }

  getInvoice(paymentHash) {
    const normalized = normalizeHex32(paymentHash);
    const record = this.invoices.get(normalized);
    if (!record) {
      throw new Error(`Sandbox invoice not found for payment_hash: ${normalized}`);
    }
    return {
      invoice_address: record.invoice_address,
      status: record.status,
      amount_ckb: record.amount_ckb,
      payment_hash: record.payment_hash,
      mode: this.mode,
      is_simulated: true,
    };
  }
}

/**
 * 统一调度层：优先使用真实本地 fnn JSON-RPC（FIBER_MERCHANT_RPC / FIBER_CLIENT_RPC），
 * 若未配置或不可达，则自动降级并诚实标记为 DEMO_SANDBOX_CHANNEL。
 */
export class FiberBackendAdapter {
  constructor(options = {}) {
    this.merchantRpcUrl = options.merchantRpcUrl || '';
    this.clientRpcUrl = options.clientRpcUrl || '';
    this.currency = options.currency || DEFAULT_CURRENCY;
    this.merchantClient = this.merchantRpcUrl
      ? new FiberRpcClient(this.merchantRpcUrl, { role: 'merchant', currency: this.currency, fetchImpl: options.fetchImpl })
      : null;
    this.clientClient = this.clientRpcUrl
      ? new FiberRpcClient(this.clientRpcUrl, { role: 'client', currency: this.currency, fetchImpl: options.fetchImpl })
      : null;
    this.sandbox = new DemoSandboxChannelEngine({
      initialChannelCkb: options.initialChannelCkb ?? 1000,
      currency: this.currency,
    });
    this.mode = 'DEMO_SANDBOX_CHANNEL';
    this.fallbackReason = this.merchantRpcUrl
      ? 'Not probed yet'
      : 'FIBER_MERCHANT_RPC / FIBER_CLIENT_RPC not configured; running deterministic SHA-256 sandbox channel';
  }

  async detectMode() {
    if (!this.merchantClient) {
      this.mode = 'DEMO_SANDBOX_CHANNEL';
      return {
        mode: this.mode,
        is_simulated: true,
        reason: this.fallbackReason,
      };
    }
    try {
      const merchantInfo = await this.merchantClient.nodeInfo();
      const clientInfo = this.clientClient ? await this.clientClient.nodeInfo() : null;
      this.mode = 'LIVE_FNN_RPC';
      this.fallbackReason = '';
      return {
        mode: this.mode,
        is_simulated: false,
        merchant_info: merchantInfo,
        client_info: clientInfo,
      };
    } catch (err) {
      this.mode = 'DEMO_SANDBOX_CHANNEL';
      this.fallbackReason = `Local fnn RPC unreachable (${err.message}); using deterministic SHA-256 sandbox channel`;
      return {
        mode: this.mode,
        is_simulated: true,
        reason: this.fallbackReason,
      };
    }
  }

  async getStatus() {
    const probe = await this.detectMode();
    if (probe.mode === 'LIVE_FNN_RPC') {
      const channels = await (this.clientClient || this.merchantClient).listChannels();
      return {
        mode: 'LIVE_FNN_RPC',
        is_simulated: false,
        fiber_target_version: DEFAULT_FIBER_VERSION,
        merchant_node: probe.merchant_info,
        client_node: probe.client_info,
        channels: (channels.channels || []).map((ch) => ({
          ...ch,
          local_balance_ckb: shannonsToCkb(BigInt(ch.local_balance || 0)),
          remote_balance_ckb: shannonsToCkb(BigInt(ch.remote_balance || 0)),
        })),
      };
    }

    const sandboxChannels = this.sandbox.listChannels();
    return {
      mode: 'DEMO_SANDBOX_CHANNEL',
      is_simulated: true,
      reason: probe.reason,
      fiber_target_version: DEFAULT_FIBER_VERSION,
      merchant_node: this.sandbox.nodeInfo('merchant'),
      client_node: this.sandbox.nodeInfo('client'),
      channels: sandboxChannels.channels,
    };
  }

  async createInvoice({ amountCkb, description, expirySeconds = 300 }) {
    const probe = await this.detectMode();
    if (probe.mode === 'LIVE_FNN_RPC' && this.merchantClient) {
      const res = await this.merchantClient.newInvoice({
        amountCkb,
        description,
        expirySeconds,
        currency: this.currency,
      });
      const paymentHash = res.invoice?.data?.payment_hash || res.payment_hash;
      return {
        invoice_address: res.invoice_address,
        payment_hash: normalizeHex32(paymentHash),
        amount_ckb: Number(amountCkb),
        amount_shannons: ckbToShannons(amountCkb).toString(),
        expires_at: new Date(Date.now() + expirySeconds * 1000).toISOString(),
        mode: 'LIVE_FNN_RPC',
        is_simulated: false,
        raw: res,
      };
    }

    return this.sandbox.newInvoice({ amountCkb, description, expirySeconds });
  }

  async payInvoice({ invoice }) {
    const probe = await this.detectMode();
    if (probe.mode === 'LIVE_FNN_RPC' && this.clientClient) {
      const start = Date.now();
      const res = await this.clientClient.sendPayment({ invoice });
      const preimage = res.payment_preimage || res.preimage || null;
      return {
        payment_hash: res.payment_hash,
        payment_preimage: preimage,
        status: res.status,
        fee: res.fee ?? '0x0',
        latency_ms: Date.now() - start,
        mode: 'LIVE_FNN_RPC',
        is_simulated: false,
        raw: res,
      };
    }

    return this.sandbox.sendPayment({ invoice });
  }

  async getInvoiceStatus(paymentHash) {
    const probe = await this.detectMode();
    if (probe.mode === 'LIVE_FNN_RPC' && this.merchantClient) {
      const res = await this.merchantClient.getInvoice(paymentHash);
      return {
        ...res,
        mode: 'LIVE_FNN_RPC',
        is_simulated: false,
      };
    }
    return this.sandbox.getInvoice(paymentHash);
  }
}
