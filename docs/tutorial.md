# Tutorial — x402-print-mail

From `git clone` to a paid call returning a real artifact, then to mainnet.

## 1. Install

```bash
git clone https://github.com/nirholas/x402-print-mail
cd x402-print-mail
npm install
```

Node `^22.20.0 || >=24.5.0` is required (the server uses the built-in `fetch`).

## 2. Configure (optional)

```bash
cp .env.example .env
```

Every value already has a working default, so you can skip this entirely. The two you'll eventually want to change:

```bash
PAY_TO_ADDRESS=0xYourEvmAddress            # where USDC on Base lands
SOLANA_PAY_TO_ADDRESS=YourSolanaAddress    # where USDC on Solana lands
```

Left unset, the server uses the suite's own receive addresses and says so on startup:

```
note: using suite default payTo — set PAY_TO_ADDRESS/SOLANA_PAY_TO_ADDRESS to receive funds yourself
```

### Live Lob rendering (optional)

Create a free account at [lob.com](https://lob.com) and copy the **test** key from the dashboard:

```bash
LOB_API_KEY=test_xxxxxxxxxxxxxxxxxxxxxxxx
```

`source` flips from `"fixture"` to `"lob"`, the proof comes from Lob's renderer, and `previewUrl` plus `thumbnails` are populated. `testMode` stays `true` — a test key never mails anything. Swapping in a `live_` key is the only way to make real paper move, and the server says so on every startup.

## 3. Run the server

```bash
npm run dev
```

```
x402-print-mail listening on http://localhost:4024
  data source: fixture
  payment rails:
    evm     eip155:84532                             → 0x40252CFDF8B20Ed757D61ff157719F33Ec332402
    solana  solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1  → WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW
    facilitator: https://x402.org/facilitator
  paid routes:
    POST /letters            $0.05
    POST /postcards          $0.03
  free routes: GET /health, GET /.well-known/x402
```

Check it's alive — `/health` is free:

```bash
curl -s http://localhost:4024/health
```

## 4. Your first 402

Call a paid route with no payment:

```bash
curl -i -X POST http://localhost:4024/letters \
  -H 'Content-Type: application/json' \
  -d '{"to":{"name":"Dana Reyes","addressLine1":"1600 Pennsylvania Ave NW","addressCity":"Washington","addressState":"DC","addressZip":"20500"},"from":{"name":"Acme Robotics","addressLine1":"215 Clayton St","addressCity":"San Francisco","addressState":"CA","addressZip":"94117"},"body":"Dear Dana,\n\nYour order shipped today.\n\nSincerely,\nAcme"}'
```

You get `HTTP/1.1 402 Payment Required` with a `PAYMENT-REQUIRED` header (base64) and the same object as the body, listing **both** rails:

```json
{
  "x402Version": 2,
  "error": "PAYMENT-SIGNATURE header is required",
  "resource": {
    "url": "http://localhost:4024/letters",
    "description": "Send a physical letter — proof PDF and expected delivery date returned in-response",
    "mimeType": "application/json",
    "serviceName": "x402-print-mail"
  },
  "accepts": [
    {
      "scheme": "exact",
      "network": "eip155:84532",
      "amount": "50000",
      "asset": "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
      "payTo": "0x40252CFDF8B20Ed757D61ff157719F33Ec332402",
      "maxTimeoutSeconds": 120,
      "extra": {
        "name": "USDC",
        "version": "2"
      }
    },
    {
      "scheme": "exact",
      "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
      "amount": "50000",
      "asset": "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
      "payTo": "WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW",
      "maxTimeoutSeconds": 120,
      "extra": {
        "feePayer": "<the facilitator's fee payer>"
      }
    }
  ],
  "extensions": { "bazaar": { "info": { "input": { … }, "output": { … } }, "schema": { … } } }
}
```

Read it as: *"pay $0.05 of USDC to one of these two addresses, on whichever chain you prefer, then ask again."* `amount` is in atomic units — USDC has 6 decimals, so `"50000"` is `$0.05`. Networks are CAIP-2 ids: `eip155:84532` is Base Sepolia and `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1` is Solana Devnet, the defaults. `extensions.bazaar` tells an agent how to call the route and what comes back.

## 5. Pay for it

### EVM (Base) — `@x402/fetch`

The included client does the whole dance. Give it a funded key:

```bash
# A Base Sepolia key with testnet USDC. Faucet: https://faucet.circle.com
export PRIVATE_KEY=0xYourTestnetPrivateKey
npm run client
```

`wrapFetchWithPayment` from the official `@x402/fetch` client catches the 402, reads the `PAYMENT-REQUIRED` header, signs an EIP-3009 USDC authorization for the amount quoted, and replays the request with the `PAYMENT-SIGNATURE` header. You never write the retry loop.

Both routes settle the payment before the mail piece goes to Lob (printed mail cannot be recalled), so a request rejected after payment (bad address, text too long) is still charged. Check the address and text first.

### Solana

A Solana wallet signs a serialized SPL transfer rather than typed data, so the server exposes two helpers:

```bash
# 1. Ask for the transaction that satisfies the Solana accept
curl -s -X POST 'http://localhost:4024/api/x402-checkout?action=prepare' \
  -H 'content-type: application/json' \
  -d '{"accept": <the solana entry from the 402 body>, "buyer": "<your base58 pubkey>"}'
# → { "tx_base64": "...", "recent_blockhash": "..." }

# 2. Sign tx_base64 with your wallet, then wrap it into a PAYMENT-SIGNATURE value
curl -s -X POST 'http://localhost:4024/api/x402-checkout?action=encode' \
  -H 'content-type: application/json' \
  -d '{"accept": <same accept>, "signed_tx_base64": "<signed>", "resource_url": "<resource.url from the 402>"}'
# → { "x_payment": "..." }
```

Then retry the original request with `PAYMENT-SIGNATURE: <x_payment>`. In a browser, [`@three-ws/x402-payment-modal`](https://www.npmjs.com/package/@three-ws/x402-payment-modal) does all of this from a single `<button>`.

## 6. Read the artifact

```json
{
  "source": "fixture",
  "testMode": true,
  "mailId": "ltr_fixture_c77578d069f3be73",
  "type": "letter",
  "createdAt": "2026-08-07T12:00:00.000Z",
  "expectedDelivery": "2026-08-17",
  "carrier": "USPS",
  "mailType": "usps_first_class",
  "to": {
    "name": "Dana Reyes",
    "addressLine1": "1600 Pennsylvania Ave NW",
    "addressCity": "Washington",
    "addressState": "DC",
    "addressZip": "20500",
    "addressCountry": "US"
  },
  "from": {
    "name": "Acme Robotics",
    "company": "Acme Robotics Inc",
    "addressLine1": "215 Clayton St",
    "addressCity": "San Francisco",
    "addressState": "CA",
    "addressZip": "94117",
    "addressCountry": "US"
  },
  "pageCount": 1,
  "color": false,
  "doubleSided": true,
  "previewFormat": "PDF",
  "previewPdfBase64": "JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4K…",
  "previewUrl": null,
  "thumbnails": [],
  "payment": {
    "success": true,
    "rail": "evm",
    "network": "eip155:84532",
    "transaction": "0x9c1f…",
    "payer": "0xA11ce…",
    "amount": "50000",
    "asset": "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    "resource": "http://localhost:4024/letters"
  }
}
```

Two things to notice:

- **The artifact is in the body.** There's no job id to poll and no webhook to wait for — the thing you paid for is right there.
- **`payment` is your receipt.** It says which rail you paid on, who paid, and how much. The route settles before it runs, so `transaction` is the settled hash or signature; the `PAYMENT-RESPONSE` header (`{ success, transaction, network, payer }`) carries the same settlement. Log it; it's your proof of purchase.

`previewPdfBase64` is the whole point: decode it and the proof is on disk, no second request.

```bash
node -e 'require("fs").writeFileSync("letter.pdf",Buffer.from(require("./letter.json").previewPdfBase64,"base64"))'
open letter.pdf
```

`mailId` is deterministic in fixture mode — derived from a hash of the addresses and copy — so re-sending the same letter names the same piece instead of quietly creating a second one.

## 7. Go to mainnet

Testnet USDC is fine for development. For real money:

```bash
NETWORK=base                                   # Base mainnet; Solana follows (mainnet)
# FACILITATOR_URL defaults to https://facilitator.payai.network on mainnet
# (x402.org settles only Base Sepolia and Solana Devnet)
SOLANA_RPC_URL=https://your-dedicated-rpc      # the public RPC is rate-limited
PAY_TO_ADDRESS=0xYourEvmAddress
SOLANA_PAY_TO_ADDRESS=YourSolanaAddress
```

Then deploy anywhere that runs Node, set `PUBLIC_BASE_URL` to your public origin so the 402 `resource` field is right, and submit that origin to [x402scan.com](https://x402scan.com) / the x402 Bazaar / [agentic.market](https://agentic.market) — they read `/.well-known/x402` and list you automatically.

## Next

- [API reference](api.md) — every parameter and response field
- [For AI agents](agents.md) — discovery, MCP, and the skill.md contract
- [`examples/curl.md`](https://github.com/nirholas/x402-print-mail/blob/main/examples/curl.md) — the raw HTTP walkthrough
