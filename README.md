# FiberTap — Pay-Per-Prompt Micro-Tool & Creator Paywall Studio on Nervos Fiber

[![CI](https://github.com/Sealkeeper/fibertap-ckb-l402/actions/workflows/ci.yml/badge.svg)](https://github.com/Sealkeeper/fibertap-ckb-l402/actions/workflows/ci.yml) ![Fiber v0.10.1](https://img.shields.io/badge/Nervos%20Fiber-v0.10.1%20Pudge-10b981) ![Protocol L402](https://img.shields.io/badge/Protocol-HTTP%20402%20%2F%20L402-22d3ee) ![Node 22 Zero Deps](https://img.shields.io/badge/Node.js-22%20Zero%20Deps-38bdf8)

| 资源 / 链上证明 | 直达链接与说明 |
| --- | --- |
| **Live Web Studio (GitHub Pages)** | https://sealkeeper.github.io/fibertap-ckb-l402/ *(含实时 CKB Pudge RPC 查验、4 工具微支付与 30s Paywall 生成器)* |
| **66s English-Voiced HD Demo** | [Video Player (`demo.html`)](https://sealkeeper.github.io/fibertap-ckb-l402/demo.html) · [Direct MP4 (`2.29 MB`)](https://sealkeeper.github.io/fibertap-ckb-l402/fibertap_demo.mp4) |
| **Live CKB Pudge Testnet RPC** | `https://testnet.ckb.dev/rpc` (主) / `https://testnet.ckbapp.dev/rpc` (备) · Genesis `0x10639e08...ae3f9606` |
| **Fiber `v0.10.1` Pudge 实链合约** | [`FundingLock + ckb_auth` (Block #19,249,889)](https://pudge.explorer.nervos.org/transaction/0x12c569a258dd9c5bd99f632bb8314b1263b90921ba31496467580d6b79dd14a7) · [`CommitmentLock` (Block #22,810,047)](https://pudge.explorer.nervos.org/transaction/0x764260c9cdd1f154b3942143a0aae01e4221287f94fca8c6f8945967c115331d) |
| **实链 Fiber 通道样本 & 源码仓** | [`600 CKB FundingLock Cell` (Block #23,374,932)](https://pudge.explorer.nervos.org/transaction/0x0367c8744f6852cba381ffd89e19d648b55dead86e3ed9e19114c5420ca552ff) · [GitHub Repo](https://github.com/Sealkeeper/fibertap-ckb-l402) |

**核心创新（Nervos CKB + Fiber Network `v0.10.1` + HTTP-402/L402）**：
- **亚美分零订阅微支付网关**：将 `0.02–0.05 CKB` 按次调用通过标准 `WWW-Authenticate: L402 macaroon="...", invoice="fibt1..."` 与 Fiber HTLC 支付通道毫秒级结算，创作者留存 **`99.95%`**（Stripe `$0.30 + 2.9%` 同金额直接 `100%` 亏损）。
- **真密码学 + 真链上双层透明**：服务端（Node 22 零依赖）与前端均实现 HMAC-SHA256 Macaroon 验签、`sha256(preimage) === payment_hash` 与 `HTTP 409 replay_detected` 一次性防双花；浏览器实时直连 CKB Pudge RPC 核验 L1 区块高度与 Fiber `FundingLock` 链上 TVL，并可无缝切换至本地双节点 `nervos/fiber:v0.10.1` (`LIVE_FNN_RPC`)。
- **30 秒创作者变现闭环**：内置 4 个东南亚跨境/创作者实用微工具与 **Creator 30s Paywall Builder**，输入上游 API 与 CKB 定价即时生成可直接部署的 `paywall.mjs` + `fibertap.paywall.json`。

---

## 1. 为什么是 FiberTap？（痛点与商业价值）

- **用户侧痛点（东南亚与全球长尾用户）**：海量独立开发者与中小商家没有国际信用卡，或不愿为偶尔使用的工具支付 `$20/月` 订阅费。
- **创作者侧痛点（Stripe 固定成本倒挂）**：传统支付通道（如 Stripe `$0.30 + 2.9%`）对 `$0.005–$0.05` 的单次微交易直接亏损 `100%`；传统 L1 链上转账 Gas 费亦高于工具调用本身价值。
- **FiberTap 解法**：依托 Nervos Fiber 状态通道，单次 `0.02–0.05 CKB` 调用通道手续费近乎为零、毫秒级确认；服务端通过标准 `HTTP 402 + WWW-Authenticate: L402` 签发 HMAC-SHA256 Macaroon 与 `fibt1...` 发票，客户端支付获得 `preimage` 后带凭证重试即可放行，且内置一次性防重放花费表。

## 2. 系统架构 (L402 + Fiber `v0.10.1`)

```mermaid
sequenceDiagram
    autonumber
    participant User as Web Studio / AI Client
    participant CKB as CKB Pudge L1 RPC (testnet.ckb.dev/rpc)
    participant GW as FiberTap L402 Gateway (:8787)
    participant Merch as fnn-merchant (v0.10.1)
    participant Cli as fnn-client (v0.10.1)

    User->>CKB: JSON-RPC get_tip_header / get_cells_capacity (FundingLock TVL)
    CKB-->>User: Live Tip Height + Verified Genesis + On-Chain Fiber Cells
    User->>GW: POST /api/tools/invoice_csv_auditor (无凭证)
    GW->>Merch: JSON-RPC new_invoice (0.02 CKB / Fibt)
    Merch-->>GW: invoice_address (fibt1...) + payment_hash
    GW-->>User: HTTP 402 + WWW-Authenticate: L402 macaroon="...", invoice="fibt1..."
    User->>Cli: send_payment({ invoice })
    Cli->>Merch: Fiber Payment Channel HTLC 毫秒级结算
    Merch-->>Cli: 揭示 32-byte payment_preimage
    Cli-->>User: 返回 payment_preimage
    User->>GW: POST /api/tools/invoice_csv_auditor (Authorization: L402 macaroon:preimage)
    GW->>GW: 校验 HMAC Macaroon + Caveats + sha256(preimage)==payment_hash + 防重放表
    GW-->>User: HTTP 200 OK + 结构化审计结果与可导出收据
```

## 3. 真实运行 vs 模拟沙盒诚实披露 (Real vs. Simulated)

| 模块 | 状态 | 说明 |
| --- | --- | --- |
| `docs/app.js` CKB Pudge 遥测与查验器 | **实链 Live RPC (`ckb_testnet`)** | 浏览器直连 `https://testnet.ckb.dev/rpc`（容灾 `testnet.ckbapp.dev/rpc`），实时查询 Pudge 区块高度、Genesis Hash、`FundingLock` 链上 TVL 与任意交易/通道 Cell 回执。 |
| `server/src/fiber_rpc.mjs` | **真实代码 (`v0.10.1` 对齐)** | 完整实现 `node_info`、`list_channels`、`new_invoice`、`send_payment`、`get_invoice` JSON-RPC 2.0 客户端，统一使用新版 `pubkey`（非旧版 `peer_id`）。 |
| `server/src/l402.mjs` | **真实密码学与防重放** | 使用 Node 22 原生 `crypto` 实现 HMAC-SHA256 恒定时间签名校验、过期与 `service`/`price_ckb` Caveat 校验、`sha256(preimage) === payment_hash` 校验及防重放花费表。 |
| `server/src/tools.mjs` | **真实工具引擎** | 4 个可用微工具：`invoice_csv_auditor` (`0.02 CKB`)、`sea_biz_translator` (`0.02 CKB`)、`creator_prompt_guard` (`0.03 CKB`)、`api_paywall_proxy` (`0.05 CKB`)，前端离线模式与后端 1:1 逻辑对齐。 |
| `docker/docker-compose.yml` | **真实节点编排** | 基于官方 `nervos/fiber:v0.10.1` 镜像的双节点 Pudge 测试网编排，附带公共中继节点信息（`bottle` / `bracer`）。 |
| 离线/无 `fnn` 回退沙盒 | **诚实标记沙盒** | 当未连接本地 `fnn` 时后端诚实标记 `DEMO_SANDBOX_CHANNEL`，纯静态前端未连本地后端时诚实标记 `OFFLINE_BROWSER_SANDBOX`，均使用真实 WebCrypto/Node HMAC-SHA256 与 SHA-256 `(payment_hash, preimage)` 演示，不伪造链下通道交易。 |

## 4. 目录结构

- `server/`：零第三方依赖 Node.js 22 HTTP-402 / L402 网关与 13 项自动化单测/集成测试套件（`npm start` / `npm test`）
- `docker/`：Pudge 测试网双节点（`fnn-client` + `fnn-merchant`）Docker Compose 编排与操作手册
- `docs/`：GitHub Pages (`/docs`) 自动部署的响应式深色金融级前端 Studio、66 秒英文配音演示视频（`fibertap_demo.mp4` + `demo.html`）
- `.github/workflows/ci.yml`：GitHub Actions Node.js 22 自动化 CI 测试工作流
- `PITCH_AND_GTM.md`：面向 CKBoost 评审与 MDI / BRI Venture 的商业计划与 GTM 策略

## 5. 快速启动与测试

### 5.1 启动后端 L402 网关（零依赖，Node >= 22）

```bash
cd server
npm test
npm start
```
默认监听 `http://127.0.0.1:8787`。若已通过 `docker/` 启动真实 `fnn` 双节点，可传入环境变量切至 `LIVE_FNN_RPC`：

```bash
FIBER_MERCHANT_RPC=http://127.0.0.1:8229 FIBER_CLIENT_RPC=http://127.0.0.1:8227 npm start
```

### 5.2 预览静态前端

直接访问公网部署 [https://sealkeeper.github.io/fibertap-ckb-l402/](https://sealkeeper.github.io/fibertap-ckb-l402/)，或本地用任意静态 HTTP 服务器托管 `docs/`。在 `localhost` 打开时将自动探测 `http://127.0.0.1:8787` 网关实时联动，同时内置实时 Nervos CKB Pudge Testnet JSON-RPC 查验面板。
