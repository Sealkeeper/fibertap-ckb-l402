# FiberTap — Pay-Per-Prompt Micro-Tool & Creator Paywall Studio on Nervos Fiber

**FiberTap** 是专为 **Nervos CKB — Show Me the Use Case: Fiber Network Product Hackathon** 打造的零订阅、亚美分按次付费微工具网关与独立创作者 Paywall 工作室。基于 Nervos Fiber Network (`nervos/fiber:v0.10.1`) 与标准 **HTTP-402 / L402** 协议，让开发者、跨境电商商家与独立 API 作者无需信用卡、无需 `$20/月` SaaS 绑定，即可实现 **`0.02–0.05 CKB` 毫秒级免手续费按次结算**。

## 1. 为什么是 FiberTap？（痛点与商业价值）

- **用户侧痛点（东南亚与全球长尾用户）**：海量独立开发者与中小商家没有国际信用卡，或不愿为偶尔使用的工具支付 `$20/月` 订阅费。
- **创作者侧痛点（Stripe 固定成本倒挂）**：传统支付通道（如 Stripe `$0.30 + 2.9%`）对 `$0.005–$0.05` 的单次微交易直接亏损 `100%`；传统 L1 链上转账 Gas 费亦高于工具调用本身价值。
- **FiberTap 解法**：依托 Nervos Fiber 状态通道，单次 `0.02–0.05 CKB` 调用通道手续费近乎为零、毫秒级确认；服务端通过标准 `HTTP 402 + WWW-Authenticate: L402` 签发 HMAC-SHA256 Macaroon 与 `fibt1...` 发票，客户端支付获得 `preimage` 后带凭证重试即可放行，且内置一次性防重放花费表。

## 2. 系统架构 (L402 + Fiber `v0.10.1`)

```mermaid
sequenceDiagram
    autonumber
    participant User as Web Studio / AI Client
    participant GW as FiberTap L402 Gateway (:8787)
    participant Merch as fnn-merchant (v0.10.1)
    participant Cli as fnn-client (v0.10.1)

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
    GW-->>User: HTTP 200 OK + 结构化审计结果与收据
```

## 3. 真实运行 vs 模拟沙盒诚实披露 (Real vs. Simulated)

| 模块 | 状态 | 说明 |
| --- | --- | --- |
| `server/src/fiber_rpc.mjs` | **真实代码 (`v0.10.1` 对齐)** | 完整实现 `node_info`、`list_channels`、`new_invoice`、`send_payment`、`get_invoice` JSON-RPC 2.0 客户端，统一使用新版 `pubkey`（非旧版 `peer_id`）。 |
| `server/src/l402.mjs` | **真实密码学与防重放** | 使用 Node 22 原生 `crypto` 实现 HMAC-SHA256 恒定时间签名校验、过期与 `service`/`price_ckb` Caveat 校验、`sha256(preimage) === payment_hash` 校验及防重放花费表。 |
| `server/src/tools.mjs` | **真实工具引擎** | 4 个可用微工具：`invoice_csv_auditor` (`0.02 CKB`)、`sea_biz_translator` (`0.02 CKB`)、`creator_prompt_guard` (`0.03 CKB`)、`api_paywall_proxy` (`0.05 CKB`)。 |
| `docker/docker-compose.yml` | **真实节点编排** | 基于官方 `nervos/fiber:v0.10.1` 镜像的双节点 Pudge 测试网编排，附带公共中继节点信息（`bottle` / `bracer`）。 |
| 离线/无 `fnn` 回退沙盒 | **诚实标记沙盒** | 当未连接本地 `fnn` 时后端诚实标记 `DEMO_SANDBOX_CHANNEL`，纯静态前端未连本地后端时诚实标记 `OFFLINE_BROWSER_SANDBOX`，均使用真实 SHA-256 `(payment_hash, preimage)` 演示，不伪造链上数据。 |

## 4. 目录结构

- `server/`：零第三方依赖 Node.js 22 HTTP-402 / L402 网关与测试套件（`npm start` / `npm test`）
- `docker/`：Pudge 测试网双节点（`fnn-client` + `fnn-merchant`）Docker Compose 编排与操作手册
- `docs/`：可一键部署到 GitHub Pages 的深色金融级前端 Studio
- `.github/workflows/pages.yml`：GitHub Pages 自动部署工作流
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

直接用任意静态 HTTP 服务器托管 `docs/`（或推送至 GitHub 启用 Pages），打开浏览器即可与 `http://127.0.0.1:8787` 实时联动，或在无后端时自动进入诚实标记的 `OFFLINE_BROWSER_SANDBOX` 体验全流程。
