import { google } from 'googleapis';
import { createOAuth2Client } from './DriveService';

/** Minimal Gmail v1 surface used here (injectable for tests). */
export interface GmailClientLike {
  users: {
    messages: {
      list(params: {
        userId: string;
        q?: string;
        maxResults?: number;
        pageToken?: string;
      }): Promise<{
        data: { messages?: { id?: string | null; threadId?: string | null }[] | null; nextPageToken?: string | null };
      }>;
      get(params: { userId: string; id: string; format?: string }): Promise<{ data: GmailMessage }>;
      attachments: {
        get(params: {
          userId: string;
          messageId: string;
          id: string;
        }): Promise<{ data: { data?: string | null; size?: number | null } }>;
      };
      /**
       * Sending needs the `gmail.send` scope, which a token minted for reading
       * does not carry — so it stays optional and `sendMail` says what to do.
       * `threadId` posts the message into an existing conversation.
       */
      send?(params: {
        userId: string;
        requestBody: { raw: string; threadId?: string };
      }): Promise<{ data: { id?: string | null } }>;
    };
  };
}

export interface GmailPart {
  partId?: string | null;
  mimeType?: string | null;
  filename?: string | null;
  headers?: { name?: string | null; value?: string | null }[] | null;
  body?: { data?: string | null; attachmentId?: string | null; size?: number | null } | null;
  parts?: GmailPart[] | null;
}

export interface GmailMessage {
  id?: string | null;
  threadId?: string | null;
  /** Epoch milliseconds as a string. */
  internalDate?: string | null;
  payload?: GmailPart | null;
}

export interface PdfPart {
  attachmentId: string;
  fileName: string;
  size: number;
  /** Set when Gmail inlined the bytes instead of handing out an attachment id. */
  inlineData: string | null;
}

export interface FetchedPdf {
  attachmentId: string;
  fileName: string;
  buffer: Buffer;
}

/**
 * Gmail client for a stored refresh token. `accessToken` is optional: the
 * library refreshes lazily from the refresh token when it is omitted.
 */
export function createGmailClient(refreshToken: string, accessToken?: string): GmailClientLike {
  const auth = createOAuth2Client(refreshToken);
  if (accessToken) auth.setCredentials({ refresh_token: refreshToken, access_token: accessToken });
  return google.gmail({ version: 'v1', auth }) as unknown as GmailClientLike;
}

