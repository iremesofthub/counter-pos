# Postman / Newman API Tests for Counter POS

## Overview

This directory contains Postman collection and environment files for testing the Counter POS API endpoints.

## Files

- `postman-collection.json` — Postman collection with API requests and test scripts
- `postman-environment.json` — Postman environment with `baseUrl` variable

## API Endpoints Tested

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/momo/status` | Checks MoMo payment gateway configuration and connectivity |
| `POST` | `/api/print/network` | Forwards ESC/POS bytes to a network receipt printer |
| `POST` | `/api/print/network` (missing address) | Verifies 400 error when printer address is missing |
| `POST` | `/api/print/network` (missing bytes) | Verifies 400 error when print data is missing |

## Order Sync (Client-to-Server)

Orders are **not** sent via a custom API endpoint. They sync directly from the client to Supabase via the `push()` function in `web/src/lib/sync.ts`.

### The Fix

Before the fix, orders saved by `completeSale()` (paid sales) and `takeOrder()` (open table orders) were added to the local outbox but only sent to the server when the `Sync` component's periodic 10-second timer fired. If the user closed the app before the next sync, orders were stuck in the outbox.

**Fix applied** in `web/src/app/pos/page.tsx`:
- `syncNow()` is called immediately after `completeSale()` in the `pay()` function (line 139)
- `syncNow()` is called immediately after `takeOrder()` in the `sendToKitchen()` function (line 211)
- Both calls use `.catch(() => {})` so sync failures don't block the UI — the order is already saved locally, and the periodic sync will retry

## Running with Newman

### Prerequisites

Install Newman globally:

```bash
npm install -g newman
```

### Run the collection

```bash
# Against local dev server
newman run postman-collection.json -e postman-environment.json

# Against a deployed instance (override base URL)
newman run postman-collection.json -e postman-environment.json --env-var "baseUrl=https://your-app.vercel.app"

# With verbose output
newman run postman-collection.json -e postman-environment.json --verbose

# Export results as JSON
newman run postman-collection.json -e postman-environment.json --reporters json --reporter-json-export newman-results.json

# Export results as HTML
newman run postman-collection.json -e postman-environment.json --reporters cli,html --reporter-html-export newman-report.html
```

### Expected Results

- `GET /api/momo/status` → 200 (if MoMo configured) or 503 (if not configured)
- `POST /api/print/network` (valid body) → 200 (if printer reachable) or 502 (if printer unreachable)
- `POST /api/print/network` (missing address) → 400
- `POST /api/print/network` (missing bytes) → 400

## Testing Order Sync End-to-End

1. Start the POS client: `cd web && npm run dev`
2. Open the POS at `http://localhost:3000/pos`
3. Add items to the cart and complete a sale (click "Charge")
4. The fix calls `syncNow()` immediately — the order is pushed to Supabase without waiting
5. Verify the order appears in your Supabase `orders` table
6. Verify stock movements appear in the Supabase `stock_movements` table

For table orders (send to kitchen):
1. Select "Dine-in" order type and enter a table number
2. Add items and click "Send to Kitchen"
3. The fix calls `syncNow()` immediately — the open order is pushed to Supabase
4. The kitchen display should show the order immediately

## Troubleshooting

- **Connection refused**: Ensure the dev server is running (`npm run dev` in `web/`)
- **404 on API routes**: Ensure you're using the correct base URL (the Next.js app URL, not the Supabase URL)
- **502 on print endpoint**: Ensure the printer address is correct and the printer is powered on
- **Orders not appearing in Supabase**: Ensure `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_KEY` are configured. Without them, `supabase` is null and sync cannot run.
