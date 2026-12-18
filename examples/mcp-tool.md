# Expose x402-print-mail as an MCP tool

[MCP](https://modelcontextprotocol.io) lets Claude (and other MCP clients) call this service directly. The payment is invisible to the model: the wrapper handles the 402 and returns only the artifact.

## Install

```bash
npm install @modelcontextprotocol/sdk @x402/fetch @x402/evm viem
```

## `mcp-server.ts`

```ts
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { writeFileSync } from "node:fs";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { privateKeyToAccount } from "viem/accounts";

const BASE_URL = process.env.PRINT_MAIL_URL ?? "http://localhost:4024";

// One wallet, reused for every tool call. On Base Sepolia this is testnet USDC.
const account = privateKeyToAccount(process.env.PRIVATE_KEY as `0x${string}`);
const client = new x402Client().register("eip155:*", new ExactEvmScheme(account));
const payFetch = wrapFetchWithPayment(fetch, client);

const TOOLS = [
  {
    name: "print_mail_send_letter",
    description: "Send a physical letter and get the printed proof back in the response. Costs $0.05 in USDC (paid automatically via x402).",
    inputSchema: {
          "type": "object",
          "properties": {
                "to": {
                      "type": "object",
                      "properties": {
                            "name": {
                                  "type": "string"
                            },
                            "addressLine1": {
                                  "type": "string"
                            },
                            "addressCity": {
                                  "type": "string"
                            },
                            "addressState": {
                                  "type": "string"
                            },
                            "addressZip": {
                                  "type": "string"
                            },
                            "addressCountry": {
                                  "type": "string"
                            }
                      },
                      "description": "See skill.md for the full shape of `to`."
                },
                "from": {
                      "type": "object",
                      "properties": {
                            "name": {
                                  "type": "string"
                            },
                            "company": {
                                  "type": "string"
                            },
                            "addressLine1": {
                                  "type": "string"
                            },
                            "addressCity": {
                                  "type": "string"
                            },
                            "addressState": {
                                  "type": "string"
                            },
                            "addressZip": {
                                  "type": "string"
                            },
                            "addressCountry": {
                                  "type": "string"
                            }
                      },
                      "description": "See skill.md for the full shape of `from`."
                },
                "body": {
                      "type": "string",
                      "description": "See skill.md for the full shape of `body`."
                },
                "color": {
                      "type": "boolean",
                      "description": "See skill.md for the full shape of `color`."
                },
                "doubleSided": {
                      "type": "boolean",
                      "description": "See skill.md for the full shape of `doubleSided`."
                },
                "mailType": {
                      "type": "string",
                      "description": "See skill.md for the full shape of `mailType`."
                }
          },
          "required": [
                "to",
                "from",
                "body",
                "color",
                "doubleSided",
                "mailType"
          ]
    },
  },
  {
    name: "print_mail_send_postcard",
    description: "Send a physical postcard and get the two-sided proof back in the response. Costs $0.03 in USDC (paid automatically via x402).",
    inputSchema: {
          "type": "object",
          "properties": {
                "to": {
                      "type": "object",
                      "properties": {
                            "name": {
                                  "type": "string"
                            },
                            "addressLine1": {
                                  "type": "string"
                            },
                            "addressCity": {
                                  "type": "string"
                            },
                            "addressState": {
                                  "type": "string"
                            },
                            "addressZip": {
                                  "type": "string"
                            },
                            "addressCountry": {
                                  "type": "string"
                            }
                      },
                      "description": "See skill.md for the full shape of `to`."
                },
                "from": {
                      "type": "object",
                      "properties": {
                            "name": {
                                  "type": "string"
                            },
                            "company": {
                                  "type": "string"
                            },
                            "addressLine1": {
                                  "type": "string"
                            },
                            "addressCity": {
                                  "type": "string"
                            },
                            "addressState": {
                                  "type": "string"
                            },
                            "addressZip": {
                                  "type": "string"
                            },
                            "addressCountry": {
                                  "type": "string"
                            }
                      },
                      "description": "See skill.md for the full shape of `from`."
                },
                "front": {
                      "type": "string",
                      "description": "See skill.md for the full shape of `front`."
                },
                "back": {
                      "type": "string",
                      "description": "See skill.md for the full shape of `back`."
                },
                "size": {
                      "type": "string",
                      "description": "See skill.md for the full shape of `size`."
                }
          },
          "required": [
                "to",
                "from",
                "front",
                "back",
                "size"
          ]
    },
  },
];

const server = new Server({ name: "x402-print-mail", version: "0.1.0" }, { capabilities: { tools: {} } });

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const args = (req.params.arguments ?? {}) as Record<string, unknown>;
  let res: Response;

  switch (req.params.name) {
    case "print_mail_send_letter": {
      res = await payFetch(new URL("/letters", BASE_URL).toString(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(args),
      });
      break;
    }
    case "print_mail_send_postcard": {
      res = await payFetch(new URL("/postcards", BASE_URL).toString(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(args),
      });
      break;
    }
    default:
      throw new Error(`unknown tool: ${req.params.name}`);
  }

  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`x402-print-mail ${res.status}: ${detail}`);
  }

  // The artifact is the 200 body — hand it straight to the model.
  return { content: [{ type: "text", text: await res.text() }] };
});

await server.connect(new StdioServerTransport());
```

## Register it with Claude Desktop

```json
{
  "mcpServers": {
    "x402-print-mail": {
      "command": "npx",
      "args": ["tsx", "/absolute/path/to/mcp-server.ts"],
      "env": {
        "PRIVATE_KEY": "0xYourFundedKey",
        "PRINT_MAIL_URL": "http://localhost:4024"
      }
    }
  }
}
```

## Notes

- **Budget the wallet.** Every tool call spends USDC (POST /letters = $0.05, POST /postcards = $0.03). Fund the key with only what a session should be allowed to spend — that is your hard spending limit. For a soft cap inside the process, check each payment before it is signed:

  ```ts
  let spent = 0n;
  const CAP = 1_000_000n; // $1.00 in USDC atomic units
  // Runs before every payment is signed; returning abort stops the payment.
  client.onBeforePaymentCreation(async ({ selectedRequirements }) => {
    const amount = BigInt(selectedRequirements.amount);
    if (spent + amount > CAP) return { abort: true, reason: "x402 spend cap reached" };
    spent += amount;
  });
  ```
- **Both rails work.** The example uses the EVM rail. For a Solana-funded agent, register `ExactSvmScheme` from `@x402/svm/exact/client` for `"solana:*"` on the same `x402Client`, or use the `/api/x402-checkout` helpers described in [`curl.md`](curl.md) and set the `PAYMENT-SIGNATURE` header yourself.
- **Receipts.** `res.headers.get("PAYMENT-RESPONSE")` (base64 JSON: `success`, `transaction`, `network`, `payer`) is the settlement proof. The body's `payment` field has the rail, payer and amount and the settled `transaction`.
- **Point the model at [`skill.md`](../skill.md)** as a resource so it knows the response schemas without a trial call.
