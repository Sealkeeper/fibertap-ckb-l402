# FiberTap — CKBoost 提交材料与商业 GTM 方案

> 本文档按 **Nervos CKB — Show Me the Use Case: Fiber Network Product Hackathon** 官方 CKBoost 必交栏目与评审维度（MDI Venture & BRI Venture 商业导向）编写。

---

## 1. Project Summary & Team

- **Project Name**: `FiberTap — Pay-Per-Prompt Micro-Tool & Creator Paywall Studio on Nervos Fiber`
- **One-Liner**: 基于 Nervos Fiber Network (`v0.11.0-rc2`) 与 HTTP-402/L402 的零订阅按次付费微工具工作室与独立创作者 30 秒 Paywall 生成器，实现 `0.02–0.05 CKB` 亚美分即时结算。
- **Category**: Metered Services & Pay-as-you-go Consumer/Creator Application
- **Team**: FiberTap Builders（独立全栈团队，聚焦 SEA 开发者工具与闪电微支付基础设施）

---

## 2. Target Audience, Market Research, PMF & GTM (针对 MDI Venture & BRI Venture)

### 2.1 目标人群与痛点（东南亚与全球长尾市场）
1. **印尼/马来/越南等东南亚中小跨境商户与自由职业者**：
   - 信用卡渗透率低、跨境 SaaS 月费（`$20–$49/月`）负担重；
   - 高频存在碎片化工具需求（如月底核对订单/发票 CSV 重复项与税额、检查英文贸易条款中的 `FOB/CIF/BPOM/Halal` 风险），每月仅用几次却被迫包月。
2. **独立 AI Prompt / Micro-API 创作者**：
   - 无法使用 Stripe 对 `$0.005–$0.05` 的单次 API 调用收款（Stripe `$0.30 + 2.9%` 固定成本令 `$0.05` 交易直接净亏 `100%`）；
   - 传统 L1 公链按次链上转账 Gas 费往往高于工具服务本身价格，无法形成微支付闭环。

### 2.2 Product-Market Fit (PMF)
- **消费者端**：用 Fiber 通道一次性充入少额 CKB，即可按次（`0.02–0.05 CKB`）无限组合调用全网微工具，真正“用多少付多少”。
- **创作者端**：借助 FiberTap **Creator 30s Paywall Builder**，无需申请国际商户账号，30 秒生成标准 L402 中间件并接入本地或云端 `fnn` 节点，单笔微交易留存率从 Stripe 的 `0%` 提升至 **`99.9%+`**。

### 2.3 User Acquisition & GTM Strategy
- **Phase 1（黑客松及首月）**：联合 Nervos / SEA 开发者社区发布开源 `L402 Paywall Wrapper` 模板与 4 个开箱即用跨境微工具，吸引首批 50 位独立 AI 工具作者将按月订阅转为按次 Pay-Per-Prompt。
- **Phase 2（Q1 2027 — 生态通道网络）**：对接自托管与合作方 Fiber `v0.11.0-rc2+` Hosted LSP 与 `fiber-lsp-sdk` 外部签名钱包，提供托管型 `fibertap.sh` URL 反向代理，创作者填一个上游 API 地址即可直接生成带计费的公网链接。
- **Phase 3（Q2 2027 — 商业化飞轮）**：对基础开源网关永久免费；商业收入来自两层：（1）托管反向代理 `0.5%` 结算路由服务费（创作者仍留存 `99.5%`，远高于 Stripe `$0.30 + 2.9%`）；（2）`$19–$99/月` 托管 Fiber LSP 订阅（多租户通道运营、自动再平衡、Watchtower 告警与 CKB/UDT 对账面板）。

---

## 3. Technical Breakdown（技术架构拆解）

