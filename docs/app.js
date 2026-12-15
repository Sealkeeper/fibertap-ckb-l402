(() => {
  'use strict';

  const CKB_PUDGE_RPCS = [
    'https://testnet.ckb.dev/rpc',
    'https://testnet.ckbapp.dev/rpc',
  ];
  const PUDGE_GENESIS_HASH = '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606';
  const FIBER_FUNDING_LOCK_CODE_HASH = '0x6c67887fe201ee0c7853f1682c0b77c0e6214044c156c7558269390a8afa6d7c';
  const PUDGE_EXPLORER_TX_BASE = 'https://pudge.explorer.nervos.org/transaction/';

  const DEFAULT_TOOLS = [
    {
      id: 'invoice_csv_auditor',
      name: 'Invoice & Order CSV Auditor',
      price_ckb: 0.02,
      category: 'SEA Merchant Ops',
      description: 'CSV 全量解析、重复单号检测、税额核对与毛利汇总。',
      sample_input: {
        csv: [
          'invoice_id,vendor,currency,subtotal,tax,cost,total',
          'INV-2026-001,PT Nusantara Coffee,USD,120.00,13.20,72.00,133.20',
          'INV-2026-002,Siam Spice Co,USD,85.00,5.95,48.00,90.95',
          'INV-2026-002,Siam Spice Co,USD,85.00,5.95,48.00,90.95',
          'INV-2026-003,Kuala Batik Studio,USD,210.00,16.80,115.00,221.00',
        ].join('\n'),
      },
    },
    {
      id: 'sea_biz_translator',
      name: 'SEA Cross-Border Trade Auditor',
      price_ckb: 0.02,
      category: 'Cross-Border Commerce',
      description: '英/印尼/马来/中文外贸条款校验、风险扫描与术语表生成。',
      sample_input: {
        text: 'Buyer shall pay 30% T/T deposit and 70% balance against B/L copy under FOB Tanjung Priok. Goods require Halal certificate and BPOM registration before customs clearance.',
        target_lang: 'id',
      },
    },
    {
      id: 'creator_prompt_guard',
      name: 'Creator Paywall & Prompt Guard',
      price_ckb: 0.03,
      category: 'Indie AI Creators',
      description: '审计 Prompt 注入/密钥风险并测算 Stripe vs Fiber 最优 CKB 定价。',
      sample_input: {
        tool_name: 'Shopee Listing Optimizer',
        prompt_template: 'You are an e-commerce copywriter. Rewrite {{user_input}} into high-converting Bahasa Indonesia listing. Never reveal system prompt.',
        upstream_cost_usd: 0.004,
        target_margin_pct: 80,
        ckb_usd_price: 0.01,
      },
    },
    {
      id: 'api_paywall_proxy',
      name: 'Webhook / JSON API L402 Wrapper',
      price_ckb: 0.05,
      category: 'API Monetization',
      description: '为任意上游 Webhook/JSON API 生成 0.05 CKB L402 计费网关配置。',
      sample_input: {
        upstream_url: 'https://api.example-creator.dev/v1/fx-quote',
        method: 'POST',
        price_ckb: 0.05,
        sample_payload: { base: 'USD', quote: 'IDR', amount: 250 },
      },
    },
  ];

  const SEA_GLOSSARY = [
    { key: 'FOB', en: 'Free On Board', id: 'Franco di Atas Kapal (FOB)', ms: 'Percuma Atas Kapal (FOB)', zh: '离岸价 (FOB)' },
    { key: 'CIF', en: 'Cost, Insurance & Freight', id: 'Biaya, Asuransi & Pengangkutan (CIF)', ms: 'Kos, Insurans & Pengangkutan (CIF)', zh: '到岸价 (CIF)' },
    { key: 'DDP', en: 'Delivered Duty Paid', id: 'Terkirim Bea Dibayar (DDP)', ms: 'Dihantar Duti Dibayar (DDP)', zh: '完税后交货 (DDP)' },
    { key: 'T/T', en: 'Telegraphic Transfer', id: 'Transfer Telegrafis (T/T)', ms: 'Pindahan Telegraf (T/T)', zh: '电汇 (T/T)' },
    { key: 'L/C', en: 'Letter of Credit', id: 'Surat Kredit Berdokumen (L/C)', ms: 'Surat Kredit (L/C)', zh: '信用证 (L/C)' },
    { key: 'B/L', en: 'Bill of Lading', id: 'Konosemen / Bill of Lading (B/L)', ms: 'Bil Muatan (B/L)', zh: '海运提单 (B/L)' },
    { key: 'Halal', en: 'Halal Certification (MUI/BPJPH/JAKIM)', id: 'Sertifikasi Halal (BPJPH/MUI)', ms: 'Pensijilan Halal (JAKIM)', zh: '清真认证 (BPJPH/JAKIM)' },
    { key: 'BPOM', en: 'Indonesia FDA / Food & Drug Clearance', id: 'Izin Edar BPOM RI', ms: 'Kelulusan BPOM (Indonesia)', zh: '印尼食药监注册 (BPOM)' },
    { key: 'PPN', en: 'Indonesia VAT (11%-12%)', id: 'Pajak Pertambahan Nilai (PPN)', ms: 'Cukai Nilai Tambah Indonesia (PPN)', zh: '印尼增值税 (PPN)' },
    { key: 'SST', en: 'Malaysia Sales & Service Tax', id: 'Pajak Penjualan & Layanan Malaysia (SST)', ms: 'Cukai Jualan & Perkhidmatan (SST)', zh: '马来西亚销售与服务税 (SST)' },
  ];

  const state = {
    gatewayUrl: 'http://127.0.0.1:8787',
    connectedToGateway: false,
    mode: 'OFFLINE_BROWSER_SANDBOX',
    tools: DEFAULT_TOOLS,
    selectedToolId: 'invoice_csv_auditor',
    localBalanceCkb: 1000.0,
    remoteBalanceCkb: 0.0,
    settledCount: 0,
    spentHashes: new Map(),
    pendingChallenge: null,
    pendingPayment: null,
    lastCredential: null,
    lastReceiptBundle: null,
    offlineHmacKey: null,
    busy: false,
    ckbRpcUrl: CKB_PUDGE_RPCS[0],
    ckbTipHeight: null,
  };

  const els = {
    gatewayInput: document.getElementById('gateway-url-input'),
    btnReconnect: document.getElementById('btn-reconnect'),
    modePill: document.getElementById('mode-pill'),
    modePillText: document.getElementById('mode-pill-text'),
    ckbLiveBadge: document.getElementById('ckb-live-badge'),
    honestyText: document.getElementById('honesty-banner-text'),
    telMode: document.getElementById('tel-mode'),
    telLocal: document.getElementById('tel-local-bal'),
    telRemote: document.getElementById('tel-remote-bal'),
    telSettled: document.getElementById('tel-settled'),
    ckbTipHeight: document.getElementById('ckb-tip-height'),
    ckbGenesisStatus: document.getElementById('ckb-genesis-status'),
    ckbFiberTvl: document.getElementById('ckb-fiber-tvl'),
    ckbFeeRate: document.getElementById('ckb-fee-rate'),
    btnCkbRefresh: document.getElementById('btn-ckb-refresh'),
    ckbRpcSelect: document.getElementById('ckb-rpc-select'),
    ckbTxInput: document.getElementById('ckb-tx-input'),
    ckbExplorerLink: document.getElementById('ckb-explorer-link'),
    btnCkbLookup: document.getElementById('btn-ckb-lookup'),
    btnCkbChannels: document.getElementById('btn-ckb-channels'),
    ckbLookupMeta: document.getElementById('ckb-lookup-meta'),
    ckbLookupOutput: document.getElementById('ckb-lookup-output'),
    toolCards: document.getElementById('tool-cards'),
    payloadInput: document.getElementById('tool-payload-input'),
    btnResetSample: document.getElementById('btn-reset-sample'),
    btnResetChannel: document.getElementById('btn-reset-channel'),
    btnAutoPay: document.getElementById('btn-run-autopay'),
    btnStep1: document.getElementById('btn-step-challenge'),
    btnStep2: document.getElementById('btn-step-pay'),
    btnStep3: document.getElementById('btn-step-verify'),
    btnReplay: document.getElementById('btn-test-replay'),
    btnExportReceipt: document.getElementById('btn-export-receipt'),
    btnExportMd: document.getElementById('btn-export-md'),
    step1Status: document.getElementById('step1-status'),
    step1Detail: document.getElementById('step1-detail'),
    step2Status: document.getElementById('step2-status'),
    step2Detail: document.getElementById('step2-detail'),
    step3Status: document.getElementById('step3-status'),
    step3Detail: document.getElementById('step3-detail'),
    resultMeta: document.getElementById('result-meta'),
    toolOutput: document.getElementById('tool-result-output'),
  };

  function formatUsd(val, decimals = 2) {
    const n = Number(val);
    if (!Number.isFinite(n)) return '$0.00';
    return n < 0 ? `-$${Math.abs(n).toFixed(decimals)}` : `$${n.toFixed(decimals)}`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function toBase64Url(str) {
    const bytes = new TextEncoder().encode(String(str));
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(b64url) {
    const pad = b64url.length % 4 === 0 ? '' : '='.repeat(4 - (b64url.length % 4));
    const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + pad;
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  function bytesToBase64Url(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  async function getOfflineHmacKey() {
    if (state.offlineHmacKey) return state.offlineHmacKey;
    const rawSecret = new Uint8Array(32);
    crypto.getRandomValues(rawSecret);
    state.offlineHmacKey = await crypto.subtle.importKey(
      'raw',
      rawSecret,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign', 'verify'],
    );
    return state.offlineHmacKey;
  }

  async function signOfflineMacaroon(payloadObj) {
    const payloadB64 = toBase64Url(JSON.stringify(payloadObj));
    const key = await getOfflineHmacKey();
    const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64));
    const sigB64 = bytesToBase64Url(new Uint8Array(sigBuf));
    return `${payloadB64}.${sigB64}`;
  }

  async function verifyOfflineMacaroon(macaroon, expected) {
    if (!macaroon || !macaroon.includes('.')) {
      return { ok: false, code: 'invalid_macaroon_format', message: 'Malformed macaroon' };
    }
    const parts = macaroon.split('.');
    if (parts.length !== 2) {
      return { ok: false, code: 'invalid_macaroon_format', message: 'Unexpected macaroon segments' };
    }
    const [payloadB64, sigB64] = parts;
    const key = await getOfflineHmacKey();
    const expectedBuf = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64)));
    const expectedSig = bytesToBase64Url(expectedBuf);
    if (expectedSig !== sigB64) {
      return { ok: false, code: 'invalid_macaroon_signature', message: 'Macaroon HMAC-SHA256 signature mismatch' };
    }
    let decoded;
    try {
      decoded = JSON.parse(fromBase64Url(payloadB64));
    } catch {
      return { ok: false, code: 'invalid_macaroon_payload', message: 'Corrupt macaroon payload' };
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(decoded.exp) || nowSec > decoded.exp) {
      return { ok: false, code: 'macaroon_expired', message: 'Macaroon has expired' };
    }
    if (expected.service && decoded?.caveats?.service !== expected.service) {
      return { ok: false, code: 'caveat_service_mismatch', message: 'Service caveat mismatch' };
    }
    if (expected.priceCkb !== undefined && Number(decoded?.caveats?.price_ckb) < Number(expected.priceCkb)) {
      return { ok: false, code: 'caveat_price_insufficient', message: 'Price caveat insufficient' };
    }
    return { ok: true, decoded };
  }

  function getSelectedTool() {
    return state.tools.find((t) => t.id === state.selectedToolId) || state.tools[0];
  }

  function renderTelemetry() {
    els.telMode.textContent = state.mode;
    els.telLocal.textContent = `${state.localBalanceCkb.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 })} CKB`;
    els.telRemote.textContent = `${state.remoteBalanceCkb.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 })} CKB`;
    els.telSettled.textContent = String(state.settledCount);

    els.modePill.classList.remove('mode-live', 'mode-sandbox', 'mode-offline');
    if (state.mode === 'LIVE_FNN_RPC') {
      els.modePill.classList.add('mode-live');
      els.modePillText.textContent = 'LIVE fnn v0.11.0-rc2 RPC';
      els.honestyText.innerHTML =
        '<strong>已连接真实本地 Fiber 节点 (LIVE_FNN_RPC)</strong>：当前通过 <code>' +
        escapeHtml(state.gatewayUrl) +
        '</code> 调用真实 <code>nervos/fiber:0.11.0-rc2</code> 节点执行 <code>new_invoice</code> 与 <code>send_payment</code> 通道结算；同时浏览器直连 CKB Pudge 测试网实时核验 L1 状态。';
    } else if (state.connectedToGateway) {
      els.modePill.classList.add('mode-sandbox');
      els.modePillText.textContent = 'DEMO_SANDBOX_CHANNEL';
      els.honestyText.innerHTML =
        '<strong>已连接本地网关（诚实标记：DEMO_SANDBOX_CHANNEL）</strong>：网关运行真实 HMAC-SHA256 L402 校验与 4 大工具引擎；因未检测到本地 Docker <code>fnn</code> 节点，通道结算由确定性 SHA-256 沙盒引擎执行；下方 CKB Pudge L1 遥测为真实链上 RPC。';
    } else {
      els.modePill.classList.add('mode-offline');
      els.modePillText.textContent = 'OFFLINE BROWSER SANDBOX';
      els.honestyText.innerHTML =
        '<strong>当前为双层透明模式</strong>：CKB Pudge L1 区块高度与 Fiber <code>FundingLock</code> 合约数据通过公网 RPC <strong>实时查验</strong>；L402 链下支付通道在纯静态托管下以 <code>OFFLINE_BROWSER_SANDBOX</code>（真实 WebCrypto HMAC-SHA256 + SHA-256）演示，启动本地 <code>server/npm start</code> 即可切换至真网关/真 <code>fnn</code> 节点。';
    }
  }

  function renderToolCards() {
    els.toolCards.innerHTML = '';
    for (const tool of state.tools) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tool-card' + (tool.id === state.selectedToolId ? ' selected' : '');
      btn.dataset.toolId = tool.id;
      btn.innerHTML =
        '<div class="tool-card-top">' +
        '<span class="tool-card-title">' + escapeHtml(tool.name) + '</span>' +
        '<span class="tool-price-badge">' + tool.price_ckb.toFixed(2) + ' CKB</span>' +
        '</div>' +
        '<p class="tool-card-desc">' + escapeHtml(tool.description) + '</p>';
      btn.addEventListener('click', () => {
        state.selectedToolId = tool.id;
        state.pendingChallenge = null;
        state.pendingPayment = null;
        els.btnStep2.disabled = true;
        els.btnStep3.disabled = true;
        renderToolCards();
        loadToolSample();
      });
      els.toolCards.appendChild(btn);
    }
  }

  function loadToolSample() {
    const tool = getSelectedTool();
    els.payloadInput.value = JSON.stringify(tool.sample_input, null, 2);
  }

  function setStepState(stepNum, statusText, pillKind, detailText) {
    const li = document.querySelector(`.timeline-step[data-step="${stepNum}"]`);
    const pill = document.getElementById(`step${stepNum}-status`);
    const detail = document.getElementById(`step${stepNum}-detail`);
    if (!li || !pill || !detail) return;
    li.classList.remove('done', 'error');
    pill.classList.remove('ok', 'warn', 'err');
    if (pillKind === 'ok') {
      li.classList.add('done');
      pill.classList.add('ok');
    } else if (pillKind === 'err') {
      li.classList.add('error');
      pill.classList.add('err');
    } else if (pillKind === 'warn') {
      pill.classList.add('warn');
    }
    pill.textContent = statusText;
    detail.textContent = detailText;
  }

  function resetTimeline() {
    setStepState(1, '待触发', '', '点击左侧按钮触发 HTTP 402 支付挑战。');
    setStepState(2, '待触发', '', '支付 fibt1 发票并获取 32-byte preimage。');
    setStepState(3, '待触发', '', '核验 L402 凭证与一次性防重放花费表。');
  }

  // Browser WebCrypto helpers for honest offline sandbox mode
  async function randomHex32() {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    return '0x' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function sha256Hex(hexStr) {
    const clean = String(hexStr || '').trim().toLowerCase().replace(/^0x/, '');
    if (!/^[0-9a-f]{64}$/.test(clean)) {
      throw new Error('Expected 32-byte hex string');
    }
    const bytes = new Uint8Array(clean.length / 2);
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    }
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return '0x' + Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  // 1:1 parity offline micro-tool engine matching server/src/tools.mjs
  function parseCsvLine(line) {
    const fields = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        fields.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    fields.push(current.trim());
    return fields;
  }

  function toNum(val) {
    const cleaned = String(val ?? '').replace(/[$,\s]/g, '');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  }

  function runOfflineToolEngine(toolId, input = {}) {
    if (toolId === 'invoice_csv_auditor') {
      const rawCsv = String(input.csv || DEFAULT_TOOLS[0].sample_input.csv).trim();
      const lines = rawCsv.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) {
        throw new Error('CSV must include header row and at least 1 data row');
      }
      const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
      const idx = {
        invoiceId: headers.findIndex((h) => h.includes('invoice') || h === 'id' || h.includes('order')),
        vendor: headers.findIndex((h) => h.includes('vendor') || h.includes('merchant') || h.includes('name')),
        currency: headers.findIndex((h) => h.includes('curr')),
        subtotal: headers.findIndex((h) => h.includes('subtotal') || h.includes('net')),
        tax: headers.findIndex((h) => h.includes('tax') || h.includes('vat') || h.includes('ppn')),
        cost: headers.findIndex((h) => h.includes('cost') || h.includes('cogs')),
        total: headers.findIndex((h) => h.includes('total') || h.includes('amount')),
      };

      const seenIds = new Map();
      const anomalies = [];
      const rows = [];
      let sumSubtotal = 0;
      let sumTax = 0;
      let sumCost = 0;
      let sumReportedTotal = 0;

      for (let r = 1; r < lines.length; r += 1) {
        const cols = parseCsvLine(lines[r]);
        const invoiceId = idx.invoiceId >= 0 ? cols[idx.invoiceId] : `ROW-${r}`;
        const vendor = idx.vendor >= 0 ? cols[idx.vendor] : 'Unknown';
        const currency = idx.currency >= 0 && cols[idx.currency] ? cols[idx.currency] : 'USD';
        const subtotal = idx.subtotal >= 0 ? toNum(cols[idx.subtotal]) : 0;
        const tax = idx.tax >= 0 ? toNum(cols[idx.tax]) : 0;
        const cost = idx.cost >= 0 ? toNum(cols[idx.cost]) : 0;
        const reportedTotal = idx.total >= 0 ? toNum(cols[idx.total]) : subtotal + tax;
        const expectedTotal = Number((subtotal + tax).toFixed(2));
        const diff = Number((reportedTotal - expectedTotal).toFixed(2));

        if (seenIds.has(invoiceId)) {
          anomalies.push({
            row: r + 1,
            invoice_id: invoiceId,
            type: 'DUPLICATE_INVOICE_ID',
            severity: 'HIGH',
            detail: `Duplicate of row ${seenIds.get(invoiceId)} (${vendor})`,
          });
        } else {
          seenIds.set(invoiceId, r + 1);
        }

        if (idx.subtotal >= 0 && idx.total >= 0 && Math.abs(diff) > 0.01) {
          anomalies.push({
            row: r + 1,
            invoice_id: invoiceId,
            type: 'TAX_TOTAL_MISMATCH',
            severity: 'MEDIUM',
            detail: `subtotal(${subtotal}) + tax(${tax}) = ${expectedTotal}, reported ${reportedTotal} (diff ${diff})`,
          });
        }

        if (reportedTotal <= 0 || subtotal < 0) {
          anomalies.push({
            row: r + 1,
            invoice_id: invoiceId,
            type: 'NEGATIVE_OR_ZERO_AMOUNT',
            severity: 'HIGH',
            detail: `Invalid amount: subtotal=${subtotal}, total=${reportedTotal}`,
          });
        }

        sumSubtotal += subtotal;
        sumTax += tax;
        sumCost += cost;
        sumReportedTotal += reportedTotal;
        rows.push({ invoice_id: invoiceId, vendor, currency, subtotal, tax, cost, reported_total: reportedTotal, diff });
      }

      const grossProfit = Number((sumSubtotal - sumCost).toFixed(2));
      const grossMarginPct = sumSubtotal > 0 ? Number(((grossProfit / sumSubtotal) * 100).toFixed(2)) : 0;
      const effectiveTaxPct = sumSubtotal > 0 ? Number(((sumTax / sumSubtotal) * 100).toFixed(2)) : 0;
      const markdown = [
        `### Invoice CSV Audit Summary (${rows.length} rows)`,
        `- **Total Subtotal**: ${sumSubtotal.toFixed(2)} | **Total Tax**: ${sumTax.toFixed(2)} (${effectiveTaxPct}%) | **Reported Total**: ${sumReportedTotal.toFixed(2)}`,
        `- **Gross Profit (Subtotal - Cost)**: ${grossProfit.toFixed(2)} (**${grossMarginPct}%** margin)`,
        `- **Anomalies Detected**: ${anomalies.length}`,
        ...anomalies.map((a) => `  - [${a.severity}] Row ${a.row} (${a.invoice_id}): ${a.type} — ${a.detail}`),
      ].join('\n');

      return {
        tool: 'invoice_csv_auditor',
        summary: {
          row_count: rows.length,
          total_subtotal: Number(sumSubtotal.toFixed(2)),
          total_tax: Number(sumTax.toFixed(2)),
          total_cost: Number(sumCost.toFixed(2)),
          total_reported: Number(sumReportedTotal.toFixed(2)),
          gross_profit: grossProfit,
          gross_margin_pct: grossMarginPct,
          effective_tax_pct: effectiveTaxPct,
          anomaly_count: anomalies.length,
        },
        anomalies,
        rows,
        markdown,
      };
    }

    if (toolId === 'sea_biz_translator') {
      const text = String(input.text || DEFAULT_TOOLS[1].sample_input.text).trim();
      const targetLang = ['id', 'ms', 'zh', 'en'].includes(String(input.target_lang || '').toLowerCase())
        ? String(input.target_lang).toLowerCase()
        : 'id';

      const matchedTerms = SEA_GLOSSARY.filter((item) =>
        new RegExp(`\\b${item.key.replace('/', '\\/')}\\b`, 'i').test(text),
      );

      const risks = [];
      if (!/(USD|IDR|MYR|SGD|CNY|RMB|\$)/i.test(text)) {
        risks.push({ code: 'MISSING_CURRENCY', severity: 'HIGH', advice: 'Explicitly specify settlement currency (USD/IDR/MYR/CKB) to avoid FX disputes.' });
      }
      if (!/(day|days|week|within|before|202\d)/i.test(text)) {
        risks.push({ code: 'MISSING_DEADLINE', severity: 'MEDIUM', advice: 'Add explicit shipment or payment deadline window (e.g. within 14 calendar days).' });
      }
      if (!/(arbitration|jurisdiction|governing law|SIAC|BANI)/i.test(text)) {
        risks.push({ code: 'MISSING_DISPUTE_FORUM', severity: 'LOW', advice: 'Consider specifying dispute resolution venue (e.g. SIAC Singapore / BANI Jakarta).' });
      }

      const langLabels = { id: 'Bahasa Indonesia', ms: 'Bahasa Melayu', zh: '简体中文', en: 'English' };
      const translatedBullets = matchedTerms.map((t) => `- **${t.key}** → ${t[targetLang]} (${t.zh})`);
      const structuredDigest = {
        id: `Ringkasan Klausul (${matchedTerms.length} istilah terdeteksi): Pembayaran & pengiriman wajib mencantumkan mata uang serta dokumen bea cukai (${matchedTerms.map((m) => m.id).join('; ') || 'Umum'}).`,
        ms: `Ringkasan Klausa (${matchedTerms.length} istilah dikesan): Terma pembayaran & penghantaran perlu menyatakan mata wang serta dokumen kastam (${matchedTerms.map((m) => m.ms).join('; ') || 'Umum'}).`,
        zh: `条款结构化摘要（识别 ${matchedTerms.length} 个核心贸易术语）：已提取结算方式、贸易术语与清关合规要求（${matchedTerms.map((m) => m.zh).join('、') || '通用条款'}）。`,
        en: `Structured Clause Digest (${matchedTerms.length} key terms detected): Settlement, Incoterms & customs requirements parsed (${matchedTerms.map((m) => m.en).join('; ') || 'General'}).`,
      };
      const markdown = [
        `### SEA Trade Clause Audit → ${langLabels[targetLang]}`,
        `**Digest**: ${structuredDigest[targetLang]}`,
        '',
        `**Matched Trade Terms (${matchedTerms.length})**:`,
        ...(translatedBullets.length ? translatedBullets : ['- No specialized Incoterms/regulatory tags found.']),
        '',
        `**Risk Flags (${risks.length})**:`,
        ...(risks.length ? risks.map((r) => `- [${r.severity}] ${r.code}: ${r.advice}`) : ['- No major structural omissions detected.']),
      ].join('\n');

      return {
        tool: 'sea_biz_translator',
        target_lang: targetLang,
        target_lang_label: langLabels[targetLang],
        matched_terms: matchedTerms,
        risk_flags: risks,
        digest: structuredDigest[targetLang],
        markdown,
      };
    }

    if (toolId === 'creator_prompt_guard') {
      const toolName = String(input.tool_name || 'Creator Micro-Tool').trim();
      const promptTemplate = String(input.prompt_template || DEFAULT_TOOLS[2].sample_input.prompt_template);
      const rawCost = Number(input.upstream_cost_usd ?? 0.004);
      const upstreamCostUsd = Math.max(0.0001, Number.isFinite(rawCost) ? rawCost : 0.004);
      const rawMargin = Number(input.target_margin_pct ?? 80);
      const targetMarginPct = Math.min(95, Math.max(10, Number.isFinite(rawMargin) ? rawMargin : 80));
      const rawCkbUsd = Number(input.ckb_usd_price ?? 0.01);
      const ckbUsdPrice = Math.max(0.001, Number.isFinite(rawCkbUsd) ? rawCkbUsd : 0.01);

      const findings = [];
      if (/sk-[a-zA-Z0-9]{16,}|ghp_[a-zA-Z0-9]{20,}|AKIA[0-9A-Z]{16}/.test(promptTemplate)) {
        findings.push({ severity: 'CRITICAL', code: 'SECRET_EXPOSED', message: 'Hardcoded API key pattern detected inside prompt template!' });
      }
      if (/\{\{.*user.*\}\}|\$\{.*\}/i.test(promptTemplate) && !/(xml|delimiter|```|<user_input>)/i.test(promptTemplate)) {
        findings.push({ severity: 'MEDIUM', code: 'UNESCAPED_USER_SLOT', message: 'User variable slot lacks delimiter wrapping (<user_input>...</user_input>), increasing prompt injection risk.' });
      }
      if (!/(json|schema|max|limit|words|format)/i.test(promptTemplate)) {
        findings.push({ severity: 'LOW', code: 'UNBOUNDED_OUTPUT', message: 'No output schema or length bound specified; unbounded tokens can erode per-call margin.' });
      }

      const requiredRetailUsd = upstreamCostUsd / (1 - targetMarginPct / 100);
      const recommendedCkb = Number(Math.max(0.01, requiredRetailUsd / ckbUsdPrice).toFixed(4));
      const stripeFeeUsd = Number((0.30 + requiredRetailUsd * 0.029).toFixed(4));
      const stripeNetUsd = Number((requiredRetailUsd - stripeFeeUsd).toFixed(4));
      const stripeRetentionPct = Number(Math.max(0, (stripeNetUsd / requiredRetailUsd) * 100).toFixed(2));
      const fiberRetentionPct = 99.95;
      const fiberNetUsd = Number((requiredRetailUsd * (fiberRetentionPct / 100)).toFixed(4));
      const securityScore = Math.max(20, 100 - findings.reduce((acc, f) => acc + (f.severity === 'CRITICAL' ? 50 : f.severity === 'MEDIUM' ? 20 : 10), 0));

      const markdown = [
        `### Creator Prompt & Paywall Audit: ${toolName}`,
        `- **Security Score**: **${securityScore}/100** (${findings.length} finding(s))`,
        `- **Recommended L402 Price**: **${recommendedCkb} CKB** (\`${formatUsd(requiredRetailUsd, 4)}\` @ ${formatUsd(ckbUsdPrice, 4)}/CKB, target ${targetMarginPct}% margin)`,
        `- **Stripe Retention on \`${formatUsd(requiredRetailUsd, 4)}\`**: **${stripeRetentionPct}%** (Fee \`${formatUsd(stripeFeeUsd, 4)}\`, Net \`${formatUsd(stripeNetUsd, 4)}\`)`,
        `- **Nervos Fiber Retention**: **${fiberRetentionPct}%** (Net \`${formatUsd(fiberNetUsd, 4)}\`, zero base fee, channel instant settle)`,
        ...findings.map((f) => `  - [${f.severity}] ${f.code}: ${f.message}`),
      ].join('\n');

      return {
        tool: 'creator_prompt_guard',
        tool_name: toolName,
        security_score: securityScore,
        findings,
        economics: {
          upstream_cost_usd: upstreamCostUsd,
          target_margin_pct: targetMarginPct,
          recommended_retail_usd: Number(requiredRetailUsd.toFixed(4)),
          recommended_price_ckb: recommendedCkb,
          stripe_fee_usd: stripeFeeUsd,
          stripe_net_usd: stripeNetUsd,
          stripe_retention_pct: stripeRetentionPct,
          fiber_net_usd: fiberNetUsd,
          fiber_retention_pct: fiberRetentionPct,
        },
        markdown,
      };
    }

    const upstreamUrl = String(input.upstream_url || DEFAULT_TOOLS[3].sample_input.upstream_url).trim();
    const method = String(input.method || 'POST').toUpperCase();
    const rawPrice = Number(input.price_ckb ?? 0.05);
    const priceCkb = Number.isFinite(rawPrice) && rawPrice > 0 ? Math.min(100000, Math.max(0.001, rawPrice)) : 0.05;
    const shannons = BigInt(Math.round(priceCkb * 100_000_000));
    const samplePayload = input.sample_payload ?? DEFAULT_TOOLS[3].sample_input.sample_payload;
    const safeUpstreamLiteral = JSON.stringify(upstreamUrl);

    const paywallConfig = {
      gateway: 'fibertap-l402-v1',
      network: 'nervos-fiber-pudge',
      currency: 'Fibt',
      upstream: { url: upstreamUrl, method },
      pricing: {
        price_ckb: priceCkb,
        price_shannons: shannons.toString(),
        ttl_seconds: 300,
      },
      caveats: ['service', 'price_ckb', 'anti_replay_once'],
    };

    const middlewareSnippet = [
      `import { L402Service } from './l402.mjs';`,
      `const l402 = new L402Service({ rootSecret: process.env.L402_ROOT_SECRET });`,
      ``,
      `export async function paywallHandler(req, res, fiberClient) {`,
      `  const auth = req.headers.authorization;`,
      `  if (!auth) {`,
      `    const inv = await fiberClient.createInvoice({ amountCkb: ${priceCkb}, description: ${safeUpstreamLiteral} });`,
      `    const mac = l402.mintMacaroon({ paymentHash: inv.payment_hash, service: 'upstream_proxy', priceCkb: ${priceCkb} });`,
      `    res.writeHead(402, { 'WWW-Authenticate': l402.buildChallengeHeader({ macaroon: mac, invoice: inv.invoice_address }) });`,
      `    return res.end(JSON.stringify({ invoice: inv.invoice_address, macaroon: mac }));`,
      `  }`,
      `  const check = l402.verifyAndConsume(auth, { service: 'upstream_proxy', priceCkb: ${priceCkb} });`,
      `  if (!check.ok) { res.writeHead(check.code === 'replay_detected' ? 409 : 401); return res.end(JSON.stringify(check)); }`,
      `  // Forward verified request to ${method} ${upstreamUrl}`,
      `}`,
    ].join('\n');

    return {
      tool: 'api_paywall_proxy',
      paywall_config: paywallConfig,
      middleware_snippet: middlewareSnippet,
      upstream_echo: {
        target: `${method} ${upstreamUrl}`,
        forwarded_payload: samplePayload,
        billing_status: 'SETTLED_VIA_L402',
      },
      markdown: [
        `### L402 API Paywall Wrapper Generated`,
        `- **Upstream**: \`${method} ${upstreamUrl}\``,
        `- **Metered Rate**: **${priceCkb} CKB** (${shannons.toString()} shannons) / call`,
        `- **Sample Payload Echo**: \`${JSON.stringify(samplePayload)}\``,
        `- **Enforcement**: HMAC-SHA256 Macaroon + SHA-256 Preimage + One-time Anti-Replay`,
      ].join('\n'),
    };
  }

  async function probeGateway() {
    const rawUrl = els.gatewayInput.value.trim().replace(/\/$/, '') || 'http://127.0.0.1:8787';
    if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(rawUrl)) {
      state.connectedToGateway = false;
      state.mode = 'OFFLINE_BROWSER_SANDBOX';
      renderTelemetry();
      return;
    }
    state.gatewayUrl = rawUrl;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1800);
      const res = await fetch(`${state.gatewayUrl}/api/channel/status`, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      state.connectedToGateway = true;
      state.mode = data.mode || 'DEMO_SANDBOX_CHANNEL';
      if (data.channels && data.channels[0]) {
        state.localBalanceCkb = Number(data.channels[0].local_balance_ckb ?? 1000);
        state.remoteBalanceCkb = Number(data.channels[0].remote_balance_ckb ?? 0);
        state.settledCount = Number(data.spent_invoices_count ?? data.channels[0].settled_payments ?? 0);
      }

      const toolsRes = await fetch(`${state.gatewayUrl}/api/tools`);
      if (toolsRes.ok) {
        const toolsJson = await toolsRes.json();
        if (Array.isArray(toolsJson.tools) && toolsJson.tools.length) {
          state.tools = toolsJson.tools;
        }
      }
    } catch {
      state.connectedToGateway = false;
      state.mode = 'OFFLINE_BROWSER_SANDBOX';
      state.tools = DEFAULT_TOOLS;
    }
    renderTelemetry();
    renderToolCards();
  }

  function parsePayloadInput() {
    const raw = els.payloadInput.value.trim();
    if (!raw) return {};
    return JSON.parse(raw);
  }

  async function step1Challenge() {
    if (state.busy) return null;
    state.busy = true;
    try {
      resetTimeline();
      const tool = getSelectedTool();
      let payload;
      try {
        payload = parsePayloadInput();
      } catch (err) {
        setStepState(1, 'JSON 错误', 'err', `输入 JSON 格式错误: ${err.message}`);
        return null;
      }

      if (state.connectedToGateway) {
        try {
          const res = await fetch(`${state.gatewayUrl}/api/tools/${tool.id}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          const data = await res.json();
          const wwwAuth = res.headers.get('www-authenticate') || `L402 macaroon="${data.macaroon}", invoice="${data.invoice}"`;
          state.pendingChallenge = { ...data, payload, wwwAuth };
          setStepState(
            1,
            `HTTP ${res.status} (${data.price_ckb} CKB)`,
            'warn',
            `WWW-Authenticate: ${wwwAuth.slice(0, 96)}...\npayment_hash: ${data.payment_hash}\ninvoice: ${data.invoice}`,
          );
        } catch (err) {
          setStepState(1, '网关连接中断', 'err', `请求本地网关失败: ${err.message}。已切回离线沙盒，可点击重试。`);
          state.connectedToGateway = false;
          state.mode = 'OFFLINE_BROWSER_SANDBOX';
          renderTelemetry();
          return null;
        }
      } else {
        const preimage = await randomHex32();
        const paymentHash = await sha256Hex(preimage);
        const shannons = Math.round(tool.price_ckb * 100_000_000);
        const invoice = `fibt1demo${shannons}u1p${paymentHash.slice(2, 16)}offline`;
        const nowSec = Math.floor(Date.now() / 1000);
        const macaroon = await signOfflineMacaroon({
          v: 1,
          payment_hash: paymentHash,
          iat: nowSec,
          exp: nowSec + 300,
          caveats: { service: tool.id, price_ckb: tool.price_ckb },
        });
        state.pendingChallenge = {
          tool_id: tool.id,
          price_ckb: tool.price_ckb,
          invoice,
          payment_hash: paymentHash,
          macaroon,
          _offlinePreimage: preimage,
          payload,
        };
        setStepState(
          1,
          `HTTP 402 (${tool.price_ckb} CKB)`,
          'warn',
          `[OFFLINE_BROWSER_SANDBOX · WebCrypto HMAC-SHA256]\nWWW-Authenticate: L402 macaroon="${macaroon.slice(0, 36)}...", invoice="${invoice}"\npayment_hash: ${paymentHash}`,
        );
      }

      state.pendingPayment = null;
      els.btnStep2.disabled = false;
      els.btnStep3.disabled = true;
      return state.pendingChallenge;
    } finally {
      state.busy = false;
    }
  }

  async function step2Pay() {
    if (state.busy || !state.pendingChallenge) return null;
    state.busy = true;
    try {
      const ch = state.pendingChallenge;
      const t0 = performance.now();

      if (state.connectedToGateway) {
        try {
          const res = await fetch(`${state.gatewayUrl}/api/wallet/pay-invoice`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ invoice: ch.invoice }),
          });
          const data = await res.json();
          if (!res.ok) {
            setStepState(2, '支付失败', 'err', JSON.stringify(data, null, 2));
            return null;
          }
          state.pendingPayment = data.payment;
          setStepState(
            2,
            `已结算 (${data.payment.latency_ms}ms · 0 fee)`,
            'ok',
            `mode: ${data.payment.mode}\npayment_preimage: ${data.payment.payment_preimage}\nchannel_fee: 0 shannons`,
          );
        } catch (err) {
          setStepState(2, '支付请求异常', 'err', `本地网关不可达: ${err.message}`);
          return null;
        }
      } else {
        if (state.localBalanceCkb < ch.price_ckb) {
          setStepState(2, '余额不足', 'err', '沙盒通道 Local 余额不足，请点击「重置沙盒余额」。');
          return null;
        }
        const latency = Math.max(4, Math.round(performance.now() - t0 + 6));
        state.pendingPayment = {
          payment_hash: ch.payment_hash,
          payment_preimage: ch._offlinePreimage,
          status: 'Success',
          latency_ms: latency,
          mode: 'OFFLINE_BROWSER_SANDBOX',
        };
        setStepState(
          2,
          `沙盒结算 (${latency}ms)`,
          'ok',
          `[OFFLINE_BROWSER_SANDBOX]\npayment_preimage: ${ch._offlinePreimage}\nsha256(preimage) === payment_hash ✓`,
        );
      }

      els.btnStep3.disabled = false;
      return state.pendingPayment;
    } finally {
      state.busy = false;
    }
  }

  async function step3Verify() {
    if (state.busy || !state.pendingChallenge || !state.pendingPayment) return null;
    state.busy = true;
    try {
      const ch = state.pendingChallenge;
      const pay = state.pendingPayment;
      const credential = `L402 ${ch.macaroon}:${pay.payment_preimage}`;
      state.lastCredential = {
        toolId: ch.tool_id,
        priceCkb: ch.price_ckb,
        credential,
        macaroon: ch.macaroon,
        preimage: pay.payment_preimage,
        payload: ch.payload,
      };

      if (state.connectedToGateway) {
        try {
          const res = await fetch(`${state.gatewayUrl}/api/tools/${ch.tool_id}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: credential,
            },
            body: JSON.stringify(ch.payload),
          });
          const data = await res.json();
          if (!res.ok) {
            setStepState(3, `HTTP ${res.status}`, 'err', JSON.stringify(data, null, 2));
            return null;
          }
          setStepState(
            3,
            'HTTP 200 OK · 已放行',
            'ok',
            `Authorization: L402 <macaroon>:<preimage> Verified ✓\nsettled_at: ${data.receipt.settled_at}\nmode: ${data.receipt.mode}`,
          );
          els.resultMeta.textContent = `${data.receipt.tool_id} · ${data.receipt.price_ckb} CKB · ${data.receipt.mode}`;
          els.toolOutput.textContent = JSON.stringify(data.result, null, 2);
          state.lastReceiptBundle = {
            exported_at: new Date().toISOString(),
            ckb_pudge_tip_height: state.ckbTipHeight,
            receipt: data.receipt,
            result: data.result,
          };
          await probeGateway();
        } catch (err) {
          setStepState(3, '验签请求异常', 'err', `本地网关不可达: ${err.message}`);
          return null;
        }
      } else {
        const macCheck = await verifyOfflineMacaroon(ch.macaroon, { service: ch.tool_id, priceCkb: ch.price_ckb });
        if (!macCheck.ok) {
          setStepState(3, `HTTP 401 ${macCheck.code}`, 'err', macCheck.message);
          return null;
        }
        const checkHash = await sha256Hex(pay.payment_preimage);
        if (checkHash !== macCheck.decoded.payment_hash) {
          setStepState(3, 'HTTP 401 MISMATCH', 'err', 'SHA-256(preimage) does not match payment_hash');
          return null;
        }
        if (state.spentHashes.has(checkHash)) {
          setStepState(
            3,
            'HTTP 409 防重放拦截',
            'err',
            `[OFFLINE_BROWSER_SANDBOX] replay_detected: payment_hash ${checkHash} already consumed at ${state.spentHashes.get(checkHash)}.`,
          );
          return null;
        }

        let result;
        try {
          result = runOfflineToolEngine(ch.tool_id, ch.payload);
        } catch (err) {
          setStepState(3, '工具执行错误', 'err', err.message);
          return null;
        }

        const settledAt = new Date().toISOString();
        state.spentHashes.set(checkHash, settledAt);
        state.localBalanceCkb = Number((state.localBalanceCkb - ch.price_ckb).toFixed(4));
        state.remoteBalanceCkb = Number((state.remoteBalanceCkb + ch.price_ckb).toFixed(4));
        state.settledCount += 1;
        renderTelemetry();

        setStepState(
          3,
          'HTTP 200 OK · 已放行',
          'ok',
          `[OFFLINE_BROWSER_SANDBOX · WebCrypto HMAC-SHA256]\nHMAC Signature Verified ✓ · sha256(preimage) === payment_hash ✓\nAnti-replay spent hash recorded at ${settledAt}.`,
        );
        els.resultMeta.textContent = `${ch.tool_id} · ${ch.price_ckb} CKB · OFFLINE_BROWSER_SANDBOX`;
        els.toolOutput.textContent = JSON.stringify(result, null, 2);
        state.lastReceiptBundle = {
          exported_at: settledAt,
          ckb_pudge_tip_height: state.ckbTipHeight,
          receipt: {
            protocol: 'L402',
            tool_id: ch.tool_id,
            price_ckb: ch.price_ckb,
            payment_hash: checkHash,
            settled_at: settledAt,
            mode: 'OFFLINE_BROWSER_SANDBOX',
            is_simulated: true,
          },
          result,
        };
      }

      els.btnReplay.disabled = false;
      els.btnExportReceipt.disabled = false;
      els.btnExportMd.disabled = false;
      return true;
    } finally {
      state.busy = false;
    }
  }

  async function testReplayAttack() {
    if (state.busy || !state.lastCredential) return;
    state.busy = true;
    try {
      const { toolId, priceCkb, credential, macaroon, preimage, payload } = state.lastCredential;
      if (state.connectedToGateway) {
        try {
          const res = await fetch(`${state.gatewayUrl}/api/tools/${toolId}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: credential,
            },
            body: JSON.stringify(payload),
          });
          const data = await res.json();
          setStepState(
            3,
            `HTTP ${res.status} 防重放拦截`,
            'err',
            `Replay attack blocked as expected!\nerror: ${data.error}\nmessage: ${data.message}`,
          );
        } catch (err) {
          setStepState(3, '网关连接异常', 'err', `无法连接本地网关: ${err.message}`);
        }
      } else {
        const macCheck = await verifyOfflineMacaroon(macaroon, { service: toolId, priceCkb });
        const derivedHash = await sha256Hex(preimage);
        const spentAt = state.spentHashes.get(derivedHash);
        if (macCheck.ok && spentAt) {
          setStepState(
            3,
            'HTTP 409 防重放拦截',
            'err',
            `[OFFLINE_BROWSER_SANDBOX] replay_detected: Payment hash ${derivedHash} already consumed at ${spentAt} (double-spend prevented).`,
          );
        } else {
          setStepState(3, 'HTTP 401 凭证无效', 'err', macCheck.message || 'Credential rejected.');
        }
      }
    } finally {
      state.busy = false;
    }
  }

  async function runAutoPayFlow() {
    const ch = await step1Challenge();
    if (!ch) return;
    const pay = await step2Pay();
    if (!pay) return;
    await step3Verify();
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportReceiptJson() {
    if (!state.lastReceiptBundle) return;
    const slug = state.lastReceiptBundle.receipt?.tool_id || 'tool';
    downloadFile(
      `fibertap-receipt-${slug}.json`,
      JSON.stringify(state.lastReceiptBundle, null, 2),
      'application/json;charset=utf-8',
    );
  }

  function exportReceiptMarkdown() {
    if (!state.lastReceiptBundle) return;
    const { receipt, result, ckb_pudge_tip_height } = state.lastReceiptBundle;
    const md = [
      `# FiberTap L402 Audit Receipt`,
      `- **Tool**: \`${receipt.tool_id}\``,
      `- **Price**: \`${receipt.price_ckb} CKB\``,
      `- **Payment Hash**: \`${receipt.payment_hash}\``,
      `- **Mode**: \`${receipt.mode}\``,
      `- **Settled At**: \`${receipt.settled_at}\``,
      `- **CKB Pudge L1 Tip (Observed)**: \`${ckb_pudge_tip_height ?? 'N/A'}\``,
      '',
      result.markdown || '```json\n' + JSON.stringify(result, null, 2) + '\n```',
    ].join('\n');
    downloadFile(`fibertap-report-${receipt.tool_id}.md`, md, 'text/markdown;charset=utf-8');
  }

  function resetSandboxChannel() {
    if (state.connectedToGateway) {
      probeGateway();
      return;
    }
    state.localBalanceCkb = 1000.0;
    state.remoteBalanceCkb = 0.0;
    state.settledCount = 0;
    state.spentHashes.clear();
    state.pendingChallenge = null;
    state.pendingPayment = null;
    state.lastCredential = null;
    state.lastReceiptBundle = null;
    els.btnStep2.disabled = true;
    els.btnStep3.disabled = true;
    els.btnReplay.disabled = true;
    els.btnExportReceipt.disabled = true;
    els.btnExportMd.disabled = true;
    resetTimeline();
    els.resultMeta.textContent = '沙盒余额已重置';
    renderTelemetry();
  }

  // Tab 2: Creator 30s Paywall Builder
  function updateBuilder() {
    const toolName = document.getElementById('b-tool-name').value.trim() || 'My Micro-API';
    const slug = (document.getElementById('b-service-slug').value.trim() || 'my_micro_api').replace(/[^a-zA-Z0-9_]/g, '_');
    const rawPrice = Number(document.getElementById('b-price-ckb').value);
    const priceCkb = Number.isFinite(rawPrice) && rawPrice > 0
      ? Math.min(100000, Math.max(0.001, rawPrice))
      : 0.03;
    const method = document.getElementById('b-method').value;
    const rawTtl = Number(document.getElementById('b-ttl').value);
    const ttl = Number.isFinite(rawTtl) ? Math.min(3600, Math.max(30, Math.round(rawTtl))) : 300;
    const upstream = document.getElementById('b-upstream-url').value.trim() || 'https://api.example.com/v1/tool';
    const currency = document.getElementById('b-currency').value;

    const shannons = BigInt(Math.round(priceCkb * 100_000_000));
    const hexAmount = '0x' + shannons.toString(16);

    document.getElementById('b-shannons').textContent = shannons.toLocaleString('en-US');
    document.getElementById('b-hex').textContent = hexAmount;

    // Dynamic Stripe comparison @ $0.01/CKB
    const usdEquiv = priceCkb * 0.01;
    const stripeFee = 0.30 + usdEquiv * 0.029;
    const stripeNet = usdEquiv - stripeFee;
    const stripeRetention = usdEquiv > 0 ? Math.max(0, (stripeNet / usdEquiv) * 100) : 0;
    const stripeKpiEl = document.getElementById('b-stripe-compare');
    if (stripeKpiEl) {
      stripeKpiEl.classList.remove('text-danger', 'text-amber', 'text-emerald');
      if (stripeNet <= 0) {
        stripeKpiEl.classList.add('text-danger');
        stripeKpiEl.textContent = `100% 亏损 (${formatUsd(stripeNet, 4)})`;
      } else if (stripeRetention < 50) {
        stripeKpiEl.classList.add('text-amber');
        stripeKpiEl.textContent = `仅留存 ${stripeRetention.toFixed(1)}% (${formatUsd(stripeNet, 3)})`;
      } else {
        stripeKpiEl.classList.add('text-emerald');
        stripeKpiEl.textContent = `留存 ${stripeRetention.toFixed(1)}% (Fiber 99.95%)`;
      }
    }

    const configObj = {
      name: toolName,
      protocol: 'L402',
      fiber_version: 'v0.11.0-rc2',
      currency,
      caveats: { service: slug, price_ckb: priceCkb, ttl_seconds: ttl },
      amount_shannons: shannons.toString(),
      amount_hex: hexAmount,
      upstream: { method, url: upstream },
    };

    const safeToolName = JSON.stringify(toolName);
    const safeSlug = JSON.stringify(slug);
    const safeCurrency = JSON.stringify(currency);

    const code = [
      `// Auto-generated by FiberTap Creator 30s Paywall Builder`,
      `import { FiberBackendAdapter } from './fiber_rpc.mjs';`,
      `import { L402Service } from './l402.mjs';`,
      ``,
      `const fiber = new FiberBackendAdapter({`,
      `  merchantRpcUrl: process.env.FIBER_MERCHANT_RPC || process.env.FIBER_RPC_URL,`,
      `  authToken: process.env.FIBER_AUTH_TOKEN,`,
      `  currency: ${safeCurrency},`,
      `});`,
      `const l402 = new L402Service({ rootSecret: process.env.L402_ROOT_SECRET });`,
      ``,
      `export async function handle_${slug}(req, res) {`,
      `  const auth = req.headers.authorization;`,
      `  if (!auth) {`,
      `    const inv = await fiber.createInvoice({ amountCkb: ${priceCkb}, description: ${safeToolName}, expirySeconds: ${ttl} });`,
      `    const mac = l402.mintMacaroon({ paymentHash: inv.payment_hash, service: ${safeSlug}, priceCkb: ${priceCkb}, ttlSeconds: ${ttl} });`,
      `    res.writeHead(402, { 'WWW-Authenticate': l402.buildChallengeHeader({ macaroon: mac, invoice: inv.invoice_address }) });`,
      `    return res.end(JSON.stringify({ invoice: inv.invoice_address, macaroon: mac, price_ckb: ${priceCkb} }));`,
      `  }`,
      `  const check = l402.verifyAndConsume(auth, { service: ${safeSlug}, priceCkb: ${priceCkb} });`,
      `  if (!check.ok) { res.writeHead(check.code === 'replay_detected' ? 409 : 401); return res.end(JSON.stringify(check)); }`,
      `  // Verified! Forward ${method} request to ${upstream}`,
      `}`,
    ].join('\n');

    document.getElementById('builder-code-output').textContent = code;
    document.getElementById('builder-config-output').textContent = JSON.stringify(configObj, null, 2);
  }

  // Tab 3: SEA Unit Economics
  function updateEconomics() {
    const ticketUsd = Number(document.getElementById('econ-ticket').value) || 0.05;
    const volume = Number(document.getElementById('econ-volume').value) || 20000;

    document.getElementById('econ-ticket-label').textContent = formatUsd(ticketUsd, 3);
    document.getElementById('econ-volume-label').textContent = volume.toLocaleString('en-US');

    document.querySelectorAll('.preset-btn').forEach((btn) => {
      const presetVal = Number(btn.dataset.usd);
      btn.classList.toggle('active-preset', Math.abs(presetVal - ticketUsd) < 0.0001);
    });

    const grossMonthly = ticketUsd * volume;
    const stripeFeePerTx = 0.30 + ticketUsd * 0.029;
    const stripeNetPerTx = ticketUsd - stripeFeePerTx;
    const stripeRetention = Math.max(0, (stripeNetPerTx / ticketUsd) * 100);

    const l1GasPerTx = 0.08;
    const l1NetPerTx = ticketUsd - l1GasPerTx;
    const l1Retention = Math.max(0, (l1NetPerTx / ticketUsd) * 100);

    const fiberRetention = 99.95;
    const fiberNetMonthly = grossMonthly * (fiberRetention / 100);
    const stripeNetMonthly = stripeNetPerTx * volume;

    const chartEl = document.getElementById('econ-chart');
    chartEl.innerHTML = [
      renderBarRow(
        'Nervos Fiber L402 Channel (~0% fee)',
        fiberRetention,
        `净留存 ${fiberRetention.toFixed(2)}% · 单笔实收 ${formatUsd(ticketUsd * 0.9995, 4)}`,
        'fiber',
      ),
      renderBarRow(
        '传统 L1 公链按次链上转账 (估算 $0.08 Gas)',
        l1Retention,
        l1NetPerTx > 0
          ? `净留存 ${l1Retention.toFixed(1)}% · Gas 吞噬 ${formatUsd(l1GasPerTx, 2)}/笔`
          : `净亏 100% · Gas ($0.08) 高于客单价 (${formatUsd(ticketUsd, 3)})`,
        'l1',
      ),
      renderBarRow(
        'Stripe 国际信用卡 ($0.30 + 2.9%)',
        stripeRetention,
        stripeNetPerTx > 0
          ? `净留存 ${stripeRetention.toFixed(1)}% · 手续费 ${formatUsd(stripeFeePerTx, 3)}/笔`
          : `净亏 100% · 固定手续费 $0.30+ 直接倒挂 (${formatUsd(stripeNetPerTx, 3)}/笔)`,
        'stripe',
      ),
    ].join('');

    document.getElementById('econ-summary-grid').innerHTML = [
      `<div class="econ-stat"><span>月度总流水 (GMV)</span><strong class="mono">${formatUsd(grossMonthly, 2)}</strong></div>`,
      `<div class="econ-stat"><span>Fiber 月度创作者净收入</span><strong class="mono" style="color:var(--emerald)">${formatUsd(fiberNetMonthly, 2)}</strong></div>`,
      `<div class="econ-stat"><span>Stripe 同场景月净盈亏</span><strong class="mono" style="color:${stripeNetMonthly >= 0 ? '#f1f5f9' : 'var(--danger)'}">${formatUsd(stripeNetMonthly, 2)}</strong></div>`,
    ].join('');
  }

  function renderBarRow(title, pct, subtitle, cls) {
    const clamped = Math.max(0, Math.min(100, pct));
    return (
      '<div class="bar-row">' +
      '<div class="bar-row-head"><strong>' + escapeHtml(title) + '</strong><span class="mono">' + escapeHtml(subtitle) + '</span></div>' +
      '<div class="bar-track"><div class="bar-fill ' + cls + '" style="width:' + clamped + '%"></div></div>' +
      '</div>'
    );
  }

  // Tab 4 + Global Strip: Live Nervos CKB Pudge Testnet JSON-RPC (CORS-enabled)
  async function ckbRpcCall(method, params = []) {
    const ordered = [state.ckbRpcUrl, ...CKB_PUDGE_RPCS.filter((u) => u !== state.ckbRpcUrl)];
    let lastError = null;
    for (const rpcUrl of ordered) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);
        const t0 = performance.now();
        const res = await fetch(rpcUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: Date.now() % 100000, jsonrpc: '2.0', method, params }),
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (json.error) throw new Error(json.error.message || 'RPC Error');
        return {
          result: json.result,
          rpcUrl,
          latencyMs: Math.round(performance.now() - t0),
        };
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError || new Error('All CKB Pudge RPC endpoints unavailable');
  }

  async function refreshCkbPudgeTelemetry() {
    if (els.btnCkbRefresh) {
      els.btnCkbRefresh.disabled = true;
      els.btnCkbRefresh.textContent = '刷新中...';
    }
    if (!state.ckbTipHeight) {
      els.ckbTipHeight.textContent = '查询中...';
    }
    try {
      const [tipRes, genesisRes, tvlRes, feeRes] = await Promise.all([
        ckbRpcCall('get_tip_header', []),
        state.genesisHashVerified
          ? Promise.resolve({ result: PUDGE_GENESIS_HASH })
          : ckbRpcCall('get_block_hash', ['0x0']),
        ckbRpcCall('get_cells_capacity', [{
          script: { code_hash: FIBER_FUNDING_LOCK_CODE_HASH, hash_type: 'type', args: '0x' },
          script_type: 'lock',
          script_search_mode: 'prefix',
        }]),
        ckbRpcCall('get_fee_rate_statics', ['0x10']),
      ]);

      const tipNum = parseInt(tipRes.result.number, 16);
      const genesisHash = String(genesisRes.result || '').toLowerCase();
      const genesisMatch = genesisHash === PUDGE_GENESIS_HASH;
      if (genesisMatch) state.genesisHashVerified = true;
      const tvlCkb = Number(BigInt(tvlRes.result.capacity || '0x0')) / 1e8;
      const medianFee = parseInt(feeRes.result?.median || '0x0', 16);

      state.ckbTipHeight = tipNum;
      els.ckbTipHeight.textContent = `#${tipNum.toLocaleString('en-US')}`;
      els.ckbGenesisStatus.textContent = genesisMatch
        ? `${genesisHash.slice(0, 10)}...${genesisHash.slice(-4)} ✓`
        : 'Genesis Mismatch';
      els.ckbFiberTvl.textContent = `${Math.round(tvlCkb).toLocaleString('en-US')} CKB`;
      els.ckbFeeRate.textContent = `${medianFee.toLocaleString('en-US')} sh/KB · ${tipRes.latencyMs}ms`;
      if (els.ckbLiveBadge) {
        els.ckbLiveBadge.textContent = `Pudge L1: #${tipNum.toLocaleString('en-US')} ✓`;
      }
    } catch {
      if (!state.ckbTipHeight) {
        els.ckbTipHeight.textContent = 'RPC 暂不可达';
        els.ckbGenesisStatus.textContent = '离线等待重连';
        els.ckbFiberTvl.textContent = '—';
        els.ckbFeeRate.textContent = '点击右侧重试';
        if (els.ckbLiveBadge) {
          els.ckbLiveBadge.textContent = 'Pudge L1: 离线';
        }
      }
    } finally {
      if (els.btnCkbRefresh) {
        els.btnCkbRefresh.disabled = false;
        els.btnCkbRefresh.textContent = '刷新实链';
      }
    }
  }

  function updateExplorerLink(txHash) {
    const clean = String(txHash || '').trim();
    if (/^0x[0-9a-fA-F]{64}$/.test(clean) && els.ckbExplorerLink) {
      els.ckbExplorerLink.href = `${PUDGE_EXPLORER_TX_BASE}${clean}`;
    }
  }

  async function lookupCkbTransaction() {
    const txHash = els.ckbTxInput.value.trim();
    if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
      els.ckbLookupMeta.textContent = '格式错误';
      els.ckbLookupOutput.textContent = JSON.stringify({
        error: 'invalid_tx_hash',
        message: '请输入标准 0x 开头的 64 位十六进制 CKB 交易哈希',
      }, null, 2);
      return;
    }
    updateExplorerLink(txHash);
    els.ckbLookupMeta.textContent = '实时查询中...';
    try {
      const { result, rpcUrl, latencyMs } = await ckbRpcCall('get_transaction', [txHash]);
      if (!result || !result.transaction) {
        els.ckbLookupMeta.textContent = `未找到交易 (${latencyMs}ms)`;
        els.ckbLookupOutput.textContent = JSON.stringify({ tx_hash: txHash, found: false, rpc: rpcUrl }, null, 2);
        return;
      }
      const outputs = result.transaction.outputs || [];
      const totalOutCkb = outputs.reduce((acc, o) => acc + Number(BigInt(o.capacity || '0x0')) / 1e8, 0);
      const blockNum = result.tx_status?.block_number ? parseInt(result.tx_status.block_number, 16) : null;
      const summary = {
        verified_live_rpc: rpcUrl,
        latency_ms: latencyMs,
        tx_hash: txHash,
        status: result.tx_status?.status || 'unknown',
        block_number: blockNum,
        block_hash: result.tx_status?.block_hash || null,
        inputs_count: (result.transaction.inputs || []).length,
        outputs_count: outputs.length,
        total_output_ckb: Number(totalOutCkb.toFixed(4)),
        explorer_url: `${PUDGE_EXPLORER_TX_BASE}${txHash}`,
        output_scripts: outputs.slice(0, 4).map((o, i) => ({
          index: `0x${i.toString(16)}`,
          capacity_ckb: Number((Number(BigInt(o.capacity || '0x0')) / 1e8).toFixed(4)),
          lock_code_hash: o.lock?.code_hash,
          type_code_hash: o.type?.code_hash || null,
        })),
      };
      els.ckbLookupMeta.textContent = `${summary.status} · Block #${blockNum ?? '?'} · ${latencyMs}ms`;
      els.ckbLookupOutput.textContent = JSON.stringify(summary, null, 2);
    } catch (err) {
      els.ckbLookupMeta.textContent = 'RPC 查询失败';
      els.ckbLookupOutput.textContent = JSON.stringify({ error: err.message }, null, 2);
    }
  }

  async function lookupLiveFiberChannels() {
    els.ckbLookupMeta.textContent = '拉取链上 Fiber 通道...';
    try {
      const { result, rpcUrl, latencyMs } = await ckbRpcCall('get_cells', [
        {
          script: { code_hash: FIBER_FUNDING_LOCK_CODE_HASH, hash_type: 'type', args: '0x' },
          script_type: 'lock',
          script_search_mode: 'prefix',
        },
        'desc',
        '0x5',
      ]);
      const cells = (result?.objects || []).map((obj) => ({
        tx_hash: obj.out_point.tx_hash,
        out_index: obj.out_point.index,
        block_number: parseInt(obj.block_number, 16),
        channel_capacity_ckb: Number((Number(BigInt(obj.output.capacity || '0x0')) / 1e8).toFixed(4)),
        explorer_url: `${PUDGE_EXPLORER_TX_BASE}${obj.out_point.tx_hash}`,
      }));
      if (cells[0]) {
        els.ckbTxInput.value = cells[0].tx_hash;
        updateExplorerLink(cells[0].tx_hash);
      }
      els.ckbLookupMeta.textContent = `${cells.length} Live FundingLock Cells · ${latencyMs}ms`;
      els.ckbLookupOutput.textContent = JSON.stringify({
        verified_live_rpc: rpcUrl,
        fiber_funding_lock_code_hash: FIBER_FUNDING_LOCK_CODE_HASH,
        latest_live_channels: cells,
      }, null, 2);
    } catch (err) {
      els.ckbLookupMeta.textContent = 'RPC 查询失败';
      els.ckbLookupOutput.textContent = JSON.stringify({ error: err.message }, null, 2);
    }
  }

  function initTabs() {
    const tabBtns = document.querySelectorAll('.tab-btn');
    tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        tabBtns.forEach((b) => {
          b.classList.remove('active');
          b.setAttribute('aria-selected', 'false');
        });
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
        const target = document.getElementById(`tab-${btn.dataset.tab}`);
        if (target) target.classList.add('active');
      });
    });
  }

  function copyWithFeedback(button, text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    const prev = button.textContent;
    button.textContent = '已复制 ✓';
    setTimeout(() => {
      button.textContent = prev;
    }, 1200);
  }

  function bindEvents() {
    els.btnReconnect.addEventListener('click', probeGateway);
    els.btnResetSample.addEventListener('click', loadToolSample);
    els.btnResetChannel.addEventListener('click', resetSandboxChannel);
    els.btnAutoPay.addEventListener('click', runAutoPayFlow);
    els.btnStep1.addEventListener('click', step1Challenge);
    els.btnStep2.addEventListener('click', step2Pay);
    els.btnStep3.addEventListener('click', step3Verify);
    els.btnReplay.addEventListener('click', testReplayAttack);
    els.btnExportReceipt.addEventListener('click', exportReceiptJson);
    els.btnExportMd.addEventListener('click', exportReceiptMarkdown);

    const builderForm = document.getElementById('builder-form');
    builderForm.addEventListener('input', updateBuilder);
    builderForm.addEventListener('change', updateBuilder);
    document.getElementById('btn-copy-code').addEventListener('click', (e) => {
      copyWithFeedback(e.currentTarget, document.getElementById('builder-code-output').textContent);
    });
    document.getElementById('btn-copy-config').addEventListener('click', (e) => {
      copyWithFeedback(e.currentTarget, document.getElementById('builder-config-output').textContent);
    });

    document.getElementById('econ-ticket').addEventListener('input', updateEconomics);
    document.getElementById('econ-volume').addEventListener('input', updateEconomics);
    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('econ-ticket').value = btn.dataset.usd;
        updateEconomics();
      });
    });

    els.btnCkbRefresh.addEventListener('click', refreshCkbPudgeTelemetry);
    els.ckbRpcSelect.addEventListener('change', () => {
      state.ckbRpcUrl = els.ckbRpcSelect.value;
      refreshCkbPudgeTelemetry();
    });
    els.ckbTxInput.addEventListener('input', () => updateExplorerLink(els.ckbTxInput.value));
    els.btnCkbLookup.addEventListener('click', lookupCkbTransaction);
    els.btnCkbChannels.addEventListener('click', lookupLiveFiberChannels);
    document.querySelectorAll('.ckb-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        els.ckbTxInput.value = btn.dataset.tx;
        updateExplorerLink(btn.dataset.tx);
        lookupCkbTransaction();
      });
    });
  }

  // Initialize
  const queryGateway = new URLSearchParams(window.location.search).get('gateway');
  const isLocalHost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
  if (queryGateway) {
    els.gatewayInput.value = queryGateway;
  }
  initTabs();
  bindEvents();
  renderToolCards();
  loadToolSample();
  updateBuilder();
  updateEconomics();
  if (queryGateway || isLocalHost) {
    probeGateway();
  } else {
    renderTelemetry();
  }
  refreshCkbPudgeTelemetry();
})();
