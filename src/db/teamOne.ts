import { supabase } from '../lib/supabase';
import type { ClientService } from '../context/AuthContext';
import type { Profile } from './profiles';
import { uploadDocumentToStorage, createDocumentRecord } from './documents';
import { emailAboutUploads } from '../lib/uploadEmail';
import { emailClientAbout, emailFtgTeamOneUpdate, emailTeamOneAbout, type TeamOneNews } from '../lib/activityEmail';
import { TEAM_ONE } from './partners';

// Partner teams: Team One, and since Dec 2026 any other outside team
// (db/partners.ts, database/partner_teams.sql). Everything below is per team:
// a client is assigned to a team, a team's updates and items are its own, and
// staff review them a team at a time. Where no team is given it is Team One,
// as before teams.
//
// Team One — Camaree's "special user" on the staff side.
//
// Access (database/team_one_access.sql): staff "select and deselect Team One
// Access to different clients and their respective folders over time", per
// service, on the client's Update Profile tray.
//
// Updates and review (database/team_one_updates.sql): Team One reports an
// estimated completion date per service, and for BK and CFO a query sheet link,
// a P&L and a balance sheet. Staff mark each link or file Approved, Denied or
// Escalate. Approving files it into the client's account and tells them;
// denying sends it back to Team One; escalating sends it to Daja, who can send
// it back for revision or leave the client a note.
//
// The database enforces all of it. This module reads and writes it.

/** The services Team One can be given, in the order the tabs show them. */
export const TEAM_ONE_SERVICES: ClientService[] = ['TAX', 'YER', 'BK', 'CFO'];

/** The services Team One reports on — Camaree's list: TAX, BK or CFO. */
export type UpdateService = 'TAX' | 'BK' | 'CFO';
export const UPDATE_SERVICES: UpdateService[] = ['TAX', 'BK', 'CFO'];
/** Those that come with a query sheet, a P&L and a balance sheet. */
export const hasStatements = (svc: UpdateService): svc is 'BK' | 'CFO' => svc === 'BK' || svc === 'CFO';
/** TAX comes with the tax returns and any other tax documents, each optional. */
export const hasTaxFiles = (svc: UpdateService) => svc === 'TAX';

/** Daja, who escalations go to. */
export const ESCALATION_EMAIL = 'info@financetherapygroup.com';

export type TeamOneKind = 'query_sheet' | 'pnl' | 'balance' | 'tax_return' | 'other_tax_doc';
export type TeamOneStatus = 'pending' | 'approved' | 'denied' | 'escalated' | 'revise' | 'noted';

export const KIND_LABEL: Record<TeamOneKind, string> = {
  query_sheet:   'Query Sheet',
  pnl:           'P&L',
  balance:       'Balance Sheet',
  tax_return:    'Tax Return',
  other_tax_doc: 'Other Tax Document',
};

export const STATUS_LABEL: Record<TeamOneStatus, string> = {
  pending:   'Waiting for review',
  approved:  'Approved',
  denied:    'Denied',
  escalated: 'Escalated to Daja',
  revise:    'Revise',
  noted:     'Note sent to client',
};

export interface TeamOneUpdate {
  id: string;
  client_email: string;
  service: UpdateService;
  /** 'YYYY-MM-DD'. */
  est_completion: string;
  submitted_by: string | null;
  created_at: string;
  /** The partner team that sent it. Absent before partner_teams.sql: Team One. */
  team?: string;
}

export interface TeamOneItem {
  id: string;
  update_id: string;
  client_email: string;
  service: UpdateService;
  kind: TeamOneKind;
  url: string;
  file_name: string | null;
  status: TeamOneStatus;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  filed_table: string | null;
  filed_document_id: string | null;
  created_at: string;
  /** The partner team that sent it. Absent before partner_teams.sql: Team One. */
  team?: string;
  /** What the team said when it sent the item back for review after it was turned down. */
  partner_note?: string | null;
  resubmitted_at?: string | null;
  /** The update it came in with, for its estimated completion date. */
  team_one_updates?: Pick<TeamOneUpdate, 'est_completion' | 'submitted_by' | 'created_at'> | null;
}

/** Stored lowercased, so a profile kept as CATRICEOLOGY@GMAIL.COM still matches. */
const key = (email: string) => email.trim().toLowerCase();

