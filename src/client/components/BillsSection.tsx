import { useState } from 'react';
import { trpc } from '../lib/trpc';
import { useToast } from '../components/Toast';
import { useLanguage } from '../i18n/LanguageContext';
import { formatDate, formatEUR } from '../lib/format';
import { BillCorrectDialog, type BillToCorrect } from './BillCorrectDialog';

interface BillParse {
  vendorName?: string;
  invoiceNumber?: string;
  grossCents?: number | null;
  netCents?: number | null;
  vatCents?: number | null;
  vatRate?: number | null;
  iban?: string;
  dueDate?: string | Date | null;
  reverseCharge?: boolean;
}

interface BillRow {
  id: string;
  receivedAt: string | Date;
  from: string;
  subject: string;
  fileName: string;
  driveLink: string;
  status: 'parsed' | 'noText' | 'failed';
  ignored: boolean;
  error?: string | null;
  parse?: BillParse | null;
  /** Set when an admin corrected the read by hand. */
  corrected?: { at: string | Date | null; by: string } | null;
  transaction?: {
    id: string;
    date: string | Date;
    amountCents: number;
    counterpartyName: string | null;
    description: string;
  } | null;
}

/** `"Hetzner Online GmbH" <billing@hetzner.com>` → `Hetzner Online GmbH`. */
function senderName(from: string): string {
  // A From header is plain text (`Display Name <address>`), not HTML: keep the
  // part before the trailing address instead of stripping tags with a regex.
  const address = from.match(/<[^>]*>\s*$/);
  const name = (address ? from.slice(0, address.index) : from).replace(/["']/g, '').trim();
  return name || from;
}

interface BillsSectionProps {
  /** Year to show bills for; defaults to the current year. */
  year?: number;
  /** Called when the admin triggers a fresh intake. */
  onFetchNow?: (result: { created: number; skipped: number; failed: number }) => void;
}

export function BillsSection({ year: yearProp, onFetchNow }: BillsSectionProps = {}) {
  const { t } = useLanguage();
  const toast = useToast();
  const utils = trpc.useUtils();
  const me = trpc.me.useQuery();
  const isAdmin = me.data?.user?.role === 'admin';

  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(yearProp ?? currentYear);
  const bills = trpc.bills.list.useQuery({ year });
  const intake = trpc.bills.intakeNow.useMutation();
  const setIgnored = trpc.bills.setIgnored.useMutation();
  const reread = trpc.bills.reread.useMutation();
  const [correcting, setCorrecting] = useState<BillToCorrect | null>(null);

  const rows = (bills.data ?? []) as unknown as BillRow[];
  const years = [currentYear, currentYear - 1, currentYear - 2];

  async function fetchNow() {
    try {
      const result = await intake.mutateAsync();
      await utils.bills.list.invalidate();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      onFetchNow?.({ created: result.created, skipped: result.skipped, failed: result.failed });
      toast.show(
        t('bills.fetched')
          .replace('{new}', String(result.created))
          .replace('{known}', String(result.skipped))
          .replace('{failed}', String(result.failed)),
      );
      // The bills are filed, but the confirmation reply may have been skipped
      // (e.g. no `gmail.send`): say so instead of leaving the admin guessing.
      const notifyErrors = result.notifyErrors ?? [];
      if (notifyErrors.length > 0) {
        toast.error(t('bills.replyFailed').replace('{error}', notifyErrors[0]));
      }
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function toggleIgnored(row: BillRow) {
    try {
      await setIgnored.mutateAsync({ id: row.id, ignored: !row.ignored });
      await utils.bills.list.invalidate();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  async function rereadNow(row: BillRow) {
    try {
      await reread.mutateAsync({ id: row.id });
      await utils.bills.list.invalidate();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  /** Prefill from what the bill says now — the read, or an earlier correction. */
  function startCorrecting(row: BillRow) {
    const parsed = row.parse ?? {};
    setCorrecting({
      id: row.id,
      fileName: row.fileName,
      vendorName: parsed.vendorName ?? senderName(row.from),
      invoiceNumber: parsed.invoiceNumber ?? '',
      grossCents: parsed.grossCents ?? null,
      netCents: parsed.netCents ?? null,
      vatCents: parsed.vatCents ?? null,
      vatRate: parsed.vatRate ?? null,
      dueDate: parsed.dueDate ?? null,
    });
  }

  return (
    <section className="card flush">
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
        <select
          className="field"
          style={{ width: 'auto' }}
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          aria-label={t('common.year')}
        >
          {years.map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
        {isAdmin ? (
          <button type="button" className="btn" onClick={fetchNow} disabled={intake.isPending}>
            {intake.isPending ? t('bills.fetching') : t('bills.fetch')}
          </button>
        ) : null}
      </div>
      {bills.isLoading ? (
        <p className="empty">{t('common.loading')}</p>
      ) : rows.length === 0 ? (
        <p className="empty">{t('bills.empty')}</p>
      ) : (
        <div className="table-wrap">
          <table className="resp">
            <thead>
              <tr>
                <th>{t('bills.col.received')}</th>
                <th>{t('bills.col.sender')}</th>
                <th>{t('bills.col.invoice')}</th>
                <th>{t('bills.col.due')}</th>
                <th className="right">{t('bills.col.amount')}</th>
                <th>{t('bills.col.receipt')}</th>
                <th>{t('bills.col.payment')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const parsed = row.parse ?? {};
                const badge = row.status === 'parsed' ? 'b-sent' : row.status === 'noText' ? 'b-draft' : 'b-over';
                return (
                  <tr key={row.id} style={row.ignored ? { opacity: 0.55 } : undefined}>
                    <td data-l={t('bills.col.received')} className="num">{formatDate(row.receivedAt)}</td>
                    <td data-l={t('bills.col.sender')} className="w">
                      <div>
                        <strong>{parsed.vendorName || senderName(row.from)}</strong>
                        {row.ignored ? <span className="muted" style={{ marginLeft: 8, fontSize: 12 }}>{t('bills.ignored')}</span> : null}
                      </div>
                      <div className="rc" style={{ fontSize: 12 }} title={row.subject}>{row.subject}</div>
                    </td>
                    <td data-l={t('bills.col.invoice')} className="num">
                      {parsed.invoiceNumber || '—'}
                      <div>
                        <span className={`badge ${badge}`}>
                          {row.status === 'parsed' ? t('bills.status.parsed') : row.status === 'noText' ? t('bills.status.noText') : t('bills.status.failed')}
                        </span>
                      </div>
                      {row.corrected ? (
                        <div className="rc" style={{ fontSize: 12 }} title={row.corrected.at ? formatDate(row.corrected.at) : undefined}>
                          {t('bills.corrected')}
                        </div>
                      ) : null}
                      {row.error ? <div className="rc" style={{ fontSize: 12 }}>{row.error}</div> : null}
                    </td>
                    <td data-l={t('bills.col.due')} className="num">{parsed.dueDate ? formatDate(parsed.dueDate) : '—'}</td>
                    <td data-l={t('bills.col.amount')} className="num right" style={{ whiteSpace: 'nowrap' }}>
                      {typeof parsed.grossCents === 'number' ? formatEUR(parsed.grossCents) : '—'}
                      {parsed.reverseCharge ? <div className="rc" style={{ fontSize: 12 }}>{t('bills.reverseCharge')}</div> : null}
                    </td>
                    <td data-l={t('bills.col.receipt')}>
                      {row.driveLink ? (
                        <a href={row.driveLink} target="_blank" rel="noreferrer">{row.fileName}</a>
                      ) : (
                        <span className="muted">{row.fileName}</span>
                      )}
                    </td>
                    <td data-l={t('bills.col.payment')}>
                      {row.transaction ? (
                        <span className="num">
                          {formatDate(row.transaction.date)} · {formatEUR(row.transaction.amountCents)}
                        </span>
                      ) : (
                        <span className="muted">{t('bills.unpaid')}</span>
                      )}
                    </td>
                    <td>
                      {isAdmin ? (
                        <>
                          <button
                            type="button"
                            className="btn ghost sm"
                            onClick={() => startCorrecting(row)}
                            title={t('bills.correct')}
                          >
                            {t('bills.correctLabel')}
                          </button>
                          {row.status === 'failed' || row.error ? (
                            <button
                              type="button"
                              className="btn ghost sm"
                              onClick={() => rereadNow(row)}
                              disabled={reread.isPending}
                              title={t('bills.reread')}
                            >
                              {t('bills.rereadLabel')}
                            </button>
                          ) : null}
                          <button type="button" className="btn ghost sm" onClick={() => toggleIgnored(row)} disabled={setIgnored.isPending}>
                            {row.ignored ? t('bills.unignore') : t('bills.ignore')}
                          </button>
                        </>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted" style={{ fontSize: 13, marginTop: 10 }}>{t('bills.hint')}</p>
      {correcting ? <BillCorrectDialog bill={correcting} onClose={() => setCorrecting(null)} /> : null}
    </section>
  );
}
