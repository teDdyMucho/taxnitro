import { supabase } from '../lib/supabase';
import { FOLDER_TABLES } from './documents';
import { getAllClients, type Profile } from './profiles';
import { labeledUpload, taxSeasonWindow, type TaxDocKind } from '../lib/taxDocKinds';

// What the Tax Docs Received page reads: every tax file sent this season that
// says what it is, and the tax clients it can belong to. Staff and admin only;
// the folder tables' own rules let them read every client's files.
//
// Read from the files themselves rather than from their slots: a kind has one
// slot a season however many files are sent for it, and the page counts files.

/** Every tax folder, and Unsorted: a file keeps its label wherever staff move it. */
const TABLES = [...FOLDER_TABLES.filter(t => t.startsWith('tax_')), 'unsorted_uploads'];

/** PostgREST hands back at most this many rows a request; more is read in pages. */
const PAGE = 1000;

export type TaxFileStatus = 'pending' | 'approved' | 'rejected';

export interface TaxDocFile {
  id: string;
  table: string;
  /** The client's email, lowercased. */
  email: string;
  /** The kind it counts as. Null for an onboarding document that is on no checklist line. */
  kind: TaxDocKind | null;
  /** What it was labeled, as the client saw it. */
  label: string;
  /** The client's own file name. */
  fileName: string;
  url: string;
  status: TaxFileStatus;
  createdAt: string;
}

export interface TaxDocsReceived {
  /** Every tax client, whether they have sent anything or not. */
  clients: Profile[];
  files: TaxDocFile[];
  /** Folders that could not be read. The totals leave them out, and the page says so. */
  failed: string[];
}

async function readTable(table: string, season: string): Promise<{ rows: any[]; ok: boolean }> {
  const { from, to } = taxSeasonWindow(season);
  const rows: any[] = [];
  for (let start = 0; ; start += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select('id, email, name, file_name, document_url, approval_status, created_at')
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

export async function getTaxDocsReceived(season: string): Promise<TaxDocsReceived> {
  const [clients, ...reads] = await Promise.all([
    getAllClients(),
    ...TABLES.map(t => readTable(t, season)),
  ]);

  const files: TaxDocFile[] = [];
  const failed: string[] = [];
  reads.forEach((r, i) => {
    const table = TABLES[i];
    if (!r.ok) failed.push(table);
    for (const d of r.rows) {
      const up = labeledUpload(d.name, season);
      if (!up || !d.email) continue;
      files.push({
        id: d.id,
        table,
        email: String(d.email).trim().toLowerCase(),
        kind: up.kind,
        label: up.label,
        fileName: up.fileName,
        url: d.document_url,
        status: (d.approval_status ?? 'pending') as TaxFileStatus,
        createdAt: d.created_at,
      });
    }
  });

  return {
    clients: clients.filter(c => c.services?.includes('TAX')),
    files,
    failed,
  };
}
