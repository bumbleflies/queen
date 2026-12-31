# Receipt upload for manual claims Implementation Plan

**Goal:** Let an admin attach or replace a receipt PDF on an existing claim (especially manual/API-created claims without a Drive file) and hide the preview action when no file exists.

**Architecture:** Add `expenses.claims.attach` (admin) accepting a base64 PDF, validating it, uploading via the existing Drive receipt uploader into `<receipts>/Spesen/<year>/` under `claim.fileName`, and updating `driveFileId`/`driveLink` only. Add an Upload/Replace receipt action to the claim Actions menu and a hidden file picker in `ClaimsSection`; hide Preview when `driveFileId` is empty. Raise `express.json` body limit to 15 MB for base64 PDFs.

**Tech Stack:** TypeScript, tRPC 11, Mongoose 9, React 19, Google Drive API, Vitest, Testing Library.

## Tasks
1. Server: add `expenses.claims.attach` + PDF validation + Drive upload; tests in `expensesAttach.test.ts` for upload, validation, missing Drive config, admin-only.
2. Client: add upload/replace action to `ClaimMenu`; hidden file picker and upload mutation in `ClaimsSection`; hide Preview without a file; DE/EN strings; tests.
3. Verify: `npm run lint && npm run typecheck && npm run typecheck:server && npm test && npm run build`; PR and deploy after approval.
4. Backfill available Gmail PDFs (BerryBase, OpenRouter, OpenCode Aug) after deployment; the other 12 need user-provided PDFs.
