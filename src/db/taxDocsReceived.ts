import { supabase } from '../lib/supabase';
import { FOLDER_TABLES, type Document } from './documents';
import { getAllClients, type Profile } from './profiles';
import {
  isTaxFolder, isTaxDocFolder, labeledUpload, relabeledName, taxDocKind, taxSeasonOf, taxSeasonWindow,
  type TaxDocKind,
} from '../lib/taxDocKinds';

// A client's Tax Docs Received: the tax files that say what they are, and
// staff saying it for the ones that don't. Staff and admin only; the folder
// tables' own rules let them read and rename every client's files.
//
// Read from the files themselves rather than from their slots: a kind has one
// slot a season however many files are sent for it, and this counts files.

/** PostgREST hands back at most this many rows a request; more is read in pages. */
const PAGE = 1000;

export type TaxFileStatus = 'pending' | 'approved' | 'rejected';

export interface TaxDocFile {
  id: string;
  /** The folder table it is in. */
  table: string;
  /** The full name, label and all. */
  name: string;
  /** What it is. Null when it has no label, or one from the onboarding with no checklist line. */
  kind: TaxDocKind | null;
  /** What it was labeled; null when it was not. */
  label: string | null;
  /** The file's own name, without the label. */
  fileName: string;
  status: TaxFileStatus;
  /** Sent by FTG, so it waits on the client rather than on us. */
  fromFtg: boolean;
  createdAt: string;
  season: string;
}

type Row = Pick<Document, 'id' | 'name' | 'created_at'> & {
  approval_status?: string | null;
  uploaded_by_role?: string | null;
};

function taxDocFile(d: Row, table: string): TaxDocFile {
  const season = taxSeasonOf(d.created_at);
  const up = labeledUpload(d.name, season);
  return {
    id: d.id,
    table,
    name: d.name,
    kind: up?.kind ?? null,
    label: up?.label ?? null,
    fileName: up?.fileName ?? d.name,
    // No status is a row from before there were any, settled long ago.
    status: (d.approval_status ?? 'approved') as TaxFileStatus,
    fromFtg: d.uploaded_by_role === 'staff' || d.uploaded_by_role === 'admin',
    createdAt: d.created_at,
    season,
  };
}

/**
 * One client's tax files, from the documents their profile has already read:
 * every labeled one, and the ones staff could still label.
 */
export function taxDocFilesOf(documents: Document[]): TaxDocFile[] {
  return documents
    .filter(d => isTaxFolder(d.document_type))
    .map(d => taxDocFile(d, d.document_type!))
    .filter(f => f.label !== null || isTaxDocFolder(f.table));
}

// ── The list of tax clients ──────────────────────────────────────────────────

export interface TaxClientRow {
  client: Profile;
  /** Their labeled files this season. */
  files: TaxDocFile[];
}

export interface TaxClients {
  rows: TaxClientRow[];
  /** Folders that could not be read. The counts leave them out, and the page says so. */
  failed: string[];
}

async function readTable(table: string, season: string): Promise<{ rows: (Row & { email: string | null })[]; ok: boolean }> {
  const { from, to } = taxSeasonWindow(season);
  const rows: (Row & { email: string | null })[] = [];
  for (let start = 0; ; start += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select('id, email, name, approval_status, uploaded_by_role, created_at')
      .gte('created_at', from)
      .lt('created_at', to)
      // A label is always followed by this; a name without it was never labeled.
      .like('name', '% — %')
      .order('created_at', { ascending: true })
      .range(start, start + PAGE - 1);
    if (error) { console.error(`taxDocsReceived [${table}]:`, error.message); return { rows, ok: false }; }
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return { rows, ok: true };
  }
}

/**
 * Every tax client with their own labeled files, and anyone whose tax service
 * was taken off but who still has some.
 */
export async function getTaxClients(season: string): Promise<TaxClients> {
  const tables = FOLDER_TABLES.filter(isTaxFolder);
  const [clients, ...reads] = await Promise.all([getAllClients(), ...tables.map(t => readTable(t, season))]);

  const byEmail = new Map<string, TaxDocFile[]>();
  const failed: string[] = [];
  reads.forEach((r, i) => {
    if (!r.ok) failed.push(tables[i]);
    for (const d of r.rows) {
      const file = taxDocFile(d, tables[i]);
      if (file.label === null || !d.email) continue;
      const email = d.email.trim().toLowerCase();
      byEmail.set(email, [...(byEmail.get(email) ?? []), file]);
    }
  });

  const rows = clients
    .map(client => ({ client, files: byEmail.get((client.email ?? '').trim().toLowerCase()) ?? [] }))
    .filter(r => r.client.services?.includes('TAX') || r.files.length > 0);
  return { rows, failed };
}

// ── Labeling ─────────────────────────────────────────────────────────────────

/**
 * Staff say what a file is, or, with a null kind, take its label off. Camaree:
 * "team should be able to label." The file stays in the folder it is in.
 * Returns its new name, or null when it could not be saved.
 */
export async function labelTaxDocument(
  doc: { id: string; name: string; table: string; createdAt: string },
  kind: TaxDocKind | null,
): Promise<string | null> {
  const name = relabeledName(doc.name, kind, taxSeasonOf(doc.createdAt));
  if (name !== doc.name) {
    // Asked for back: a row the rules keep from this person is not an error,
    // it is nothing updated.
    const { data, error } = await supabase
      .from(doc.table)
      .update({ name, file_name: name })
      .eq('id', doc.id)
      .select('id');
    if (error || !data?.length) {
      console.error(`labelTaxDocument [${doc.table}]:`, error?.message ?? 'nothing updated');
      return null;
    }
  }
  await moveKindSlot(doc.id, kind);
  return name;
}

/**
 * The slot the upload opened says what the file is as well, and the Approve
 * window reads it first, so it follows the new label. An onboarding document's
 * slot is left alone: it is the client's own checklist.
 */
async function moveKindSlot(documentId: string, kind: TaxDocKind | null): Promise<void> {
  const { data, error } = await supabase
    .from('document_requirements')
    .select('id, requirement_key')
    .eq('document_id', documentId)
    .eq('service', 'TAX');
  if (error) { console.error('moveKindSlot:', error.message); return; }
  for (const slot of data ?? []) {
    if (!taxDocKind(slot.requirement_key) || slot.requirement_key === kind?.key) continue;
    if (kind) {
      const moved = await supabase
        .from('document_requirements')
        .update({ requirement_key: kind.key })
        .eq('id', slot.id);
      if (!moved.error) continue;
      // Another file already holds that kind's one slot. The name is enough.
    }
    const gone = await supabase.from('document_requirements').delete().eq('id', slot.id);
    if (gone.error) console.error('moveKindSlot:', gone.error.message);
  }
}
