import { describe, it, expect, beforeEach, afterEach, type TaskContext } from 'vitest';
import mongoose from 'mongoose';
import { GOOGLE_SCOPES, upsertUserFromProfile } from '../auth';
import { User } from '../../models/User';

describe('Google OAuth scopes', () => {
  it('requests read-only Drive access for folder browsing', () => {
    expect(GOOGLE_SCOPES).toContain('https://www.googleapis.com/auth/drive.file');
    expect(GOOGLE_SCOPES).toContain('https://www.googleapis.com/auth/drive.readonly');
  });

  it('does not request Sheets or full write access', () => {
    expect(GOOGLE_SCOPES.some((s) => s.includes('spreadsheets'))).toBe(false);
    expect(GOOGLE_SCOPES).not.toContain('https://www.googleapis.com/auth/drive');
    expect(GOOGLE_SCOPES).not.toContain('https://www.googleapis.com/auth/gmail.modify');
  });

  it('asks for read-only Gmail, which the bill intake needs', () => {
    expect(GOOGLE_SCOPES).toContain('https://www.googleapis.com/auth/gmail.readonly');
  });

  it('asks for Gmail send, so the intake can mail its arrival summary', () => {
    expect(GOOGLE_SCOPES).toContain('https://www.googleapis.com/auth/gmail.send');
    // Still no full mailbox control: send + read only.
    expect(GOOGLE_SCOPES).not.toContain('https://www.googleapis.com/auth/gmail.modify');
    expect(GOOGLE_SCOPES).not.toContain('https://mail.google.com/');
  });
});

describe('Google sign-in user upsert', () => {
  const prevAdminEmails = process.env.ADMIN_EMAILS;

  function dbReady(ctx: TaskContext): boolean {
    if (mongoose.connection.readyState === 1) return true;
    ctx.skip();
    return false;
  }

  beforeEach(async () => {
    process.env.ADMIN_EMAILS = 'boss';
    if (mongoose.connection.readyState === 1) await User.deleteMany({});
  });

  afterEach(() => {
    if (prevAdminEmails === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = prevAdminEmails;
  });

  it('keeps an admin role set in the UI instead of resetting it to user', async (ctx) => {
    if (!dbReady(ctx)) return;
    await User.create({
      email: 'sebastian@bumbleflies.de',
      role: 'admin',
      googleId: 'g-1',
    });
    const user = await upsertUserFromProfile({
      id: 'g-1',
      displayName: 'Sebastian',
      emails: [{ value: 'sebastian@bumbleflies.de' }],
    });
    expect(user.get('role')).toBe('admin');
    expect(user.get('lastLoginAt')).toBeInstanceOf(Date);
  });

  it('still promotes emails listed in ADMIN_EMAILS and stamps the sign-in', async (ctx) => {
    if (!dbReady(ctx)) return;
    await User.create({
      email: 'boss@bumbleflies.de',
      role: 'user',
      googleId: 'g-2',
    });
    const user = await upsertUserFromProfile({
      id: 'g-2',
      displayName: 'Boss',
      emails: [{ value: 'boss@bumbleflies.de' }],
    });
    expect(user.get('role')).toBe('admin');
    expect(user.get('lastLoginAt')).toBeInstanceOf(Date);
  });

  it('defaults a new user to the configured role and stamps the sign-in', async (ctx) => {
    if (!dbReady(ctx)) return;
    const user = await upsertUserFromProfile({
      id: 'g-3',
      displayName: 'New',
      emails: [{ value: 'new@bumbleflies.de' }],
    });
    expect(user.get('role')).toBe('user');
    expect(user.get('lastLoginAt')).toBeInstanceOf(Date);
  });
});
