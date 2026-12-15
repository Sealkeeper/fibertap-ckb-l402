# FiberTap

[![CI](https://github.com/Sealkeeper/fibertap-ckb-l402/actions/workflows/ci.yml/badge.svg)](https://github.com/Sealkeeper/fibertap-ckb-l402/actions/workflows/ci.yml) ![Fiber v0.11.0-rc2](https://img.shields.io/badge/Nervos%20Fiber-v0.11.0--rc2-10b981) ![Protocol L402](https://img.shields.io/badge/Protocol-HTTP%20402%20%2F%20L402-22d3ee) ![Node 22 Zero Deps](https://img.shields.io/badge/Node.js-22%20Zero%20Deps-38bdf8)

Pay-per-request HTTP-402 / L402 micro-payment gateway and creator paywall builder for **Nervos CKB Fiber Network (`v0.11.0-rc2`)**.

| Artifact | Link |
| --- | --- |
| Live Web Studio (GitHub Pages) | https://sealkeeper.github.io/fibertap-ckb-l402/ |
| 66s English Demo Video | [Player (`demo.html`)](https://sealkeeper.github.io/fibertap-ckb-l402/demo.html) · [Direct MP4](https://sealkeeper.github.io/fibertap-ckb-l402/fibertap_demo.mp4) |
| Live CKB Pudge RPC | `https://testnet.ckb.dev/rpc` (failover: `https://testnet.ckbapp.dev/rpc`) · Genesis `0x10639e08...ae3f9606` |
| Verified Pudge Fiber Contracts | [`FundingLock + ckb_auth`](https://pudge.explorer.nervos.org/transaction/0x12c569a258dd9c5bd99f632bb8314b1263b90921ba31496467580d6b79dd14a7) · [`CommitmentLock`](https://pudge.explorer.nervos.org/transaction/0x764260c9cdd1f154b3942143a0aae01e4221287f94fca8c6f8945967c115331d) |

---

## Product & Business Model (30-Second Summary)

- **Problem (Why now)**: Per-call AI prompts, CSV utilities, and micro-APIs priced at `$0.005–$0.05` lose 100% to Stripe's `$0.30 + 2.9%` fixed fee and cost more than L1 gas fees. Meanwhile, developers and SMEs across Southeast Asia often lack international credit cards or skip `$20/mo` SaaS subscriptions for tools they run a few times a month.
- **Target users & buyers**: (1) SEA SMEs and freelancers paying `0.02–0.05 CKB` per run for invoice CSV auditing, cross-border trade-clause review, and webhook tools; (2) indie AI/API makers who want instant pay-per-request billing without merchant underwriting.
- **Onboarding path**: End users test all 4 micro-tools immediately in the browser or via standard `HTTP 402` clients; creators paste an upstream endpoint and CKB price into the **Creator 30s Paywall Builder** to export runnable `paywall.mjs` + `fibertap.paywall.json`, or run the zero-dependency Node.js 22 gateway against their own Fiber `v0.11.0-rc2` node or self-hosted LSP.
- **Revenue & unit economics**: The MIT gateway is free to self-host. Revenue comes from:
  1. **0.5% settlement/routing fee** on optional hosted reverse-proxy paywalls (at `$0.05/call`, creators net `99.5%` vs `0%` on Stripe; 20,000 calls/mo = `$1,000` GMV -> `$5/mo` per active micro-tool);
  2. **Managed Fiber LSP subscriptions (`$19–$99/mo`)** for teams running Fiber `v0.11.0-rc2` hosted tenant channels who want automated liquidity rebalancing, watchtower/external-signer alerts, and CKB/UDT reconciliation dashboards.

---

## Live vs. Local/Mocked Disclosure

Every HTTP response exposes `X-FiberTap-Mode` and `X-FiberTap-Runtime-Mode` (`live-fiber-rpc` vs `local-sandbox`), and `GET /health` reports `is_simulated` explicitly.

| Component | Status | What Actually Runs |
| --- | --- | --- |
| CKB Pudge L1 telemetry & TX verifier (`docs/app.js`) | **Live On-Chain RPC** | Browser queries `https://testnet.ckb.dev/rpc` (failover `testnet.ckbapp.dev/rpc`) for live tip height, genesis hash, `FundingLock` cell TVL, and real TX receipts. |
| L402 Macaroons, preimage check & replay lock (`server/src/l402.mjs`) | **Live Cryptography** | Node 22 `node:crypto` HMAC-SHA256 signing, `crypto.timingSafeEqual` verification, `service`/`price_ckb`/`exp` caveats, `sha256(preimage) === payment_hash`, and HTTP `409 replay_detected` one-time spend table. |
| Fiber JSON-RPC 2.0 client (`server/src/fiber_rpc.mjs`) | **Live RPC Client** | Implements `node_info`, `list_channels`, `new_invoice`, `send_payment`, `get_invoice` for Fiber `v0.11.0-rc2` (and `v0.10.1`), including `pubkey` params, Biscuit `Authorization: Bearer` headers, and Hosted LSP tenant probing. |
| 4 micro-tools + Paywall Builder (`server/src/tools.mjs`, `docs/app.js`) | **Live Local Engines** | Deterministic CSV duplicate/tax auditor (`0.02 CKB`), SEA trade-clause auditor (`0.02 CKB`), prompt/pricing auditor (`0.03 CKB`), and L402 wrapper generator (`0.05 CKB`). |
| Channel settlement when `FIBER_RPC_URL` / `FIBER_MERCHANT_RPC` is unset or unreachable | **Local Sandbox (`local-sandbox`)** | Falls back to `DEMO_SANDBOX_CHANNEL` (`is_simulated: true`): generates real SHA-256 `(payment_hash, preimage)` pairs against an in-memory `1,000 CKB` channel balance. No fake on-chain transactions are created. |
| Static GitHub Pages without local gateway | **Browser Sandbox (`OFFLINE_BROWSER_SANDBOX`)** | Uses browser WebCrypto HMAC-SHA256 + SHA-256 for L402 flow while keeping the CKB Pudge L1 verifier connected to live public RPC. |

---

## Fresh Checkout Quickstart (Node.js >= 22, Zero Dependencies)

Every command below has been run verbatim from a fresh `git clone`.

### 1. Clone and run the 15-test suite

```bash
git clone https://github.com/Sealkeeper/fibertap-ckb-l402.git
cd fibertap-ckb-l402/server
npm test
```

### 2. Start the L402 gateway (Terminal 1)

```bash
npm start
```

Listens on `http://127.0.0.1:8787` (override with `PORT=18787`). Without `FIBER_RPC_URL` / `FIBER_MERCHANT_RPC`, `/health` reports `"runtime_mode": "local-sandbox"` and `"is_simulated": true`.

### 3. Verify `GET /health` and the HTTP `402 -> Pay -> 200 -> 409` cycle (Terminal 2)

```bash
cd fibertap-ckb-l402/server
npm run smoke
```

Expected output:
- `[1/5] GET /health -> 200 | mode=DEMO_SANDBOX_CHANNEL runtime_mode=local-sandbox target=v0.11.0-rc2`
- `[2/5] POST /api/tools/invoice_csv_auditor (no auth) -> 402` with `WWW-Authenticate: L402 macaroon="...", invoice="fibt1..."`
- `[3/5] POST /api/wallet/pay-invoice -> 200` returning 32-byte `payment_preimage`
- `[4/5] POST /api/tools/invoice_csv_auditor (L402 auth) -> 200` returning verified CSV audit output & receipt
- `[5/5] POST /api/tools/invoice_csv_auditor (replay) -> 409 | error=replay_detected`

You can also inspect health directly with `curl http://127.0.0.1:8787/health`, or open `docs/index.html` (or https://sealkeeper.github.io/fibertap-ckb-l402/) to interact with the local gateway from the UI.

---

## Connecting Fiber `v0.11.0-rc2` (Local Node or Self-Hosted LSP)

Nervos does not operate a public shared LSP for [`Fiber v0.11.0-rc2`](https://github.com/nervosnetwork/fiber/releases/tag/v0.11.0-rc2). To switch FiberTap from `local-sandbox` to `live-fiber-rpc`, run your own local `fnn v0.11.0-rc2` node or self-hosted LSP:

### Option A: Official `fnn` binary (`v0.11.0-rc2`)

1. Download the `v0.11.0-rc2` binary for your platform from [nervosnetwork/fiber releases](https://github.com/nervosnetwork/fiber/releases/tag/v0.11.0-rc2).
2. Copy [`config/fiber-v0.11-rc2.example.yml`](config/fiber-v0.11-rc2.example.yml) to `./config.yml` (verified against upstream `config/testnet/config.yml`; uncomment `- lsp` under `services` if self-hosting multi-tenant LSP runtimes).
3. Place your funded Pudge testnet private key in `./ckb/key` and start `fnn`:
   ```bash
   FIBER_SECRET_KEY_PASSWORD='YOUR_PASSWORD' RUST_LOG='info' ./fnn -c config.yml -d .
   ```
4. Start FiberTap pointing at your node or tenant LSP RPC:
   ```bash
   cd server
   FIBER_RPC_URL=http://127.0.0.1:8227 npm start
   ```
   For Biscuit-authenticated `v0.11.0-rc2` Hosted LSP endpoints, also set `FIBER_AUTH_TOKEN` (or `FIBER_MERCHANT_AUTH_TOKEN` / `FIBER_CLIENT_AUTH_TOKEN`). Because `v0.11.0-rc2` marks `node_info` as operator-only and requires client-provided payment locks on hosted `new_invoice`, `FiberBackendAdapter` automatically falls back to `list_channels` for tenant-token health checks (`rpc_scope: "hosted-lsp-tenant"`) and generates a 32-byte `payment_preimage` on invoice creation.

### Option B: Dual-node local Docker Compose (`nervos/fiber:0.11.0-rc2`)

See [`docker/README.md`](docker/README.md) and [`docker/docker-compose.yml`](docker/docker-compose.yml) (uses the published Docker Hub tag `nervos/fiber:0.11.0-rc2` without a leading `v`), then start the gateway with both endpoints:

```bash
cd server
FIBER_MERCHANT_RPC=http://127.0.0.1:8229 FIBER_CLIENT_RPC=http://127.0.0.1:8227 npm start
```

> **v0.11.0-rc2 upgrade warning**: `v0.11.0-rc2` is a testnet/devnet V2-only release candidate (`CHANNEL_V2` required; DB epoch `20261113000001`). Do not use it with mainnet funds or unclosed V1 channels.

---

## Repository Layout

- `server/src/l402.mjs` — HMAC-SHA256 Macaroon issuer/verifier, SHA-256 preimage check, anti-replay spend map
- `server/src/fiber_rpc.mjs` — Fiber `v0.11.0-rc2` / `v0.10.1` JSON-RPC 2.0 client, Hosted LSP tenant adapter, local sandbox fallback
- `server/src/gateway.mjs` — Zero-dependency HTTP server (`GET /health`, `GET /api/tools`, `GET /api/channel/status`, `POST /api/wallet/pay-invoice`, `POST /api/tools/:id`)
- `server/src/tools.mjs` — 4 metered tools + Creator Paywall code generator
- `server/test/*.test.mjs` — 15 Node.js `node:test` unit & HTTP integration tests (run in CI via `.github/workflows/ci.yml`)
- `server/scripts/smoke.mjs` — End-to-end HTTP `402 -> Pay -> 200 -> 409` verification script
- `config/fiber-v0.11-rc2.example.yml` — Upstream-verified Fiber `v0.11.0-rc2` testnet/LSP config template
- `docker/` — Dual-node `nervos/fiber:0.11.0-rc2` Compose setup and `fnn-cli` walkthrough
- `docs/` — Static GitHub Pages Studio, live CKB Pudge RPC verifier, and 66s demo video
- `PITCH_AND_GTM.md` — Extended GTM notes and roadmap

---

## Known Limitations & Next Steps

- **In-memory replay store**: `L402Service.spentHashes` lives in process memory; production deployments should back it with SQLite or Redis so spent payment hashes survive restarts.
- **No blind SSRF proxy**: `api_paywall_proxy` generates runnable middleware and echoes test payloads locally instead of making unvalidated outbound HTTP calls from the demo server.
- **Single-node wallet guard**: When `FIBER_RPC_URL` / `FIBER_MERCHANT_RPC` is set without `FIBER_CLIENT_RPC`, `/api/wallet/pay-invoice` intentionally refuses to fake payment and instructs callers to settle the `fibt1...` invoice from an external Fiber wallet/node.
- **Next milestones**: (1) Integrate `fiber-lsp-sdk` external signing for non-custodial browser/mobile wallets on `v0.11.0+`; (2) support UDT/RUSD stablecoin-denominated invoices alongside CKB; (3) ship an MCP (`Model Context Protocol`) client adapter so AI agents can pay `HTTP 402` tool challenges autonomously.
