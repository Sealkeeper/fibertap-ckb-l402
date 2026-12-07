# FiberTap 双节点 Pudge 测试网启动指南 (`nervos/fiber:v0.10.1`)

本目录提供开箱即用的双节点（`fnn-client` + `fnn-merchant`）Docker Compose 编排，用于演示真实 Nervos Fiber Pudge 测试网支付通道、发票开具（`new_invoice`）与毫秒级微支付结算（`send_payment`）。

## 1. 准备测试网私钥与 Faucet 领水

1. 分别为客户端和商户节点准备目录与单行 32-byte hex 测试私钥（**切勿使用主网真实私钥，且不要提交到 Git**）：
   ```bash
   mkdir -p ./fiber-client/ckb ./fiber-merchant/ckb
   # 使用 ckb-cli 导出测试网账户私钥首行到 ./fiber-client/ckb/key 与 ./fiber-merchant/ckb/key
   ```
2. 前往 [Nervos Pudge Faucet](https://faucet.nervos.org/) 领取免费测试 CKB（建立双向演示通道建议至少领取 `1,000+ CKB`；向公共中继节点开通道最低要求 `500 CKB`）。

## 2. 启动双节点并开放容器内 RPC 监听

1. 复制环境变量并启动容器：
   ```bash
   cp .env.example .env
   docker compose up -d
   ```
2. 首次启动会自动生成 `/fiber/config.yml`。若需让宿主机上的 `FiberTap` 网关（`http://localhost:8787`）直连节点 RPC，请将 `./fiber-client/config.yml` 和 `./fiber-merchant/config.yml` 中的 `rpc.listening_addr` 修改为 `"0.0.0.0:8227"` 后重启：
   ```bash
   docker compose restart
   ```

## 3. 查看节点状态与建立通道（统一使用 `pubkey`）

> 注意：`fnn v0.8.0+` 与 `v0.10.1` 已将所有 RPC / CLI 对端参数从旧版 `peer_id` 统一为 `pubkey`。

1. 查询双节点信息与 `pubkey`：
   ```bash
   docker exec -it fibertap-fnn-client fnn-cli info
   docker exec -it fibertap-fnn-merchant fnn-cli info
   ```
2. 让 `fnn-client` 连接 `fnn-merchant` 并开启 `1,000 CKB`（`100000000000` shannons = `0x174876e800`）Pudge 通道：
   ```bash
   # 在 Docker 内网中连接商户节点
   docker exec -it fibertap-fnn-client fnn-cli connect_peer /dns4/fnn-merchant/tcp/8228/p2p/<MERCHANT_PEER_ID>

   # 使用 pubkey 开启通道（1,000 CKB）
   docker exec -it fibertap-fnn-client fnn-cli open_channel \
     --pubkey <MERCHANT_PUBKEY> \
     --funding_amount 100000000000
   ```

## 4. 可选：连接 Pudge 测试网官方公共中继节点

无需公网 IP，即可直连官方公共测试网节点进行多跳路由测试：

- **`fiber-testnet-public-bottle`**
  - `pubkey`: `02b6d4e3ab86a2ca2fad6fae0ecb2e1e559e0b911939872a90abdda6d20302be71`
  - TCP Multiaddr: `/dns4/bottle.fiber.channel/tcp/8119/p2p/QmXen3eUHhywmutEzydCsW4hXBoeVmdET2FJvMX69XJ1Eo`
- **`fiber-testnet-public-bracer`**
  - `pubkey`: `0291a6576bd5a94bd74b27080a48340875338fff9f6d6361fe6b8db8d0d1912fcc`
  - TCP Multiaddr: `/dns4/bracer.fiber.channel/tcp/8119/p2p/QmbKyzq9qUmymW2Gi8Zq7kKVpPiNA1XUJ6uMvsUC4F3p89`

## 5. 连接 FiberTap L402 网关

```bash
cd ../server
FIBER_MERCHANT_RPC=http://127.0.0.1:8229 FIBER_CLIENT_RPC=http://127.0.0.1:8227 npm start
```
启动后网关将自动切换为 `LIVE_FNN_RPC` 模式，前端 Studio 顶部状态栏会实时显示真实 `fnn v0.10.1` 节点与通道余额。