// ── Access ───────────────────────────────────────────────────────────────────

/**
 * The services this client is assigned to a team for (Team One unless named).
 * Empty when they are not assigned — and when the table is not there yet, so a
 * database that has not run the migration reads as "nobody assigned" rather
 * than an error. A partner login reads its own team's row only.
 */
export async function getTeamOneServices(
  clientEmail: string | null | undefined,
  team: string = TEAM_ONE,
): Promise<ClientService[]> {
  if (!clientEmail) return [];
  const { data, error } = await supabase
    .from('team_one_assignments')
    .select('services')
    .eq('client_email', key(clientEmail))
    .eq('team', team)
    .maybeSingle();
  if (error) { console.warn('getTeamOneServices:', error.message); return []; }
  return ((data?.services ?? []) as ClientService[]).filter(s => TEAM_ONE_SERVICES.includes(s));
}

/** Every team this client is assigned to, and for what: { team_one: ['BK'], … }. */
export async function getPartnerAssignments(
  clientEmail: string | null | undefined,
): Promise<Record<string, ClientService[]>> {
  if (!clientEmail) return {};
  const { data, error } = await supabase
    .from('team_one_assignments')
    .select('team, services')
    .eq('client_email', key(clientEmail));
  if (error) { console.warn('getPartnerAssignments:', error.message); return {}; }
  const out: Record<string, ClientService[]> = {};
  for (const row of data ?? []) {
    const services = ((row.services ?? []) as ClientService[]).filter(s => TEAM_ONE_SERVICES.includes(s));
    if (services.length) out[(row.team as string) || TEAM_ONE] = services;
  }
  return out;
}

/** Set them for one team. An empty list takes the team off this client. */
export async function setTeamOneServices(
  clientEmail: string,
  services: ClientService[],
  assignedBy: string | null,
  team: string = TEAM_ONE,
): Promise<boolean> {
  const { error } = await supabase
    .from('team_one_assignments')
    .upsert(
      { team, client_email: key(clientEmail), services: TEAM_ONE_SERVICES.filter(s => services.includes(s)), assigned_by: assignedBy },
      { onConflict: 'team,client_email' },
    );
  if (error) { console.error('setTeamOneServices:', error.message); return false; }
  return true;
}

// ── Team One submits ─────────────────────────────────────────────────────────

export interface PickedDoc { uri: string; name: string; mimeType: string }

export interface UpdateEntry {
  service: UpdateService;
  /** 'YYYY-MM-DD'. */
  estCompletion: string;
  querySheetUrl?: string;
  pnl?: PickedDoc | null;
  balance?: PickedDoc | null;
  /** TAX: the returns, and any other tax documents. */
  taxReturns?: PickedDoc[];
  otherTaxDocs?: PickedDoc[];
}

/** How a service reads in FTG's email about an update. */
const SERVICE_NAME: Record<UpdateService, string> = { TAX: 'Tax', BK: 'Bookkeeping', CFO: 'CFO' };

