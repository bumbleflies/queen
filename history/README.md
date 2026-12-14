# history/

Feature logs for queen, one file per shipped feature: `YYYY-MM-DD_feature-name.md`.

Each log records:

- **Problem**: why the feature was needed
- **Solution**: what was built
- **Files changed**: the main ones
- **Deployment results**: where it runs and what was verified
- **Verification commands**
- **Success criteria**
- **Known issues** and **future enhancements**

The repo is public. Logs must not contain customer data or company figures: no real amounts, balances or tax results.

The plans in `docs/plans/` say what was intended. These logs say what actually shipped.

| Date | Log | Release |
|------|-----|---------|
| 2026-10-06 | [First version: invoicing, Drive filing, bank reconcile](2026-10-06_queen-v1-invoicing-reconcile.md) | `queen-v0.2.0` – `0.9.0` |
| 2026-10-07 | [Accounting phase 1: ledger foundation](2026-10-07_accounting-ledger-phase1.md) | `queen-v0.10.0` |
| 2026-10-07 | [Ledger backfill UI](2026-10-07_ledger-backfill-ui.md) | `queen-v0.15.0` |
| 2026-10-07 | [Buchen page](2026-10-07_buchen-page.md) | `queen-v0.17.0` |
| 2026-10-08 | [Drive folder settings + booking dialog modal](2026-10-08_drive-folder-settings.md) | `queen-v0.19.0` |
| 2026-10-21 | [Receipts matched from the Verwendungszweck](2026-10-21_receipt-purpose-match.md) | `queen-v0.20.0` |
| 2026-10-21 | [Booking rules overview and JSON import](2026-10-21_booking-rules-admin.md) | `queen-v0.20.0` |
| 2026-10-21 | [Finanzen inbox UX](2026-10-21_finance-inbox-ux.md) | pending |
| 2026-10-22 | [Booking automation and available money](2026-10-22_booking-automation.md) | pending |
| 2026-10-22 | [Receipt-first booking and learned rules](2026-10-22_receipt-first-booking.md) | pending |
| 2026-10-22 | [Invoices imported as paid without a bank payment](2026-10-22_unassigned-payments.md) | pending |
| 2026-10-22 | [Sign-in links for people without a Google account](2026-10-22_accountant-invite-login.md) | pending |
| 2026-11-03 | [Hourly bill intake and its confirmation mail](2026-11-03_bill-intake-hourly-mail.md) | pending |
| 2026-11-17 | [Bill intake replies in each mail's own thread](2026-11-17_intake-threaded-reply.md) | pending |
| 2026-11-17 | [Distinguishable rule/receipt conflict labels](2026-11-17_rule-receipt-conflict-label.md) | pending |
| 2026-11-23 | [Founder expenses: payout, QR and settlement](2026-11-23_founder-expenses.md) | pending |
| 2026-11-24 | [Expenses inside Finance](2026-11-24_expenses-in-finance.md) | pending |
| 2026-11-26 | [Founder registry JSON import](2026-11-26_founder-json-import.md) | pending |
| 2026-11-26 | [Claim review feedback and compact actions](2026-11-26_claim-review-feedback.md) | pending |
| 2026-11-26 | [Receipt review: parser, preview, menu, account hint](2026-11-26_receipt-review-fixes.md) | pending |
| 2026-11-26 | [Receipt preview embedded where decisions happen](2026-11-26_embedded-previews.md) | pending |
| 2026-12-02 | [Each intake reads only its own mailbox; never its own mail](2026-12-02_intake-mailbox-own-mail-guard.md) | pending |
| 2026-12-14 | [The hourly intake runs again](2026-12-14_intake-hourly-restored.md) | pending |
