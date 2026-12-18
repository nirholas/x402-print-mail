# API reference — x402-print-mail

Base URL: `http://localhost:4024` locally, or your deployment's origin.

All paid routes answer `402` when called without a `PAYMENT-SIGNATURE` header. The service speaks x402 v2: the 402 carries the `PaymentRequired` object in the `PAYMENT-REQUIRED` header (base64) and as the body, and lists **both** payment rails. See [tutorial.md](tutorial.md) for the end-to-end flow and [agents.md](agents.md) for the agent integration.

---

## `POST /letters`

**$0.05** · Send a physical letter and get the printed proof back in the response.

Typesets plain-text `body` copy on US Letter with the recipient block positioned for a #10 double-window envelope, paginates it, and returns the proof as base64 PDF. Also returns the mail id, the page count, the carrier and mail class, and the expected delivery date computed on USPS business-day transit.

`color` defaults to `false` and `doubleSided` defaults to `true` (the cheaper, greener combination). `mailType` is `usps_first_class` (default, ~5 business days) or `usps_standard` (~8).

### Request body

```json
{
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
  "body": "Dear Dana,\n\nYour order #4417 shipped today and should arrive by the end of the week. The tracking number is on the enclosed slip.\n\nThank you for your business.\n\nSincerely,\nAcme Robotics",
  "color": false,
  "doubleSided": true,
  "mailType": "usps_first_class"
}
```

### Example

```bash
curl -s -X POST http://localhost:4024/letters \
  -H 'Content-Type: application/json' \
  -d '{
    "to":   {"name":"Dana Reyes","addressLine1":"1600 Pennsylvania Ave NW","addressCity":"Washington","addressState":"DC","addressZip":"20500"},
    "from": {"name":"Acme Robotics","addressLine1":"215 Clayton St","addressCity":"San Francisco","addressState":"CA","addressZip":"94117"},
    "body": "Dear Dana,\n\nYour order #4417 shipped today.\n\nSincerely,\nAcme Robotics"
  }' > letter.json

# The proof is already in the response — write it to disk, no second request.
node -e 'require("fs").writeFileSync("letter.pdf",Buffer.from(require("./letter.json").previewPdfBase64,"base64"))'
```

### Response `200`

`{mailId, previewPdfBase64, expectedDelivery}` plus page count, carrier, mail class, and the addresses as printed. This route settles the payment **before** it runs, so the `payment` field carries the settled `transaction`, and an error below is still charged.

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

### Errors

`400 invalid_address` names the exact missing field. `400 body_too_long` above 20,000 characters. `400 invalid_mail_piece` when Lob rejects the address as undeliverable. `502 preview_unavailable` in the rare case where Lob created the piece but the proof couldn't be fetched — the message includes the mail id and where to retrieve it, so nothing is lost.

---

## `POST /postcards`

**$0.03** · Send a physical postcard and get the two-sided proof back in the response.

Takes `front` and `back` copy (1,000 characters each) and returns a two-page proof: page 1 is the front, page 2 is the back with the message on the left and the recipient address block plus postage box on the right, exactly as it prints. `size` is `4x6` (default), `6x9` or `6x11`.

### Request body

```json
{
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
  "front": "Your order shipped!",
  "back": "Order #4417 is on its way. Track it at acme.example/4417.",
  "size": "4x6"
}
```

### Example

```bash
curl -s -X POST http://localhost:4024/postcards \
  -H 'Content-Type: application/json' \
  -d '{
    "to":   {"name":"Dana Reyes","addressLine1":"1600 Pennsylvania Ave NW","addressCity":"Washington","addressState":"DC","addressZip":"20500"},
    "from": {"name":"Acme Robotics","addressLine1":"215 Clayton St","addressCity":"San Francisco","addressState":"CA","addressZip":"94117"},
    "front": "Your order shipped!",
    "back":  "Order #4417 is on its way. Track it at acme.example/4417.",
    "size":  "4x6"
  }'
```

### Response `200`

`{mailId, previewPdfBase64, expectedDelivery}` for a two-page proof: front artwork, then back with address block and postage box. This route settles the payment **before** it runs, so the `payment` field carries the settled `transaction`, and an error below is still charged.

```json
{
  "source": "fixture",
  "testMode": true,
  "mailId": "psc_fixture_bafec9d202eca43e",
  "type": "postcard",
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
  "pageCount": 2,
  "color": true,
  "doubleSided": true,
  "previewFormat": "PDF",
  "previewPdfBase64": "JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4K…",
  "previewUrl": null,
  "thumbnails": [],
  "payment": {
    "success": true,
    "rail": "solana",
    "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
    "transaction": "5xkQ…",
    "payer": "9wFh…",
    "amount": "30000",
    "asset": "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
    "resource": "http://localhost:4024/postcards"
  }
}
```

### Errors

`400 missing_body` when `front` or `back` is empty. `400 body_too_long` above 1,000 characters per side. An unrecognized `size` falls back to `4x6` rather than failing — you paid for a postcard and you get one.

---

## Free routes

### `GET /health`

```json
{
  "ok": true,
  "service": "x402-print-mail",
  "source": "fixture",
  "rails": [
    { "rail": "evm", "network": "eip155:84532" },
    { "rail": "solana", "network": "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1" }
  ]
}
```

### `GET /.well-known/x402`

The discovery manifest, built from the running server's config. Every resource entry carries its price and an `accepts` array with both rails (CAIP-2 networks). This is what [x402scan.com](https://x402scan.com), the x402 Bazaar and [agentic.market](https://agentic.market) index.

---

## The 402 challenge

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

The `PAYMENT-REQUIRED` header is the base64 of the same object. Networks are CAIP-2 ids: `eip155:84532` is Base Sepolia and `solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1` is Solana Devnet (the defaults); with `NETWORK=base` they are `eip155:8453` and `solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`. `extensions.bazaar` describes how to call the route and what it returns.

Amounts are USDC atomic units (6 decimals): `"2000"` is `$0.002`.

## Settlement receipt

Successful paid responses carry `PAYMENT-RESPONSE`, the facilitator's settlement as base64 JSON:

```json
{
  "success": true,
  "transaction": "0x…",
  "network": "eip155:84532",
  "payer": "0x…"
}
```

The response body's `payment` field holds the payment as the route saw it (`rail`, `network`, `payer`, `amount`, `asset`, `resource`, `transaction`). On routes that settle first, it is the settled hash.

If settlement fails, the answer is a 402 (with the failed settlement in `PAYMENT-RESPONSE`) and no artifact.

## Error codes

| Code | HTTP | Meaning |
|---|---|---|
| `invalid_address` | 400 | `to` or `from` is missing `name`, `addressLine1`, `addressCity`, `addressState` or `addressZip` |
| `missing_body` | 400 | `body` (letters) or `front`/`back` (postcards) is empty |
| `body_too_long` | 400 | Body copy exceeds 20,000 characters, or postcard copy exceeds 1,000 |
| `invalid_mail_piece` | 400 | Lob rejected the address or the rendered content |
| `preview_unavailable` | 502 | Lob created the piece but the proof PDF could not be fetched — the message says where to retrieve it |
| `upstream_error` | 502 | The Lob API was unreachable or returned an unexpected error |
| `no_payment_rail` | 500 | Neither rail is configured on this instance |
| `facilitator_unreachable` | 502 | The facilitator could not be reached to verify the payment |
| `settlement_error` | 502 | Routes that settle first: the payment verified but the facilitator could not be reached to settle it; the route did not run |