const shortDate = (ymd: string) => {
  const d = new Date(`${ymd}T00:00:00`);
  return isNaN(d.getTime()) ? ymd : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

const andList = (xs: string[]) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

/**
 * Send a partner team's update for one client: an update per service, and an
 * item per link or file. Files go to documents/team_one/<client email>/, the
 * one place in storage a partner may write. Returns what could not be sent,
 * and emails FTG what was.
 */
export async function submitTeamOneUpdate(
  clientEmail: string,
  entries: UpdateEntry[],
  submittedBy: string | null,
  clientName?: string | null,
  team: { key: string; name: string | null } = { key: TEAM_ONE, name: 'Team One' },
): Promise<{ ok: boolean; failed: string[] }> {
  const email = key(clientEmail);
  const failed: string[] = [];
  // FTG's email: a line per service that went through.
  const lines: string[] = [];

  for (const e of entries) {
    const { data: up, error } = await supabase
      .from('team_one_updates')
      .insert({ client_email: email, service: e.service, est_completion: e.estCompletion, submitted_by: submittedBy, team: team.key })
      .select('id')
      .single();
    if (error || !up) {
      console.error('submitTeamOneUpdate:', error?.message);
      failed.push(`${e.service} update`);
      continue;
    }
    const line = `${SERVICE_NAME[e.service]}: estimated completion ${shortDate(e.estCompletion)}`;
    if (!hasStatements(e.service) && !hasTaxFiles(e.service)) { lines.push(line); continue; }

    const items: Pick<TeamOneItem, 'update_id' | 'client_email' | 'service' | 'kind' | 'url' | 'file_name' | 'team'>[] = [];
    const base = { update_id: up.id as string, client_email: email, service: e.service, team: team.key };
    if (e.querySheetUrl?.trim()) {
      items.push({ ...base, kind: 'query_sheet', url: e.querySheetUrl.trim(), file_name: null });
    }
    const files: [TeamOneKind, PickedDoc][] = [
      ...(e.pnl ? [['pnl', e.pnl] as [TeamOneKind, PickedDoc]] : []),
      ...(e.balance ? [['balance', e.balance] as [TeamOneKind, PickedDoc]] : []),
      ...(e.taxReturns ?? []).map(d => ['tax_return', d] as [TeamOneKind, PickedDoc]),
      ...(e.otherTaxDocs ?? []).map(d => ['other_tax_doc', d] as [TeamOneKind, PickedDoc]),
    ];
    for (const [kind, doc] of files) {
      // documents/team_one/<client email>/<time>_<name> — see the storage policy.
      const url = await uploadDocumentToStorage('team_one', email, doc.uri, doc.name, doc.mimeType);
      if (!url) { failed.push(`${e.service} ${KIND_LABEL[kind]} (${doc.name})`); continue; }
      items.push({ ...base, kind, url, file_name: doc.name });
    }
    let sent = items;
    if (items.length) {
      const { error: itemErr } = await supabase.from('team_one_items').insert(items);
      if (itemErr) {
        console.error('submitTeamOneUpdate items:', itemErr.message);
        failed.push(`${e.service} links and files`);
        sent = [];
      }
    }
    const what = sent.map(i => i.kind === 'query_sheet' ? 'the query sheet link' : `the ${KIND_LABEL[i.kind]} (${i.file_name})`);
    lines.push(what.length ? `${line}, with ${andList(what)}` : line);
  }
  emailFtgTeamOneUpdate(email, clientName, lines, team);
  return { ok: failed.length === 0, failed };
}

/**
 * A turned-down item (denied, or sent back to revise) goes back to FTG for
 * review with the team's note on what changed. FTG hears by email.
 */
export async function resubmitItem(
  item: TeamOneItem,
  note: string,
  clientName: string | null | undefined,
  team: { key: string; name: string | null },
): Promise<boolean> {
  const text = note.trim();
  if (!text) return false;
  const { data, error } = await supabase.rpc('resubmit_team_one_item', { p_id: item.id, p_note: text });
  if (error || data !== true) { console.error('resubmitItem:', error?.message ?? 'not resubmitted'); return false; }
  const what = item.kind === 'query_sheet' ? 'the query sheet link' : `the ${KIND_LABEL[item.kind]} (${item.file_name ?? 'file'})`;
  emailFtgTeamOneUpdate(item.client_email, clientName, [`Sent ${what} back for review: "${text}"`], team);
  return true;
}

// ── Reading ──────────────────────────────────────────────────────────────────

/**
 * Items, newest first: for staff every team's, or one team's when named; a
 * partner login's own team's, whatever is asked.
 */
export async function listTeamOneItems(statuses?: TeamOneStatus[], team?: string): Promise<TeamOneItem[]> {
  let q = supabase
    .from('team_one_items')
    .select('*, team_one_updates(est_completion, submitted_by, created_at)')
    .order('created_at', { ascending: false })
    .limit(500);
  if (statuses?.length) q = q.in('status', statuses);
  if (team) q = q.eq('team', team);
  const { data, error } = await q;
  if (error) { console.warn('listTeamOneItems:', error.message); return []; }
  return (data ?? []) as TeamOneItem[];
}

/** Every update, newest first, for the completion dates; one team's when named. */
export async function listTeamOneUpdates(team?: string): Promise<TeamOneUpdate[]> {
  let q = supabase
    .from('team_one_updates')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(500);
  if (team) q = q.eq('team', team);
  const { data, error } = await q;
  if (error) { console.warn('listTeamOneUpdates:', error.message); return []; }
  return (data ?? []) as TeamOneUpdate[];
}

/** How many items wait on these statuses — the badge on the menu; one team's when named. */
export async function countTeamOneItems(statuses: TeamOneStatus[], team?: string): Promise<number> {
  let q = supabase
    .from('team_one_items')
    .select('id', { count: 'exact', head: true })
    .in('status', statuses);
  if (team) q = q.eq('team', team);
  const { count, error } = await q;
  if (error) return 0;
  return count ?? 0;
}

// ── Staff review ─────────────────────────────────────────────────────────────

interface Reviewer { email: string | null; name?: string | null; role?: string | null }

/** Set the item's status, and tell the team that sent it, by email, what became of it. */
async function setStatus(id: string, status: TeamOneStatus, note: string | null, me: Reviewer, tell: TeamOneNews, extra: Record<string, unknown> = {}) {
  const { data, error } = await supabase
    .from('team_one_items')
    .update({ status, review_note: note, reviewed_by: me.email, reviewed_at: new Date().toISOString(), ...extra })
    .eq('id', id)
    .select('id, client_email, team');
  if (error) { console.error('team one review:', error.message); return false; }
  if (data?.length) {
    emailTeamOneAbout(data[0].client_email as string, tell, { key: (data[0].team as string) || TEAM_ONE, name: null });
  }
  return !!data?.length;
}

/** Back to the team, with what to fix. */
export const denyItem = (id: string, note: string, me: Reviewer) => setStatus(id, 'denied', note.trim() || null, me, 'sent_back');
/** To Daja. */
export const escalateItem = (id: string, note: string, me: Reviewer) => setStatus(id, 'escalated', note.trim() || null, me, 'escalated');
/** Daja sends it back to Team One. */
export const reviseItem = (id: string, note: string, me: Reviewer) => setStatus(id, 'revise', note.trim() || null, me, 'sent_back');

/** What the client sees the item called once it is filed. */
export function filedName(item: TeamOneItem): string {
  if (item.kind === 'query_sheet') {
    const when = item.team_one_updates?.est_completion ?? item.created_at.slice(0, 10);
    return `${item.service} Query Sheet — ${when}`;
  }
  return item.file_name || `${item.service === 'TAX' ? '' : `${item.service} `}${KIND_LABEL[item.kind]}`;
}

/**
 * Approve: file it into the folder chosen, as an FTG upload, and tell the
 * client — in the app, and by email once the upload-email flow is on.
 */
export async function approveItem(item: TeamOneItem, table: string, client: Profile, me: Reviewer): Promise<boolean> {
  const name = filedName(item);
  const doc = await createDocumentRecord({
    userId: client.id,
    email: client.email,
    name,
    documentUrl: item.url,
    documentType: table,
    uploadedByRole: me.role === 'admin' ? 'admin' : 'staff',
    uploadedBy: me.email ?? 'staff',
  });
  if (!doc) return false;
  const ok = await setStatus(item.id, 'approved', null, me, 'approved', { filed_table: table, filed_document_id: doc.id });
  if (!ok) return false;
  await supabase.rpc('notify_client', {
    p_email: client.email,
    p_title: 'New document from FTG',
    p_message: `${name} has been added to your account.`,
  });
  void emailAboutUploads({
    event: 'internal_upload',
    clientEmail: client.email,
    clientName: client.full_name,
    uploadedBy: me.email,
    files: [{ name, table }],
  });
  return true;
}

/**
 * Daja's other answer to an escalation: a note the client can read, which
 * tells them it is there.
 */
export async function noteToClient(item: TeamOneItem, body: string, client: Profile, me: Reviewer): Promise<boolean> {
  const text = body.trim();
  if (!text) return false;
  const { error } = await supabase.from('client_shared_notes').insert({
    client_email: key(client.email),
    body: text,
    author_email: me.email,
    author_name: me.name ?? null,
    source: 'escalation',
  });
  if (error) { console.error('noteToClient:', error.message); return false; }
  const ok = await setStatus(item.id, 'noted', text, me, 'noted');
  await supabase.rpc('notify_client', {
    p_email: client.email,
    p_title: 'A note from FTG',
    p_message: text.length > 140 ? `${text.slice(0, 137)}…` : text,
  });
  emailClientAbout(client.email, 'notes');
  return ok;
}
