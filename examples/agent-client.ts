/**
 * x402-print-mail — a complete paid call, end to end.
 *
 *   PRIVATE_KEY=0x... npm run client
 *
 * The server speaks x402 v2. `wrapFetchWithPayment` from the official
 * `@x402/fetch` client reads the `PAYMENT-REQUIRED` header of the 402, signs an
 * EIP-3009 USDC authorization for exactly the quoted amount, and replays the
 * request with the `PAYMENT-SIGNATURE` header. You never write the retry loop.
 *
 * Both routes settle the payment before the mail piece goes to Lob, so a request
 * the server then rejects (bad address, text too long) is still charged.
 *
 * Fund the key with Base Sepolia USDC: https://faucet.circle.com
 *
 * Prefer the Solana rail? See the commented section at the bottom — the same
 * 402 challenge carries a Solana accept.
 */

import { writeFileSync } from "node:fs";
import { decodePaymentRequiredHeader, decodePaymentResponseHeader } from "@x402/core/http";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { privateKeyToAccount } from "viem/accounts";

const BASE_URL = process.env.PRINT_MAIL_URL ?? "http://localhost:4024";

function decodeReceipt(header: string | null): unknown {
  return header ? decodePaymentResponseHeader(header) : null;
}

async function main(): Promise<void> {
  // ── Step 1: see the challenge ─────────────────────────────────────────────
  // A plain fetch with no payment shows what the server wants. Both rails are
  // always listed; a client picks whichever wallet it holds.
  const unpaid = await fetch(new URL("/letters", BASE_URL), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({"to":{"name":"Dana Reyes","addressLine1":"1600 Pennsylvania Ave NW","addressCity":"Washington","addressState":"DC","addressZip":"20500","addressCountry":"US"},"from":{"name":"Acme Robotics","company":"Acme Robotics Inc","addressLine1":"215 Clayton St","addressCity":"San Francisco","addressState":"CA","addressZip":"94117","addressCountry":"US"},"body":"Dear Dana,\n\nYour order #4417 shipped today and should arrive by the end of the week. The tracking number is on the enclosed slip.\n\nThank you for your business.\n\nSincerely,\nAcme Robotics","color":false,"doubleSided":true,"mailType":"usps_first_class"}) });
  const header = unpaid.headers.get("PAYMENT-REQUIRED");
  if (unpaid.status === 402 && header) {
    const challenge = decodePaymentRequiredHeader(header);
    console.log("402 challenge — accepted rails:");
    for (const a of challenge.accepts) {
      console.log(`  ${a.network.padEnd(42)} ${a.amount.padStart(8)} atomic USDC → ${a.payTo}`);
    }
    console.log();
  }

  const key = process.env.PRIVATE_KEY as `0x${string}` | undefined;
  if (!key) {
    console.error("Set PRIVATE_KEY to a Base Sepolia key holding testnet USDC (https://faucet.circle.com).");
    console.error("Without it this script can only show the 402 challenge above.");
    process.exit(1);
  }

  // ── Step 2: pay and get the artifact ──────────────────────────────────────
  const client = new x402Client().register("eip155:*", new ExactEvmScheme(privateKeyToAccount(key)));
  const payFetch = wrapFetchWithPayment(fetch, client);

  const to = {
      "name": "Dana Reyes",
      "addressLine1": "1600 Pennsylvania Ave NW",
      "addressCity": "Washington",
      "addressState": "DC",
      "addressZip": "20500",
      "addressCountry": "US"
  };
  const from = {
      "name": "Acme Robotics",
      "company": "Acme Robotics Inc",
      "addressLine1": "215 Clayton St",
      "addressCity": "San Francisco",
      "addressState": "CA",
      "addressZip": "94117",
      "addressCountry": "US"
  };

  // Put paper in someone's mailbox — $0.05
  const letterRes = await payFetch(new URL("/letters", BASE_URL).toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      to,
      from,
      body: "Dear Dana,\n\nYour order #4417 shipped today and should arrive by the end of the week. The tracking number is on the enclosed slip.\n\nThank you for your business.\n\nSincerely,\nAcme Robotics",
    }),
  });
  const letter = (await letterRes.json()) as {
    source: string;
    testMode: boolean;
    mailId: string;
    pageCount: number;
    expectedDelivery: string;
    previewPdfBase64: string;
  };
  writeFileSync("letter.pdf", Buffer.from(letter.previewPdfBase64, "base64"));
  console.log(`\nletter ${letter.mailId} (source: ${letter.source}, testMode: ${letter.testMode})`);
  console.log(`  ${letter.pageCount} page(s), arrives by ${letter.expectedDelivery}`);
  console.log(`  proof:  letter.pdf (${Buffer.from(letter.previewPdfBase64, "base64").length} bytes, written from the response body)`);
  console.log("receipt:", decodeReceipt(letterRes.headers.get("PAYMENT-RESPONSE")));

  // Or a postcard — $0.03
  const cardRes = await payFetch(new URL("/postcards", BASE_URL).toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      to,
      from,
      front: "Your order shipped!",
      back: "Order #4417 is on its way. Track it at acme.example/4417.",
      size: "4x6",
    }),
  });
  const card = (await cardRes.json()) as { mailId: string; expectedDelivery: string; previewPdfBase64: string };
  writeFileSync("postcard.pdf", Buffer.from(card.previewPdfBase64, "base64"));
  console.log(`\npostcard ${card.mailId} arrives by ${card.expectedDelivery} — proof written to postcard.pdf`);
  console.log("receipt:", decodeReceipt(cardRes.headers.get("PAYMENT-RESPONSE")));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

