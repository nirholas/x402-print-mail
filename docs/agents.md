# For AI agents — x402-print-mail

How an autonomous agent finds this service, pays for a call, and uses what comes back.

## 1. Discovery

Two machine-readable entry points, both free. The manifest is built from the running server's config, so its networks and `payTo` addresses are the ones it accepts:

```bash
curl -s {BASE_URL}/.well-known/x402      # the manifest below
```

```jsonc
{
  "x402Version": 2,
  "name": "x402-print-mail",
  "description": "Agents send physical letters and postcards via Lob's test environment — preview PDF returned in-response",
  "resources": [
    {
      "resource": "POST /letters",
      "description": "Send a physical letter and get the printed proof back in the response.",
      "price": "$0.05",
      "accepts": [
        { "scheme": "exact", "network": "eip155:84532", "amount": "50000", "asset": "0x036CbD53842c5426634e7929541eC2318f3dCF7e", "payTo": "0x40252CFDF8B20Ed757D61ff157719F33Ec332402" /* … */ },
        { "scheme": "exact", "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1", "amount": "50000", "asset": "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU", "payTo": "WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW" /* … */ }
      ],
      "outputSchema": { /* … */ }
    }
    // …
  ]
}
```

And [`skill.md`](https://github.com/nirholas/x402-print-mail/blob/main/skill.md) at the repo root — the prose contract written for a model to read directly: what each endpoint does, its price, its exact response shape, and the error codes. Drop it into your agent's context and it can call this service without any other documentation.

## 2. Paying

**Pay in USDC on Base or Solana — your client picks the rail.** Every 402 lists both (defaults shown; with `NETWORK=base` they are Base `eip155:8453` and Solana mainnet `solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`):

| Rail | Network | Asset | payTo |
|---|---|---|---|
| EVM | `eip155:84532` (Base Sepolia) | USDC `0x036CbD53842c5426634e7929541eC2318f3dCF7e` | `0x40252CFDF8B20Ed757D61ff157719F33Ec332402` |
| Solana | `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1` (Solana Devnet) | USDC `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` | `WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW` |

One facilitator settles both rails: `https://x402.org/facilitator` on testnets, `https://facilitator.payai.network` on mainnet, unless the operator sets `FACILITATOR_URL`.

### EVM

The wallet signs an EIP-3009 transfer authorization entirely locally — no round-trip, no gas from the agent. With the official [`@x402/fetch`](https://www.npmjs.com/package/@x402/fetch) client:

```ts
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { privateKeyToAccount } from "viem/accounts";

const client = new x402Client().register(
  "eip155:*",
  new ExactEvmScheme(privateKeyToAccount(process.env.PRIVATE_KEY as `0x${string}`)),
);
const payFetch = wrapFetchWithPayment(fetch, client);
const res = await payFetch("{BASE_URL}/letters", { method: "POST", headers: { "Content-Type": "application/json" }, body });   // 402 → pay → 200, transparently
```

An agent with a Solana key registers `ExactSvmScheme` from `@x402/svm/exact/client` for `"solana:*"` on the same client.

### Solana

Solana wallets sign serialized transactions, so the server builds one for you:

```
POST {BASE_URL}/api/x402-checkout?action=prepare
  { "accept": <solana entry from the 402>, "buyer": "<base58 pubkey>" }
  → { "tx_base64", "recent_blockhash" }

POST {BASE_URL}/api/x402-checkout?action=encode
  { "accept": <same>, "signed_tx_base64": "<signed>", "resource_url": "<resource>" }
  → { "x_payment" }
```

Retry the original request with `PAYMENT-SIGNATURE: <x_payment>` (it is an x402 v2 payload). The `extra.feePayer` is the facilitator's fee payer; it covers the SOL network fee, so the agent's wallet needs only USDC.

### What the 402 tells you

The 402 carries the x402 v2 Bazaar discovery extension, `extensions.bazaar`, describing the route it guards:

```jsonc
"extensions": {
  "bazaar": {
    "info": {
      "input":  { "type": "http", "method": "POST", … },
      "output": { "type": "json", "example": { … } }
    },
    "schema": { /* JSON Schema: the route's parameters and its 200 body */ }
  }
}
```

`input` is how to call the route, `output` is the shape of the 200 body. Both are generated from
[`openapi.json`](https://github.com/nirholas/x402-print-mail/blob/main/openapi.json), so a client that only
ever sees a 402 can still invoke the endpoint correctly and parse what comes back.

### Protocol version

This service speaks **x402 v2**: the challenge is `{ x402Version: 2, error, resource, accepts[], extensions }`,
sent in the `PAYMENT-REQUIRED` header (base64) and as the body, with CAIP-2 network ids and the price in
`amount`. The payment goes in `PAYMENT-SIGNATURE` and the receipt comes back in `PAYMENT-RESPONSE`, which is
what the `@x402/fetch` client in [`examples/`](https://github.com/nirholas/x402-print-mail/tree/main/examples)
expects. x402 v1 clients that send `X-PAYMENT` get a 402 asking them to upgrade.

### When you are charged

- Both `POST /letters` and `POST /postcards` settle **before** the mail piece is handed to Lob, because printed and mailed paper cannot be recalled. A request rejected after payment (bad address, text too long, Lob 422) has already been charged, so check the address and text first.
- If settlement fails you get a 402 and no artifact.

## 3. What you get back

A `200` whose body **is** the artifact — every paid route in this service returns what you bought inline. No job ids, no polling, no webhooks. Alongside it:

- `PAYMENT-RESPONSE` header — base64 JSON settlement: `{ "success": true, "transaction": "5xk…", "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1", "payer": "9wF…" }`
- `payment` field in the body — the payment as the handler saw it (rail, network, payer, amount, asset), for agents that only parse JSON:

```json
{ "success": true, "rail": "solana", "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1", "transaction": "5xk…", "payer": "9wF…", "amount": "50000" }
```

Persist it — it's the audit trail linking a spend to the data it bought.

## 4. Budgeting

- `POST /letters` → **$0.05**
- `POST /postcards` → **$0.03**

A letter is `$0.05` and a postcard is `$0.03`, regardless of page count. That's the x402 fee only — with a live Lob key, Lob separately charges your account for printing and postage. 100 letters cost $5 in x402 fees.

## 5. MCP integration

[`examples/mcp-tool.md`](https://github.com/nirholas/x402-print-mail/blob/main/examples/mcp-tool.md) has a complete MCP server exposing these 2 endpoints as tools for Claude, with the payment wrapper already wired in.

## 6. Listing this service

Once deployed at a public origin (set `PUBLIC_BASE_URL` so the 402 `resource` is correct):

- **[x402scan.com](https://x402scan.com)** — crawls `/.well-known/x402`; submit your base URL.
- **x402 Bazaar** — the protocol's own directory, reachable through the facilitator's `list` API; see <https://x402.org>.
- **[agentic.market](https://agentic.market)** — agent-facing marketplace; the manifest plus `skill.md` is all it needs.

All three read the same manifest this repo already serves, so listing is a URL submission, not an integration.

## 7. Data honesty

Live printing runs through [Lob](https://lob.com) when `LOB_API_KEY` is set. Without it, the service typesets and renders the proof itself — a genuine, paginated PDF with the address block, body copy and a footer marking it a preview — and labels every response `"source": "fixture"` with `"testMode": true`. Expected delivery dates use the same USPS First-Class business-day math Lob quotes. Nothing is printed or mailed in either mode unless you supply a **live** Lob key.

An agent should branch on the `source` field rather than assume live data.
