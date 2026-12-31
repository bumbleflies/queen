import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import mongoose from 'mongoose';
import { ExpenseClaim } from '../../models/ExpenseClaim';
import { Founder } from '../../models/Founder';
import { appRouter } from '../../trpc';
import { adminCaller, initLedgerModels, resetLedgerDb, skipIfNoDb } from './helpers/ledgerFixtures';

const mocks = vi.hoisted(() => ({
  upload: vi.fn(async () => ({ fileId: 'drive-new', link: 'https://drive.example/new' })),
  ensureSubfolder: vi.fn(async (_drive: unknown, _parent: string, name: string) => `folder-${name}`),
  googleAccess: vi.fn(async () => ({ accessToken: 'access', refreshToken: 'refresh' })),
  getReceiptsFolder: vi.fn(async () => ({ id: 'root-folder', name: 'Receipts' })),
  createOAuth: vi.fn(() => ({ setCredentials: vi.fn() })),
}));

vi.mock('googleapis', () => ({
  google: { drive: vi.fn(() => ({})) },
}));

vi.mock('../../services/appSettings', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/appSettings')>()),
  getReceiptsFolder: mocks.getReceiptsFolder,
}));

vi.mock('../../services/driveForUser', () => ({
  googleAccessForCron: mocks.googleAccess,
}));

vi.mock('../../services/DriveService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/DriveService')>()),
  createOAuth2Client: mocks.createOAuth,
  uploadInvoicePdf: mocks.upload,
}));

vi.mock('../../services/receiptsFolder', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/receiptsFolder')>()),
  ensureSubfolder: mocks.ensureSubfolder,
}));

const FOUNDER = {
  name: 'Test Person',
  shortName: 'TP',
  emails: ['tp@example.org'],
  loginEmail: 'tp@bumbleflies.de',
  iban: 'DE89370400440532013000',
  liabilityAccount: '3500',
  active: true,
  createdBy: 'test',
};

function claimDoc(over: Record<string, unknown> = {}) {
  return {
    messageId: 'manual:test',
    attachmentId: 'manual',
    sha256: 'hash-attach',
    mailbox: 'manual',
    from: 'tp@bumbleflies.de',
    subject: 'Manuell erfasst',
    receivedAt: new Date(2026, 8, 2),
    fileName: 'Spesen-TP-202609-BerryBase.pdf',
    driveFileId: '',
    driveLink: '',
    status: 'booked' as const,
    period: '2026-09',
    parse: {
      date: new Date(2026, 8, 2),
      vendorName: 'BerryBase',
      grossCents: 15895,
      netCents: 13357,
      vatCents: 2538,
      vatRate: 0.19,
      account: '6300',
      reverseCharge: false,
      addressedToCompany: true,
      currency: 'EUR',
    },
    createdBy: 'admin-id-1',
    ...over,
  };
}

const PDF_BASE64 = Buffer.from('%PDF-1.4\nfake receipt\n').toString('base64');

beforeAll(async () => {
  await initLedgerModels();
  if (mongoose.connection.readyState === 1) {
    await ExpenseClaim.init();
    await Founder.init();
  }
});

beforeEach(async () => {
  if (mongoose.connection.readyState !== 1) return;
  await resetLedgerDb();
  await ExpenseClaim.deleteMany({});
  await Founder.deleteMany({});
  await Founder.create(FOUNDER);
  mocks.upload.mockReset();
  mocks.upload.mockResolvedValue({ fileId: 'drive-new', link: 'https://drive.example/new' });
  mocks.ensureSubfolder.mockReset();
  mocks.ensureSubfolder.mockImplementation(async (_drive, _parent, name) => `folder-${name}`);
  mocks.googleAccess.mockReset();
  mocks.googleAccess.mockResolvedValue({ accessToken: 'access', refreshToken: 'refresh' });
  mocks.getReceiptsFolder.mockReset();
  mocks.getReceiptsFolder.mockResolvedValue({ id: 'root-folder', name: 'Receipts' });
  mocks.createOAuth.mockClear();
});

describe('expenses.claims.attach', () => {
  it('uploads a PDF into Spesen/<year> and stores the Drive file on the claim', async (ctx) => {
    skipIfNoDb(ctx);
    const founder = (await Founder.findOne())!;
    const claim = await ExpenseClaim.create(claimDoc({ founderId: founder._id }));

    const result = await adminCaller().expenses.claims.attach({
      id: String(claim._id),
      pdfBase64: `data:application/pdf;base64,${PDF_BASE64}`,
    });

    expect(result).toEqual({
      id: String(claim._id),
      fileName: 'Spesen-TP-202609-BerryBase.pdf',
      driveFileId: 'drive-new',
      driveLink: 'https://drive.example/new',
    });
    expect(mocks.ensureSubfolder).toHaveBeenNthCalledWith(1, expect.anything(), 'root-folder', 'Spesen');
    expect(mocks.ensureSubfolder).toHaveBeenNthCalledWith(2, expect.anything(), 'folder-Spesen', '2026');
    expect(mocks.upload).toHaveBeenCalledWith(
      expect.objectContaining({
        fileName: 'Spesen-TP-202609-BerryBase.pdf',
        folderId: 'folder-2026',
        ifExists: 'replace',
      }),
      expect.anything(),
    );
    const stored = await ExpenseClaim.findById(claim._id).lean();
    expect(stored?.driveFileId).toBe('drive-new');
    expect(stored?.driveLink).toBe('https://drive.example/new');
  });

  it('rejects non-PDF content and an empty file', async (ctx) => {
    skipIfNoDb(ctx);
    const founder = (await Founder.findOne())!;
    const claim = await ExpenseClaim.create(claimDoc({ founderId: founder._id }));

    await expect(
      adminCaller().expenses.claims.attach({
        id: String(claim._id),
        pdfBase64: Buffer.from('not a pdf').toString('base64'),
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      adminCaller().expenses.claims.attach({ id: String(claim._id), pdfBase64: '' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('reports missing Drive configuration as a sentence, not a 5xx', async (ctx) => {
    skipIfNoDb(ctx);
    const founder = (await Founder.findOne())!;
    const claim = await ExpenseClaim.create(claimDoc({ founderId: founder._id }));

    mocks.getReceiptsFolder.mockResolvedValueOnce(null);
    await expect(
      adminCaller().expenses.claims.attach({ id: String(claim._id), pdfBase64: PDF_BASE64 }),
    ).rejects.toMatchObject({
      code: 'PRECONDITION_FAILED',
      message: expect.stringContaining('Belege-Ordner'),
    });

    mocks.googleAccess.mockResolvedValueOnce(null);
    await expect(
      adminCaller().expenses.claims.attach({ id: String(claim._id), pdfBase64: PDF_BASE64 }),
    ).rejects.toMatchObject({
      code: 'PRECONDITION_FAILED',
      message: expect.stringContaining('Google-Zugang'),
    });
  });

  it('is admin-only', async (ctx) => {
    skipIfNoDb(ctx);
    const caller = appRouter.createCaller({
      user: { sub: 'u', email: 'u@example.org', role: 'user' },
      serviceAuth: false,
    });
    await expect(
      caller.expenses.claims.attach({ id: 'claim-1', pdfBase64: PDF_BASE64 }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
