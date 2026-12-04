# Theodic

> Personal super-agent. Governed ERP harness. Approved before action.

**Hong Kong SME AI Operating System.** Theodic pairs a personal AI workspace, editable long-term memory, and 8 enterprise IM channels on top with a deterministic governance harness underneath. Routine extraction, Office parsing, and calculations clear locally; exceptions, external emails, and ERP writes wait for human sign-off.

- Keep Xero, ABSS, Odoo and Excel as they are
- 51-table Forced RLS & tamper-evident Outbox
- English, 繁體中文 & 简体中文 native workbench

Live Sandbox: [https://aios-demo.hk-demo.workers.dev](https://aios-demo.hk-demo.workers.dev)
Contact: [hello@theodic.com](mailto:hello@theodic.com)

## Works across your ERPs, channels & office tools

- Xero
- ABSS
- Odoo
- ERPNext
- Excel & CSV
- WhatsApp Business
- WeCom
- Feishu / Lark
- DingTalk
- Slack
- Microsoft Teams
- LINE
- SMTP Email
- DOCX / XLSX / PDF
- Tauri 2 Desktop

## The operational gap

### Every thread is stitched by hand, and plain AI is too risky for real books.

Across Hong Kong's 92,307 trading and logistics SMEs, 94.0% of mid-sized teams still lack full ERP integration, leaving clerks at HK$21,226 a month copying between chat threads, scanned PDFs, and spreadsheets.

A typical order case today: Read chat & PDF, Check SKU & sheet, Re-key into ERP (~8 min Manual handling per case before automation; 94% Mid-sized HK SMEs lacking full ERP automation).

1. **Channel & unit mismatches.** Cases, boxes, and units drift across scanned PDFs, Excel tables, and mid-thread WhatsApp revisions.
2. **Silent hallucinations & runaway tokens.** Generic chatbots invent unverified numbers without source coordinates and burn budgets repeating full prompts.
3. **Duplicate writes & send accidents.** A dropped network reply or unguarded agent retry can create double ERP invoices or send emails twice.
4. **Prompt injection & unmanaged memory.** Untrusted vendor files or chat messages can hijack loose agents unless system rules and user memory stay strictly separated.

Theodic gives every employee a personal AI workspace while enforcing non-bypassable database, approval, and outbox rails underneath.

## Platform architecture

### Daily agility on top, enforced controls underneath.

Built across 49 Python backend modules and 134 TypeScript interface files: everything employees expect from a modern assistant, backed by deterministic enterprise guardrails.

1. **01 Personal Workbench & Editable MEMORY.md (Workspace & Memory).** Each seat gets a native messaging workspace, /memory editor, and file-first MEMORY.md isolated in Zone 1.2 (<=1,200 tokens) with zero per-turn extraction calls, 1-click Undo snapshots, and permanent wipe support. Highlights: MEMORY.md, 1-Click Undo, MCP Calendar / Zoom.
2. **02 8-Channel Hub, Slash Tools & Office Suite (Channels & Documents).** Verified webhooks connect WhatsApp Business, WeCom, Feishu/Lark, DingTalk, Slack, Teams, Telegram, and LINE. Built-in tools handle /calc, /csv, /find, /web, /knowledge, and sandboxed DOCX/XLSX/PPTX/PDF analysis plus trilingual /report exports. Highlights: 8 IM Channels, Office + OCR, /report PDF.
3. **03 Tauri 2 Desktop Shell & Governed CUA (Desktop & Local CUA).** Native macOS .dmg and Windows .msi harness holding zero local model keys (OS Keychain short-lived device token only), global CmdOrCtrl+Escape emergency kill switch, single-window allowlists, and GREEN / YELLOW / RED confirmations. Highlights: Tauri 2 Native, Zero Local Keys, Kill Hotkey.

## How a turn executes

### Five deterministic stages from intake to verified receipt.

Every turn passes through deterministic intake, FinOps caching, boundary & policy gating, digest locking, and post-write verification—keeping token overhead low while never letting unverified actions touch your books.

1. **Intake Lock.** Every file, sheet, and message is hashed before anything runs. Theodic records a SHA-256 fingerprint plus page pixel coordinates, spreadsheet cells, or channel metadata for incoming POs, Office files, and IM webhooks so every figure traces back to its exact source.
2. **FinOps Route.** Deterministic local checks and L1 cache before calling heavier models. A <2 ms EffortRouter handles zero-cost / commands and memory captures locally, checks the L1 response cache (49.75x speedup), clears routine OCR on CPU, and runs pure httpx multi-provider failover (deepseek-flash / deepseek-v4-pro) with byte-invariant KV prefixes.
3. **Policy Queue.** Work-boundary firewall and non-self-approval review queue. Off-topic automation triggers deterministic L1 nudge / L2 deny / L3 redacted PDPO escalation (99.25% accuracy), while business write proposals enforce strict separation of duties—submitters can never approve their own records.
4. **Digest Outbox.** SHA-256 digest locks and Reserve-First Outbox stop duplicate sends. Every approval signs the exact JSON payload hash (plan_digest, 900 s TTL). Any post-approval edit invalidates execution, while aios_external_action_outbox guards ERP writes, SMTP emails, and Zoom bookings against retry duplicates.
5. **Read-Back & RLS.** Read-back receipt verification across 51 Forced-RLS tables. Workers write once inside PostgreSQL advisory-locked / SKIP LOCKED transactions, read back the ERP or SMTP receipt to verify exactly one record landed, and append an Ed25519 / AES-256-GCM entry with OpenTelemetry tracing.

### Interactive optical & continuity studio

Inspect the live WebGL2 lens refraction, fluted privacy veil, draggable cubic Bézier topology, 7×7 pixel loupe, 900px 3-plane cards, and magnetic vector lattice powering the workspace.

1. **Liquid glass capsule lens:** Rounded-capsule distance field with analytical edge gradients, 1.12 / 1.00 / 0.88 RGB dispersion, dual-direction Fresnel rim highlights, and offset shadow.
2. **Fluted ribbed glass veil:** Fixed vertical periodicity refracting covered slices horizontally via cos(phase * 2π) with vertical soft-focus and ridge micro-glints beside sharp text.
3. **Elastic node-graph wires:** Drag any stage node freely; locked horizontal handles prevent tangent kinks at any angle while signal packets glide uniformly and fade at both ports.
4. **7×7 optical pixel loupe:** Inspects the 7×7 pixel grid around the pointer inside a circular magnifier with hairline grid dividers, dual black/white reticle, and live Hex capsule.
5. **3-plane spatial depth card:** 900px preserve-3d hierarchy lifting base plate (0px), mid geometry (34px), and foreground copy (56px) with counter-shifting mid-layer cast shadow.
6. **Magnetic dot-matrix lattice:** Uniform Canvas matrix computing Gaussian radial repulsion along unit vectors from the pointer while smoothly scaling dot radii and shifting to sky blue.

Supports sales & purchase orders, shipment updates, SMTP customer follow-ups, Zoom meeting booking, and spreadsheet/document verification.

## The non-negotiable safety boundary

### Drafts & gated tools only. Sealed SOUL.md & human approval.

1. System identity and safety boundaries live in a maintainer-sealed SOUL.md. Even tenant admins and prompts receive 403 SYSTEM_POLICY_IMMUTABLE if attempting edits.
2. Nothing touches your live ERP, external email recipients, or desktop GUI actions (RED tier) without an explicit sign-off from someone other than the submitter.
3. Personal reminders and MEMORY.md live in untrusted XML Zone 1.2—isolated from system policies and purgeable permanently at any time.

## Governance & engineering proof

### Built for regulated teams that need provable control.

1. **Zero migration & pure-httpx FinOps routing.** Runs beside Xero, ABSS, Odoo, ERPNext, and Excel via API or CSV. Direct httpx + pydantic adapters remove litellm supply-chain risk while enforcing tenant region locks and soft-budget Flash step-down.
2. **44/44 anti-poisoning & work-boundary defense.** Blocks hidden instructions inside vendor documents, .env/.ssh path escapes, secret leakage, and MEMORY.md poisoning before prompts assemble—verified at 100% block recall (44/44) with zero false positives.
3. **51-table Forced RLS & Ed25519 audit ledger.** PostgreSQL 16 ENABLE + FORCE ROW LEVEL SECURITY isolates every tenant and subject across all 51 tables, paired with append-only telemetry and encrypted HK PCPD / GDPR / PIPL audit records.
4. **Reserve-First Outbox & 15s SSE session guard.** Pre-dispatch reservations (RESERVED -> DISPATCHING -> SUCCEEDED / UNKNOWN) block double sends across ERPs, SMTP emails, and Zoom, while suspended staff tokens drop live streams within 15 seconds.

## Role & warehouse access control

### Every seat sees and executes only what its role allows.

Multi-warehouse RBAC, PostgreSQL Forced RLS, and optional OPA policy gates govern orders, external sends, memory, and provider residency—with instant 403 ACCESS_CHANGED enforcement.

| Capability | Clerk / Operator | Manager | Admin / Legal |
| --- | --- | --- | --- |
| Edit personal MEMORY.md & use /memory | Yes (own scope) | Yes (own scope) | No cross-user peek |
| Submit POs, docs, emails & IM tasks | Yes | Yes | No |
| Approve ERP drafts & external Outbox sends | No | Yes, except own cases | No |
| Trigger RED-tier desktop CUA actions | Explicit token + Esc kill | Explicit token + Esc kill | Policy config only |
| Configure RBAC, FinOps quotas & residency | No | No | Yes |
| Review sealed audit & L3 PDPO escalations | Own cases only | Dept cases & L3 routing | Yes (PII redacted) |

Default separation-of-duties matrix. Roles, warehouses, and escalation paths are configurable per tenant.

- **Separation of duties.** Submitters and automated agents never self-approve financial or external side effects.
- **Warehouse & field isolation.** Scope staff strictly to assigned warehouses, buyers, prices, and allowed AI providers/regions.
- **Balanced privacy escalation.** Off-topic L1 nudges and L2 denials stay private; only repeated L3 patterns notify reporting chains with scrubbed transcripts.

## Outcomes

- **100%:** Adversarial & MEMORY.md poisoning recall (44 / 44 probes blocked · 0 false positives)
- **99.25%:** Work-boundary classifier accuracy (20,000 concurrent evaluations · 16 threads)
- **50x:** L1 response speedup via Zone 1 KV cache (49.75x measured · 85.31% tool token cut)
- **-42%:** Monthly ops cost vs. 1 HK accounting clerk (15 mixed seats HK$12,396 vs. HK$21,226/mo)

## Pricing & deployment tiers

### Start small on POs, or deploy full AIOS across every seat.

Every tier runs seamlessly with your existing ERP—either billed via predictable 5h/7d workspace pools with automatic low-cost Flash continuity, BYOK enterprise keys, or turnkey on-premise hardware.

1. **Tier 0 · Entry Wedge — PO OCR Intake Desk.** Bounded invoice & PO workbench: local CPU Tesseract first, tight pixel visual crops only on conflicts, zero-VLM clean path.
   - Cloud Starter (5 seats · 3,500 pages/mo): **HK$3,800–4k/month**
   - Per-seat flexible rate: **HK$760/seat/mo**
   - Or prove value first via a HK$4,000 diagnosis & HK$10,000 benchmark
2. **Tier 1 · Recommended Core — Core AIOS Cloud.** Personal super-agent, MEMORY.md, 8 IM channels, Office/PDF suite, slash tools & MCP Calendar/Zoom with seamless Flash step-down.
   - Lite / Pro / Crown (8–15 seats) **HK$6.2k–11.8k HK$9.8k Pro /mo**
   - Per-seat Pro or BYOK license **HK$653 BYOK HK$4.8k/mo**
   - 5h & 7d reasoning windows step smoothly to Flash—never a hard cutoff
3. **Tier 2 · Desktop & Local — Desktop CUA & On-Prem.** Adds signed Tauri 2 macOS/Windows desktop app, OS Keychain device tokens, CmdOrCtrl+Escape kill switch & local CUA workflows.
   - Lite / Pro / Crown (8–15 seats) **HK$11.8k–22.8k HK$18.8k Pro /mo**
   - Per-seat Crown or BYOK license **HK$1,253–1,520 BYOK HK$8.8k/mo**
   - Mix freely with Tier 1 seats per department role

**Mixed-Seat Benchmark & Staged Pilot:** Equip a 15-person SME for HK$12,396/mo (42% less than 1 HK clerk). Combine 12 Tier 1 Pro seats (HK$653/seat) for routine warehouse/ops and 3 Tier 2 Crown CUA seats (HK$1,520/seat) for finance Leads. Prefer milestone proof before monthly rollout?
- Stage 1 · Workflow diagnosis + historical validation HK$4,000 + HK$10,000
- Stage 2 · Bounded live pilot + ERP connector setup HK$25,000 + HK$15,000

**Turnkey On-Premise Localization (Zero-Cap):** Two-cable drop-in appliances with 3-year OEM warranty. Keep databases, OCR, or 100% of open-weight inference inside your HK office network with FileVault/LUKS2 encryption and zero 5h/7d cloud limits.
- L1 Hybrid Box (Mac mini M5 Pro 24GB · local RLS/OCR): HK$38k–75k
- L2 Offline Box (Mac Studio Ultra 256GB / RTX PRO 6000): HK$188k–298k
- L3 Air-Gapped Intranet (Dual GPU · Ed25519 USB updates): Up to HK$468k

All prices in Hong Kong dollars (HKD). Staged one-time onboarding totals HK$54,000 when commissioned standalone; cloud seat plans adjust flexibly month to month.

## Operating principles

### Practical intelligence that keeps staff in charge.

- **Better work for clerks.** Zero repetitive data re-entry on clean paperwork so experienced staff focus on supplier negotiations, pricing disputes, and customer care.
- **Open verification & SME clinics.** Publicly inspectable governance design, HK PCPD-aligned controls, and hands-on workflow clinics tailored for Hong Kong trading houses.
- **Strict data residency & zero lock-in.** Keep your existing accounting books untouched, swap model providers freely, or run air-gapped offline when compliance requires it.

## Founding & engineering team

### Built by a four-member team from HKUST.

We engineered all 49 Python modules, 134 TypeScript interface files, PostgreSQL 51-table RLS, and the HK edge stack in-house before external commercial scale-up.

- **01 · Lau Hoi Yiu** (HKUST MGMT · Y4) — Founder & CEO · Strategy & Commercialization. Previously at Goldman Sachs (PWM, GS AI & Copilot workflow integration) and PwC (governed AI audit & compliance); led Project Melo AI-5000 enterprise engagement.
- **02 · Zheng Botao (Rex)** (HKUST MAEC · Y3) — Co-Founder, R&D · System Architecture & AIOS Lead. Automated extraction on 150+ IPO filings at SDIC Securities (-70% time) and audit RPA at BDO (-60% time); architected Theodic's 49-module Python core (23,198 LOC) & HK edge stack.
- **03 · Chen Haofeng Michael** (HKUST MATH (CS) · Y3) — Co-Founder, R&D · Policy & Verification Lead. Researches algorithmic accountability and human-AI exception handoffs; co-designs separation-of-duties rules, sealed SOUL.md isolation, and 44/44 adversarial safety drills.
- **04 · Sun Yiping** (HKUST CSE · Y1) — Software Engineer · Full-Stack Workbench & UX. Created open-source RTSBuilding mod (130K+ downloads, 90 GitHub stars) and LexiLamp tutoring app; builds Theodic's trilingual Next.js UI (69,677 LOC), Tauri 2 shell & CUA sandbox.

## Contact

### Test Theodic on your own workflow.

Start with a workflow diagnosis or explore the live Hong Kong sandbox behind our Cloudflare Workers VPC gate. We map how orders, emails, and approvals move across your team today.

- Book a workflow diagnosis: [hello@theodic.com](mailto:hello@theodic.com)
- Open live sandbox: [https://aios-demo.hk-demo.workers.dev](https://aios-demo.hk-demo.workers.dev)

---

Connecting intelligence with the way industries work.

© 2026 Theodic · Hong Kong SAR
Plain text: index.md · index.zh-HK.md · index.zh-CN.md
