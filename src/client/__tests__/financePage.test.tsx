import { describe, expect, it, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { LanguageProvider } from '../i18n/LanguageContext';
import { formatEUR } from '../lib/format';

import { MemoryRouter } from 'react-router-dom';

const q = vi.hoisted(() => (data: unknown) => ({ useQuery: () => ({ data, isError: false }) }));
const receiptRows = vi.hoisted(() => ({ current: [] as { id: string; name: string; link: string; score: number }[] }));
const state = vi.hoisted(() => ({ role: 'admin', rows: null as unknown[] | null, matches: {} as Record<string, unknown>, readingAvailable: true, readResult: { status: 'ok', suggestion: null, reading: null } as unknown, openItems: { items: [] } as unknown, overview: [] as unknown[], claims: [] as unknown[] }));
const calls: Record<string, unknown[]> = {};
const shown: string[] = [];
const actions: { label: string; onClick: () => void }[] = [];

const streamRows = vi.hoisted(() => [
  {
    id: 'tx1',
    fireflyJournalId: '1:0',
    date: '2026-03-04T00:00:00.000Z',
    direction: 'out',
    amountCents: 11900,
    counterpartyName: 'Acme GmbH',
    counterpartyIban: 'DE02120300000000202051',
    description: 'Miete März',
    ignored: false,
    state: 'open',
    suggestion: { supplierId: 's1', supplierName: 'Acme GmbH', account: '6837', vatRate: 0.19, mode: 'normal' },
  },
  {
    id: 'tx2',
    fireflyJournalId: '2:0',
    date: '2026-03-05T00:00:00.000Z',
    direction: 'in',
    amountCents: 21420,
    counterpartyName: 'Kunde AG',
    counterpartyIban: null,
    description: '10009-20260809-01',
    ignored: false,
    state: 'open',
    suggestion: null,
  },
  {
    id: 'tx5',
    fireflyJournalId: '5:0',
    date: '2026-03-02T00:00:00.000Z',
    direction: 'in',
    amountCents: 5000,
    counterpartyName: 'Amt',
    counterpartyIban: null,
    description: 'Steuererstattung',
    ignored: true,
    state: 'open',
    suggestion: null,
  },
  {
    id: 'tx3',
    fireflyJournalId: '3:0',
    date: '2026-02-01T00:00:00.000Z',
    direction: 'out',
    amountCents: 11900,
    counterpartyName: 'Acme GmbH',
    counterpartyIban: null,
    description: 'Miete Februar',
    ignored: false,
    state: 'booked',
    suggestion: null,
    supplierName: 'Acme GmbH',
    receipt: null,
    receiptMissingReason: null,
    entry: {
      entryId: 'e1',
      entryNumber: '2026-00010',
      auto: true,
      lines: [
        { account: '1406', debitCents: 1900, creditCents: 0 },
        { account: '1800', debitCents: 0, creditCents: 11900 },
        { account: '6837', debitCents: 10000, creditCents: 0 },
      ],
    },
  },
  {
    id: 'tx4',
    fireflyJournalId: '4:0',
    date: '2026-02-15T00:00:00.000Z',
    direction: 'in',
    amountCents: 21420,
    counterpartyName: 'Kunde AG',
    counterpartyIban: null,
    description: 'Verwendungszweck 10009-20260910-01',
    ignored: false,
    state: 'invoice',
    matchedInvoiceId: 'inv1',
    matchMethod: 'reference',
    suggestion: null,
    invoice: { invoiceNumber: '20260910-01', status: 'paid' },
  },
]);

vi.mock('../lib/trpc', () => ({
  trpc: {
    useUtils: () => ({
      bookings: { invalidate: async () => {} },
      ledger: { invalidate: async () => {} },
      suppliers: { invalidate: async () => {} },
      invalidate: async () => {},
    }),
    ledger: {
      fiscalYears: q([{ year: 2026 }]),
      list: q([]),
      trialBalance: q({ rows: [], debitCents: 0, creditCents: 0 }),
      accountLedger: q([]),
      availableCash: q({ bankCents: 0, vatCents: 0, provisionsCents: 0, estimatedTaxCents: 0, liabilitiesCents: 0, availableCents: 0, profitCents: 0, taxRate: 0.33, bankSource: 'firefly', asOf: '2026-03-04T00:00:00.000Z', openCount: 0 }),
      postManual: { useMutation: () => ({ mutateAsync: async () => {}, isPending: false }) },
      reverse: { useMutation: () => ({ mutateAsync: async () => {} }) },
    },
    accounts: { list: q([{ number: '6837', name: 'Lizenzen' }]) },
    me: { useQuery: () => ({ data: { user: { sub: 'u', email: 'u@example.de', role: state.role } } }) },
    suppliers: {
      list: q([{ _id: 's1', kreditorNumber: 70001, name: 'Acme GmbH' }]),
      overview: { useQuery: () => ({ data: state.overview, isError: false }) },
      create: mut('createRule', async () => ({})),
      update: mut('updateRule', async () => ({})),
      setArchived: mut('setArchived', async () => ({})),
      importJson: mut('importJson', async () => ({})),
    },
    receipts: { list: { useQuery: () => ({ data: receiptRows.current, isError: false }) } },
    reports: { openItems: { useQuery: () => ({ data: state.openItems, isError: false }) } },
    reconcile: {
      status: q({ finishedAt: '2026-03-04T06:10:00.000Z', fetched: 3, matched: 1, partial: 0, unmatched: 1, autoBooked: 2, error: null }),
      runNow: mut('runNow', async () => ({})),
    },
    bank: {
      assign: mut('assign', async () => ({})),
      unassign: mut('unassign', async () => ({})),
      ignore: mut('ignore', async () => ({})),
      unignore: mut('unignore', async () => ({})),
      syncNow: mut('syncNow', async () => ({ ok: true, fetched: 0 })),
    },
    bills: {
      list: { useQuery: () => ({ data: [], isError: false }) },
    },
    expenses: {
      claims: {
        list: { useQuery: () => ({ data: state.claims, isLoading: false }) },
        intakeNow: mut('claimIntake', async () => ({ ok: true, created: 0, skipped: 0, failed: 0 })),
        setIgnored: mut('claimIgnore', async () => ({})),
        assignFounder: mut('claimAssign', async () => ({})),
        createManual: mut('claimManual', async () => ({})),
        confirm: mut('claimConfirm', async () => ({ id: 'c1', status: 'booked', rebooked: false })),
        reimport: mut('claimReimport', async () => ({ ok: true, id: 'c1', fileName: 'c.pdf', founderName: null, status: 'received' })),
        attach: mut('claimAttach', async () => ({ id: 'c1', fileName: 'c.pdf', driveFileId: 'd1', driveLink: '' })),
        preview: { useQuery: () => ({ data: null, isLoading: false, error: null }) },
      },
    },
    founders: { list: q([{ id: 'f1', name: 'Test Person', shortName: 'TP', active: true }]) },
    payouts: {
      list: q([]),
      preview: q(null),
      create: mut('payoutCreate', async () => ({ number: 'SP-2026-0001' })),
    },
    bookings: {
      stream: { useQuery: () => ({ data: state.rows ?? streamRows, isError: false }) },
      receiptMatches: { useQuery: () => ({ data: { available: true, matches: state.matches, readingAvailable: state.readingAvailable } }) },
      readReceipt: mut('readReceipt', async () => state.readResult),
      readReceiptsNow: {
        useMutation: () => ({
          mutateAsync: async (input: unknown) => {
            calls.readAll?.push(input);
            return { read: 2, available: true };
          },
          isPending: false,
        }),
      },
      setReceipt: mut('setReceipt', async () => ({})),
      stats: q({ open: 2, booked: 1, missingReceipts: 1 }),
      balanceCheck: q({ ledgerCents: 0, bankCents: 0, diffCents: null }),
      book: {
        useMutation: () => ({
          mutateAsync: async (input: unknown) => {
            calls.book?.push(input);
            return { entryNumber: '2026-00011', entryId: 'e2' };
          },
          isPending: false,
        }),
      },
      bookBulk: {
        useMutation: () => ({
          mutateAsync: async (input: unknown) => {
            calls.bulk?.push(input);
            return [{ bankTxId: 'tx1', ok: true, entryNumber: '2026-00011', receipt: true }];
          },
          isPending: false,
        }),
      },
      unbook: {
        useMutation: () => ({
          mutateAsync: async (input: unknown) => {
            calls.unbook?.push(input);
            return { reversalNumber: '2026-00012' };
          },
          isPending: false,
        }),
      },
    },
    admin: {
      ledgerBackfill: {
        useMutation: () => ({
          mutateAsync: async (input: unknown) => {
            calls.backfill?.push(input);
            return { invoices: 0, creditNotes: 0, payments: 0, skipped: [] };
          },
          isPending: false,
        }),
      },
    },
  },
}));

function mut(name: string, impl: (i: unknown) => Promise<unknown>) {
  return {
    useMutation: () => ({
      mutateAsync: async (input: unknown) => {
        calls[name]?.push(input);
        return impl(input);
      },
      isPending: false,
    }),
  };
}

vi.mock('../components/Toast', () => ({
  useToast: () => ({
    show: (m: string, a?: { label: string; onClick: () => void }) => {
      shown.push(m);
      if (a) actions.push(a);
    },
    error: (m: string) => { shown.push(`error: ${m}`); },
  }),
}));

import { FinancePage } from '../pages/FinancePage';

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('queen-lang', 'de');
  Object.keys(calls).forEach((k) => delete calls[k]);
  calls.book = [];
  calls.createRule = [];
  calls.bulk = [];
  calls.unbook = [];
  calls.assign = [];
  calls.unassign = [];
  calls.ignore = [];
  calls.unignore = [];
  calls.syncNow = [];
  calls.setReceipt = [];
  calls.readReceipt = [];
  calls.readAll = [];
  shown.length = 0;
  actions.length = 0;
  receiptRows.current = [];
  state.role = 'admin';
  state.rows = null;
  state.matches = {};
  state.readingAvailable = true;
  state.readResult = { status: 'ok', suggestion: null, reading: null };
  state.openItems = { items: [] };
  state.overview = [];
  state.claims = [];
});

