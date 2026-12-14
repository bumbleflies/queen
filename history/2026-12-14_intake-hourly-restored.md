# 2026-12-14 — The hourly intake runs again (both mailboxes were dark for three weeks)

## Problem

A founder's receipt (`20261212 - Spesen - Sebastian - Restaurant Bao Ngoc`,
`expenses@`, 2026-12-14 12:01) was not processed. It was not the mail: the
intake query `to:expenses@bumbleflies.de has:attachment newer_than:14d` returned
exactly that one message, from a registered, active founder.

Nothing was reading the mailboxes. The `bill-intake` Ofelia job — the only
caller of `runBillIntake` **and** `expensePass()`/`runExpenseIntake` — was parked
at `0 0 0 1 1 *` (Jan 1, 00:00) on 2026-11-24 while the shared Gmail admin
account was throttled, with the intent to restore it after a recheck. The
recheck never happened.

Evidence (prod, `servy.lehel.xyz`, `queen.queen` v0.39.43):

- `docker inspect` label `ofelia.job-exec.bill-intake.schedule=0 0 0 1 1 *`;
  `servyy-container` commit `e87e5409 chore(finance): temporarily park
  bill-intake Ofelia job` never reverted.
- `docker logs queen.queen --since 400h` contained **no** intake line
  (`Bill intake done`, `Expense intake`, 429 or otherwise).
- `expenseclaims`: one document, `receivedAt` 2026-11-24. The newest `Bill` is
  from 2026-12-02 (a manual "Jetzt abrufen"), i.e. the bills mailbox was dark too.
- The throttle is gone: `gmail.users.getProfile` with the stored cron credential
  answered `christian.daehn@bumbleflies.de`, 5957 messages, no 429.

## Solution

`docker-compose.yml` (the file now owned by this repo and deployed by
`servyy-container` `roles/service_deploy`) goes back to the true hourly
expression, and its comment records why it was parked, plus the `portainer.ofelia`
restart requirement.

`0 0 * * * *` — Ofelia schedules have **6 fields, seconds first**; a 5-field
`0 * * * *` is read as *second 0 of every minute* (the 2026-11-24 incident).

## Files changed

- `docker-compose.yml` — schedule label back to hourly, comment updated.
- `history/2026-12-14_intake-hourly-restored.md` (NEW).

## Deployment & verification

1. PR → `master` (the deploy pin is `ref: master`).
2. Host checkout `/home/cda/servyy-container/queen` fast-forwarded to `master`
   (`ansible.builtin.git` does the same, `force: false`).
3. `docker compose -p queen up -d queen` — the changed label recreates the
   container; the image is untouched.
4. `docker restart portainer.ofelia` — **mandatory**: Ofelia reads `ofelia.*`
   labels only at startup.
5. `docker logs portainer.ofelia | grep 'New job registered'` must show
   `bill-intake` with `0 0 * * * *`.
6. First real check: the next full-hour run logs `Bill intake done: …` and
   `Expense intake done: …`, and the Bao Ngoc mail becomes an `ExpenseClaim`
   filed under `<receipts>/Spesen/2026/` with one confirmation reply in its thread.

## Key Learnings

1. **A "temporary" park is only temporary if something wakes it up.** The park
   lived in a compose label, not in code, so no test, no CI job and no release
   note could remind anyone. The label comment now carries the date, the reason
   and the restart requirement.
2. **The queue is production data, not config** — a three-week schedule gap is
   invisible in the app: the Spesen page just shows an empty list. Check
   `docker logs` and the collection's newest `receivedAt` before trusting the UI.
3. **The Gmail intake window is 14 days.** A mail that is never read falls out of
   `newer_than:14d` and is then only reachable by hand. This gap started
   2026-11-24, so receipts from that period need a manual fetch or a re-send.
4. **Ofelia schedule changes need a scheduler restart**, and the *registered*
   schedule in the Ofelia log is the thing to verify — not the container label.
