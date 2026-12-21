import type { Ionicons } from '@expo/vector-icons';
import { TAX_DOCS, taxDocLabel } from './taxOnboarding';

// FTG's tax documents checklist, and what a tax client says each upload is.
//
// Camaree, 15 Dec 2026: "As clients upload, they should be indicating what
// kind of documents they are uploading. For the income docs please have them
// select one of the 4 specific types: W2, 1099, 1098 or Other Income
// Statements ex. Alimony, rental income, gambling winnings. Once the forms are
// uploaded, it'd be great to have a Tax Docs Received Overview page that shows
// the totals of everything based on the selection and how it was labeled."
//
// Camaree, 22 Dec 2026: "Tax documents don't ever need to be pooled. it will
// only be useful by client only." So nothing totals across clients: each
// client's Tax Docs Received is on their own profile. The team can label a file
// too, and a file counts only once it has been accepted.
//
// The lines are FTG's own checklist, in its order and with its numbers. Two of
// them are not uploads: the 7216 consent is covered in the Welcome Packet and
// the disclosure consent in Data Privacy, so the checklist shows them as
// covered and no client is asked for them.
//
// An upload's kind is carried the way a required item's is: its label goes in
// front of the file's name ("W-2 — w2.pdf"), and its slot in
// document_requirements is opened for the season. Tax Docs Received counts by
// the name, so a file keeps its kind wherever staff move it.
//
// No database in this file. Keys are stored against slots, so a key, once
// used, is never renamed: retire it and add a new one. They are kept apart from
// the onboarding's own keys (lib/taxOnboarding.ts), so neither fills the
// other's slot.

export interface TaxDocKind {
  /** Stable: the kind's slot in document_requirements is stored against it. */
  key: string;
  /** What the client picks, and what goes in front of the file's name. */
  label: string;
  /** One line on what counts, shown under the choice. */
  hint?: string;
  /** The folder table an upload of this kind lands in. */
  folder: string;
  icon: keyof typeof Ionicons.glyphMap;
}

export interface TaxChecklistLine {
  /** Its number on FTG's checklist. */
  n: number;
  /** As the checklist words it. */
  title: string;
  /** "If applicable", where the checklist says so. */
  note?: string;
  /** The uploads that count for this line. Empty on a line that is covered. */
  kinds: TaxDocKind[];
  /** Where a line that is not an upload is covered. */
  covered?: string;
}

const IDENTIFICATION = 'tax_identification';
const CLIENT_UPLOADS = 'tax_client_uploads';

const kind = (key: string, label: string, folder: string, icon: TaxDocKind['icon'], hint?: string): TaxDocKind =>
  ({ key, label, folder, icon, hint });