/** Gmail encodes bodies base64url; `Buffer.from` needs the standard alphabet back. */
export function decodeBase64Url(data: string): Buffer {
  return Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

/**
 * Depth-first walk: Gmail nests attachments in `multipart/mixed` inside
 * `multipart/alternative`, so top-level parts are not enough.
 */
export function listPdfParts(payload: GmailPart | null | undefined): PdfPart[] {
  const found: PdfPart[] = [];
  const walk = (part: GmailPart | null | undefined): void => {
    if (!part) return;
    const isPdf = part.mimeType === 'application/pdf' || /\.pdf$/i.test(part.filename ?? '');
    const attachmentId = part.body?.attachmentId ?? '';
    const inlineData = part.body?.data ?? null;
    if (isPdf && part.filename && (attachmentId || inlineData)) {
      found.push({ attachmentId, fileName: part.filename, size: part.body?.size ?? 0, inlineData });
    }
    for (const child of part.parts ?? []) walk(child);
  };
  walk(payload);
  return found;
}

/** The attachment bytes: inline `body.data` when Gmail inlined them, else `attachments.get`. */
export async function fetchPdfAttachments(
  client: GmailClientLike,
  messageId: string,
  payload: GmailPart | null | undefined,
): Promise<FetchedPdf[]> {
  const out: FetchedPdf[] = [];
  for (const part of listPdfParts(payload)) {
    let data = part.inlineData;
    if (!data && part.attachmentId) {
      const res = await client.users.messages.attachments.get({ userId: 'me', messageId, id: part.attachmentId });
      data = res.data.data ?? null;
    }
    if (!data) continue;
    out.push({
      attachmentId: part.attachmentId || `${messageId}:${part.fileName}`,
      fileName: part.fileName,
      buffer: decodeBase64Url(data),
    });
  }
  return out;
}

/** Header value by case-insensitive name; '' when absent. */
export function headerValue(message: GmailMessage, name: string): string {
  const wanted = name.toLowerCase();
  return message.payload?.headers?.find((h) => h.name?.toLowerCase() === wanted)?.value ?? '';
}

/** `"Hetzner Online GmbH" <billing@hetzner.com>` → `Hetzner Online GmbH`. */
export function displayNameFromHeader(from: string): string {
  // A From header is plain text (`Display Name <address>`), not HTML: take the
  // part before the trailing address instead of stripping tags with a regex.
  const address = from.match(/<([^>]+)>\s*$/);
  const name = (address ? from.slice(0, address.index) : from)
    .replace(/["']/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (name) return name;
  return (address?.[1] ?? from).split('@')[0] ?? '';
}

/** `"Test Person" <tp@example.org>` → `tp@example.org`; '' when the header holds no address. */
export function addressFromHeader(from: string): string {
  const match = from.match(/<([^>]+)>/);
  const address = (match?.[1] ?? from).trim();
  return /@/.test(address) ? address.toLowerCase() : '';
}

/**
 * Header every mail queen sends carries, so its own intake can tell its
 * confirmation apart from a vendor mail. Deliberately queen-specific: a vendor's
 * transactional mail may also set RFC 3834 `Auto-Submitted`, and such a mail can
 * still be a real invoice.
 */
export const QUEEN_MAIL_HEADER = 'X-Queen-Mail';

/** True when queen wrote this message itself (see `QUEEN_MAIL_HEADER`). */
export function isQueenMail(message: GmailMessage): boolean {
  return headerValue(message, QUEEN_MAIL_HEADER).trim() !== '';
}

export interface BillMessage {
  id: string;
}

/** Message ids matching the bill query (list results carry no date; `messages.get` does). */
export async function listBillMessages(
  client: GmailClientLike,
  options: { query: string; maxResults: number },
): Promise<BillMessage[]> {
  const res = await client.users.messages.list({
    userId: 'me',
    q: options.query,
    maxResults: options.maxResults,
  });
  return (res.data.messages ?? [])
    .filter((m): m is { id: string } => typeof m.id === 'string' && m.id.length > 0)
    .map((m) => ({ id: m.id }));
}

/** A plain-text mail the intake can send to itself. */
export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
  /**
   * Left unset on purpose by default: Gmail only accepts a `From` that is the
   * authenticated account or one of its aliases and rejects the message
   * otherwise. Without it Gmail fills in the account the token belongs to.
   */
  from?: string;
  replyTo?: string;
  date?: Date;
  messageId?: string;
  /** Gmail thread to post into: a reply lands in that conversation and not as a new one. */
  threadId?: string;
  /** `Message-ID` of the mail being answered, with its angle brackets. */
  inReplyTo?: string;
  /** The same chain for mail clients that only look at `References`. */
  references?: string;
}

/** RFC 2047 encoded-word for anything that is not plain printable ASCII. */
function encodeHeader(value: string): string {
  // eslint-disable-next-line no-control-regex
  return /^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

/** Base64 must be wrapped: a single 10 kB line is not a valid body. */
function wrapBase64(encoded: string): string {
  return encoded.replace(/.{1,76}/g, (chunk) => `${chunk}\r\n`).trimEnd();
}

/**
 * Build the RFC 5322 message for `users.messages.send`. Plain text only, body
 * base64 encoded (so umlauts and long lines are safe) and CRLF line endings
 * (RFC 5322 requires them; a bare `\n` gets rejected).
 */
export function buildRawMail(mail: OutgoingMail): string {
  const date = mail.date ?? new Date();
  const domain = mail.to.split('@')[1]?.trim() || 'localhost';
  const messageId = mail.messageId ?? `<queen-${date.getTime()}-${Math.random().toString(36).slice(2, 10)}@${domain}>`;
  const headers = [
    `To: ${mail.to}`,
    ...(mail.from ? [`From: ${mail.from}`] : []),
    ...(mail.replyTo ? [`Reply-To: ${mail.replyTo}`] : []),
    `Subject: ${encodeHeader(mail.subject)}`,
    `Date: ${date.toUTCString()}`,
    `Message-ID: ${messageId}`,
    // The intake refuses any message carrying this marker (`isQueenMail`).
    `${QUEEN_MAIL_HEADER}: 1`,
    // RFC 3834 hygiene: every mail is machine-written, a threaded answer is an
    // automatic reply. (Not used for the guard: vendors set it too.)
    `Auto-Submitted: ${mail.inReplyTo ? 'auto-replied' : 'auto-generated'}`,
    ...(mail.inReplyTo ? [`In-Reply-To: ${mail.inReplyTo}`] : []),
    ...(mail.references ? [`References: ${mail.references}`] : []),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
  ];
  return `${headers.join('\r\n')}\r\n\r\n${wrapBase64(Buffer.from(mail.text, 'utf8').toString('base64'))}`;
}

/**
 * Send one mail as the authenticated account. Returns the Gmail message id.
 * With a `threadId` the message is posted into that thread, so a reply shows
 * up under the mail it answers. Throws a sentence naming the missing scope when
 * the token cannot send.
 */
export async function sendMail(client: GmailClientLike, mail: OutgoingMail): Promise<string> {
  if (!client.users.messages.send) {
    throw new Error('Gmail-Versand steht nicht zur Verfügung — es fehlt der Zugriff `gmail.send` (bitte in den Einstellungen neu verbinden)');
  }
  const res = await client.users.messages.send({
    userId: 'me',
    requestBody: {
      raw: Buffer.from(buildRawMail(mail), 'utf8').toString('base64url'),
      ...(mail.threadId ? { threadId: mail.threadId } : {}),
    },
  });
  return res.data.id ?? '';
}

