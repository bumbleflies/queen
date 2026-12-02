# 2026-12-02 — Each intake reads only its own mailbox; queen never ingests its own mail

## Problem

A receipt forwarded to `expenses@` (Porkbun, filed as a claim) also appeared as a
bill under Finanzen → Belege, and queen posted its bills confirmation into that
thread even though the mail was addressed to `expenses@`.

Both intakes run with the same Google credential, which reads both mailboxes. The
expense query was already scoped with `to:<mailbox>`, but the bill query was a
bare `has:attachment newer_than:14d`. So every mail with a PDF in that account —
including a founder's private receipt sent to `expenses@` — was also filed as a
vendor bill. The confirmation reply then correctly went to `bills@` (the bill
intake's own mailbox), which made it look as if the expense intake had answered
in the wrong thread.

## Solution

- **Recipient filter on the bill query.** `runBillIntake` now asks Gmail for
  `to:<QUEEN_BILLS_MAILBOX> has:attachment newer_than:…`, mirroring the expense
  intake. Mail addressed to `expenses@` can no longer become a `Bill`, and a
  founder's private receipt is never filed under the receipts year folder as a
  vendor invoice.
- **Marker on everything queen sends.** `buildRawMail` always sets
  `X-Queen-Mail: 1`, plus RFC 3834 `Auto-Submitted` (`auto-replied` for a
  threaded answer, `auto-generated` otherwise). This covers both intake
  confirmations and the payout release mail.
- **Own-mail guard in both intakes.** `isQueenMail` (GmailService) reads the
  `X-Queen-Mail` header; `runBillIntake` and `runExpenseIntake` skip such a
  message before reading attachments and count it as `own` in the run result. A
  queen confirmation can therefore never become a bill or a claim, and never be
  answered again. The marker is queen-specific on purpose: `Auto-Submitted` is
  not used for the decision, because a vendor's transactional mail may set it
  and still be a real invoice. A human reply in the same thread has no marker, so
  a founder attaching a missing receipt to the confirmation is still ingested.
- The cron log line for both passes includes `own=N`.

## Files changed

- `src/server/services/GmailService.ts` — `X-Queen-Mail` + `Auto-Submitted` in
  `buildRawMail`, `isQueenMail`, tests in `services/__tests__/gmailSend.test.ts`.
- `src/server/jobs/billIntake.ts` — `to:` query, own-mail skip, `own` counter.
- `src/server/jobs/expenseIntake.ts` — own-mail skip, `own` counter.
- `src/server/cron/billIntake.ts` — `own=` in both log lines.
- `src/server/jobs/__tests__/{billIntake,expenseIntake}.test.ts`,
  `helpers/intakeFixtures.ts` (extra headers on a fake mail).
- `AGENTS.md`, `.env.example` (`QUEEN_EXPENSE_MAILBOX`), this log.

## Verification commands

```bash
NODE_ENV=development npx vitest run \
  src/server/services/__tests__/gmailSend.test.ts \
  src/server/jobs/__tests__/billIntake.test.ts \
  src/server/jobs/__tests__/expenseIntake.test.ts \
  src/server/jobs/__tests__/billIntakeMail.test.ts
npm run lint && npm run typecheck && npm run typecheck:server && npm test
```

## Success criteria

- A PDF mailed only to `expenses@` creates an `ExpenseClaim` and no `Bill`.
- A message carrying `X-Queen-Mail: 1` is skipped by both intakes (`own`),
  writes nothing and is not answered.
- A vendor mail that carries `Auto-Submitted` is still ingested (it may be a
  real invoice).
- A normal vendor mail and a founder's forwarded receipt behave exactly as
  before.
- A human reply that attaches a new PDF in a confirmation's thread is still
  ingested (the guard is header-based, not text-based).

## Known issues / follow-ups

- The already-imported Porkbun bill and its Drive copy are data, not code: hide
  the bill with **Ignorieren** on the Belege tab. The claim from `expenses@`
  stays the authoritative document.
- Mails sent before this change carry no `X-Queen-Mail` header. They cannot be
  re-ingested by accident today because the confirmations have no attachment;
  only new mail gets the marker.