/** The checklist, line by line. */
export const TAX_CHECKLIST: TaxChecklistLine[] = [
  { n: 1, title: "Valid ID / Driver's License", kinds: [
    kind('valid_id', "Valid ID / Driver's License", IDENTIFICATION, 'card-outline',
      "Yours, and your spouse's if you file together. Front and back."),
  ] },
  { n: 2, title: 'Social Security Card (taxpayer and dependents)', kinds: [
    kind('ssn_card', 'Social Security Card', IDENTIFICATION, 'id-card-outline',
      "Yours, and each dependent's."),
  ] },
  { n: 3, title: 'Proof of Relationship (birth certificate of dependent)', kinds: [
    kind('relationship_proof', 'Proof of Relationship', IDENTIFICATION, 'people-outline',
      'A birth certificate for each dependent.'),
  ] },
  // The one line with a choice: which of the four it is.
  { n: 4, title: 'Proof of Income', kinds: [
    kind('income_w2',    'W-2',  CLIENT_UPLOADS, 'briefcase-outline', 'From each employer.'),
    kind('income_1099',  '1099', CLIENT_UPLOADS, 'document-text-outline', 'Any 1099: NEC, K, MISC, INT, DIV, B, G, R or SSA-1099.'),
    kind('income_1098',  '1098', CLIENT_UPLOADS, 'document-attach-outline', 'Mortgage interest, 1098-T tuition or 1098-E student loan.'),
    kind('income_other', 'Other Income Statement', CLIENT_UPLOADS, 'cash-outline', 'Alimony, rental income, gambling winnings and the like.'),
  ] },
  { n: 5, title: 'IRS Letters', note: 'If applicable', kinds: [
    kind('irs_letter', 'IRS Letter', 'tax_irs_notices', 'mail-open-outline',
      'Any letter from the IRS or your state tax office.'),
  ] },
  { n: 6, title: 'Proof of Head of Household Status', note: 'If applicable', kinds: [
    kind('hoh_proof', 'Proof of Head of Household', CLIENT_UPLOADS, 'home-outline',
      'A utility bill, lease or rent receipt.'),
  ] },
  { n: 7, title: 'Consent to Use (7216)', kinds: [], covered: 'Covered in the Welcome Packet' },
  { n: 8, title: 'Consent to Disclosure', kinds: [], covered: 'Covered in Data Privacy' },
  { n: 9, title: 'Certification of a Schedule C', note: 'If applicable', kinds: [
    kind('schedule_c_cert', 'Certification of Schedule C', CLIENT_UPLOADS, 'ribbon-outline'),
  ] },
  { n: 10, title: 'Schedule C Reconstruct', note: 'If applicable', kinds: [
    kind('schedule_c_reconstruct', 'Schedule C Reconstruct', CLIENT_UPLOADS, 'construct-outline',
      "Your business's income and expenses for the year."),
  ] },
  { n: 11, title: 'Proof of Expenses (receipts)', note: 'If applicable', kinds: [
    kind('expense_receipts', 'Proof of Expenses', CLIENT_UPLOADS, 'receipt-outline', 'Receipts.'),
  ] },
  { n: 12, title: 'Business Cards, Flyers', note: 'If applicable', kinds: [
    kind('business_cards', 'Business Cards or Flyers', CLIENT_UPLOADS, 'megaphone-outline'),
  ] },
  // No "if applicable" on the checklist itself; Camaree: "mark optional yes".
  { n: 13, title: 'Notarized Documents (letters, childcare forms, income verification)', note: 'If applicable', kinds: [
    kind('notarized_docs', 'Notarized Document', CLIENT_UPLOADS, 'shield-checkmark-outline',
      'Letters, childcare forms, income verification.'),
  ] },
  { n: 14, title: 'Copy of Prior Year Tax Return', kinds: [
    kind('prior_year_return', 'Prior Year Tax Return', 'tax_prior_returns', 'archive-outline',
      "A copy of last year's return."),
  ] },
];

/**
 * Not on FTG's checklist, but clients could always send them, each to a folder
 * of its own: kept so nothing they sent before has nowhere to go now.
 */
export const TAX_EXTRA_KINDS: TaxDocKind[] = [
  kind('ip_pin_letter',  'IP PIN',         'tax_ip_pins',           'key-outline',    'The IRS letter with your 6-digit PIN.'),
  kind('irs_transcript', 'IRS Transcript', 'tax_prior_transcripts', 'reader-outline'),
];

/** Every kind a client can pick, checklist first. */
export const TAX_DOC_KINDS: TaxDocKind[] = [...TAX_CHECKLIST.flatMap(l => l.kinds), ...TAX_EXTRA_KINDS];

export const taxDocKind = (key: string | null | undefined): TaxDocKind | undefined =>
  TAX_DOC_KINDS.find(k => k.key === key);

/** The checklist line a kind counts on; undefined for the extras. */
export const checklistLineOf = (key: string): TaxChecklistLine | undefined =>
  TAX_CHECKLIST.find(l => l.kinds.some(k => k.key === key));

/** The uploads a client picks from, in groups, as the upload sheet lists them. */
export const TAX_UPLOAD_GROUPS: { title: string; kinds: TaxDocKind[] }[] = [
  { title: 'Tax · ID and family',    kinds: TAX_CHECKLIST.filter(l => l.n <= 3).flatMap(l => l.kinds) },
  { title: 'Tax · Proof of income',  kinds: TAX_CHECKLIST.find(l => l.n === 4)!.kinds },
  { title: 'Tax · Other documents',  kinds: [...TAX_CHECKLIST.filter(l => l.n >= 5).flatMap(l => l.kinds), ...TAX_EXTRA_KINDS] },
];