1. **真实 Fiber JSON-RPC 2.0 适配层 (`server/src/fiber_rpc.mjs`)**：
   - 严格对齐 `nervos/fiber:0.11.0-rc2`（兼容 `v0.10.1`）：所有节点与通道接口统一使用 `pubkey`（已淘汰旧版 `peer_id`），金额以 16 进制 Shannons（`1 CKB = 100,000,000 shannons`）传递，支持 Biscuit Bearer 认证、Hosted LSP 租户作用域探测（`list_channels`）与 `Fibt` Pudge 测试网发票。
   - 双模式诚实探测：优先探活本地 `fnn` / 自托管 LSP RPC（`FIBER_RPC_URL` 或 `FIBER_MERCHANT_RPC` / `FIBER_CLIENT_RPC`）；不可达时自动降级至 `DEMO_SANDBOX_CHANNEL`（`runtime_mode: "local-sandbox"`）并显式标明 `is_simulated: true`。
2. **标准 HTTP-402 / L402 协议引擎 (`server/src/l402.mjs`)**：
   - 签发包含 `service`、`price_ckb`、`exp` 的 HMAC-SHA256 Macaroon；
   - 返回标准 `WWW-Authenticate: L402 macaroon="...", invoice="fibt1..."`；
   - 使用 `crypto.timingSafeEqual` 防时序攻击，验证 `sha256(preimage) === payment_hash`，并维护一次性花费表彻底阻断凭证重放双花。
3. **4 大实用微工具 (`server/src/tools.mjs`)**：
   - `invoice_csv_auditor` (`0.02 CKB`)：CSV 发票解析、重复单号告警、税额差错与毛利率汇总。
   - `sea_biz_translator` (`0.02 CKB`)：东南亚外贸条款（`FOB/CIF/DDP/T/T/Halal/BPOM/PPN/SST`）结构化提取与风控审计。
   - `creator_prompt_guard` (`0.03 CKB`)：Prompt 密钥泄漏/注入风险审计与 Stripe vs Fiber 定价利润测算。
   - `api_paywall_proxy` (`0.05 CKB`)：任意 Webhook/JSON API 一键包装为 L402 付费网关的实时配置与代码生成。
4. **公网静态 Studio (`docs/`)**：
   - 零外部构建依赖、响应式深色金融界面（390px 移动端零溢出），支持直连本地 `http://127.0.0.1:8787` 网关或离线 WebCrypto L402 协议沙盒演示。

---

## 4. Hosted Product Interface & Video Demonstration Script (3 分钟录屏脚本建议)

1. **00:00–00:40（痛点与界面概览）**：展示公网部署的 FiberTap Studio 与 Tab 3 的 `$0.05` Stripe（亏 100%）vs Nervos Fiber（留存 99.9%+）对比图表。
2. **00:40–01:45（本地 Pudge 双节点 `fnn v0.11.0-rc2` 实测联动）**：终端执行 `docker compose up -d` 展示 `fnn-client` 与 `fnn-merchant` 的真实 `1,000 CKB` V2 通道，随后启动 `server/` 连接节点，页面状态灯变为绿色 `LIVE fnn v0.11.0-rc2 RPC`。
3. **01:45–02:35（L402 全链路调用与防重放）**：在 Tab 1 选中 `invoice_csv_auditor` 点击分步调试 → 展示 `HTTP 402` + `fibt1` 发票 → 支付并揭示 `preimage` → 放行 CSV 审计结果与通道余额实时变化 → 点击「测试防重放双花拦截」展示 `HTTP 409 replay_detected`。
4. **02:35–03:00（创作者 30 秒变现）**：切至 Tab 2 输入独立 API 名称与 `0.03 CKB` 定价，一键复制生成好的 `paywall.mjs` 中间件代码并收尾。

---

## 5. Future Roadmap

- **M1**：支持 `nervos/fiber:v0.11.0+` Hosted LSP 零本地节点浏览器钱包直连支付（JoyID / WebAuthn 通道签名）。
- **M2**：支持 Fiber 多资产通道（CKB + RGB++ / USDI 稳定币计价），消除创作者汇率波动顾虑。
- **M3**：发布 `npx create-fibertap-paywall` CLI，与 MCP (`Model Context Protocol`) Server 一键集成，让 AI Agent 自主发现并付费调用创作者工具。
