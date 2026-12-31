# Expense payout from receipt + draft selection Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Let an admin create/open a draft payout directly from a booked receipt, and select/deselect the booked receipts that belong to a draft payout.

**Architecture:** Reuse `payouts.create({ founderId, claimIds: [claimId] })` for the receipt action (it already creates a single-claim draft or adds the claim to the founder's existing draft). Add a `payouts.setClaims` draft-only mutation that replaces a draft's claim selection, recalculates amount/purpose, links new claims and unlinks removed ones. Extend `payouts.get` with the founder's eligible booked claims so the draft page can render a checkbox list.

**Tech Stack:** TypeScript, tRPC 11, Mongoose 9, React 19, Vitest, Testing Library.

---

### Task 1: Server — `payouts.get` eligible claims + `payouts.setClaims`

**Files:**
- Modify: `src/server/routers/payouts.ts`
- Test: `src/server/routers/__tests__/payouts.test.ts`

**Step 1: Write failing router tests**
- `get` returns `eligibleClaims` for the founder, including booked claims outside the current draft and selected claims.
- `setClaims` replaces a draft's claims: updates `amountCents`/`purpose`, links added claims (`payoutId`), unlinks removed claims (still `booked`), rejects another founder's claim, rejects empty list, rejects a non-draft payout.

**Step 2: Run tests to verify failure**
Run: `NODE_ENV=development npx vitest run src/server/routers/__tests__/payouts.test.ts`
Expected: FAIL because `setClaims` / `eligibleClaims` do not exist.

**Step 3: Implement**
- Add a claim view helper shared by `get` (`claims` and `eligibleClaims`).
- Add `setClaims: adminProcedure.input(z.object({ id: z.string().min(1), claimIds: z.array(z.string().min(1)).min(1) }))`.
  - Draft only; all claim ids must belong to the payout founder and be eligible (booked + live journal entry).
  - Update `Payout.claimIds`, `amountCents`, `purpose`.
  - Set `payoutId` on selected claims; unset `payoutId` on removed claims with this draft id.
- Keep `create` behavior: single-claim draft when none exists, add to existing draft when one exists.

**Step 4: Run tests**
Expected: PASS.

### Task 2: Client — receipt primary payout action + correction in Actions

**Files:**
- Modify: `src/client/components/ClaimsSection.tsx`
- Modify: `src/client/components/ClaimMenu.tsx`
- Modify: `src/client/i18n/de.ts`, `src/client/i18n/en.ts`
- Test: `src/client/components/__tests__/expensesSection.test.tsx`, `src/client/components/__tests__/ClaimMenu.test.tsx`

**Step 1: Write failing client tests**
- Booked claim shows primary button **Auszahlung anlegen**; clicking calls `payouts.create({ founderId, claimIds: [claimId] })` and navigates to `/expenses/payouts/<number>`.
- Booked claim in a draft (`payoutId`) shows **Auszahlung öffnen** and still opens that draft.
- **Korrigieren & neu buchen** is available in the Actions menu for booked claims (no longer a primary row button).

**Step 2: Run tests to verify failure**

**Step 3: Implement**
- Add payout creation handler and button to `ClaimsSection`; move booked correction into `ClaimMenu`.
- Add DE/EN strings.

**Step 4: Run tests**

### Task 3: Client — draft payout receipt checklist

**Files:**
- Modify: `src/client/pages/PayoutPage.tsx`
- Modify: `src/client/i18n/de.ts`, `src/client/i18n/en.ts`
- Test: `src/client/__tests__/payoutPage.test.tsx`

**Step 1: Write failing client tests**
- Draft page renders checkboxes for `eligibleClaims`, checked per `claimIds`.
- Toggling calls `payouts.setClaims({ id, claimIds })` with the next selection.
- Deselecting the last selected receipt is blocked with an error toast and no mutation.
- Non-draft payouts keep the read-only receipt list; preview still works.

**Step 2: Run tests to verify failure**

**Step 3: Implement**
- On draft: render receipt checklist; immediate `setClaims` per toggle; block empty; invalidate payout + claims queries; live total/purpose from server response/refetch.
- Add DE/EN strings and mobile-friendly styles if needed.

**Step 4: Run tests**

### Task 4: Full verification + PR

Run:
```bash
npm run lint
npm run typecheck
npm run typecheck:server
npm test
npm run build
```
Check UI (dev server or local mock) mobile/desktop, DE/EN, light/dark if practical. Commit on `feat/expense-payout-from-receipt`, push, open PR to `bumbleflies/queen` with summary and test results.
