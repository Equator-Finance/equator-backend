# Equator Finance: Off-Chain Engine & Indexer (`equator-backend`)

> **What is Equator Finance?**  
> Equator Finance is a decentralized B2B FX Forward Protocol built on Stellar (Soroban) for emerging markets. It allows corporate importers and OTC liquidity desks to trustlessly lock in future exchange rates using USDC-settled Non-Deliverable Forwards (NDFs), while routing idle collateral into decentralized yield venues to significantly offset hedging costs.
>
> **Role of this repository:** This repository houses the off-chain middleware, WebSocket RFQ matching engine, Soroban event indexer, and real-time notification services that power the protocol's user experience.

📖 **Central Protocol Overview:** For the master architecture, protocol vision, and multi-repo roadmap, see the [Equator Finance Master Readme](https://github.com/Equator-Finance/.github).

---

## 🎯 Repository Scope & Overview

`equator-backend` powers the high-performance middleware facilitating off-chain negotiations between importers and market makers, indexing on-chain Soroban events, and managing real-time notifications.

### Tech Stack:
* **Framework:** **NestJS** (TypeScript)
* **Runtime:** Node.js 20+
* **Real-time Protocol:** WebSockets (`@nestjs/websockets` / Socket.io / `ws`)
* **Database & ORM:** PostgreSQL 15 managed via **Prisma ORM**
* **Cache & Message Broker:** Redis 7 (Pub/Sub & BullMQ for job queues)
* **Blockchain Client:** `@stellar/stellar-sdk` (Soroban RPC client)

---

## 🏗 Backend Architecture

The backend operates as an event-driven NestJS system coordinating off-chain order matching with on-chain Soroban events.

```mermaid
graph TD
    subgraph External Clients ["Frontend Clients (equator-frontend)"]
        CorporateUI["Importer CFO UI"]
        DeskUI["OTC Market Maker UI"]
    end

    subgraph Backend Core ["equator-backend (NestJS / TypeScript)"]
        WSGateway["WebSocket RFQ Gateway\n(RfqModule / @WebSocketGateway)"]
        Indexer["Soroban RPC Event Indexer\n(IndexerModule / IndexerService)"]
        Relayer["Auto-Settlement Relayer Bot\n(RelayerModule / @Cron)"]
        NotifyModule["Notification Dispatcher\n(NotificationModule)"]
    end

    subgraph Storage & Infrastructure ["Persistence Layer"]
        Postgres[(PostgreSQL Database\nvia Prisma ORM)]
        RedisCache[(Redis Pub/Sub & Rate Limiter)]
    end

    subgraph Blockchain ["Stellar Network"]
        SorobanRPC["Soroban RPC Node"]
    end

    CorporateUI <-->|WebSocket RFQ Session| WSGateway
    DeskUI <-->|WebSocket RFQ Session| WSGateway

    WSGateway <-->|Publish / Subscribe RFQs| RedisCache
    WSGateway -->|Persist RFQ & Quote History| Postgres

    SorobanRPC -->|Poll Event Logs| Indexer
    Indexer -->|Store Activated / Settled Contracts| Postgres
    Indexer -->|Trigger Events| NotifyModule
    NotifyModule -->|Push Alerts / Emails| CorporateUI

    Relayer -->|Poll Maturing Contracts| Postgres
    Relayer -->|Execute Settle Tx| SorobanRPC
```

---

## 🛠 Project Structure

```text
equator-backend/
├── src/
│   ├── rfq/             # RfqModule: Socket.IO gateway (/rfq) for RFQs, quotes and acceptance
│   ├── indexer/         # IndexerModule: polls Soroban RPC for escrow `activated`/`settled` events
│   ├── relayer/         # RelayerModule: cron that settles matured forwards via `settle_forward`
│   ├── oracle/          # OracleService: fetches spot FX rates from ORACLE_RATE_SOURCE_URL
│   ├── soroban/         # Soroban RPC client and transaction helpers
│   ├── prisma/          # PrismaService
│   ├── config/          # Joi environment validation, CORS allowlist
│   ├── throttle/        # ThrottleModule: Redis-backed WebSocket rate limiting
│   └── logger/          # Structured logging
├── prisma/              # Prisma schema & migrations
├── scripts/             # demo-wallet.sh (testnet USDC trustline + mint)
├── docker-compose.yml   # Local API + Postgres + Redis
├── Dockerfile           # Production container (runs migrations on boot)
├── render.yaml          # Render Blueprint for the testnet demo
└── README.md
```

Planned modules: `notifications/` (Phase 2) and `kyc/` (Phase 3).

### Running locally

```bash
cp .env.example .env          # fill in ESCROW_CONTRACT_ID and, for settlement, ORACLE_SECRET_KEY
docker compose up -d postgres redis
npm install
npx prisma migrate deploy
npm run start:dev             # http://localhost:4000, Socket.IO namespace /rfq
npm test
```

**Abuse limits.** HTTP and the `/rfq` Socket.IO namespace only accept browser origins listed in `CORS_ORIGINS` (required in production). Socket.IO messages are capped at `WS_MAX_PAYLOAD_BYTES`, and every event is rate-limited per socket and per wallet through Redis. Write events have a stricter budget (`WS_WRITE_RATE_LIMIT`). Over-limit events are rejected with an `exception` event carrying `code: "RATE_LIMITED"` and `retryAfterMs`. See [`.env.example`](.env.example).

---

## 🚀 Development Phases

### Phase 1: RFQ Matching Engine & Soroban Event Indexer
* **Goal:** Enable off-chain quote negotiation and track active Soroban contract states in real time.
* **Key Tasks & Deliverables:**
  * **WebSocket RFQ Server:** ✅ Bi-directional NestJS WebSocket Gateway for importers to broadcast RFQs and OTC desks to respond with rates.
  * **Soroban Event Listener:** ✅ Polls Soroban RPC for the escrow's `activated` and `settled` events, stores them in `OnChainContract` and pushes `forward_activated`/`forward_settled` to both parties.
  * **Database Layer:** Implement PostgreSQL database schema to store historical quotes, contract states, and user profiles.

### Phase 2: Real-time Alerting & Oracle Heartbeat Monitor
* **Goal:** Keep CFOs and desks informed of critical contract milestones and market volatility.
* **Key Tasks & Deliverables:**
  * **Notification Pipeline:** Dispatch automated alerts (Email via SendGrid, Push/Telegram) for:
    * RFQ acceptance
    * 24-hour maturity warnings
    * Settlement completions
  * **Oracle Discrepancy Monitor:** Track off-chain FX feeds against on-chain oracle reports to detect anomalies or stale prices early.

### Phase 3: Compliance Gateway & Automated Relaying
* **Goal:** Streamline institutional onboarding and provide zero-click transaction execution.
* **Key Tasks & Deliverables:**
  * **KYC/AML Gateway:** Middleware integrating Sumsub/Persona for corporate entity verification before trading access is granted.
  * **Auto-Settlement Relayer:** Automated NestJS Cron bot that calls `settle_forward()` on Soroban once a forward's maturity timestamp has passed. A first version is live: the relayer cron settles matured forwards when `ORACLE_RATE_SOURCE_URL` is configured.

## 🌐 Testnet Demo Deployment

The backend stack is defined in [`render.yaml`](render.yaml) (Render Blueprint): Postgres, Key Value (Redis) and this backend (Docker), all on the free tier. The web app, `equator-frontend`, is hosted on Vercel at [equatorfinance.vercel.app](https://equatorfinance.vercel.app).

| Component | Testnet value |
| --- | --- |
| Escrow contract | `CASEFKAL7EM4KTACG65TYCSGTZ3X3J7YDZR5J4236DW3BWWGTTSHSFHY` |
| Demo USDC (SAC) | `CCVUM2UDSMOFTA3NQC5G4MO7IHPRVBLSQMHENXFBWN7AVE3VVI437CAV` (asset `USDC:GDKG2P4355J443UZQCXRSH2C6PNPUOJBAQF4RSFFQUXUJXWC2ZD2WYXF`) |
| Oracle / relayer address | `GDIK4GY7TDRU62D2EMUDFVATTTMTG7M3QR5O4UN4ALAP36CUBT4VW7RA` |

The escrow was deployed with constructor args `--admin GBO23GJXJQOMEQX6S5YGEZGMBJA5WJPMHXGB6PBLCZJ5EHF6GIKM5XTC --usdc_token <Demo USDC SAC> --oracle <Oracle address>`, and NGN/USD, ARS/USD, COP/USD and BRL/USD are allowlisted via `set_currency_pair`. `ORACLE_SECRET_KEY` is set manually in Render (`sync: false`) and must be the secret for the escrow's configured oracle (`get_oracle`).

**Demo wallets.** The demo USDC is a testnet asset we issue, so wallets need a trustline and a minted balance before they can post margin. Run (requires the stellar CLI and the `equator-usdc-issuer` key):

```bash
scripts/demo-wallet.sh my-importer 100000
```

Import the printed secret into Freighter (network: Testnet), then use the importer and desk pages.

**Known demo limits.** Free Render services sleep after 15 minutes idle (first request takes ~30–60s, and the indexer/relayer crons pause while asleep). Settlement is skipped until `ORACLE_RATE_SOURCE_URL` is configured.
