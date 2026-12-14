# Warung Deuk: online ordering & delivery

A food ordering and delivery app for a Malaysian restaurant.

- **Customer storefront** (`/`): menu, cart, checkout, payment, live order tracking.
- **Shop dashboard** (`/merchant`): live order board, rider dispatch, menu and shop settings.

Built with Next.js 16 (App Router, Cache Components), TypeScript, Tailwind CSS 4, shadcn/ui, PostgreSQL and Prisma 6.

## Quick start

```bash
cd ordering
cp .env.example .env            # set DATABASE_URL and SESSION_SECRET (32+ chars)
npm install
npx prisma migrate deploy       # or: npm run db:migrate (development)
npm run db:seed                 # menu, shop settings, Klang Valley postcodes, 3 in-house riders
npm run dev                     # http://localhost:3000
```

- **Merchant login:** `/merchant`, PIN `1234`. The seed reads `MERCHANT_PIN`; change the PIN later in Settings.
- **Re-seeding** replaces the menu but keeps orders. `npx tsx prisma/seed.ts --reset` also deletes orders.

## Checks

```bash
npm run typecheck   # next typegen && tsc --noEmit
npm run lint
npm run build
npm run test:api    # 42 API lifecycle & guard checks, against a running server
npm run test:e2e    # browser lifecycle test; needs `playwright` + Chromium installed
```

Both test scripts expect a server on `http://localhost:3000` (set `BASE` to change it). In production mode, start the server with `ALLOW_SANDBOX_PAYMENTS=true`. The tests create real orders in the database.

## How it works

### Order state machine (`src/lib/orders/state-machine.ts`)

`Order.status` tracks the kitchen and the overall lifecycle. `DeliveryDispatch.status` tracks the rider. The step the customer sees is the furthest of the two, so a shop can book a rider while the food is still cooking.

```
PENDING_PAYMENT ─► PLACED ─► CONFIRMED ─► PREPARING ─► READY_FOR_PICKUP ─► OUT_FOR_DELIVERY ─► DELIVERED
      │              └─► REJECTED           (any of these) ─► CANCELLED
      └─► PAYMENT_FAILED ─► (retry) PENDING_PAYMENT          COD skips PENDING_PAYMENT

Dispatch: QUOTED ─► ASSIGNING_DRIVER ─► DRIVER_ASSIGNED ─► PICKED_UP ─► COMPLETED
                         └─► CANCELLED / REJECTED / EXPIRED / FAILED  (shop is alerted to re-dispatch)
```

Every change goes through `src/lib/orders/service.ts`. It locks the row (`SELECT … FOR UPDATE`) and checks the transition table, refusing illegal moves with HTTP 409. It then stamps a timestamp, writes an `OrderEvent` and publishes a realtime event, all in one transaction. A dispatch reaching `PICKED_UP` moves the order to `OUT_FOR_DELIVERY`, and `COMPLETED` moves it to `DELIVERED` (marking COD as collected).

### Realtime

Server-Sent Events backed by Postgres `LISTEN/NOTIFY` (`src/lib/realtime/bus.ts`), so updates reach every app instance. Events are published inside the transaction and are only delivered if it commits.

Clients use `useLive()`. If the stream drops, it falls back to 5-second polling and reconnects on its own. The merchant board plays a chime (after you click "Enable sound alerts", which browsers require) and flashes the tab title until a new order is touched.

### Money & fees

- All amounts are integer **sen** and display as `RM 12.50`.
- SST is stored in basis points (`600` = 6%) and charged on food + packaging, not on delivery.
- Delivery fee = base fee for the first *N* km, plus a per-km rate after that, rounded up to 10 sen. It is free above an optional threshold, and orders beyond the radius are blocked.
- Distance = straight-line distance between postcode centroids × 1.3 road factor. Only the seeded Klang Valley postcodes can be delivered to.
- To use a real geocoder (Google, OneMap, etc.), implement `Geocoder` in `src/lib/geo/`.
- The server recalculates every price from the database at checkout. Order items store snapshots of names and prices, so later menu edits don't change past receipts.

### Payments (`src/lib/payments/`)

| Method | Provider | Behaviour |
|---|---|---|
| FPX, DuitNow QR, TNG eWallet, GrabPay | `sandbox` | Redirects to `/pay/[id]`, a simulated gateway (FPX bank list, QR code, e-wallet approve/decline) |
| Cash on Delivery | `cod` | Order is placed at once; marked collected on delivery |

To go live, implement `PaymentProvider` for your gateway (Billplz, iPay88, Razer MS, Stripe FPX…) and have its callback call `completePayment()`. `/api/payments/[id]/simulate` is disabled in production unless `ALLOW_SANDBOX_PAYMENTS=true`. A rejected or cancelled paid order is marked `REFUNDED`; wire a real refund call in the gateway provider.

### Delivery (`src/lib/delivery/`)

"Find Delivery Rider" quotes both providers side by side, showing distance, pickup ETA, cost and your margin against the fee the customer paid.

- **In-house:** pick one of your riders (one click), then mark "Rider picked up" and "Mark delivered". "Auto-simulate full trip" runs the whole trip on timers for testing.
- **Lalamove** (API v3, `MOTORCYCLE`):
  - With `LALAMOVE_API_KEY` and `LALAMOVE_API_SECRET` set, the app calls Lalamove directly: quotation, place order, driver details and cancel. Requests are HMAC-SHA256 signed with `Market: MY`, against the sandbox host by default.
  - Without keys, a **simulator** stands in. The card shows "Sim: driver accepts / picked up / completed / expire" buttons, which post *signed* webhooks to the real `/api/webhooks/lalamove` endpoint.
- **Webhook** (`/api/webhooks/lalamove`) maps Lalamove statuses to dispatch statuses:

  | Lalamove | Dispatch status |
  |---|---|
  | `ASSIGNING_DRIVER` | `ASSIGNING_DRIVER` |
  | `ON_GOING` | `DRIVER_ASSIGNED` (rider details are fetched) |
  | `PICKED_UP` | `PICKED_UP` |
  | `COMPLETED` | `COMPLETED` |
  | `CANCELED` / `REJECTED` / `EXPIRED` | same; shop is alerted |

  Events are de-duplicated by `eventId`. A payload with an invalid signature is never trusted: in live mode the app re-fetches the order from the Lalamove API instead, and in simulator mode it rejects it with 401.

  Before going live, confirm the webhook signature format against the Lalamove Partner Portal (`src/lib/delivery/lalamove/signature.ts`), and register `https://<your-domain>/api/webhooks/lalamove` there.

### Auth

- **Merchant:** PIN, stored as a bcrypt hash. The session is a signed HTTP-only JWT cookie (12 h). Login is rate-limited to 5 attempts per 15 min per IP. `src/proxy.ts` gates `/merchant` routes, and every merchant API route re-checks the session.
- **Customers:** guest checkout with a Malaysian mobile number (`01X-XXXXXXX`, normalised to `+601…`) verified by a 6-digit OTP. The OTP is valid for 5 min, allows 5 attempts and 5 sends per hour.
- The sandbox `OtpSender` shows the code on screen. Plug an SMS provider into `src/lib/sms/`.
- Tracking links carry a secret token. Without it, an order can be looked up with order number + phone at `/track`.

## Production notes

- The in-memory rate limiters and the in-house auto-simulation timers are per-process. Use Redis or similar if you run several instances.
- SSE needs a long-running Node server (e.g. `next start`, Docker, Railway, Render). On serverless platforms, the clients' 5-second polling fallback takes over.
- Set a strong `SESSION_SECRET` and change the default PIN.
