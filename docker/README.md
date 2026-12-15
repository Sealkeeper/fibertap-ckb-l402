# Local Dual-Node Fiber `v0.11.0-rc2` Setup (Pudge Testnet)

Nervos does not provide a shared public LSP for `v0.11.0-rc2`. Use this Compose setup to run your own local pair of `nervos/fiber:0.11.0-rc2` nodes (`fnn-client` + `fnn-merchant`), or enable `- lsp` in `config/fiber-v0.11-rc2.example.yml` to run a self-hosted LSP.

> **V2-only notice (`v0.11.0-rc2`)**: `0.11.0-rc2` is a testnet/devnet release candidate that removes V1 channels (`CHANNEL_V2` required, DB epoch `20261113000001`). Do not point it at mainnet funds or an unmigrated V1 store with open channels.

## 1. Prepare Testnet Keys & Faucet Funds

1. Place a 32-byte testnet private key (first line of `ckb-cli account export`) into each node's key file. Never use mainnet keys or commit them to Git:
   ```bash
   mkdir -p ./fiber-client/ckb ./fiber-merchant/ckb
   # Put testnet private keys in ./fiber-client/ckb/key and ./fiber-merchant/ckb/key
   ```
2. Fund both testnet addresses via [Nervos Pudge Faucet](https://faucet.nervos.org/) (`1,000+ CKB` recommended for channel opening).

## 2. Start Both Nodes & Expose Container RPC on Loopback

1. Copy the template env file and boot `nervos/fiber:0.11.0-rc2` (Docker Hub tags omit the leading `v`; GHCR mirror is `ghcr.io/nervosnetwork/fiber:0.11.0-rc2`):
   ```bash
   cp .env.example .env
   docker compose up -d
   ```
2. On first boot, the entrypoint copies the bundled testnet config to `./fiber-client/config.yml` and `./fiber-merchant/config.yml` (matching `../config/fiber-v0.11-rc2.example.yml`). Because `rpc.listening_addr` defaults to `127.0.0.1:8227` inside the container, change it to `"0.0.0.0:8227"` in both files (host ports stay bound strictly to `127.0.0.1:8227` and `127.0.0.1:8229`) and restart:
   ```bash
   docker compose restart
   ```

## 3. Connect Peers & Open a V2 Channel (`fnn-cli`)

Commands verified against `nervosnetwork/fiber@v0.11.0-rc2` (`crates/fiber-cli/README.md`):

```bash
# Inspect node pubkeys and P2P addresses
docker exec -it fibertap-fnn-client fnn-cli info
docker exec -it fibertap-fnn-merchant fnn-cli info

# Connect client to merchant over the Docker bridge
docker exec -it fibertap-fnn-client fnn-cli peer connect_peer \
  --address /dns4/fnn-merchant/tcp/8228/p2p/<MERCHANT_PEER_ID>

# Open a 1,000 CKB (100000000000 shannons) channel using merchant pubkey
docker exec -it fibertap-fnn-client fnn-cli channel open_channel \
  --pubkey <MERCHANT_PUBKEY> \
  --funding-amount 100000000000

# Verify CHANNEL_READY
docker exec -it fibertap-fnn-client fnn-cli channel list_channels
```

## 4. Point FiberTap Gateway at Your Live Nodes

```bash
cd ../server
FIBER_MERCHANT_RPC=http://127.0.0.1:8229 \
FIBER_CLIENT_RPC=http://127.0.0.1:8227 \
npm start
```

Or connect a single local node / self-hosted LSP endpoint (with optional Biscuit Bearer token):

```bash
cd ../server
FIBER_RPC_URL=http://127.0.0.1:8227 \
FIBER_AUTH_TOKEN="<optional-biscuit-token>" \
npm start
```

Check `GET http://127.0.0.1:8787/health` — `runtime_mode` switches from `"local-sandbox"` to `"live-fiber-rpc"` (`rpc_scope`: `"local-node"` or `"hosted-lsp-tenant"`).
