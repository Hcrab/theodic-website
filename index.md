# Theodic

> Read every order. Check every field. Approve every draft.

**For Hong Kong SMEs.** Theodic turns the purchase orders, WhatsApp messages and emails your team already handles into audited ERP drafts. A person approves each one before anything is written, and your existing systems stay exactly as they are.

- Runs alongside your existing ERP
- Drafts only, with human sign-off
- English, 繁體中文, 简体中文 workbench

Contact: [hello@theodic.com](mailto:hello@theodic.com) · Book a diagnosis

## Works with the tools you already use

- Xero
- ABSS
- Odoo
- ERPNext
- Excel
- WhatsApp
- Email
- PDF & photos

## The operational gap

### Every order is still checked by hand, and plain AI is too risky for your books.

A typical case today: read the order, check SKU & price list, re-key into ERP. That takes about 8 min per case, done by hand today.

1. **Pack-unit mismatches.** Cases, boxes and units get mixed up between the buyer's document and your catalogue.
2. **Orders that change mid-thread.** A quantity gets revised in a chat message after the PDF has already been sent.
3. **Silent AI mistakes.** A general-purpose AI model can invent a number without telling you, and the error reaches your ledger.
4. **Duplicate entries.** A dropped connection and a retry can write the same order into your ERP twice.

Theodic handles the clean, routine orders and stops every exception for a person to decide.

## How it works

### Five checked stages, from incoming document to verified ERP draft.

Clean orders clear local text recognition and arithmetic checks without calling a vision model. Only disputed or uncertain fields get a second look and a human decision.

1. **Intake Lock.** Every file is recorded before anything is read. Theodic stores a fingerprint of each incoming PDF, photo or message, plus the exact position of every value on the page. Any figure can be traced back to its source.
2. **Confidence Route.** Local checks first. A second look only when values disagree. Text recognition and row arithmetic run locally. If a field is uncertain or does not add up, only a small crop of that area is sent for a visual check, with at most four checks per document.
3. **Policy Queue.** The right person reviews, and nobody approves their own work. Role and row-level permissions decide who can see and change each field. The person who submitted a case can never be the one who approves it.
4. **Digest Lock.** Approval is tied to the exact numbers that were approved. The manager's sign-off is bound to a locked fingerprint of the draft. If a quantity or price changes afterwards, the approval no longer matches and the draft stops.
5. **ERP Read-Back.** Written once, then read back to confirm. Theodic writes the approved draft into your ERP, then reads the receipt back to confirm there is exactly one matching record. If anything looks wrong, it stops and flags it.

Covers sales orders, shipment updates, invoices and contract checks.

## The safety boundary

### Drafts only. Never payments. A person signs off on every record.

1. Theodic never sends payments or dispatches goods on its own.
2. Nothing reaches your ERP without an approval from someone other than the submitter.
3. Every write is read back and kept in a signed, tamper-evident log.

## Governance

### Built for teams that need strict control of their books.

1. **No system migration.** Connects by API or CSV alongside Xero, ABSS, Odoo and Excel. Your accounting setup stays as it is.
2. **Instruction and format firewall.** Ignores instructions hidden inside documents, accepts only strictly defined fields, and keeps each company's data separate.
3. **Tamper-evident audit trail.** Every AI proposal and human sign-off is encrypted, signed and chained, in line with Hong Kong PCPD guidance on AI.
4. **Safe against duplicates.** Exclusive job locks and post-write checks mean a dropped connection never creates a double order.

## Permissions

### Everyone sees and does only what their role allows.

You decide who can submit, correct and approve each kind of record. Role and row-level permissions control who can see and change each field.

| What each role can do | Clerk | Manager | Admin |
| --- | --- | --- | --- |
| Submit orders and messages for checking | Yes | Yes | No |
| Correct fields flagged for review | Own cases | Yes | No |
| Approve a draft for the ERP | No | Yes, except own submissions | No |
| See prices and customer terms | Assigned customers | Yes | Yes |
| Set roles and approval rules | No | No | Yes |
| Read the audit log | Own cases | Yes | Yes |

Example setup. Roles and limits are configured for each company.

- **No self-approval.** The person who submits a case can never be the one who approves it.
- **Field and row-level control.** Limit who can see or change prices, credit terms and individual customer records.
- **Every sign-off is recorded.** Each approval is kept in the tamper-evident log with who approved it and when.

## Outcomes

- **8 → 3 min:** Average handling time per case (Modeled, at a 12.5% exception rate)
- **0:** Vision-model calls on clean, routine orders
- **100%:** Of ERP drafts approved by a person before writing
- **3:** Workbench languages: English, Traditional and Simplified Chinese

## Pricing

### Prove it on your own past orders before you commit.

Three stages, each a separate decision. You only move to the next one when the results on your own orders justify it.

1. **Stage 1 · Diagnosis and validation** (one-time). We map how orders reach your team today, then run Theodic on your historical orders and show you the results side by side.
   - Workflow diagnosis: HK$4,000
   - Validation benchmark on your own historical orders: HK$10,000
2. **Stage 2 · Pilot and production setup** (one-time). A bounded live pilot in draft-only mode, with your staff approving every record. Then we connect your ERP for daily use.
   - Live bounded pilot: HK$25,000
   - Production ERP connector setup: HK$15,000
3. **Stage 3 · Managed service** (monthly, ongoing). We run Theodic for you day to day and keep it monitored and up to date.
   - Ongoing operations, ERP connectors and support: HK$4,000/month

All prices in Hong Kong dollars. Stages 1 and 2 are paid once and total HK$54,000. Stage 3 is HK$4,000 a month.

## What we stand for
### Practical AI that keeps people in charge.

- **Better work for clerks.** Less retyping, more time for customers and the exceptions that need judgment. Final approval always stays with your staff.
- **Open to every SME.** Free workflow clinics and operator guides, plus a free public tool to check AI audit logs.
- **Paperless and private.** Printed orders, faxes and filing cabinets become clean digital records, with client data kept protected.

## Team

### Built by a founding team from HKUST.

- **Lau Hoi Yiu** · Founder & CEO · Strategy and commercialization. Previously at Goldman Sachs (Private Wealth Management) and PwC, working on trade-order, compliance and audit workflows.
- **Zheng Botao** · Co-Founder, R&D · System architecture. Automated document extraction on 150+ IPO filings at SDIC Securities and built audit automation tools at BDO Consulting.
- **Chen Haofeng Michael** · Co-Founder, R&D · Policy and verification. Researches accountability in automated decisions and how authority is shared between people and AI.
- **Sun Yiping** · Software Engineer · Workbench and UX. Built an open-source Minecraft mod with 130K+ downloads and delivered a paid pilot for a business client.

## Contact

### Test Theodic on your own order workflow.

Start with a workflow diagnosis. We map how orders reach your team today and show where Theodic would save time.

Email [hello@theodic.com](mailto:hello@theodic.com) to book a diagnosis.

---

Connecting intelligence with the way industries work.

© 2026 Theodic · Hong Kong SAR
