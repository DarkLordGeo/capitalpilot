# CapitalPilot

Universal agentic financial-operations platform — **demo build (simulation)**.

Describe a financial operation in plain language; CapitalPilot extracts a typed request, plans which skills to run, calculates with deterministic Decimal code, flags risks, and routes sensitive actions through human approval before anything reaches a bank.

> All banks, accounts, counterparties, FX rates and watchlists are fictional fixtures. The interpreter is rule-based (swap-in point for an LLM). No money moves.

## Architecture

```
src/core/
  money.ts         Decimal money, rounding, formatting
  calc.ts          Calculation engine: annuity, amortization, IRR-based effective rate, FX, limit splitting
  extract.ts       Interpreter: intent + structured extraction (mock AI; same output types an LLM would produce)
  orchestrator.ts  understand → classify → extract → plan → gaps → run skills → calculate → risk → approve → respond
  adapters.ts      BankAdapter interface; mock API adapter + ISO 20022 file adapter; refuses unauthorized submits
  pain001.ts       pain.001.001.09 / .03 generator
  audit.ts         Append-only SHA-256 hash-chained audit log with verification
  iban.ts          ISO 13616 IBAN validation
  fixtures.ts      Simulated institutions, accounts, counterparties, rates, policies
src/skills/        Independent skills with validate/run/permissions; registered in a SkillRegistry
src/ui/            Conversational UI (Vite, no framework)
tests/             Calculation, extraction, audit and end-to-end orchestrator tests
```

Skills: Payment Planning · FX Analysis · Compliance Screening · Document Intelligence · Approval Workflow · Payment File Generation · Loan Comparison. Adding a skill = implement `Skill` and register it.

Controls: role-based approval chain by amount, dual control (initiator can't approve), ordered approvals, adapters reject submissions without full authorization, every step audited.

## Run

```bash
npm install
npm test
npm run dev
```
