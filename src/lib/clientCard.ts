import type { Profile } from '../db/profiles';

// What a client card is drawn and sorted with, wherever clients are listed as
// cards: the Clients page and Tax Docs Received.

/**
 * What a client sorts under, A to Z. Camaree, 22 Dec 2026: "fix the client
 * page to show the clients alphabetically by the company name." A client with
 * no company recorded sorts by their last name, then their full name.
 */
export const clientSortName = (c: Pick<Profile, 'company_name' | 'last_name' | 'full_name'>): string =>
  (c.company_name?.trim() || c.last_name?.trim() || c.full_name || '').toLowerCase();

const AVATAR_GRADIENTS: [string, string][] = [
  ['#E8B923', '#B5905B'],
  ['#B5905B', '#8B6914'],
  ['#3A3131', '#4A3E3E'],
  ['#2C2320', '#3A3131'],
  ['#B5905B', '#E8B923'],
  ['#8B6914', '#B5905B'],
];

export function avatarGradient(name: string): [string, string] {
  const code = (name ?? '?').charCodeAt(0) % AVATAR_GRADIENTS.length;
  return AVATAR_GRADIENTS[code];
}

export function mkInitials(name: string) {
  return (name ?? '?').split(' ').map(x => x[0]).join('').toUpperCase().slice(0, 2);
}
