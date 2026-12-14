# FiberTap Runbook

- **2026-12-07**：在独立目录 `fibertap_ckb_hackathon/` 初始化 FiberTap（Nervos CKB / Fiber Network `v0.10.1` HTTP-402/L402 微支付微工具网关、Pudge 双节点 Docker 编排与静态前端）；回滚办法：删除 `fibertap_ckb_hackathon/` 目录即可完全回滚，不影响任何其他会话或公共目录。
- **2026-12-14**：赛前全链路压测加固（修复负数美元排版、离线引擎与后端 1:1 逻辑对齐及真 WebCrypto HMAC-SHA256、Builder 动态 Stripe KPI 与转义、接入真实 CKB Pudge Testnet JSON-RPC 实链查验与回执导出、修复 `demo.html` 反引号与 `README.md` 顶部 20 行实证并扩充单测）；回滚办法：在 `fibertap_ckb_hackathon/` 执行 `git revert HEAD && git push`。