/* ─────────────────────────────────────────────────────────────────────────────
 * Paying on Solana instead
 * ─────────────────────────────────────────────────────────────────────────────
 * The same 402 challenge also carries a Solana accept, for example on Devnet:
 *
 *   {
 *     "scheme": "exact",
 *     "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
 *     "amount": "50000",
 *     "asset": "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",   // USDC mint
 *     "payTo": "WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW",
 *     "maxTimeoutSeconds": 120,
 *     "extra": { "feePayer": "<the facilitator's fee payer>" }
 *   }
 *
 * Register the official SVM scheme next to (or instead of) the EVM one; the
 * client picks whichever rail it has a signer for. The facilitator's fee payer
 * covers the SOL network fee, so the agent's wallet needs only USDC.
 *
 *   import { ExactSvmScheme } from "@x402/svm/exact/client";
 *   import { createKeyPairSignerFromBytes } from "@solana/kit";
 *   import { base58 } from "@scure/base";
 *
 *   const signer = await createKeyPairSignerFromBytes(base58.decode(process.env.SOLANA_PRIVATE_KEY!));
 *   const client = new x402Client().register("solana:*", new ExactSvmScheme(signer));
 *   const payFetch = wrapFetchWithPayment(fetch, client);
 *
 * In a browser, @three-ws/x402-payment-modal handles the wallet side for both
 * rails; the server mounts its Solana helpers at /api/x402-checkout.
 *
 * And the raw dual-rail 402 body, for reference (the PAYMENT-REQUIRED header is
 * the base64 of the same object):
 *
 *   $ curl -s -X POST http://localhost:4024/letters \
 *     -H 'Content-Type: application/json' \
 *     -d '{"to":{"name":"Dana Reyes","addressLine1":"1600 Pennsylvania Ave NW","addressCity":"Washington","addressState":"DC","addressZip":"20500"},"from":{"name":"Acme Robotics","addressLine1":"215 Clayton St","addressCity":"San Francisco","addressState":"CA","addressZip":"94117"},"body":"Dear Dana,\n\nYour order shipped today.\n\nSincerely,\nAcme"}'
 *   {
 *     "x402Version": 2,
 *     "error": "PAYMENT-SIGNATURE header is required",
 *     "resource": {
 *       "url": "http://localhost:4024/letters",
 *       "description": "Send a physical letter — proof PDF and expected delivery date returned in-response",
 *       "mimeType": "application/json",
 *       "serviceName": "x402-print-mail"
 *     },
 *     "accepts": [
 *       {
 *         "scheme": "exact",
 *         "network": "eip155:84532",
 *         "amount": "50000",
 *         "asset": "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
 *         "payTo": "0x40252CFDF8B20Ed757D61ff157719F33Ec332402",
 *         "maxTimeoutSeconds": 120,
 *         "extra": {
 *           "name": "USDC",
 *           "version": "2"
 *         }
 *       },
 *       {
 *         "scheme": "exact",
 *         "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
 *         "amount": "50000",
 *         "asset": "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
 *         "payTo": "WwwuGbqHrwF5RG89KhUbmRWEvjnRH9k5kVM5p7T3WwW",
 *         "maxTimeoutSeconds": 120,
 *         "extra": {
 *           "feePayer": "<the facilitator's fee payer>"
 *         }
 *       }
 *     ],
 *     "extensions": { "bazaar": { "info": { "input": { … }, "output": { … } }, "schema": { … } } }
 *   }
 */
