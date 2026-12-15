import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { FiberBackendAdapter, ckbToShannons } from './fiber_rpc.mjs';
import { L402Service } from './l402.mjs';
import { MICRO_TOOLS, listToolCatalog } from './tools.mjs';

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Expose-Headers', 'WWW-Authenticate, X-FiberTap-Mode, X-FiberTap-Runtime-Mode');
}

function sendJson(res, statusCode, data, extraHeaders = {}) {
  setCorsHeaders(res);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.setHeader(k, v);
  }
  res.writeHead(statusCode);
  res.end(JSON.stringify(data, null, 2));
}

function readJsonBody(req, maxBytes = 1024 * 256) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

export function createFiberTapGateway(options = {}) {
  const fiber = options.fiberAdapter || new FiberBackendAdapter({
    merchantRpcUrl: options.merchantRpcUrl ?? options.rpcUrl ?? process.env.FIBER_MERCHANT_RPC ?? process.env.FIBER_RPC_URL ?? '',
    clientRpcUrl: options.clientRpcUrl ?? process.env.FIBER_CLIENT_RPC ?? '',
    merchantAuthToken: options.merchantAuthToken ?? options.authToken ?? process.env.FIBER_MERCHANT_AUTH_TOKEN ?? process.env.FIBER_AUTH_TOKEN ?? '',
    clientAuthToken: options.clientAuthToken ?? options.authToken ?? process.env.FIBER_CLIENT_AUTH_TOKEN ?? process.env.FIBER_AUTH_TOKEN ?? '',
    currency: options.currency ?? process.env.FIBER_CURRENCY ?? 'Fibt',
    initialChannelCkb: options.initialChannelCkb ?? process.env.FIBER_CHANNEL_INITIAL_CKB ?? 1000,
    fetchImpl: options.fetchImpl,
  });

  const l402 = options.l402Service || new L402Service({
    rootSecret: options.rootSecret ?? process.env.L402_ROOT_SECRET,
  });

  const handler = async (req, res) => {
    try {
      if (req.method === 'OPTIONS') {
        setCorsHeaders(res);
        res.writeHead(204);
        res.end();
        return;
      }

      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = url.pathname;

      if (req.method === 'GET' && pathname === '/health') {
        const status = await fiber.getStatus();
        return sendJson(res, 200, {
          ok: true,
          service: 'fibertap-l402-gateway',
          fiber_target_version: status.fiber_target_version,
          mode: status.mode,
          runtime_mode: status.runtime_mode,
          rpc_scope: status.rpc_scope,
          is_simulated: status.is_simulated,
          reason: status.reason || null,
          configured_endpoints: status.configured_endpoints,
          tools_count: Object.keys(MICRO_TOOLS).length,
          spent_invoices_count: l402.getSpentCount(),
        }, {
          'X-FiberTap-Mode': status.mode,
          'X-FiberTap-Runtime-Mode': status.runtime_mode,
        });
      }

      if (req.method === 'GET' && pathname === '/api/tools') {
        const probe = await fiber.detectMode();
        return sendJson(res, 200, {
          ok: true,
          mode: probe.mode,
          runtime_mode: probe.runtime_mode,
          rpc_scope: probe.rpc_scope,
          is_simulated: probe.is_simulated,
          tools: listToolCatalog(),
        }, {
          'X-FiberTap-Mode': probe.mode,
          'X-FiberTap-Runtime-Mode': probe.runtime_mode,
        });
      }

      if (req.method === 'GET' && pathname === '/api/channel/status') {
        const status = await fiber.getStatus();
        return sendJson(res, 200, {
          ok: true,
          ...status,
          spent_invoices_count: l402.getSpentCount(),
        }, {
          'X-FiberTap-Mode': status.mode,
          'X-FiberTap-Runtime-Mode': status.runtime_mode,
        });
      }

      if (req.method === 'POST' && pathname === '/api/wallet/pay-invoice') {
        const body = await readJsonBody(req);
        if (!body.invoice) {
          return sendJson(res, 400, { ok: false, error: 'missing_invoice', message: 'invoice is required' });
        }
        const payment = await fiber.payInvoice({ invoice: body.invoice });
        return sendJson(res, 200, {
          ok: true,
          payment,
        }, { 'X-FiberTap-Mode': payment.mode });
      }

      const toolMatch = pathname.match(/^\/api\/tools\/([a-z0-9_]+)$/);
      if (req.method === 'POST' && toolMatch) {
        const toolId = toolMatch[1];
        const tool = MICRO_TOOLS[toolId];
        if (!tool) {
          return sendJson(res, 404, { ok: false, error: 'tool_not_found', message: `Unknown tool: ${toolId}` });
        }

        const authHeader = req.headers.authorization;
        if (!authHeader) {
          const invoiceRes = await fiber.createInvoice({
            amountCkb: tool.price_ckb,
            description: `FiberTap:${tool.id}`,
            expirySeconds: 300,
          });
          const macaroon = l402.mintMacaroon({
            paymentHash: invoiceRes.payment_hash,
            service: tool.id,
            priceCkb: tool.price_ckb,
            ttlSeconds: 300,
          });
          const wwwAuth = l402.buildChallengeHeader({
            macaroon,
            invoice: invoiceRes.invoice_address,
          });

          return sendJson(
            res,
            402,
            {
              ok: false,
              error: 'payment_required',
              protocol: 'L402',
              network: 'nervos-fiber-pudge',
              mode: invoiceRes.mode,
              is_simulated: invoiceRes.is_simulated,
              tool_id: tool.id,
              price_ckb: tool.price_ckb,
              price_shannons: ckbToShannons(tool.price_ckb).toString(),
              macaroon,
              invoice: invoiceRes.invoice_address,
              payment_hash: invoiceRes.payment_hash,
              expires_at: invoiceRes.expires_at,
            },
            {
              'WWW-Authenticate': wwwAuth,
              'X-FiberTap-Mode': invoiceRes.mode,
            },
          );
        }

        const verification = l402.verifyAndConsume(authHeader, {
          service: tool.id,
          priceCkb: tool.price_ckb,
        });

        if (!verification.ok) {
          const status = verification.code === 'replay_detected' ? 409 : 401;
          return sendJson(res, status, {
            ok: false,
            error: verification.code,
            message: verification.message,
            first_spent_at: verification.first_spent_at || null,
          });
        }

        const body = await readJsonBody(req);
        const toolResult = await tool.run(body);
        const probe = await fiber.detectMode();

        return sendJson(res, 200, {
          ok: true,
          receipt: {
            protocol: 'L402',
            tool_id: tool.id,
            price_ckb: tool.price_ckb,
            payment_hash: verification.payment_hash,
            settled_at: verification.spent_record.spent_at,
            mode: probe.mode,
            is_simulated: probe.is_simulated,
          },
          result: toolResult,
        }, { 'X-FiberTap-Mode': probe.mode });
      }

      return sendJson(res, 404, { ok: false, error: 'not_found', path: pathname });
    } catch (err) {
      return sendJson(res, 400, {
        ok: false,
        error: 'bad_request',
        message: err.message,
      });
    }
  };

  const server = http.createServer(handler);
  return { server, fiber, l402 };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const port = Number(process.env.PORT ?? 8787);
  const host = process.env.HOST ?? '127.0.0.1';
  const { server, fiber } = createFiberTapGateway();

  server.on('error', (err) => {
    if (err.code === 'EACCES' || err.code === 'EADDRINUSE') {
      console.error(`[FiberTap] Failed to bind http://${host}:${port} (${err.code}). Try setting PORT=18787.`);
      process.exit(1);
    }
    throw err;
  });

  server.listen(port, host, async () => {
    const status = await fiber.getStatus();
    console.log(`[FiberTap] L402 Gateway listening on http://${host}:${port}`);
    console.log(`[FiberTap] Mode: ${status.mode} (${status.runtime_mode}, scope=${status.rpc_scope}, target Fiber ${status.fiber_target_version})`);
    if (status.reason) {
      console.log(`[FiberTap] Notice: ${status.reason}`);
    }
  });
}
