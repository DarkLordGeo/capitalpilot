# CapitalPilot — Financial Operations Agent (Hackathon Demo)

> **DEMO ENVIRONMENT.** All data is fictional. Bank connections and compliance checks are simulated. No real transaction is ever executed, and approvals do not authorize real transfers.

You describe a financial operation in plain language. CapitalPilot works out what you mean, runs the specialized skills it needs (deterministic Decimal calculations), flags risks, simulates compliance checks, sets up the approval chain and generates downloadable artifacts such as an ISO 20022-style pain.001 file.

## Scenarios (seeded company: Meridian Global B.V.)

| | Request | What you get |
|---|---|---|
| A | *Pay €4.2 million to our supplier in Germany next week. Our bank has a €1 million transfer limit.* | Extracted details, clarifying questions, bank constraints, a limit-exception plan instead of splitting the payment, a liquidity shortfall warning, simulated screening, risk score, approval chain (Treasurer → CFO), pain.001 XML and an execution plan |
| B | *Compare these three corporate loan offers for $25 million.* | Interest, fees, total repayment, monthly payment, effective annual rate (IRR including fees), balance chart, recommendation, CSV downloads |
| C | *Analyze our current liquidity and tell me whether we can cover our upcoming obligations.* | Balances across 3 banks, obligations, receipts, a 45-day projection, shortfall detection, recommended actions |
| D | *Estimate the cost of converting €2 million into USD.* | Mock mid rate, 4 provider quotes, spreads and fees, the best quote, a cost chart |

## Architecture

```
frontend/  React + TypeScript + Tailwind + shadcn-style UI (Radix) + Lucide + Recharts
backend/   FastAPI + Pydantic
  app/agent/        interpreter (intent + entity extraction), orchestrator (plans and runs skills)
  app/skills/       independent skills with input/output schemas, validation, status and errors
  app/services/     payment, loan, treasury, FX, risk engine, compliance simulator,
                    approval service, document intelligence, mock bank adapter, pain.001 generator
  app/repository/   storage port + SQLite document store + deterministic seed (swap for PostgreSQL)
video/     product film source (HTML/CSS/JS rendered frame by frame) and the rendered MP4
```

The orchestrator only coordinates. All money math lives in backend services and uses `Decimal`; the React components only display it. The audit trail is hash-chained (`/api/audit`). A fixed demo date (2026-12-07) keeps every scenario reproducible.

## Run

```bash
# backend
cd backend && pip install -r requirements.txt
uvicorn app.main:app --port 8000

# frontend (proxies /api to :8000)
cd frontend && npm install && npm run dev   # http://localhost:5173
```

Tests: `cd backend && pytest -q` (API + deterministic scenario tests).

To reset data, go to Settings & audit → Reset demo data, or `POST /api/demo/reset`.
