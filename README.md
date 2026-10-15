# Nexus Hybrid Network & Cybersecurity Management

This project preserves the original personal-site animated React interface (`src/App.tsx`, `src/index.css`) and its original navigation and theme engine, replacing its hosted-service calls with an Express/MySQL API. The former Database Center navigation entry now opens Network Operations.

**This is a local development implementation, not a certified enterprise SIEM or production-ready network controller.** Manual and demonstration records are explicitly distinguished from real measurements. SNMPv3, NetFlow collectors, automatic vulnerability scanners, real firewall deployment, external email/Slack alert delivery, distributed MFA session storage, and production deployment hardening are not included. No live network access is performed unless the operator explicitly enables the ICMP collector and authorizes targets. A full end-to-end MySQL test must be run on the user's machine.

## Project layout
- `src/App.tsx`: original animated backgrounds, color themes, navigation, personal pages and original security dashboard.
- `src/NexusAI.tsx`: original assistant UI, with real backend AI calls replacing hardcoded response generation.
- `src/components/NetworkOperations.tsx`: device inventory, topology, incident explorer, reports, metrics, policy drafts, tickets, audit.
- `server/index.cjs`: local API, RBAC, MFA, device/incident/policy/ticket routes, ingestion endpoints.
- `server/icmp-collector.cjs`: explicitly enabled polling of approved devices only.
- `database/02_hybrid.sql`: additive schema; does not drop existing tables.
- `lab/`: isolated, intentionally vulnerable educational demo with separate DB and separate loopback server.

## Setup (Windows / VS Code)
1. Extract ZIP. Open the folder **containing `package.json`** in VS Code. There is no nested `sql-lab-repaired` folder.
2. MySQL Workbench: execute `database/02_hybrid.sql` on your local MySQL Server. It creates `nexus_cybersecurity_db` if missing and adds tables without deleting records.
3. Copy `.env.example` to `.env`, then enter your actual MySQL username and password. Keep `.env` private. Generate a long random `INGEST_API_KEY` if you will use collector APIs. Never commit `.env`.
4. Run `npm install`, `npm run verify`, then `npm run build`. The frontend build requires working network access to install dependencies. The TypeScript compiler and JavaScript syntax checks were run during preparation, but the Vite bundle and real MySQL operations were **not** executed in the authoring environment.
5. Terminal 1: `npm run server`. Terminal 2: `npm run dev`. Visit the Vite URL, normally `http://127.0.0.1:5173/`. Health check: `http://127.0.0.1:3001/api/health`.
6. Create an account using **Sign In → Create account**. Use a password at least 12 characters. Sign in; add the displayed MFA secret to an authenticator app and enter its current six-digit code. MFA is mandatory before receiving an authenticated session.
7. To assign your first SuperAdmin, stop the backend if needed and run `node server/promote-admin.cjs your-registered-email@example.com` from the project root. Restart or sign out/sign in. No public self-promotion API exists.
8. Network Operations → Devices: sign in as SuperAdmin or SecurityAnalyst, add a device, then refresh. `source=manual` is not a live discovery claim. Use Topology to link registered devices; use Incidents to log and export events. Auditor and SuperAdmin can view the audit log.

### Optional live ICMP availability checks
Only run on devices/networks you own or administer. To enable a device, in Workbench set `monitoring_enabled=1` for its ID after authorizing that device. Set `ENABLE_ICMP_MONITORING=true` in `.env` and run `npm run collector` in a third terminal. The collector polls only approved rows, max 100, once per minute, using OS `ping` without shell interpolation. Availability and latency are tagged `source=icmp`. SNMP and bandwidth metrics require an external approved collector to post to `/api/ingest/metrics` with the bearer token from `INGEST_API_KEY`.

### Optional syslog adapter / API collector
`POST /api/ingest/syslog` accepts a validated JSON event (`severity_level`, `signature_rule`, `source_ip`, `event_code`, `message`) and an `Authorization: Bearer <INGEST_API_KEY>` header. This is an ingestion API, **not** a UDP syslog listener. An external authorized collector must parse and forward syslog messages. Do not send this token to the browser.

### Optional Nexus AI
Set `AI_API_KEY` and, if needed, `AI_MODEL` / `AI_API_URL` in `.env`. The assistant sends questions to the backend, which contacts the configured AI provider. Without a configured provider, it displays an explicit unavailable message instead of generating canned answers. AI is not authorized to make network changes.

### Isolated SQL Injection Lab
1. In Workbench, execute `lab/01_lab_schema.sql` to create **a separate database** named `nexus_training_lab`.
2. Create the restricted `nexus_lab` MySQL account as described in the lab SQL comments; enter its password in `LAB_DB_PASSWORD`.
3. Run `npm run lab` and visit `http://127.0.0.1:3010`.
4. This demo intentionally contains unsafe SQL only inside `lab/server.cjs`. Never expose port 3010 publicly or grant the lab user access to the main Nexus database.

### Security notes
- Passwords are bcrypt-hashed; session identifiers are stored as SHA-256 hashes and sent via HTTP-only, SameSite=Strict cookies.
- Account lockout, request throttling, parameterized SQL, route-level RBAC, and CSP headers are present.
- MFA enrollment is TOTP-based. For production, add encrypted MFA secret storage, recovery codes, secure backup, a persistent challenge store, HTTPS reverse proxy, CSRF defenses, stronger log retention controls, a least-privilege MySQL account, and automated integration tests.
- Policy edits create database drafts only. **No physical firewall is modified.**
- Audit logs have no update/delete API, but true immutability requires database privileges and tamper-evident external archival.
- CSV export is filtered client-side; PDF export uses the browser's Print / Save as PDF feature.

## Known validation boundaries
- PASS: TypeScript static type-check with available dependency types; JavaScript syntax checks; removal scan for unwanted service references; original animation engine present.
- NOT VERIFIED HERE: fresh `npm install`, Vite production bundle (Linux environment lacks a compatible native Rolldown binding), real MySQL migrations and CRUD, live ICMP responses, authenticator enrollment, and external AI service connectivity.
- This package is a **substantial integrated development build**, not a claim that every enterprise integration is finished. Run the tests above before replacing any working installation.