// ── The onboarding's documents ───────────────────────────────────────────────
// The onboarding asks for its own, more particular documents, and names each
// upload for the one it is ("W-2 from each employer — w2.pdf"). Each counts on
// the line of the checklist it is. Those with no line count as themselves.

const ONBOARDING_KIND: Record<string, string> = {
  photo_id:         'valid_id',
  spouse_photo_id:  'valid_id',
  prior_return:     'prior_year_return',
  w2:               'income_w2',
  '1099_nec':       'income_1099',
  '1099_g':         'income_1099',
  '1099_investments': 'income_1099',
  '1099_r':         'income_1099',
  '1098':           'income_1098',
  '1098_t':         'income_1098',
  '1098_e':         'income_1098',
  rental_summary:   'income_other',
  irs_letters:      'irs_letter',
  ip_pin:           'ip_pin_letter',
};

// ── Reading an upload's kind from its name ───────────────────────────────────

const SEP = ' — ';

export interface LabeledUpload {
  /** The kind it counts as. Null for an onboarding document with no line on the checklist. */
  kind: TaxDocKind | null;
  /** What it was labeled, as the client saw it. */
  label: string;
  /** Set when it was sent from the onboarding: that document's own key. */
  onboardingKey?: string;
  /** The client's own file name, without the label. */
  fileName: string;
}

/**
 * What a tax upload was labeled, read from the front of its name. Longest label
 * first, so no label is mistaken for a shorter one it starts with. Null for a
 * file with no tax label: one sent before there were any, or to Not sure.
 */
export function labeledUpload(name: string | null | undefined, season: string): LabeledUpload | null {
  if (!name) return null;
  const labels: { label: string; kind: TaxDocKind | null; onboardingKey?: string }[] = [
    ...TAX_DOC_KINDS.map(k => ({ label: k.label, kind: k })),
    ...TAX_DOCS.map(d => ({
      label: taxDocLabel(d, season),
      kind: taxDocKind(ONBOARDING_KIND[d.key]) ?? null,
      onboardingKey: d.key,
    })),
  ].sort((a, b) => b.label.length - a.label.length);
  const hit = labels.find(l => name.startsWith(l.label + SEP));
  if (!hit) return null;
  return {
    kind: hit.kind,
    label: hit.label,
    ...(hit.onboardingKey ? { onboardingKey: hit.onboardingKey } : {}),
    fileName: name.slice(hit.label.length + SEP.length) || name,
  };
}

/**
 * The uploads a season counts: from 1 November before it to 1 November of it.
 * The 2027 season's documents come in from late 2026, extensions are filed by
 * 15 October 2027, and the next season's start after that.
 */
export function taxSeasonWindow(season: string): { from: string; to: string } {
  const y = Number(season);
  return { from: `${y - 1}-11-01`, to: `${y}-11-01` };
}

/** The season a file counts in, from the day it was sent. */
export function taxSeasonOf(createdAt: string): string {
  const d = new Date(createdAt);
  return String(d.getUTCFullYear() + (d.getUTCMonth() >= 10 ? 1 : 0));
}

/**
 * A file's name once staff say what it is: the new label in front, in place of
 * any it had. A null kind takes the label off.
 */
export function relabeledName(name: string, kind: TaxDocKind | null, season: string): string {
  const file = labeledUpload(name, season)?.fileName ?? name;
  return kind ? `${kind.label}${SEP}${file}` : file;
}

// ── Where a client's tax documents are ───────────────────────────────────────

/** FTG's own paperwork: nothing in these is a document the client was asked for. */
const FTG_FOLDERS = ['tax_contracts', 'tax_invoices', 'tax_return_information'];

/** A folder a labeled tax file can be in: any TAX folder, or Unsorted. */
export const isTaxFolder = (table: string | null | undefined): boolean =>
  !!table && (table.startsWith('tax_') || table === 'unsorted_uploads');

/** One whose files staff are asked to label. */
export const isTaxDocFolder = (table: string | null | undefined): boolean =>
  isTaxFolder(table) && !FTG_FOLDERS.includes(table!);