function renderPage(url = '/finance') {
  render(
    <MemoryRouter initialEntries={[url]}>
      <LanguageProvider>
        <FinancePage />
      </LanguageProvider>
    </MemoryRouter>,
  );
}

describe('FinancePage — inbox', () => {
  it('summarises the year and lists open rows with their outcome', () => {
    renderPage();
    expect(screen.getByRole('heading', { name: 'Finanzen' })).toBeInTheDocument();
    const summary = screen.getByRole('region', { name: 'offen' });
    expect(within(summary).getByText('2')).toBeInTheDocument();
    expect(within(summary).getByText('1 mit Vorschlag · 1 ohne Regel · 0 Rechnung zuordnen')).toBeInTheDocument();
    expect(within(summary).getByText('1 gebucht ohne Beleg')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Offen/ })).toHaveAttribute('aria-selected', 'true');

    const row = screen.getByRole('row', { name: /Miete März/ });
    expect(within(row).getByText('-119,00 €')).toBeInTheDocument();
    expect(within(row).getByText('✓ 6837 Lizenzen · 19 %')).toBeInTheDocument();
    expect(within(row).getByText('Regel Acme GmbH')).toBeInTheDocument();
    expect(within(row).getByText('kein Beleg gefunden')).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Miete Februar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /Steuererstattung/ })).not.toBeInTheDocument();
  });

  it('direction switch filters rows and the tab comes from the URL', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Ausgänge' }));
    expect(screen.getByRole('row', { name: /Miete März/ })).toBeInTheDocument();
    expect(screen.queryByRole('row', { name: /10009-20260809-01/ })).not.toBeInTheDocument();
  });

  it('opens the tab named in the URL', () => {
    renderPage('/finance?tab=ignored');
    expect(screen.getByRole('tab', { name: /Ignoriert/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('row', { name: /Steuererstattung/ })).toBeInTheDocument();
  });

  it('incoming rows explain a recognized reference without a matching invoice', () => {
    renderPage();
    const row = screen.getByRole('row', { name: /10009-20260809-01/ });
    expect(
      within(row).getByText(/Verwendungszweck 20260809-01 erkannt, aber keine passende Rechnung/),
    ).toBeInTheDocument();
    expect(within(row).getByText('⚠ Keine Regel')).toBeInTheDocument();
  });

  it('offers to assign an invoice imported as paid without a recorded payment', () => {
    state.openItems = {
      items: [
        {
          id: 'inv9',
          invoiceNumber: '20260529-01',
          customerNumber: 10010,
          clientName: 'AFCV NRW',
          openCents: 226576,
          paymentMissing: true,
        },
      ],
    };
    state.rows = [
      {
        ...(streamRows[1] as Record<string, unknown>),
        id: 'tx9',
        amountCents: 226576,
        counterpartyName: 'American Football und Cheerleading Verband Nordrhein-W',
        description: '10010-20260529-01 ANAM: American Football und Cheerleading Verband Nordrhein-Westfalen e.V.',
      },
    ];
    renderPage();
    const row = screen.getByRole('row', { name: /20260529-01/ });
    expect(
      within(row).getByText(/als bezahlt importiert · Bankzahlung nicht zugeordnet/),
    ).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Zuordnen' }));
    expect(calls.assign).toEqual([{ bankTxId: 'tx9', invoiceId: 'inv9' }]);
  });

  it('books a complete suggestion in one click with the matched receipt, and can undo it', async () => {
    state.matches = { tx1: { id: 'f1', name: 'Acme_2026-03-01_123456.pdf', link: 'https://drive/f1' } };
    renderPage();
    const row = screen.getByRole('row', { name: /Miete März/ });
    expect(within(row).getByRole('link', { name: 'Acme_2026-03-01_123456.pdf' })).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Buchen' }));
    await waitFor(() => expect(calls.book).toEqual([{
      bankTxId: 'tx1',
      account: '6837',
      vatRate: 0.19,
      mode: 'normal',
      supplierId: 's1',
      receipt: { driveFileId: 'f1', fileName: 'Acme_2026-03-01_123456.pdf', link: 'https://drive/f1' },
    }]));
    expect(shown).toEqual(['Gebucht 2026-00011.']);
    expect(actions.map((a) => a.label)).toEqual(['Rückgängig']);
    actions[0].onClick();
    await waitFor(() => expect(calls.unbook).toEqual([{ bankTxId: 'tx1', reason: 'Rückgängig direkt nach dem Buchen' }]));
  });

  it('books a §13b suggestion in one click and labels the outcome', async () => {
    state.rows = [{
      ...(streamRows[0] as Record<string, unknown>),
      suggestion: { supplierId: 's1', supplierName: 'Acme GmbH', account: '6837', vatRate: 0.19, mode: 'reverseCharge' },
    }];
    renderPage();
    const row = screen.getByRole('row', { name: /Miete März/ });
    expect(within(row).getByText(/✓ 6837 Lizenzen · 19 % · §13b/)).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Buchen' }));
    await waitFor(() => expect(calls.book).toEqual([{
      bankTxId: 'tx1',
      account: '6837',
      vatRate: 0.19,
      mode: 'reverseCharge',
      supplierId: 's1',
    }]));
  });

  it('history suggestion shows "wie am" and books with one click', async () => {
    state.rows = [{
      ...(streamRows[0] as Record<string, unknown>),
      suggestion: {
        matchedBy: 'history',
        account: '6837',
        vatRate: 0.19,
        mode: 'normal',
        supplierName: 'Alex Muster',
        lastBookedAt: '2026-09-03',
      },
    }];
    renderPage();
    const row = screen.getByRole('row', { name: /Miete März/ });
    expect(within(row).getByText('wie am 03.09.2026')).toBeInTheDocument();
    expect(within(row).queryByText(/Regel/)).not.toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Buchen' }));
    await waitFor(() => expect(calls.book).toEqual([{
      bankTxId: 'tx1',
      account: '6837',
      vatRate: 0.19,
      mode: 'normal',
      supplierId: undefined,
    }]));
  });

  it('Anpassen opens the booking dialog with the suggestion and a preselected receipt', async () => {
    receiptRows.current = [
      { id: 'f1', name: 'Acme_2026-03-01_123456.pdf', link: 'https://drive/f1', score: 8 },
      { id: 'f2', name: 'Acme_2026-02-01_654321.pdf', link: 'https://drive/f2', score: 1 },
    ];
    renderPage();
    fireEvent.click(within(screen.getByRole('row', { name: /Miete März/ })).getByRole('button', { name: 'Anpassen' }));
    expect(screen.getByRole('heading', { name: 'Transaktion buchen' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Beleg wählen' })).toHaveValue('f1'));
    fireEvent.click(screen.getByRole('button', { name: 'Jetzt buchen' }));
    await waitFor(() => expect(calls.book).toEqual([
      expect.objectContaining({
        bankTxId: 'tx1', account: '6837', vatRate: 0.19, mode: 'normal', supplierId: 's1',
        receipt: { driveFileId: 'f1', fileName: 'Acme_2026-03-01_123456.pdf', link: 'https://drive/f1' },
      }),
    ]));
  });

  it('rows without a rule offer a prefilled rule with a live match count', async () => {
    renderPage();
    const row = screen.getByRole('row', { name: /10009-20260809-01/ });
    expect(within(screen.getByRole('row', { name: /Miete März/ })).queryByRole('button', { name: 'Regel anlegen' })).not.toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Regel anlegen' }));
    const dialog = screen.getByRole('dialog', { name: 'Regel anlegen' });
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Kunde AG');
    expect(within(dialog).getByLabelText(/Name enthält/)).toHaveValue('Kunde AG');
    expect(within(dialog).getByText('Treffer in offenen Umsätzen: 1')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/Name enthält/), { target: { value: 'niemand' } });
    expect(within(dialog).getByText('Passt auf keinen offenen Umsatz.')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/Name enthält/), { target: { value: 'Kunde AG' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(calls.createRule).toEqual([expect.objectContaining({ name: 'Kunde AG', namePatterns: ['Kunde AG'] })]));
    expect(shown).toEqual(['Regel gespeichert. Offene Umsätze mit Vorschlag: 1']);
  });

  it('non-admins can still book manually but not create rules', () => {
    state.role = 'user';
    renderPage();
    const row = screen.getByRole('row', { name: /10009-20260809-01/ });
    expect(within(row).queryByRole('button', { name: 'Regel anlegen' })).not.toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Manuell buchen' }));
    expect(screen.getByRole('heading', { name: 'Transaktion buchen' })).toBeInTheDocument();
  });

  it('bulk books all suggestions, or only the selected ones, with undo', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: '1 Vorschlag buchen' }));
    await waitFor(() => expect(calls.bulk).toEqual([{ bankTxIds: ['tx1'] }]));
    expect(shown).toEqual(['1 gebucht, 1 mit Beleg.']);
    expect(actions).toHaveLength(1);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Miete März' }));
    fireEvent.click(screen.getByRole('button', { name: '1 ausgewählte buchen' }));
    await waitFor(() => expect(calls.bulk).toHaveLength(2));
  });

  it('shows a done state when nothing is open', () => {
    state.rows = streamRows.filter((r) => r.state !== 'open');
    renderPage();
    expect(screen.getByText('Alles gebucht ✓')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Erledigt ansehen' }));
    expect(screen.getByRole('tab', { name: /Erledigt/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('bank maintenance lives in the overflow menu; full reimport asks first', async () => {
    renderPage();
    expect(screen.queryByRole('menuitem', { name: 'Jetzt synchronisieren' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bank und Abgleich' }));
    expect(screen.getByRole('menuitem', { name: 'Jetzt synchronisieren' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: /Bank vollständig neu einlesen/ }));
    const dialog = screen.getByRole('dialog', { name: 'Bank neu einlesen' });
    expect(calls.syncNow).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Bank vollständig neu einlesen' }));
    await waitFor(() => expect(calls.syncNow).toEqual([{ full: true }]));
  });

  it('the overflow menu shows how many rows the last run booked automatically', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Bank und Abgleich' }));
    expect(screen.getByText(/· 2 automatisch gebucht/)).toBeInTheDocument();
  });
});

describe('FinancePage — done', () => {
  it('Erledigt lists invoice payments and bank bookings; Stornieren asks for a reason', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: /Erledigt/ }));
    const invRow = screen.getByRole('row', { name: /Verwendungszweck 10009-20260910-01/ });
    expect(within(invRow).getByRole('link', { name: '20260910-01' })).toBeInTheDocument();
    expect(within(invRow).getByText('bezahlt')).toBeInTheDocument();
    fireEvent.click(within(invRow).getByRole('button', { name: 'Aufheben' }));
    await waitFor(() => expect(calls.unassign).toEqual([{ bankTxId: 'tx4' }]));

    const bookedRow = screen.getByRole('row', { name: /Miete Februar/ });
    expect(within(bookedRow).getByText('2026-00010')).toBeInTheDocument();
    expect(within(bookedRow).getByText('S 6837 100,00 €')).toBeInTheDocument();
    expect(within(bookedRow).getByText('automatisch')).toBeInTheDocument();
    fireEvent.click(within(bookedRow).getByRole('button', { name: 'Stornieren' }));
    const dialog = screen.getByRole('dialog', { name: 'Buchung 2026-00010 stornieren' });
    const confirm = within(dialog).getByRole('button', { name: 'Stornieren' });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText('Grund'), { target: { value: 'falsch' } });
    fireEvent.click(confirm);
    await waitFor(() => expect(calls.unbook).toEqual([{ bankTxId: 'tx3', reason: 'falsch' }]));
  });

  it('a booking without receipt can get one attached', async () => {
    receiptRows.current = [{ id: 'f9', name: 'Miete_2026-02.pdf', link: 'https://drive/f9', score: 3 }];
    renderPage('/finance?tab=done');
    const bookedRow = screen.getByRole('row', { name: /Miete Februar/ });
    fireEvent.click(within(bookedRow).getByRole('button', { name: 'Beleg wählen' }));
    const dialog = screen.getByRole('dialog', { name: 'Beleg zuordnen' });
    fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'f9' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Beleg speichern' }));
    await waitFor(() => expect(calls.setReceipt).toEqual([
      { bankTxId: 'tx3', receipt: { driveFileId: 'f9', fileName: 'Miete_2026-02.pdf', link: 'https://drive/f9' } },
    ]));
  });

  it('Ignoriert lists only ignored open rows with restore', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: /Ignoriert/ }));
    expect(screen.queryByRole('row', { name: /Miete März/ })).not.toBeInTheDocument();
    const row = screen.getByRole('row', { name: /Steuererstattung/ });
    fireEvent.click(within(row).getByRole('button', { name: 'Wiederherstellen' }));
    await waitFor(() => expect(calls.unignore).toEqual([{ bankTxId: 'tx5' }]));
  });
});

