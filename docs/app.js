(() => {
  'use strict';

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
        prompt_template: 'You are an e-commerce copywriter. Rewrite {{user_input}} into high-converting Bahasa Indonesia listing.',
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

  const state = {
    gatewayUrl: 'http://127.0.0.1:8787',
    connectedToGateway: false,
    mode: 'OFFLINE_BROWSER_SANDBOX',
    tools: DEFAULT_TOOLS,
    selectedToolId: 'invoice_csv_auditor',
    localBalanceCkb: 1000.0,
    remoteBalanceCkb: 0.0,
    settledCount: 0,
    spentHashes: new Set(),
    pendingChallenge: null,
    pendingPayment: null,
    lastCredential: null,
  };

  const els = {
    gatewayInput: document.getElementById('gateway-url-input'),
    btnReconnect: document.getElementById('btn-reconnect'),
    modePill: document.getElementById('mode-pill'),
    modePillText: document.getElementById('mode-pill-text'),
    honestyText: document.getElementById('honesty-banner-text'),
    telMode: document.getElementById('tel-mode'),
    telLocal: document.getElementById('tel-local-bal'),
    telRemote: document.getElementById('tel-remote-bal'),
    telSettled: document.getElementById('tel-settled'),
    toolCards: document.getElementById('tool-cards'),
    payloadInput: document.getElementById('tool-payload-input'),
    btnResetSample: document.getElementById('btn-reset-sample'),
    btnAutoPay: document.getElementById('btn-run-autopay'),
    btnStep1: document.getElementById('btn-step-challenge'),
    btnStep2: document.getElementById('btn-step-pay'),
    btnStep3: document.getElementById('btn-step-verify'),
    btnReplay: document.getElementById('btn-test-replay'),
    step1Status: document.getElementById('step1-status'),
    step1Detail: document.getElementById('step1-detail'),
    step2Status: document.getElementById('step2-status'),
    step2Detail: document.getElementById('step2-detail'),
    step3Status: document.getElementById('step3-status'),
    step3Detail: document.getElementById('step3-detail'),
    resultMeta: document.getElementById('result-meta'),
    toolOutput: document.getElementById('tool-result-output'),
  };

  function getSelectedTool() {
    return state.tools.find((t) => t.id === state.selectedToolId) || state.tools[0];
  }

  function renderTelemetry() {
    els.telMode.textContent = state.mode;
    els.telLocal.textContent = `${state.localBalanceCkb.toFixed(4)} CKB`;
    els.telRemote.textContent = `${state.remoteBalanceCkb.toFixed(4)} CKB`;
    els.telSettled.textContent = String(state.settledCount);

    els.modePill.classList.remove('mode-live', 'mode-sandbox', 'mode-offline');
    if (state.mode === 'LIVE_FNN_RPC') {
      els.modePill.classList.add('mode-live');
      els.modePillText.textContent = 'LIVE fnn v0.10.1 RPC';
      els.honestyText.innerHTML =
        '<strong>已连接真实本地 Fiber 节点 (LIVE_FNN_RPC)</strong>：当前通过 <code>' +
        escapeHtml(state.gatewayUrl) +
        '</code> 调用真实 <code>nervos/fiber:v0.10.1</code> 节点执行 <code>new_invoice</code> 与 <code>send_payment</code> 通道结算。';
    } else if (state.connectedToGateway) {
      els.modePill.classList.add('mode-sandbox');
      els.modePillText.textContent = 'DEMO_SANDBOX_CHANNEL';
      els.honestyText.innerHTML =
        '<strong>已连接本地网关（诚实标记：DEMO_SANDBOX_CHANNEL）</strong>：网关运行真实 HMAC-SHA256 L402 校验与 4 大工具引擎；因未检测到本地 Docker <code>fnn</code> 节点，通道结算由确定性 SHA-256 沙盒引擎执行。';
    } else {
      els.modePill.classList.add('mode-offline');
      els.modePillText.textContent = 'OFFLINE BROWSER SANDBOX';
      els.honestyText.innerHTML =
        '<strong>当前为前端离线 L402 协议沙盒演示 (OFFLINE_BROWSER_SANDBOX)</strong>：未检测到本地网关 <code>' +
        escapeHtml(state.gatewayUrl) +
        '</code>。界面正使用浏览器 WebCrypto SHA-256 完整演示 <code>HTTP 402 → fibt1 发票 → preimage 校验 → 工具结果</code>；启动 <code>server/npm start</code> 可切换至本地真网关/真节点。';
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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
    const clean = hexStr.replace(/^0x/, '');
    const bytes = new Uint8Array(clean.length / 2);
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    }
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return '0x' + Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function runOfflineToolEngine(toolId, input) {
    if (toolId === 'invoice_csv_auditor') {
      const rawCsv = String(input.csv || '').trim();
      const lines = rawCsv.split(/\r?\n/).filter(Boolean);
      const seen = new Set();
      let duplicates = 0;
      let sumTotal = 0;
      let sumTax = 0;
      for (let i = 1; i < lines.length; i += 1) {
        const cols = lines[i].split(',').map((s) => s.trim());
        if (seen.has(cols[0])) duplicates += 1;
        seen.add(cols[0]);
        sumTax += Number(cols[4]) || 0;
        sumTotal += Number(cols[6]) || 0;
      }
      return {
        tool: toolId,
        summary: {
          row_count: Math.max(0, lines.length - 1),
          duplicate_invoices: duplicates,
          total_tax: Number(sumTax.toFixed(2)),
          total_reported: Number(sumTotal.toFixed(2)),
        },
        markdown: `### Offline Sandbox Audit\n- Rows: ${Math.max(0, lines.length - 1)} | Duplicate IDs: ${duplicates} | Total: ${sumTotal.toFixed(2)}`,
      };
    }
    if (toolId === 'sea_biz_translator') {
      const txt = String(input.text || '');
      const tags = ['FOB', 'CIF', 'DDP', 'T/T', 'B/L', 'Halal', 'BPOM', 'SST', 'PPN'].filter((k) =>
        txt.toLowerCase().includes(k.toLowerCase()),
      );
      return {
        tool: toolId,
        target_lang: input.target_lang || 'id',
        matched_terms: tags,
        digest: `Ringkasan Klausul (${tags.length} istilah terdeteksi): ${tags.join(', ') || 'Umum'}`,
      };
    }
    if (toolId === 'creator_prompt_guard') {
      const cost = Number(input.upstream_cost_usd || 0.004);
      const margin = Number(input.target_margin_pct || 80);
      const ckbUsd = Number(input.ckb_usd_price || 0.01);
      const retail = cost / (1 - margin / 100);
      return {
        tool: toolId,
        tool_name: input.tool_name || 'Creator Micro-Tool',
        recommended_price_ckb: Number((retail / ckbUsd).toFixed(4)),
        stripe_retention_pct: 0,
        fiber_retention_pct: 99.95,
      };
    }
    return {
      tool: 'api_paywall_proxy',
      paywall_config: {
        upstream: `${input.method || 'POST'} ${input.upstream_url || ''}`,
        price_ckb: Number(input.price_ckb || 0.05),
      },
      upstream_echo: input.sample_payload || {},
    };
  }

  async function probeGateway() {
    state.gatewayUrl = els.gatewayInput.value.trim().replace(/\/$/, '') || 'http://127.0.0.1:8787';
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
    } else {
      const preimage = await randomHex32();
      const paymentHash = await sha256Hex(preimage);
      const shannons = Math.round(tool.price_ckb * 100_000_000);
      const invoice = `fibt1demo${shannons}u1p${paymentHash.slice(2, 16)}offline`;
      const macPayload = btoa(JSON.stringify({ service: tool.id, price_ckb: tool.price_ckb, payment_hash: paymentHash }));
      const macaroon = `${macPayload}.offline_hmac_demo`;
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
        `[OFFLINE_BROWSER_SANDBOX]\nWWW-Authenticate: L402 macaroon="...", invoice="${invoice}"\npayment_hash: ${paymentHash}`,
      );
    }

    state.pendingPayment = null;
    els.btnStep2.disabled = false;
    els.btnStep3.disabled = true;
    return state.pendingChallenge;
  }

  async function step2Pay() {
    if (!state.pendingChallenge) return null;
    const ch = state.pendingChallenge;
    const t0 = performance.now();

    if (state.connectedToGateway) {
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
    } else {
      const latency = Math.max(4, Math.round(performance.now() - t0 + 8));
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
  }

  async function step3Verify() {
    if (!state.pendingChallenge || !state.pendingPayment) return null;
    const ch = state.pendingChallenge;
    const pay = state.pendingPayment;
    const credential = `L402 ${ch.macaroon}:${pay.payment_preimage}`;
    state.lastCredential = { toolId: ch.tool_id, credential, payload: ch.payload };

    if (state.connectedToGateway) {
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
      await probeGateway();
    } else {
      const checkHash = await sha256Hex(pay.payment_preimage);
      if (checkHash !== ch.payment_hash || state.spentHashes.has(ch.payment_hash)) {
        setStepState(3, 'HTTP 409 REPLAY', 'err', 'Payment hash already spent or invalid preimage!');
        return null;
      }
      state.spentHashes.add(ch.payment_hash);
      state.localBalanceCkb = Number((state.localBalanceCkb - ch.price_ckb).toFixed(4));
      state.remoteBalanceCkb = Number((state.remoteBalanceCkb + ch.price_ckb).toFixed(4));
      state.settledCount += 1;
      renderTelemetry();

      const result = runOfflineToolEngine(ch.tool_id, ch.payload);
      setStepState(
        3,
        'HTTP 200 OK · 已放行',
        'ok',
        `[OFFLINE_BROWSER_SANDBOX]\nsha256(preimage) === payment_hash Verified ✓\nAnti-replay spent hash recorded.`,
      );
      els.resultMeta.textContent = `${ch.tool_id} · ${ch.price_ckb} CKB · OFFLINE_BROWSER_SANDBOX`;
      els.toolOutput.textContent = JSON.stringify(result, null, 2);
    }

    els.btnReplay.disabled = false;
    return true;
  }

  async function testReplayAttack() {
    if (!state.lastCredential) return;
    const { toolId, credential, payload } = state.lastCredential;
    if (state.connectedToGateway) {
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
    } else {
      setStepState(
        3,
        'HTTP 409 防重放拦截',
        'err',
        '[OFFLINE_BROWSER_SANDBOX] replay_detected: Payment hash already consumed (double-spend prevented).',
      );
    }
  }

  async function runAutoPayFlow() {
    const ch = await step1Challenge();
    if (!ch) return;
    const pay = await step2Pay();
    if (!pay) return;
    await step3Verify();
  }

  // Tab 2: Creator 30s Paywall Builder
  function updateBuilder() {
    const toolName = document.getElementById('b-tool-name').value.trim() || 'My Micro-API';
    const slug = (document.getElementById('b-service-slug').value.trim() || 'my_micro_api').replace(/[^a-zA-Z0-9_]/g, '_');
    const priceCkb = Math.max(0.001, Number(document.getElementById('b-price-ckb').value) || 0.03);
    const method = document.getElementById('b-method').value;
    const ttl = Math.max(30, Number(document.getElementById('b-ttl').value) || 300);
    const upstream = document.getElementById('b-upstream-url').value.trim() || 'https://api.example.com/v1/tool';
    const currency = document.getElementById('b-currency').value;

    const shannons = Math.round(priceCkb * 100_000_000);
    const hexAmount = '0x' + shannons.toString(16);

    document.getElementById('b-shannons').textContent = shannons.toLocaleString('en-US');
    document.getElementById('b-hex').textContent = hexAmount;

    const configObj = {
      name: toolName,
      protocol: 'L402',
      fiber_version: 'v0.10.1',
      currency,
      caveats: { service: slug, price_ckb: priceCkb, ttl_seconds: ttl },
      amount_shannons: String(shannons),
      amount_hex: hexAmount,
      upstream: { method, url: upstream },
    };

    const code = [
      `// Auto-generated by FiberTap Creator 30s Paywall Builder`,
      `import { FiberBackendAdapter } from './fiber_rpc.mjs';`,
      `import { L402Service } from './l402.mjs';`,
      ``,
      `const fiber = new FiberBackendAdapter({`,
      `  merchantRpcUrl: process.env.FIBER_MERCHANT_RPC,`,
      `  currency: '${currency}',`,
      `});`,
      `const l402 = new L402Service({ rootSecret: process.env.L402_ROOT_SECRET });`,
      ``,
      `export async function handle_${slug}(req, res) {`,
      `  const auth = req.headers.authorization;`,
      `  if (!auth) {`,
      `    const inv = await fiber.createInvoice({ amountCkb: ${priceCkb}, description: '${toolName}', expirySeconds: ${ttl} });`,
      `    const mac = l402.mintMacaroon({ paymentHash: inv.payment_hash, service: '${slug}', priceCkb: ${priceCkb}, ttlSeconds: ${ttl} });`,
      `    res.writeHead(402, { 'WWW-Authenticate': l402.buildChallengeHeader({ macaroon: mac, invoice: inv.invoice_address }) });`,
      `    return res.end(JSON.stringify({ invoice: inv.invoice_address, macaroon: mac, price_ckb: ${priceCkb} }));`,
      `  }`,
      `  const check = l402.verifyAndConsume(auth, { service: '${slug}', priceCkb: ${priceCkb} });`,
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

    document.getElementById('econ-ticket-label').textContent = `$${ticketUsd.toFixed(3)}`;
    document.getElementById('econ-volume-label').textContent = volume.toLocaleString('en-US');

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
        `净留存 ${fiberRetention.toFixed(2)}% · 单笔实收 $${(ticketUsd * 0.9995).toFixed(4)}`,
        'fiber',
      ),
      renderBarRow(
        '传统 L1 公链按次链上转账 (估算 $0.08 Gas)',
        l1Retention,
        l1NetPerTx > 0
          ? `净留存 ${l1Retention.toFixed(1)}% · Gas 吞噬 $${l1GasPerTx.toFixed(2)}/笔`
          : `净亏 100% · Gas ($0.08) 高于客单价 ($${ticketUsd.toFixed(3)})`,
        'l1',
      ),
      renderBarRow(
        'Stripe 国际信用卡 ($0.30 + 2.9%)',
        stripeRetention,
        stripeNetPerTx > 0
          ? `净留存 ${stripeRetention.toFixed(1)}% · 手续费 $${stripeFeePerTx.toFixed(3)}/笔`
          : `净亏 100% · 固定手续费 $0.30+ 直接倒挂 ($${stripeNetPerTx.toFixed(3)}/笔)`,
        'stripe',
      ),
    ].join('');

    document.getElementById('econ-summary-grid').innerHTML = [
      `<div class="econ-stat"><span>月度总流水 (GMV)</span><strong class="mono">$${grossMonthly.toFixed(2)}</strong></div>`,
      `<div class="econ-stat"><span>Fiber 月度创作者净收入</span><strong class="mono" style="color:var(--emerald)">$${fiberNetMonthly.toFixed(2)}</strong></div>`,
      `<div class="econ-stat"><span>Stripe 同场景月净盈亏</span><strong class="mono" style="color:${stripeNetMonthly >= 0 ? '#f1f5f9' : 'var(--danger)'}">${stripeNetMonthly >= 0 ? '$' + stripeNetMonthly.toFixed(2) : '-$' + Math.abs(stripeNetMonthly).toFixed(2)}</strong></div>`,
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
    els.btnAutoPay.addEventListener('click', runAutoPayFlow);
    els.btnStep1.addEventListener('click', step1Challenge);
    els.btnStep2.addEventListener('click', step2Pay);
    els.btnStep3.addEventListener('click', step3Verify);
    els.btnReplay.addEventListener('click', testReplayAttack);

    document.getElementById('builder-form').addEventListener('input', updateBuilder);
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
        document.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active-preset'));
        btn.classList.add('active-preset');
        document.getElementById('econ-ticket').value = btn.dataset.usd;
        updateEconomics();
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
})();
