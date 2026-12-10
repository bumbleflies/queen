import { describe, expect, it } from 'vitest';
import { displayNameFromHeader } from '../GmailService';

describe('displayNameFromHeader', () => {
  it('keeps the display name and drops the trailing address', () => {
    expect(displayNameFromHeader('Hetzner Online GmbH <billing@hetzner.com>')).toBe('Hetzner Online GmbH');
    expect(displayNameFromHeader('"Hetzner Online GmbH" <billing@hetzner.com>')).toBe('Hetzner Online GmbH');
  });

  it('falls back to the local part when the header is only an address', () => {
    expect(displayNameFromHeader('<billing@hetzner.com>')).toBe('billing');
    expect(displayNameFromHeader('billing@hetzner.com')).toBe('billing@hetzner.com');
  });

  it('cleans quotes and whitespace', () => {
    expect(displayNameFromHeader('  "Hetzner   Online"  <billing@hetzner.com> ')).toBe('Hetzner Online');
  });

  it('does not mistake an angle-bracket word inside the name for the address', () => {
    expect(displayNameFromHeader('Hetzner <Online> GmbH <billing@hetzner.com>')).toBe('Hetzner <Online> GmbH');
  });
});