describe('FinancePage — rules and journal tabs', () => {
  it('the Regeln tab shows the rules overview', () => {
    renderPage();
    expect(screen.queryByRole('region', { name: 'Buchungsregeln' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Regeln/ }));
    expect(screen.getByRole('region', { name: 'Buchungsregeln' })).toBeInTheDocument();
  });

  it('marks a learned rule with its date', () => {
    state.overview = [{
      id: 's2',
      kreditorNumber: 70002,
      name: 'Cafe',
      ibans: [],
      namePatterns: ['Cafe'],
      purposePatterns: [],
      defaultAccount: '6640',
      defaultVatRate: 0.07,
      defaultMode: 'normal',
      archived: false,
      autoBook: false,
      origin: 'learned',
      learnedAt: '2026-03-04T00:00:00.000Z',
      openHits: 0,
    }];
    renderPage();
    fireEvent.click(screen.getByRole('tab', { name: /Regeln/ }));
    expect(screen.getByText('gelernt')).toBeInTheDocument();
  });

  it('the menu reads all receipts of the year', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Bank und Abgleich' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Alle Belege jetzt lesen' }));
    await waitFor(() => expect(calls.readAll).toEqual([{ year: 2026 }]));
    expect(shown).toContain('2 Belege gelesen.');
  });

  it('the Journal tab shows backfill and ledger views', () => {
    renderPage();
    expect(screen.queryByRole('button', { name: 'Prüfen' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Journal \(SKR04\)/ }));
    expect(screen.getByRole('button', { name: 'Prüfen' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Saldenliste' })).toBeInTheDocument();
  });

  it('opens the account ledger on the account from the URL', () => {
    renderPage('/finance?tab=journal&account=3806');
    expect(screen.getByRole('heading', { name: 'Kontoblatt 3806' })).toBeInTheDocument();
  });

  it('ledger entry form can be opened from the header', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Buchung erfassen' }));
    expect(screen.getByRole('heading', { name: 'Buchung erfassen' })).toBeInTheDocument();
  });
});

