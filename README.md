# EDMO 360 Campaign Planner — Connected University

A production-ready, governance-first admissions campaign planner built for **Connected University**. AI agents draft channel plans, ad copy, landing pages, and registration forms — **humans approve what matters**, and **every email verification gate, role check, compliance rule, and launch gate is enforced on the server**.

---

## Required External Services & Environment Setup

| Service | Required? | Purpose | Env Variables |
|---|---|---|---|
| **PostgreSQL (Neon)** | **Yes** | Persists users, sessions, campaigns, drafts, launches & audit logs | `DATABASE_URL` |
| **Email Provider (Resend *or* SMTP)** | **Yes** | Sends real 6-digit OTP + one-click verification link on signup | `RESEND_API_KEY` + `EMAIL_FROM` *(recommended)* **or** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` |
| **Groq LLM API** | Optional | Live AI generation for recommendations, ad copy, landing pages & chat intent parsing (falls back offline to `TemplateGenerator`) | `LLM_PROVIDER="groq"`, `GROQ_API_KEY`, `GROQ_MODEL` |
| **`.edu` Email Restriction** | Optional | Restricts registration to `.edu` domains only | `RESTRICT_TO_EDU_EMAIL="true"` |
| **Marketing Invite Code** | Optional | Requires a secret invite code when signing up with the `MARKETING` role | `MARKETING_INVITE_CODE` |

---

## Quick Setup (5 Commands or Fewer)

```bash
# 1. Install backend & frontend dependencies
cd backend && npm install && cd ../frontend && npm install && cd ..

# 2. Create env files and add DATABASE_URL, email API key, and optional GROQ_API_KEY
cp backend/.env.example backend/.env && cp frontend/.env.example frontend/.env

# 3. Push Prisma schema to PostgreSQL (Neon)
cd backend && npx prisma db push && cd ..

# 4. Run the test suite (19 unit + API integration tests)
cd backend && npm test && cd ..

# 5. Start API (port 4000) and frontend (port 5173)
cd backend && npm run dev    # Terminal A
cd frontend && npm run dev   # Terminal B
```

> **Note:** Never commit `.env` files or API keys. `.gitignore` already excludes them.

---

## How Real Email Verification Works

- No demo OTP codes or simulated inbox previews exist anywhere in the API or UI.
- On signup (`POST /api/auth/register`), the backend generates a cryptographically random 6-digit OTP + unique verification token (15-minute expiry, OTP stored as SHA-256 hash) and sends a real HTML email via **Resend HTTP API** or **SMTP (`nodemailer`)**.
- If email delivery fails or is unconfigured, the newly created user record is **rolled back** and the API returns `503 EMAIL_DELIVERY_NOT_CONFIGURED` so emails are never stuck unverified.
- Users can verify either by entering the **6-digit code** (`POST /api/auth/verify-email`) or by clicking the **verification link** in their inbox (`POST /api/auth/verify-email-link`).
- Unverified users are strictly blocked from all planner API endpoints (`403 EMAIL_NOT_VERIFIED`).

---

## Architecture Sketch

```mermaid
flowchart LR
  UI["React + Vite Frontend\n(Auth · Email Gate · 5-Step Planner · Chat Drawer)"]
  API["Express 5 REST API\n(TypeScript + Zod)"]
  MW["Security Middleware\nrequireAuth → requireVerifiedEmail → requireRole(MARKETING)"]
  MAIL["Real Email Service\nResend API or Nodemailer SMTP"]
  COMP["Compliance Engine\nChar Limits · Prohibited Promises · Email Consent"]
  GEN["TextGenerator Interface\nTemplateGenerator (default) | GroqGenerator"]
  DB[("PostgreSQL (Neon)\nvia Prisma ORM")]

  UI -->|"Bearer Token (JSON)"| API
  API --> MAIL
  API --> MW
  MW --> COMP
  MW --> GEN
  MW --> DB
```

---

## Channel Compliance Limits

| Channel | CPR | Headline / Subject Max | Description / Body Max |
|---|---|---|---|
| Google Search | `$32` | **30 chars** | **90 chars** |
| Meta (IG & FB) | `$24` | 40 chars | 125 chars |
| LinkedIn | `$45` | 70 chars | 150 chars |
| Retargeting Display | `$18` | 40 chars | 125 chars |
| Organic Social | `$8` | 80 chars | 280 chars |
| Email Nurture | `$5` | 60 chars | 300 chars |

Prohibited claim checks block text promising admission or guaranteed outcomes (e.g., *"guaranteed admission"*, *"100% placement"*, *"guaranteed salary"*, *"will definitely get in"*). Registration forms are blocked unless a **required email-consent checkbox field** with clear wording is included.

---

## Role-Based Access & Approval Gates

- **`MARKETING` (verified)**: Full access to Briefs, Recommendations, Drafts, Compliance Checks, Launch, Audit Log, and Agent Chat.
- **`ADMISSIONS_ADVISOR`**: Blocked in both UI and API (`403 FORBIDDEN_ROLE`), and every unauthorized attempt is recorded as `ACCESS_DENIED` in the Audit Log.
- **Launch Gate**: Campaigns can only launch (simulated per assignment specification) when every asset is approved and re-passes server compliance checks. Once launched, edits/deletions are locked (`409 CAMPAIGN_LOCKED`).

---

## Tests

Run `cd backend && npm test` to run **19 tests** (Vitest + Supertest):
- **11 unit tests**: character limits, prohibited admission/outcome claims, email-consent validation, `TemplateGenerator` CPR math & compliance, `GroqGenerator` fallback, and chat prompt parsing.
- **8 API integration tests**: unauthenticated `401`, real email verification gate (no leaked OTP in API response!), one-click link token verification & non-reuse, `ADMISSIONS_ADVISOR` `403` enforcement + `ACCESS_DENIED` audit log, plan/draft/compliance/launch gates, post-launch lock, and confirm-gated chat execution.

---

## Deployment

- **Database**: Neon PostgreSQL (`DATABASE_URL`).
- **Backend**: Deploy `backend/` to Render, Railway, or Fly.io (`npm run build`, start `npm start`). Set `DATABASE_URL`, `CLIENT_URL`, `NODE_ENV=production`, `RESEND_API_KEY` + `EMAIL_FROM` (or SMTP vars), `LLM_PROVIDER`, and `GROQ_API_KEY`.
- **Frontend**: Deploy `frontend/` to Vercel (includes `vercel.json`). Set `VITE_API_URL` to your deployed backend URL (e.g., `https://your-api.onrender.com/api`).

---

## AI Coding Tools Disclosure

AI coding assistance (Google Antigravity) was used to scaffold project files, design the Prisma schema, build Express routes, real email delivery integration, React components, Vitest/Supertest tests, and documentation. All server-side enforcement rules, role gates, compliance checks, and builds were reviewed and verified.