describe('FinancePage — expenses tab', () => {
  const claim = {
    id: 'claim-1',
    receivedAt: '2026-01-20T00:00:00.000Z',
    period: '2026-01',
    from: 'Test Person <tp@example.org>',
    subject: 'Spesen Januar',
    fileName: 'Spesen-TP-202601-Bahn.pdf',
    driveFileId: 'drive-1',
    driveLink: 'https://drive.example/1',
    status: 'received',
    error: null,
    founder: { id: 'f1', name: 'Test Person', shortName: 'TP', active: true },
    parse: {
      date: '2026-01-20T00:00:00.000Z',
      vendorName: 'Bahn',
      invoiceNumber: 'R-1',
      grossCents: 4120,
      netCents: 3462,
      vatCents: 658,
      vatRate: 0.19,
      account: '6837',
      reverseCharge: false,
      addressedToCompany: true,
      currency: 'EUR',
    },
    corrected: null,
    payoutId: null,
    autoBookable: { ok: true, reasons: [], vatDeductible: true, grossOnly: false },
  };

  it('opens the embedded expenses view from the URL and counts open claims', () => {
    state.claims = [claim];
    renderPage('/finance?tab=expenses');
    const tab = screen.getByRole('tab', { name: /Spesen/ });
    expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(within(tab).getByText('1')).toBeInTheDocument();
    expect(screen.getByText('Bahn')).toBeInTheDocument();
    expect(screen.getByText('41,20 €')).toBeInTheDocument();
    // No second page header — Finance owns the year picker and the title.
    expect(screen.queryByRole('heading', { name: 'Spesen' })).not.toBeInTheDocument();
  });

  it('switches to payouts inside the expenses tab', () => {
    renderPage('/finance?tab=expenses');
    fireEvent.click(screen.getByRole('tab', { name: 'Auszahlungen' }));
    expect(screen.getByRole('tab', { name: 'Auszahlungen' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText('Bahn')).not.toBeInTheDocument();
  });
});

describe('FinancePage — receipt reading', () => {
  const split = [
    { account: '6837', vatRate: 0.19, grossCents: 8330, mode: 'normal' },
    { account: '6830', vatRate: 0.07, grossCents: 3570, mode: 'normal' },
  ];
  const receiptRow = () => ({
    ...(streamRows[0] as Record<string, unknown>),
    suggestion: {
      matchedBy: 'receipt',
      supplierName: 'Muster Handel',
      mode: 'normal',
      split,
      reading: {
        vendor: 'Muster Handel',
        totalCents: 11900,
        lines: [
          { vatRate: 0.19, grossCents: 8330, account: '6837' },
          { vatRate: 0.07, grossCents: 3570, account: '6830' },
        ],
      },
    },
  });
  const openMatch = () => { state.matches = { tx1: { id: 'f1', name: 'beleg.pdf', link: 'https://drive/f1' } }; };

  it('receipt suggestion shows vendor and VAT lines and books the split in one click', async () => {
    state.rows = [receiptRow()];
    renderPage();
    const row = screen.getByRole('row', { name: /Miete März/ });
    expect(within(row).getByText(/aus Beleg gelesen: Muster Handel/)).toBeInTheDocument();
    expect(within(row).getByText(/19 %.*83,30/)).toBeInTheDocument();
    expect(within(row).getByText(/7 %.*35,70/)).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Buchen' }));
    await waitFor(() => expect(calls.book).toEqual([{
      bankTxId: 'tx1',
      account: '',
      vatRate: 0,
      mode: 'normal',
      split,
      supplierId: undefined,
    }]));
  });

  it('Beleg auslesen calls readReceipt and shows the failed state', async () => {
    state.rows = [{ ...(streamRows[0] as Record<string, unknown>), suggestion: null }];
    openMatch();
    state.readResult = { status: 'failed', suggestion: null, reading: null };
    renderPage();
    const row = screen.getByRole('row', { name: /Miete März/ });
    fireEvent.click(within(row).getByRole('button', { name: 'Beleg auslesen' }));
    await waitFor(() => expect(calls.readReceipt).toEqual([{ bankTxId: 'tx1' }]));
    expect(await within(row).findByText('Beleg konnte nicht gelesen werden')).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Beleg auslesen' }));
    await waitFor(() => expect(calls.readReceipt).toEqual([{ bankTxId: 'tx1' }, { bankTxId: 'tx1', force: true }]));
  });

  it('shows muted hints for noText, unavailable and noReceipt', async () => {
    state.rows = [{ ...(streamRows[0] as Record<string, unknown>), suggestion: null }];
    openMatch();
    renderPage();
    const row = screen.getByRole('row', { name: /Miete März/ });
    for (const [status, text] of [
      ['noText', 'Beleg hat keinen Text (Scan)'],
      ['unavailable', 'Beleg lesen derzeit nicht verfügbar'],
      ['noReceipt', 'Kein eindeutiger Beleg gefunden'],
    ]) {
      state.readResult = { status, suggestion: null, reading: null };
      fireEvent.click(within(row).getByRole('button', { name: 'Beleg auslesen' }));
      expect(await within(row).findByText(text)).toBeInTheDocument();
    }
    expect(shown).toEqual([]);
  });

  it('on load, a stored reading without suggestion explains itself and offers a forced re-read', async () => {
    state.rows = [{
      ...(streamRows[0] as Record<string, unknown>),
      suggestion: null,
      receiptReading: { status: 'ok', reading: { vendor: 'Cloud Inc', totalCents: 10000, lines: [{ vatRate: 0, grossCents: 10000, account: '6837' }] } },
    }];
    openMatch();
    renderPage();
    const row = screen.getByRole('row', { name: /Miete März/ });
    expect(within(row).getByText(/Beleg gelesen: Cloud Inc 100,00\s€ — Betrag passt nicht zum Umsatz \(119,00\s€\)/)).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Beleg auslesen' }));
    await waitFor(() => expect(calls.readReceipt).toEqual([{ bankTxId: 'tx1', force: true }]));
  });

  it('a suggestion read from two receipts says so', () => {
    state.rows = [{
      ...receiptRow(),
      suggestion: {
        ...(receiptRow().suggestion as Record<string, unknown>),
        reading: { vendor: 'Augustiner Keller', totalCents: 5040, files: 2, lines: [{ vatRate: 0.19, grossCents: 5040, account: '6640' }] },
      },
    }];
    renderPage();
    const row = screen.getByRole('row', { name: /Miete März/ });
    expect(within(row).getByText(/aus 2 Belegen gelesen: Augustiner Keller/)).toBeInTheDocument();
  });

  it('lists every receipt read when their totals do not add up', () => {
    state.rows = [{
      ...(streamRows[0] as Record<string, unknown>),
      suggestion: null,
      receiptReading: {
        status: 'ok',
        fileCount: 2,
        files: [
          { fileName: 'Spesen - Chris - Augustiner - 08/2026.pdf', status: 'ok', vendor: 'Augustiner Keller', totalCents: 2520 },
          { fileName: 'Spesen - Chris - Augustiner - 08_2/2026.pdf', status: 'ok', vendor: 'Augustiner Keller', totalCents: 2520 },
        ],
      },
    }];
    openMatch();
    renderPage();
    const row = screen.getByRole('row', { name: /Miete März/ });
    expect(within(row).getByText(/2 Belege gelesen: 25,20\s€ \+ 25,20\s€ = 50,40\s€ — Betrag passt nicht zum Umsatz \(119,00\s€\)/)).toBeInTheDocument();
  });

  it('on load, a failed or textless stored reading shows its hint and the re-read button', () => {
    state.rows = [
      { ...(streamRows[0] as Record<string, unknown>), suggestion: null, receiptReading: { status: 'failed' } },
      { ...(streamRows[0] as Record<string, unknown>), id: 'tx9', description: 'Scan April', suggestion: null, receiptReading: { status: 'noText' } },
    ];
    // no Drive match needed: the stored reading itself makes the row re-readable
    renderPage();
    const failed = screen.getByRole('row', { name: /Miete März/ });
    expect(within(failed).getByText('Beleg konnte nicht gelesen werden')).toBeInTheDocument();
    expect(within(failed).getByRole('button', { name: 'Beleg auslesen' })).toBeInTheDocument();
    const noText = screen.getByRole('row', { name: /Scan April/ });
    expect(within(noText).getByText('Beleg hat keinen Text (Scan)')).toBeInTheDocument();
  });

  it('the button is hidden when readingAvailable is false', () => {
    state.rows = [{ ...(streamRows[0] as Record<string, unknown>), suggestion: null }];
    openMatch();
    state.readingAvailable = false;
    renderPage();
    expect(screen.queryByRole('button', { name: 'Beleg auslesen' })).not.toBeInTheDocument();
  });

  it('the dialog books the split unless unticked', async () => {
    state.rows = [receiptRow()];
    renderPage();
    fireEvent.click(within(screen.getByRole('row', { name: /Miete März/ })).getByRole('button', { name: 'Anpassen' }));
    const box = screen.getByRole('checkbox', { name: 'Aufteilung aus Beleg übernehmen' });
    expect(box).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Jetzt buchen' }));
    await waitFor(() => expect(calls.book).toHaveLength(1));
    expect((calls.book[0] as { split?: unknown }).split).toEqual(split);
  });

  it('the dialog falls back to a single account when the split is unticked', async () => {
    state.rows = [receiptRow()];
    renderPage();
    fireEvent.click(within(screen.getByRole('row', { name: /Miete März/ })).getByRole('button', { name: 'Anpassen' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Aufteilung aus Beleg übernehmen' }));
    fireEvent.change(screen.getByLabelText('Konto'), { target: { value: '6837' } });
    fireEvent.click(screen.getByRole('button', { name: 'Jetzt buchen' }));
    await waitFor(() => expect(calls.book).toHaveLength(1));
    expect((calls.book[0] as { split?: unknown }).split).toBeUndefined();
    expect((calls.book[0] as { account: string }).account).toBe('6837');
  });

  it('a rule/receipt conflict is not bookable in one click and asks which side in the dialog', async () => {
    state.rows = [{
      ...(streamRows[0] as Record<string, unknown>),
      suggestion: {
        supplierId: 's1',
        supplierName: 'Acme GmbH',
        account: '6837',
        vatRate: 0.19,
        mode: 'normal',
        conflict: { mode: 'normal', split },
        reading: { vendor: 'Muster Handel', totalCents: 11900, lines: [{ vatRate: 0.19, grossCents: 11900, account: '6837' }] },
      },
    }];
    renderPage();
    const row = screen.getByRole('row', { name: /Miete März/ });
    expect(within(row).getByText(/Regel ≠ Beleg/)).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: 'Buchen' })).not.toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Prüfen' }));
    expect(screen.getByText(/widersprechen sich/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Beleg übernehmen/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Jetzt buchen' }));
    await waitFor(() => expect(calls.book).toHaveLength(1));
    expect(calls.book[0]).toEqual(expect.objectContaining({ bankTxId: 'tx1', split }));
  });

  it('a §13b receipt behind the same account and rate as a normal rule gets its own label', () => {
    // Production report: rule 6837 / 19 % normal, receipt 6837 / 19 % §13b — the
    // postings differ (1406 Vorsteuer vs 1407/3837), so both sides must be readable.
    state.rows = [{
      ...(streamRows[0] as Record<string, unknown>),
      suggestion: {
        supplierId: 's1',
        supplierName: 'Acme GmbH',
        account: '6837',
        vatRate: 0.19,
        mode: 'normal',
        conflict: { account: '6837', vatRate: 0.19, mode: 'reverseCharge' },
        reading: { vendor: 'Software EMEA Ltd', totalCents: 11900, lines: [{ vatRate: 0, grossCents: 11900, account: '6837' }] },
      },
    }];
    renderPage();
    const row = screen.getByRole('row', { name: /Miete März/ });
    expect(within(row).getByText('Regel ≠ Beleg — Regel: 6837 · 19 % · Beleg: 6837 · 19 % · §13b')).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Prüfen' }));
    const ruleSide = screen.getByRole('button', { name: /Regel übernehmen/ });
    const receiptSide = screen.getByRole('button', { name: /Beleg übernehmen/ });
    expect(ruleSide.textContent).toBe('Regel übernehmen · 6837 · 19 %');
    expect(receiptSide.textContent).toBe('Beleg übernehmen · 6837 · 19 % · §13b');
  });

  it('two different splits get side labels that name their parts', () => {
    const ruleSplit = [
      { account: '6837', vatRate: 0.19, grossCents: 8330, mode: 'normal' as const },
      { account: '6830', vatRate: 0.07, grossCents: 3570, mode: 'normal' as const },
    ];
    const receiptSplit = [
      { account: '6837', vatRate: 0.19, grossCents: 3570, mode: 'normal' as const },
      { account: '6830', vatRate: 0.07, grossCents: 8330, mode: 'normal' as const },
    ];
    state.rows = [{
      ...(streamRows[0] as Record<string, unknown>),
      suggestion: {
        supplierId: 's1',
        supplierName: 'Acme GmbH',
        mode: 'normal',
        split: ruleSplit,
        conflict: { mode: 'normal', split: receiptSplit },
        reading: { vendor: 'Muster Handel', totalCents: 11900, lines: [] },
      },
    }];
    renderPage();
    fireEvent.click(within(screen.getByRole('row', { name: /Miete März/ })).getByRole('button', { name: 'Prüfen' }));
    const ruleSide = screen.getByRole('button', { name: /Regel übernehmen/ });
    const receiptSide = screen.getByRole('button', { name: /Beleg übernehmen/ });
    expect(ruleSide.textContent).toBe(
      `Regel übernehmen · Aufteilung auf 2 Konten · 6837 19 % · ${formatEUR(8330)} + 6830 7 % · ${formatEUR(3570)}`,
    );
    expect(receiptSide.textContent).toBe(
      `Beleg übernehmen · Aufteilung auf 2 Konten · 6837 19 % · ${formatEUR(3570)} + 6830 7 % · ${formatEUR(8330)}`,
    );
  });

  it('the dialog keeps the rule side when the receipt is not chosen', async () => {
    state.rows = [{
      ...(streamRows[0] as Record<string, unknown>),
      suggestion: {
        supplierId: 's1',
        supplierName: 'Acme GmbH',
        account: '6820',
        vatRate: 0.19,
        mode: 'normal',
        conflict: { account: '6837', vatRate: 0.07, mode: 'normal' },
      },
    }];
    renderPage();
    fireEvent.click(within(screen.getByRole('row', { name: /Miete März/ })).getByRole('button', { name: 'Prüfen' }));
    expect(screen.getByRole('button', { name: /Regel übernehmen/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Jetzt buchen' }));
    await waitFor(() => expect(calls.book).toHaveLength(1));
    expect(calls.book[0]).toEqual(expect.objectContaining({ account: '6820', vatRate: 0.19 }));
  });
});
