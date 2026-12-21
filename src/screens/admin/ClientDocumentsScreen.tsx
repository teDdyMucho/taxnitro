import React, { useState, useCallback, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  Modal,
  Pressable,
  TextInput,
  Platform,
  ScrollView,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import WebView from 'react-native-webview';
import { Colors } from '../../constants/colors';
import { StatusBadge } from '../../components/StatusBadge';
import { Profile, ClientService, STATUS_LOOK, statusOf } from '../../db/profiles';
import { ClientManageModal } from '../../components/ClientManageModal';
import { useAuth } from '../../context/AuthContext';
import { useSheetStyles } from '../../hooks/useSheetStyles';
import {
  getDocumentsByEmail,
  deleteDocumentWithReason,
  renameDocument,
  updateDocumentStatus,
  moveDocumentToFolder,
  Document,
} from '../../db/documents';
import { createCustomRequest } from '../../db/customRequests';
import {
  useDownloadSelection, DownloadSelectionBar, DownloadNotice, SelectCheckbox,
} from '../../components/DownloadSelectionBar';
import { listSubfoldersForClient, createSubfolder, renameSubfolder, deleteSubfolder, nestSubfolder, moveSubfolderToFolder, moveDocumentToSubfolder, descendantIds, subfolderPath, Subfolder } from '../../db/subfolders';
import { moveDestinations } from '../../lib/folderCatalog';
import { dashboardForClient } from '../../lib/clientDashboards';
import { useResponsive } from '../../hooks/useResponsive';
import { getTeamOneServices } from '../../db/teamOne';
import { TeamOneUpdateModal } from '../../components/TeamOneUpdateModal';
import { ClientDetailsPanel } from '../../components/ClientDetailsPanel';
import { TeamOneChatPanel, PartnerChatPanels } from '../../components/TeamOneChatPanel';
import { AdminUploadModal } from '../../components/AdminUploadModal';
import { inviteClient } from '../../lib/adminUsers';
import { ClientQuestionnairePanel } from '../../components/ClientQuestionnairePanel';
import { ClientTaxOnboardingPanel } from '../../components/ClientTaxOnboardingPanel';
import { ClientTaxDocsPanel } from '../../components/ClientTaxDocsPanel';
import {
  monthOf, formatMonthLabel,
  itemsForClient, requiredItemForDocName, stripRequirementPrefix,
  folderTableLabel, normalizeBankAccounts, RequiredItem, BANK_STATEMENTS_KEY,
} from '../../db/requirements';

interface Props {
  client: Profile;
  onBack: () => void;
  /** Opens this client's financial dashboard, when one has been built. */
  onOpenDashboard?: () => void;
  /** Opens this client's own portal as they see it, read-only. Staff and admin only. */
  onViewAsClient?: () => void;
  /**
   * The folder that was open last time. This screen is unmounted whenever
   * another tab is shown, so where you were has to be kept above it.
   */
  openFolderKey?: string | null;
  onFolderChange?: (key: string | null) => void;
  /** Opened from Tax Docs Received in the menu: start on TAX with theirs open. */
  openTaxDocs?: boolean;
  /** Told when the tray saves, so the screen above can update its copy. */
  onClientChange?: (client: Profile) => void;
}


// ── Viewer Modal ──────────────────────────────────────────────────────────────

function DocViewerModal({ url, onClose }: { url: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: Colors.bgDeep, paddingTop: insets.top }}>
        <View style={vm.bar}>
          <TouchableOpacity onPress={onClose} style={vm.closeBtn}>
            <Ionicons name="close" size={20} color={Colors.textPrimary} />
          </TouchableOpacity>
          <Text style={vm.barTitle} numberOfLines={1}>Document Preview</Text>
        </View>
        {Platform.OS === 'web'
          ? React.createElement('iframe', {
              src: url,
              style: { flex: 1, width: '100%', height: '100%', border: 'none' },
            })
          : <WebView source={{ uri: url }} style={{ flex: 1 }} />}
      </View>
    </Modal>
  );
}

const vm = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    gap: 12,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Colors.bgMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barTitle: { color: Colors.textPrimary, fontSize: 16, fontWeight: '700', flex: 1 },
});

// ── Rename Modal ──────────────────────────────────────────────────────────────

function RenameModal({ visible, current, onConfirm, onCancel, what = 'Document', note, title, confirmLabel = 'Rename' }: {
  visible: boolean; current: string; onConfirm: (v: string) => void; onCancel: () => void;
  /** What is being renamed, so the title says it. */
  what?: string;
  /** A line under the title, when there is something worth saying. */
  note?: string;
  /** The whole title, when it is not a rename — "New Folder". */
  title?: string;
  confirmLabel?: string;
}) {
  const [value, setValue] = useState(current);
  useEffect(() => { setValue(current); }, [current, visible]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={rm.overlay} onPress={onCancel}>
        <Pressable style={rm.box} onPress={() => {}}>
          <Text style={rm.title}>{title ?? `Rename ${what}`}</Text>
          {note ? <Text style={rm.note}>{note}</Text> : null}
          <TextInput
            style={rm.input}
            value={value}
            onChangeText={setValue}
            placeholder={title ? 'Folder name...' : 'New name...'}
            placeholderTextColor={Colors.textMuted}
            autoFocus
            selectTextOnFocus
          />
          <View style={rm.row}>
            <TouchableOpacity style={rm.cancelBtn} onPress={onCancel}>
              <Text style={rm.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={rm.confirmBtn} onPress={() => value.trim() && onConfirm(value.trim())}>
              <Text style={rm.confirmText}>{confirmLabel}</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const rm = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  box: { backgroundColor: Colors.bgCard, borderRadius: 20, padding: 24, width: 320, gap: 16, borderWidth: 1, borderColor: Colors.border },
  title: { color: Colors.textPrimary, fontSize: 17, fontWeight: '700' },
  // The box already spaces its children; no margins needed here.
  note: { color: Colors.textMuted, fontSize: 12.5, lineHeight: 18, marginTop: -8 },
  input: { backgroundColor: Colors.bgMid, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: Colors.textPrimary, fontSize: 14, borderWidth: 1, borderColor: Colors.border },
  row: { flexDirection: 'row', gap: 10 },
  cancelBtn: { flex: 1, backgroundColor: Colors.bgMid, borderRadius: 10, paddingVertical: 13, alignItems: 'center', borderWidth: 1, borderColor: Colors.border },
  cancelText: { color: Colors.textSecondary, fontWeight: '600', fontSize: 14 },
  confirmBtn: { flex: 1, backgroundColor: Colors.primary, borderRadius: 10, paddingVertical: 13, alignItems: 'center' },
  confirmText: { color: Colors.white, fontWeight: '700', fontSize: 14 },
});

// ── Delete Confirm Modal ──────────────────────────────────────────────────────

function DeleteConfirmModal({ visible, name, onConfirm, onCancel, title, note }: {
  visible: boolean; name: string; onConfirm: () => void; onCancel: () => void;
  /** Defaults to a document; a folder says so, and says what happens to what is inside. */
  title?: string; note?: string;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={dm.overlay} onPress={onCancel}>
        <Pressable style={dm.box} onPress={() => {}}>
          <View style={dm.iconWrap}>
            <Ionicons name="trash-outline" size={28} color={Colors.error} />
          </View>
          <Text style={dm.title}>{title ?? 'Delete Document?'}</Text>
          <Text style={dm.sub} numberOfLines={2}>{name}</Text>
          {!!note && <Text style={dm.sub}>{note}</Text>}
          <View style={dm.row}>
            <TouchableOpacity style={dm.cancelBtn} onPress={onCancel}>
              <Text style={dm.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={dm.deleteBtn} onPress={() => { onCancel(); onConfirm(); }}>
              <Text style={dm.deleteText}>Delete</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const dm = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  box: { backgroundColor: Colors.bgCard, borderRadius: 20, padding: 24, width: 320, alignItems: 'center', gap: 12, borderWidth: 1, borderColor: Colors.border },
  iconWrap: { width: 60, height: 60, borderRadius: 18, backgroundColor: Colors.error + '20', alignItems: 'center', justifyContent: 'center' },
  title: { color: Colors.textPrimary, fontSize: 18, fontWeight: '700' },
  sub: { color: Colors.textMuted, fontSize: 13, textAlign: 'center' },
  row: { flexDirection: 'row', gap: 10, width: '100%', marginTop: 4 },
  cancelBtn: { flex: 1, backgroundColor: Colors.bgMid, borderRadius: 10, paddingVertical: 13, alignItems: 'center', borderWidth: 1, borderColor: Colors.border },
  cancelText: { color: Colors.textSecondary, fontWeight: '600', fontSize: 14 },
  deleteBtn: { flex: 1, backgroundColor: Colors.error, borderRadius: 10, paddingVertical: 13, alignItems: 'center' },
  deleteText: { color: Colors.white, fontWeight: '700', fontSize: 14 },
});
const su = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: Colors.bgCard, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: Platform.OS === 'ios' ? 36 : 28, gap: 10, maxHeight: '88%' },
  handle: { width: 40, height: 4, backgroundColor: Colors.border, borderRadius: 2, alignSelf: 'center', marginBottom: 8 },
  title: { color: Colors.textPrimary, fontSize: 18, fontWeight: '800' },
  sub: { color: Colors.textMuted, fontSize: 13, marginBottom: 4 },
  label: { color: Colors.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', marginTop: 8 },
  folderRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: Colors.border, marginBottom: 6, backgroundColor: Colors.bgMid },
  folderRowActive: { borderColor: 'rgba(232,185,35,0.5)', backgroundColor: 'rgba(232,185,35,0.1)' },
  folderText: { color: Colors.textSecondary, fontSize: 14 },
  pickBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(232,185,35,0.4)', backgroundColor: 'rgba(232,185,35,0.08)' },
  pickText: { color: Colors.textPrimary, fontSize: 14, fontWeight: '600', flex: 1 },
  row: { flexDirection: 'row', gap: 10, marginTop: 14 },
  cancelBtn: { flex: 1, backgroundColor: Colors.bgMid, borderRadius: 14, paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: Colors.border },
  cancelText: { color: Colors.textSecondary, fontWeight: '600', fontSize: 14 },
  sendBtn: { flex: 2, backgroundColor: '#E8B923', borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  sendText: { color: '#3A3131', fontWeight: '700', fontSize: 14 },
});

// ── Request-a-Document Modal (staff → client custom request) ──────────────────

function RequestDocModal({ client, visible, onClose, onCreated }: {
  client: Profile; visible: boolean; onClose: () => void; onCreated: () => void;
}) {
  const { user } = useAuth();
  const sheet = useSheetStyles('md');
  const [title, setTitle] = useState('');
  const [note, setNote]   = useState('');
  const [busy, setBusy]   = useState(false);

  const reset = () => { setTitle(''); setNote(''); setBusy(false); };
  const close = () => { reset(); onClose(); };

  const submit = async () => {
    if (!title.trim()) return;
    setBusy(true);
    const ok = await createCustomRequest({
      clientEmail: client.email,
      title: title.trim(),
      note: note.trim() || undefined,
      month: monthOf(),
      requestedBy: user?.email ?? 'staff',
    });
    setBusy(false);
    if (ok) { onCreated(); close(); }
    else Alert.alert('Error', 'Could not create the request.');
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={[su.overlay, sheet.overlay]} onPress={close}>
        <Pressable style={[su.sheet, sheet.sheet]} onPress={() => {}}>
          <View style={su.handle} />
          <Text style={su.title}>Request a Document</Text>
          <Text style={su.sub}>Ask {client.full_name?.split(' ')[0] || 'the client'} for a one-off document this month. It appears in their Required Documents list.</Text>

          <Text style={su.label}>What do you need?</Text>
          <TextInput
            style={rq.input}
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. August bank reconciliation"
            placeholderTextColor={Colors.textMuted}
          />

          <Text style={su.label}>Note (optional)</Text>
          <TextInput
            style={[rq.input, { minHeight: 70, textAlignVertical: 'top' }]}
            value={note}
            onChangeText={setNote}
            placeholder="Any instructions for the client…"
            placeholderTextColor={Colors.textMuted}
            multiline
          />

          <View style={su.row}>
            <TouchableOpacity style={su.cancelBtn} onPress={close}>
              <Text style={su.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[su.sendBtn, (!title.trim() || busy) && { opacity: 0.5 }]} onPress={submit} disabled={!title.trim() || busy}>
              {busy ? <ActivityIndicator color="#3A3131" size="small" /> : <Text style={su.sendText}>Send Request</Text>}
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const rq = StyleSheet.create({
  input: { backgroundColor: Colors.white, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, color: Colors.textPrimary, fontSize: 14, borderWidth: 1, borderColor: Colors.border },
});

// ── Move a folder into another one ─────────────────────────────────────────────

/** Where a folder can be moved to. */
type FolderDest =
  | { kind: 'into'; id: string }        // inside another folder of theirs
  | { kind: 'top' }                     // out to the main list
  | { kind: 'table'; table: string };   // the top of a TAX folder, or Other Tax Docs

/**
 * Belly Jane: "ma move ang isang folder para maging sub folder na siya". Any of
 * this client's own folders can take it — not the folder itself or one inside
 * it, and not the older shared folders, which belong to every client. A folder
 * already inside another can also go back out to the main list.
 *
 * Any folder of theirs can also go into the TAX folders, wherever it was made:
 * a Tax Return folder made on the CFO tab belongs in one of them. Out of one,
 * to the main list, is into Other Tax Docs, whose folders are on that list.
 */
function MoveFolderSheet({ sub, subfolders, taxFolders, onClose, onMove }: {
  sub: Subfolder;
  subfolders: Subfolder[];
  /** The TAX folders on their TAX tab that can hold folders, in tab order. */
  taxFolders: string[];
  onClose: () => void;
  /** Resolves to the reason it failed, or null when it moved. */
  onMove: (dest: FolderDest) => Promise<string | null>;
}) {
  const sheet = useSheetStyles('md');
  const inside = new Set([sub.id, ...descendantIds(subfolders, sub.id)]);
  const owner = (sub.owner_email ?? '').toLowerCase();
  const nested = !!sub.parent_subfolder_id;
  const targets = subfolders
    .filter(x => !inside.has(x.id) && x.id !== sub.parent_subfolder_id
      && owner !== '' && (x.owner_email ?? '').toLowerCase() === owner)
    .map(x => ({
      id: x.id,
      label: subfolderPath(subfolders, x.id).map(f => f.name).join(' › ') || x.name,
      where: folderTableLabel(x.parent_table),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));

  // Out to the main list, when it is not on it already.
  const main: { key: string; dest: FolderDest; where: string } | null =
    holdsFoldersInside(sub.parent_table)
      ? { key: 'tbl:tax_additional_docs', dest: { kind: 'table', table: 'tax_additional_docs' }, where: folderTableLabel('tax_additional_docs') }
      : nested ? { key: 'top', dest: { kind: 'top' }, where: 'Not inside another folder' }
      : null;
  // Every TAX folder but the one it is already in. Not for the older shared
  // folders, which are every client's: moving one would move it for them all.
  const taxRows = owner !== ''
    ? taxFolders.filter(t => !(t === sub.parent_table && !nested))
    : [];

  const dests = new Map<string, FolderDest>();
  if (main) dests.set(main.key, main.dest);
  taxRows.forEach(t => dests.set(`tbl:${t}`, { kind: 'table', table: t }));
  targets.forEach(t => dests.set(`sub:${t.id}`, { kind: 'into', id: t.id }));

  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr]   = useState<string | null>(null);

  const row = (key: string, label: string, where: string | null, icon: keyof typeof Ionicons.glyphMap) => {
    const on = pick === key;
    return (
      <TouchableOpacity key={key} style={[su.folderRow, on && su.folderRowActive]} onPress={() => setPick(key)} activeOpacity={0.8}>
        <Ionicons name={icon} size={18} color={on ? Colors.primary : Colors.textMuted} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[su.folderText, on && { color: Colors.textPrimary, fontWeight: '700' }]} numberOfLines={1}>{label}</Text>
          {where ? <Text style={s.moveWhere} numberOfLines={1}>{where}</Text> : null}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={busy ? undefined : onClose}>
      <Pressable style={[su.overlay, sheet.overlay]} onPress={busy ? undefined : onClose}>
        <Pressable style={[su.sheet, sheet.sheet]} onPress={() => {}}>
          <View style={su.handle} />
          <Text style={su.title}>Move “{sub.name}”</Text>
          <Text style={su.sub}>Everything inside it moves with it.</Text>
          <ScrollView style={{ maxHeight: 340 }}>
            {main && row(main.key, 'Out to the main folder list', main.where, 'arrow-up-circle-outline')}
            {taxRows.length > 0 && <Text style={su.label}>TAX folders</Text>}
            {taxRows.map(t => row(`tbl:${t}`, folderTableLabel(t), null, 'folder-outline'))}
            {taxRows.length > 0 && targets.length > 0 && <Text style={su.label}>Their folders</Text>}
            {targets.map(t => row(`sub:${t.id}`, t.label, t.where, 'folder'))}
            {dests.size === 0 && (
              <Text style={su.sub}>There is no other folder of theirs to move it into. Make one first with Add New Folder.</Text>
            )}
          </ScrollView>
          {err && <Text style={s.moveErr}>{err}</Text>}
          <View style={su.row}>
            <TouchableOpacity style={su.cancelBtn} onPress={onClose} disabled={busy}>
              <Text style={su.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[su.sendBtn, (!pick || busy) && { opacity: 0.5 }]}
              disabled={!pick || busy}
              onPress={async () => {
                const dest = pick ? dests.get(pick) : undefined;
                if (!dest) return;
                setBusy(true); setErr(null);
                const reason = await onMove(dest);
                setBusy(false);
                if (reason) setErr(reason);
              }}
            >
              {busy ? <ActivityIndicator color="#3A3131" size="small" /> : <Text style={su.sendText}>Move Here</Text>}
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// ── Move a document into another folder ────────────────────────────────────────

/** Where a file can be moved: a folder table, or one of the client's subfolders. */
type MoveDest =
  | { kind: 'table'; table: string; label: string }
  | { kind: 'sub';   sub: Subfolder; label: string };

/**
 * Belly Jane: "gusto ko siya move right folder yung statement." A file dumped in
 * Unsorted (or filed anywhere) can be sent to the right place — one of this
 * client's own folders (Balance Sheet, P&L, Query Sheet…) or one of the service
 * sections (Monthly Reporting, Additional Docs…). Not the required-info items,
 * which are the client's own tagged uploads, nor the folder it is already in.
 */
function MoveDocSheet({ doc, displayName, subfolders, services, onClose, onMove }: {
  doc: Document;
  displayName: string;
  subfolders: Subfolder[];
  services: string[];
  onClose: () => void;
  /** Resolves to the reason it failed, or null when it moved. */
  onMove: (dest: MoveDest) => Promise<string | null>;
}) {
  const sheet = useSheetStyles('md');
  const fromTable = doc.document_type ?? '';
  const fromSub   = doc.subfolder_id ?? null;

  // The client's own folders, each shown with the section it sits in, minus the
  // one the file is already in.
  const subDests = subfolders
    .filter(sf => sf.id !== fromSub)
    .map(sf => ({
      key:   `sub:${sf.id}`,
      dest:  { kind: 'sub' as const, sub: sf, label: subfolderPath(subfolders, sf.id).map(p => p.name).join(' › ') || sf.name },
      where: folderTableLabel(sf.parent_table),
    }))
    .sort((a, b) => a.dest.label.localeCompare(b.dest.label));

  // The service sections the client takes, minus the folder it is already at the
  // root of.
  const tableGroups = moveDestinations(fromTable, services).map(g => ({
    title: g.title,
    rows:  g.folders.map(f => ({ key: `tbl:${f.key}`, dest: { kind: 'table' as const, table: f.key, label: f.label } })),
  }));

  const byKey = new Map<string, MoveDest>();
  subDests.forEach(d => byKey.set(d.key, d.dest));
  tableGroups.forEach(g => g.rows.forEach(r => byKey.set(r.key, r.dest)));

  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr]   = useState<string | null>(null);

  const nothing = subDests.length === 0 && tableGroups.length === 0;

  const row = (key: string, label: string, where: string | null, icon: keyof typeof Ionicons.glyphMap) => {
    const on = pick === key;
    return (
      <TouchableOpacity key={key} style={[su.folderRow, on && su.folderRowActive]} onPress={() => setPick(key)} activeOpacity={0.8}>
        <Ionicons name={icon} size={18} color={on ? Colors.primary : Colors.textMuted} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[su.folderText, on && { color: Colors.textPrimary, fontWeight: '700' }]} numberOfLines={1}>{label}</Text>
          {where ? <Text style={s.moveWhere} numberOfLines={1}>{where}</Text> : null}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={busy ? undefined : onClose}>
      <Pressable style={[su.overlay, sheet.overlay]} onPress={busy ? undefined : onClose}>
        <Pressable style={[su.sheet, sheet.sheet]} onPress={() => {}}>
          <View style={su.handle} />
          <Text style={su.title} numberOfLines={1}>Move “{displayName}”</Text>
          <Text style={su.sub}>Pick the folder to move this file into.</Text>
          <ScrollView style={{ maxHeight: 360 }}>
            {subDests.length > 0 && <Text style={su.label}>This client’s folders</Text>}
            {subDests.map(d => row(d.key, d.dest.label, d.where, 'folder'))}
            {tableGroups.map(g => (
              <React.Fragment key={g.title}>
                <Text style={su.label}>{g.title}</Text>
                {g.rows.map(r => row(r.key, r.dest.label, null, 'folder-outline'))}
              </React.Fragment>
            ))}
            {nothing && <Text style={su.sub}>There is no other folder to move this into.</Text>}
          </ScrollView>
          {err && <Text style={s.moveErr}>{err}</Text>}
          <View style={su.row}>
            <TouchableOpacity style={su.cancelBtn} onPress={onClose} disabled={busy}>
              <Text style={su.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[su.sendBtn, (!pick || busy) && { opacity: 0.5 }]}
              disabled={!pick || busy}
              onPress={async () => {
                const dest = pick ? byKey.get(pick) : null;
                if (!dest) return;
                setBusy(true); setErr(null);
                const reason = await onMove(dest);
                setBusy(false);
                if (reason) setErr(reason);
              }}
            >
              {busy ? <ActivityIndicator color="#3A3131" size="small" /> : <Text style={su.sendText}>Move Here</Text>}
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// ── Main Screen ───────────────────────────────────────────────────────────────

/**
 * Which service a folder belongs to, read off its key. Staff-made subfolders
 * and anything unrecognised return null, and show under every tab — there is
 * nothing on them that says where they belong.
 */
function serviceOfFolderKey(key: string): ClientService | null {
  if (key.startsWith('req:')) return key.split(':')[1] as ClientService;
  if (key.startsWith('tbl:')) {
    const t = key.slice(4);
    if (t.startsWith('tax_')) return 'TAX';
    if (t.startsWith('yer_')) return 'YER';
    if (t.startsWith('cfo_')) return 'CFO';
    if (t.startsWith('bk_'))  return 'BK';
  }
  return null;
}

/**
 * Belly Jane: the TAX folders had no create, delete or move. They are built in,
 * the same for every client, so they stay where they are; a folder made inside
 * one can be renamed, moved and deleted, and it shows inside it rather than on
 * the main list. Other Tax Docs is not one of them: its folders (P&L Statement,
 * Balance Sheet, and what Add New Folder makes on the TAX tab) are on the main
 * list, where staff already look for them.
 */
const TAX_FOLDER_TABLES = [
  'tax_identification', 'tax_irs_notices', 'tax_ip_pins', 'tax_return_information',
  'tax_prior_transcripts', 'tax_contracts', 'tax_invoices',
  'tax_client_uploads', 'tax_prior_returns',
];
function holdsFoldersInside(table: string): boolean {
  return TAX_FOLDER_TABLES.includes(table);
}

export function ClientDocumentsScreen({
  client, onBack, onOpenDashboard, onViewAsClient, openFolderKey = null, onFolderChange, openTaxDocs = false, onClientChange,
}: Props) {
  // Phone: the header's buttons drop to a second line, and the folders go three
  // to a row. One header row of back, avatar, name, status, Update Profile and a
  // column of buttons pushed the buttons off the screen and squeezed the
  // client's name out; six folders to a row left each about 55px.
  const { isPhone, isTablet } = useResponsive();
  const folderCols = isPhone ? 3 : isTablet ? 4 : 6;
  // Built per client from their own workbook, so most clients have none.
  const clientDashboard = dashboardForClient(client);
  const { user } = useAuth();
  // Team One: only the services it is assigned for this client, and none of the
  // staff controls. The database already keeps every other folder from it; this
  // keeps the empty tabs and the buttons it cannot use off the screen.
  const isTeamOne = user?.role === 'team_one';
  const [teamOneSvcs, setTeamOneSvcs] = useState<ClientService[]>([]);
  useEffect(() => {
    if (!isTeamOne) return;
    let live = true;
    // Its own team's assignment: another team may have this client too.
    getTeamOneServices(client.email, user?.partnerTeam).then(list => { if (live) setTeamOneSvcs(list); });
    return () => { live = false; };
  }, [isTeamOne, client.email, user?.partnerTeam]);
  // Team One's report on this client: dates, and for BK and CFO the query sheet,
  // P&L and balance sheet, all waiting for staff to review.
  const [updateOpen, setUpdateOpen] = useState(false);
  // Renaming a subfolder from where it is actually browsed. Only the staff-made
  // ones can be renamed — the folder categories are the system's, not a client's.
  const [renameSub, setRenameSub] = useState<Subfolder | null>(null);
  // Duplicate folders were arriving from the standard set, and there was no way
  // to clear one from here — rename was the only thing a folder card offered.
  const [deleteSub, setDeleteSub] = useState<Subfolder | null>(null);
  // Moving a folder into another, and making one inside the folder that is open.
  const [moveSub, setMoveSub]         = useState<Subfolder | null>(null);
  const [newFolderIn, setNewFolderIn] = useState<Subfolder | null>(null);
  // Making one inside a TAX folder that is open: the folder's table.
  const [newFolderInTable, setNewFolderInTable] = useState<string | null>(null);
  // The "+ Add New Folder" button under the grid.
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const [renameDoc, setRenameDoc] = useState<Document | null>(null);
  const [deleteDoc, setDeleteDoc] = useState<Document | null>(null);
  // Belly: the file she wants to move to the right folder.
  const [moveDoc, setMoveDoc] = useState<DocRow | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  // null → the folder list; otherwise the folder being looked inside.
  const [activeFolderKey, setActiveFolder] = useState<string | null>(openFolderKey);
  // Which service tab is showing, when the client is on more than one.
  const [activeService, setActiveService] = useState<ClientService | null>(openTaxDocs ? 'TAX' : null);
  // CFO has two tabs (Camaree, app notes 8): CFO, the overview a CFO client
  // opens on, and CFO DOCS, their folders. True while CFO DOCS is showing.
  const [cfoDocs, setCfoDocs] = useState(
    () => !!openFolderKey && serviceOfFolderKey(openFolderKey) === 'CFO');
  // The manage tray, opened by the gear in the header. It sits on this screen
  // rather than sending you back to the clients list to change a setting.
  const [manageOpen, setManageOpen] = useState(false);

  // Camaree: "can we create an Invite button to allow us to invite clients to
  // the app directly from the app?" An email from info@ with a link that signs
  // them in and asks for a password (admin-users, invite_client).
  const [inviting, setInviting] = useState(false);
  const [invitedAt, setInvitedAt] = useState<string | null>((client as any).invited_at ?? null);
  const invite = () => {
    const first = client.full_name?.split(' ')[0] || 'this client';
    const last = invitedAt ? ` They were last invited ${new Date(invitedAt).toLocaleDateString()}.` : '';
    Alert.alert(
      `Invite ${first} to the portal?`,
      `We will email ${client.email} a link to set a password and sign in.${last}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send invite',
          onPress: async () => {
            setInviting(true);
            const r = await inviteClient(client.id);
            setInviting(false);
            if (r.error) { Alert.alert('The invite was not sent', r.error); return; }
            setInvitedAt(new Date().toISOString());
            Alert.alert('Invite sent', `${client.email} has an email with a link to set a password and sign in.`);
          },
        },
      ],
    );
  };
  // One setter, so the parent is told every time — there is no way to change
  // the folder here and forget to report it.
  const setActiveFolderKey = useCallback((key: string | null) => {
    setActiveFolder(key);
    onFolderChange?.(key);
    // Move the service tab to match the folder being opened, so closing it
    // lands back on the tab that folder is listed under rather than on
    // whichever service happened to be showing.
    if (key) {
      const svc = serviceOfFolderKey(key);
      if (svc) setActiveService(svc);
      if (svc === 'CFO') setCfoDocs(true);
    }
  }, [onFolderChange]);
  // Staff can file a document into a subfolder from the upload or the file
  // browser. Those are real folders to the client, so they have to appear here
  // too — grouping by the upload label alone hid them on this screen.
  const [subfolders, setSubfolders] = useState<Subfolder[]>([]);
  useEffect(() => {
    let alive = true;
    listSubfoldersForClient(client.email).then(list => { if (alive) setSubfolders(list); });
    return () => { alive = false; };
  }, [client.email]);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      const docs = await getDocumentsByEmail(client.email);
      setDocuments(docs);
    } catch (e) {
      console.error('ClientDocuments load:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [client.email]);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async (doc: Document) => {
    const table = doc.document_type ?? '';
    const res = await deleteDocumentWithReason(doc.id, table);
    // It used to fail in silence, which is how a delete that never happened
    // still looked like one that did.
    if (res.ok) setDocuments(prev => prev.filter(d => d.id !== doc.id));
    else Alert.alert('Could not delete', res.error);
  };

  const handleRename = async (doc: Document, newName: string) => {
    const table = doc.document_type ?? '';
    const ok = await renameDocument(doc.id, newName, table);
    if (ok) setDocuments(prev => prev.map(d => d.id === doc.id ? { ...d, name: newName, file_name: newName } : d));
  };

  const handleView = async (doc: Document) => {
    const table = doc.document_type ?? '';
    if (doc.status === 'new') {
      await updateDocumentStatus(doc.id, 'viewed', table);
      setDocuments(prev => prev.map(d => d.id === doc.id ? { ...d, status: 'viewed' } : d));
    }
    setViewerUrl(doc.document_url);
  };

  // Move the open file to another folder. A folder is a table, so a different
  // section is a row moved between tables (the same database function the file
  // browser uses); a subfolder is that plus filing it in. The local copy is
  // repointed so it re-buckets without a reload.
  const handleMoveDoc = async (dest: MoveDest): Promise<string | null> => {
    if (!moveDoc) return 'No file selected.';
    const id        = moveDoc.id;
    const fromTable = moveDoc.document_type ?? '';

    if (dest.kind === 'sub') {
      const toTable = dest.sub.parent_table;
      if (fromTable !== toTable) {
        const r = await moveDocumentToFolder(id, fromTable, toTable);
        if (!r.ok) return r.error;
      }
      const ok = await moveDocumentToSubfolder(toTable, id, dest.sub.id);
      if (!ok) return 'Could not file it into that folder.';
      setDocuments(prev => prev.map(d => d.id === id ? { ...d, document_type: toTable, subfolder_id: dest.sub.id } : d));
    } else {
      const toTable = dest.table;
      if (fromTable !== toTable) {
        const r = await moveDocumentToFolder(id, fromTable, toTable);
        if (!r.ok) return r.error;
        setDocuments(prev => prev.map(d => d.id === id ? { ...d, document_type: toTable, subfolder_id: null } : d));
      } else if (moveDoc.subfolder_id) {
        // Same section, but in a subfolder of it — bring it out to the root.
        const ok = await moveDocumentToSubfolder(toTable, id, null);
        if (!ok) return 'Could not move it to the folder root.';
        setDocuments(prev => prev.map(d => d.id === id ? { ...d, subfolder_id: null } : d));
      }
    }
    setMoveDoc(null);
    return null;
  };

  const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

  // ── Folders, mirroring what the client picked when they uploaded ───────────
  // Required items all share one collector table, so grouping by table would
  // merge every bank account and item into one heap. Regroup by the label the
  // client chose (carried in the filename), falling back to the folder table
  // for staff-delivered and non-required documents.
  const clientItems = useMemo<RequiredItem[]>(
    () => itemsForClient(client.services, client.has_qbo_access, normalizeBankAccounts(client.bank_accounts)),
    [client.services, client.has_qbo_access, client.bank_accounts],
  );

  type DocRow = Document & { displayName: string };
  type FolderBucket = {
    key: string;
    title: string;
    icon: keyof typeof Ionicons.glyphMap;
    order: number;
    data: DocRow[];
  };

  const folders = useMemo<FolderBucket[]>(() => {
    const buckets = new Map<string, FolderBucket>();

    const subById = new Map(subfolders.map(sf => [sf.id, sf]));
    // The whole path, so a folder called "January" is not adrift from the bank
    // and year it belongs to — and, inside a TAX folder, from that folder.
    const subTitle = (sf: Subfolder) => [
      ...(holdsFoldersInside(sf.parent_table) ? [folderTableLabel(sf.parent_table)] : []),
      ...subfolderPath(subfolders, sf.id).map(p => p.name),
    ].join(' › ') || sf.name;

    documents.forEach(doc => {
      const item = requiredItemForDocName(doc.name, clientItems);
      const sub  = doc.subfolder_id ? subById.get(doc.subfolder_id) : undefined;

      // A document filed into a subfolder belongs to that folder first — that is
      // where staff put it, and where they expect to find it again.
      let key: string, title: string, order: number;
      let icon: keyof typeof Ionicons.glyphMap;
      if (sub) {
        key = `sub:${sub.id}`;
        title = subTitle(sub);
        order = 500; icon = 'folder';
      } else if (item) {
        key = `req:${item.service}:${item.key}`; title = item.label;
        order = clientItems.indexOf(item);
        icon = item.key.startsWith(BANK_STATEMENTS_KEY) ? 'business-outline' : 'document-text-outline';
      } else {
        key = `tbl:${doc.document_type ?? ''}`; title = folderTableLabel(doc.document_type);
        order = 1000; icon = 'folder-outline';
      }

      const row: DocRow = { ...doc, displayName: stripRequirementPrefix(doc.name, item) };
      const bucket = buckets.get(key);
      if (bucket) bucket.data.push(row);
      else buckets.set(key, { key, title, icon, order, data: [row] });
    });

    // The client-profile spec's default folders, present from day one whether
    // or not anything is in them — a new client's profile must not be a blank
    // page. Unsorted Uploads carries no service prefix, so it shows under
    // every tab; the rest are the TAX defaults, for TAX clients only.
    const services = client.services?.length ? client.services : ['BK'];
    const defaults = [
      'unsorted_uploads',
      ...(services.includes('TAX')
        ? ['tax_identification', 'tax_irs_notices', 'tax_ip_pins',
           'tax_return_information', 'tax_prior_transcripts',
           'tax_contracts', 'tax_invoices', 'tax_additional_docs']
        : []),
    ];
    defaults.forEach((table, i) => {
      const key = `tbl:${table}`;
      if (buckets.has(key)) return;
      buckets.set(key, {
        key, title: folderTableLabel(table), icon: 'folder-outline',
        order: 900 + i, data: [],
      });
    });

    // A subfolder with nothing in it yet still gets a card. The standard three
    // are made for every client before anything is filed, and a folder you
    // cannot see is a folder nobody puts anything in.
    subfolders.forEach(sf => {
      const key = `sub:${sf.id}`;
      if (buckets.has(key)) return;
      buckets.set(key, {
        key,
        title: subTitle(sf),
        icon: 'folder',
        order: 500,
        data: [],
      });
    });

    // A TAX folder with a folder of theirs inside is where that folder is
    // reached from, so it is there even with nothing filed at its own root.
    subfolders.forEach(sf => {
      if (!holdsFoldersInside(sf.parent_table)) return;
      const key = `tbl:${sf.parent_table}`;
      if (buckets.has(key)) return;
      buckets.set(key, {
        key, title: folderTableLabel(sf.parent_table), icon: 'folder-outline',
        order: 1000, data: [],
      });
    });

    return [...buckets.values()].sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
  }, [documents, clientItems, subfolders, client.services]);

  // Folders inside folders. One moved into another, or made inside it, shows
  // there — when that folder is opened — rather than out on the main list.
  const subById = useMemo(() => new Map(subfolders.map(sf => [sf.id, sf])), [subfolders]);
  const subOfKey = (key: string) => (key.startsWith('sub:') ? subById.get(key.slice(4)) : undefined);
  const isNested = (key: string) => !!subOfKey(key)?.parent_subfolder_id;
  /** At the top of one of the TAX folders, so shown when that folder is open. */
  const isInTaxFolder = (key: string) => {
    const sf = subOfKey(key);
    return !!sf && !sf.parent_subfolder_id && holdsFoldersInside(sf.parent_table);
  };
  const childrenOf = (id: string) => folders.filter(f => subOfKey(f.key)?.parent_subfolder_id === id);
  /** The folders of theirs at the top of a TAX folder. */
  const childrenOfTable = (table: string) => folders.filter(f => {
    const sf = subOfKey(f.key);
    return !!sf && !sf.parent_subfolder_id && sf.parent_table === table && holdsFoldersInside(table);
  });
  /** The folders inside a folder card: a folder of theirs, or a TAX folder. */
  const kidsOf = (key: string): FolderBucket[] => {
    const sf = subOfKey(key);
    if (sf) return childrenOf(sf.id);
    return key.startsWith('tbl:') ? childrenOfTable(key.slice(4)) : [];
  };
  /** A folder's documents, with those in every folder inside it. */
  const docsUnder = (f: FolderBucket): DocRow[] => {
    const sf = subOfKey(f.key);
    const tops = sf ? [sf.id] : kidsOf(f.key).map(k => k.key.slice(4));
    if (!tops.length) return f.data;
    const ids = new Set(tops.flatMap(id => [id, ...descendantIds(subfolders, id)]));
    const inside = folders.filter(b => ids.has(subOfKey(b.key)?.id ?? '')).flatMap(b => b.data);
    // A folder of theirs has its own files among those; a TAX folder's files
    // at its root are not, so they are added.
    return sf ? inside : [...f.data, ...inside];
  };

  // The services this client takes. An older record with none recorded is read
  // as BK, which is what the rest of the app does with it.
  const taken = useMemo<ClientService[]>(
    () => (client.services?.length ? client.services : (['BK'] as ClientService[])),
    [client.services]);

  // What is still filed under each service, whether or not they still take it.
  const filedUnder = useMemo(() => {
    const n: Record<string, number> = { TAX: 0, YER: 0, BK: 0, CFO: 0 };
    documents.forEach(d => {
      const svc = serviceOfFolderKey(`tbl:${d.document_type ?? ''}`);
      if (svc) n[svc] += 1;
    });
    // A folder of theirs inside a TAX folder is reached from the TAX tab only,
    // so it keeps that tab, as a file would.
    subfolders.forEach(sf => { if (holdsFoldersInside(sf.parent_table)) n.TAX += 1; });
    return n;
  }, [documents, subfolders]);

  // Camaree: "the folder tabs don't delete right away if a service is removed …
  // once a service is removed, the tab needs to be archived or deleted."
  //
  // All three used to show, always, on the reasoning that an empty tab is where
  // a service's folders will appear if it is given later. That reads as though
  // the client takes all three, and it is the CFO clients who are about to have
  // BK taken off them.
  //
  // So a tab shows for a service they take. A service they no longer take shows
  // only while something is still filed under it, marked archived — deleting a
  // tab with fifty bank statements behind it would put those files out of reach
  // from this screen. It goes by itself once the folders are empty.
  const serviceTabs = useMemo<ClientService[]>(
    () => (['TAX', 'YER', 'BK', 'CFO'] as ClientService[])
      .filter(svc => taken.includes(svc) || filedUnder[svc] > 0)
      .filter(svc => !isTeamOne || teamOneSvcs.includes(svc)),
    [taken, filedUnder, isTeamOne, teamOneSvcs]);

  const isArchived = (svc: ClientService) => !taken.includes(svc);

  // Open on a service this client actually has, rather than always on TAX or on
  // one they have just been taken off.
  const defaultService = useMemo<ClientService>(
    () => serviceTabs.find(s => taken.includes(s)) ?? serviceTabs[0] ?? 'BK',
    [serviceTabs, taken]);

  // While a folder is open, the tab follows that folder's service — otherwise
  // closing it would land on a tab the folder is not even listed under.
  // A tab that has gone — the service was removed and its last file with it —
  // must not stay selected, or the page would sit on a tab that is not there.
  const chosen = activeService
    ?? (activeFolderKey ? serviceOfFolderKey(activeFolderKey) : null);
  const shownService = (chosen && serviceTabs.includes(chosen)) ? chosen : defaultService;

  // CFO splits in two while they take it. An archived CFO tab is only its
  // folders, like the other archived tabs.
  const tabs = serviceTabs.flatMap<{ svc: ClientService; label: string; docs: boolean | null }>(svc =>
    svc === 'CFO' && taken.includes('CFO') && !isTeamOne
      ? [{ svc, label: 'CFO', docs: false }, { svc, label: 'CFO DOCS', docs: true }]
      : [{ svc, label: svc, docs: null }]);
  const cfoOverview = shownService === 'CFO' && taken.includes('CFO') && !cfoDocs && !isTeamOne;
  // The CFO Suite is their financial reports, which only some clients have.
  const suiteReady = !!(clientDashboard && onOpenDashboard);

  const visibleFolders = useMemo(() => {
    return folders.filter(f => {
      // Shown inside the folder it is in.
      if (isNested(f.key) || isInTaxFolder(f.key)) return false;
      const svc = serviceOfFolderKey(f.key);
      // Staff-made folders carry no service, so they show under every tab.
      return svc === null || svc === shownService;
    });
  }, [folders, shownService, subById]);

  const totalDocs   = documents.length;
  const openFolder  = folders.find(f => f.key === activeFolderKey) ?? null;
  const unreadIn    = (rows: DocRow[]) => rows.filter(d => d.status !== 'viewed').length;
  /** The month a file is about: the one picked at upload, else the month it came in. */
  const monthOfDoc  = (d: DocRow) => d.period || monthOf(d.created_at);
  // An open folder's files under a heading for each month, newest first, as
  // the client's own Documents shows them.
  const openDocs    = openFolder
    ? [...openFolder.data].sort((a, b) =>
        monthOfDoc(b).localeCompare(monthOfDoc(a))
        || new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    : [];

  const dl = useDownloadSelection<DocRow>(
    useCallback((d: DocRow) => ({ url: d.document_url, name: d.displayName || d.name }), []),
  );
  // Archives are named for the client and the folder, so several downloads
  // don't all land as "documents.zip".
  const clientSlug = client.full_name || client.email;

  // A folder that empties out (last file deleted) must not strand the view.
  // Not while loading, though: the folder list is empty until the documents
  // arrive, and clearing then would throw away the folder we came back to.
  useEffect(() => {
    if (loading) return;
    if (activeFolderKey && !folders.some(f => f.key === activeFolderKey)) setActiveFolderKey(null);
  }, [loading, folders, activeFolderKey]);

  const renderFolderCard = ({ item }: { item: FolderBucket }) => {
    // Counted with whatever is in the folders inside it, so nothing filed deeper
    // goes unseen from the top.
    const all     = docsUnder(item);
    const unread  = unreadIn(all);
    const isOwn   = item.key.startsWith('sub:');
    const subOf   = () => subfolders.find(x => `sub:${x.id}` === item.key);
    const kids    = kidsOf(item.key).length;
    // A folder's own name; the path is for the header, once it is open.
    const name    = isOwn ? (subOf()?.name ?? item.title) : item.title;
    return (
      <TouchableOpacity style={s.fTile} onPress={() => setActiveFolderKey(item.key)} activeOpacity={0.75}>
        {/* A drawn folder rather than an icon in a box, as the design has it:
            a tab across the top left, and the body below it. */}
        <View style={[s.folderArt, isPhone && s.folderArtPhone]}>
          <View style={s.folderTab} />
          <View style={s.folderBody} />
          {unread > 0 && (
            <View style={s.fTileBadge}><Text style={s.fTileBadgeText}>{unread}</Text></View>
          )}
        </View>

        <Text style={s.fTileName} numberOfLines={2}>{name}</Text>
        <Text style={s.fTileMeta}>
          {all.length} doc{all.length !== 1 ? 's' : ''}
          {kids ? ` · ${kids} folder${kids !== 1 ? 's' : ''}` : ''}
        </Text>

        {/* Folder actions, shown under the name so the tile stays a tile. */}
        <View style={s.fTileActions}>
          {isOwn && !isTeamOne && (
            <>
              <TouchableOpacity
                onPress={() => { const sf = subOf(); if (sf) setRenameSub(sf); }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="pencil-outline" size={13} color={Colors.textMuted} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => { const sf = subOf(); if (sf) setMoveSub(sf); }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="enter-outline" size={14} color={Colors.textMuted} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => { const sf = subOf(); if (sf) setDeleteSub(sf); }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="trash-outline" size={13} color={Colors.error} />
              </TouchableOpacity>
            </>
          )}
          <TouchableOpacity
            onPress={() => dl.download(all, `${clientSlug} — ${item.title}`)}
            disabled={dl.busy}
            style={dl.busy ? { opacity: 0.5 } : undefined}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="download-outline" size={14} color="#B5905B" />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  const renderItem = ({ item, index }: { item: DocRow; index: number }) => {
    const marked = dl.selected.has(item.id);
    // The first file of each month carries the month above it.
    const month = monthOfDoc(item);
    const heading = (index === 0 || monthOfDoc(openDocs[index - 1]) !== month) && (
      <View style={[s.monthHead, index > 0 && s.monthHeadGap]}>
        <Ionicons name="calendar-outline" size={13} color="#B5905B" />
        <Text style={s.monthHeadText}>{formatMonthLabel(month)}</Text>
      </View>
    );
    // While marking, the whole row is the checkbox — the per-row actions would
    // only get in the way.
    // On a phone the buttons go under the name and the status beside the date.
    // In one line with the name they left it about 12px.
    const actions = !dl.selecting && (
      <View style={[s.docActions, isPhone && s.docActionsPhone]}>
        <TouchableOpacity style={s.actionBtn} onPress={() => handleView(item)}>
          <Ionicons name="eye-outline" size={16} color={Colors.primary} />
        </TouchableOpacity>
        <TouchableOpacity style={s.actionBtn} onPress={() => dl.downloadSingle(item)}>
          <Ionicons name="download-outline" size={16} color="#B5905B" />
        </TouchableOpacity>
        {!isTeamOne && (
          <>
            <TouchableOpacity style={s.actionBtn} onPress={() => setMoveDoc(item)}>
              <Ionicons name="swap-horizontal" size={16} color={Colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity style={s.actionBtn} onPress={() => setRenameDoc(item)}>
              <Ionicons name="pencil-outline" size={16} color={Colors.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity style={s.actionBtn} onPress={() => setDeleteDoc(item)}>
              <Ionicons name="trash-outline" size={16} color={Colors.error} />
            </TouchableOpacity>
          </>
        )}
      </View>
    );
    return (
      <>
      {heading}
      <TouchableOpacity
        style={[s.docRow, dl.selecting && marked && s.docRowMarked]}
        activeOpacity={dl.selecting ? 0.7 : 1}
        onPress={dl.selecting ? () => dl.toggle(item.id) : undefined}
        disabled={!dl.selecting}
      >
        {dl.selecting ? (
          <SelectCheckbox checked={marked} />
        ) : (
          <View style={s.docIcon}>
            <Ionicons name="document-outline" size={20} color={Colors.primary} />
          </View>
        )}

        <View style={{ flex: 1 }}>
          <Text style={s.docName} numberOfLines={1}>{item.displayName}</Text>
          {isPhone ? (
            <View style={s.docSubPhone}>
              <Text style={s.docMeta}>{fmtDate(item.created_at)}</Text>
              <StatusBadge status={item.status} size="sm" />
            </View>
          ) : (
            <Text style={[s.docMeta, { marginTop: 4 }]}>{fmtDate(item.created_at)}</Text>
          )}
          {isPhone && actions}
        </View>

        {!isPhone && <StatusBadge status={item.status} />}
        {!isPhone && actions}
      </TouchableOpacity>
      </>
    );
  };

  const mkInitials = (n: string) => (n ?? '?').split(' ').map(x => x[0]).join('').toUpperCase().slice(0, 2);

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      {/* Header */}
      <LinearGradient colors={['#3A3131', '#4A3E3E', '#3A3131']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.header, isPhone && s.headerPhone]}>
        <View style={s.headerOverlay} pointerEvents="none" />
        <View style={s.decorCircle1} pointerEvents="none" />
        <View style={s.decorCircle2} pointerEvents="none" />
        {/* Back steps out of a folder first, then off the screen. */}
        <TouchableOpacity
          style={s.backBtn}
          onPress={() => {
            if (!openFolder) return onBack();
            // Out of a folder inside a folder, to the one it is in — a TAX
            // folder, for one at the top of it.
            const here = subOfKey(openFolder.key);
            setActiveFolderKey(
              here?.parent_subfolder_id ? `sub:${here.parent_subfolder_id}`
              : here && holdsFoldersInside(here.parent_table) ? `tbl:${here.parent_table}`
              : null);
          }}
        >
          <Ionicons name="arrow-back" size={20} color={Colors.textPrimary} />
        </TouchableOpacity>
        <LinearGradient colors={[Colors.primary, Colors.accent]} style={s.avatar} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
          <Text style={s.avatarText}>{mkInitials(client.full_name)}</Text>
        </LinearGradient>
        <View style={{ flex: 1 }}>
          <Text style={s.clientName} numberOfLines={1}>
            {openFolder ? openFolder.title : (client.full_name || 'Client')}
          </Text>
          <Text style={s.clientEmail} numberOfLines={1}>
            {openFolder ? client.full_name || client.email : client.email}
          </Text>
          {!loading && (
            <View style={s.metaRow}>
              {openFolder ? (
                <View style={s.metaPill}>
                  <Ionicons name="document-outline" size={11} color="rgba(255,255,255,0.6)" />
                  <Text style={s.metaPillText}>
                    {openFolder.data.length} document{openFolder.data.length !== 1 ? 's' : ''}
                    {unreadIn(openFolder.data) > 0 ? ` · ${unreadIn(openFolder.data)} unread` : ''}
                  </Text>
                </View>
              ) : (
                <>
                  <View style={s.metaPill}>
                    <Ionicons name="folder-outline" size={11} color="rgba(255,255,255,0.6)" />
                    <Text style={s.metaPillText}>{folders.length} folder{folders.length !== 1 ? 's' : ''}</Text>
                  </View>
                  <View style={s.metaPill}>
                    <Ionicons name="document-outline" size={11} color="rgba(255,255,255,0.6)" />
                    <Text style={s.metaPillText}>{totalDocs} document{totalDocs !== 1 ? 's' : ''}</Text>
                  </View>
                </>
              )}
            </View>
          )}
        </View>

        {/* Where their subscription stands. Only on the client, not inside a
            folder — there it would be about the wrong thing. */}
        {!openFolder && (() => {
          const look = STATUS_LOOK[statusOf(client)];
          return (
            <View style={[s.acctStatus, { backgroundColor: look.bg }]}>
              <Text style={[s.acctStatusText, { color: look.text }]}>{look.label}</Text>
            </View>
          );
        })()}

        {/* The manage tray, where their status and services are set. On a
            phone it joins the buttons on the line below instead — beside the
            name it left the name no room at all. */}
        {!openFolder && !isPhone && !isTeamOne && (
          <TouchableOpacity
            style={s.manageBtn}
            onPress={() => setManageOpen(true)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            activeOpacity={0.75}
          >
            <Ionicons name="settings-outline" size={15} color="#FFFFFF" />
            <Text style={s.manageBtnText}>Update Profile</Text>
          </TouchableOpacity>
        )}

        {/* Phone: the buttons take a line of their own, side by side and
            wrapping, instead of a column at the end of a row that has run
            out of room. */}
        <View style={isPhone ? s.headerActionsPhone : { gap: 6 }}>
          {!openFolder && isPhone && !isTeamOne && (
            <TouchableOpacity
              style={[s.manageBtn, s.headerBtnPhone]}
              onPress={() => setManageOpen(true)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              activeOpacity={0.75}
            >
              <Ionicons name="settings-outline" size={15} color="#FFFFFF" />
              <Text style={s.manageBtnText}>Update Profile</Text>
            </TouchableOpacity>
          )}
          {isTeamOne && !openFolder && (
            <TouchableOpacity style={[s.sendFileBtn, isPhone && s.headerBtnPhone]} onPress={() => setUpdateOpen(true)} activeOpacity={0.85}>
              <Ionicons name="create-outline" size={15} color="#3A3131" />
              <Text style={s.sendFileText}>Add Update</Text>
            </TouchableOpacity>
          )}
          {!isTeamOne && (
            <>
              <TouchableOpacity style={[s.sendFileBtn, isPhone && s.headerBtnPhone]} onPress={() => setUploadOpen(true)} activeOpacity={0.85}>
                <Ionicons name="cloud-upload-outline" size={15} color="#3A3131" />
                <Text style={s.sendFileText}>Upload File</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.requestBtn, isPhone && s.headerBtnPhone]} onPress={() => setRequestOpen(true)} activeOpacity={0.85}>
                <Ionicons name="clipboard-outline" size={14} color="#E8B923" />
                <Text style={s.requestText}>Request Doc</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.requestBtn, isPhone && s.headerBtnPhone, inviting && { opacity: 0.6 }]} onPress={invite} disabled={inviting} activeOpacity={0.85}>
                <Ionicons name="mail-outline" size={14} color="#E8B923" />
                <Text style={s.requestText}>{inviting ? 'Sending...' : invitedAt ? 'Invite again' : 'Invite'}</Text>
              </TouchableOpacity>
            </>
          )}
          {clientDashboard && onOpenDashboard && (
            <TouchableOpacity style={[s.requestBtn, isPhone && s.headerBtnPhone]} onPress={onOpenDashboard} activeOpacity={0.85}>
              <Ionicons name="stats-chart-outline" size={14} color="#E8B923" />
              <Text style={s.requestText}>Dashboard</Text>
            </TouchableOpacity>
          )}
          {onViewAsClient && (
            <TouchableOpacity style={[s.requestBtn, isPhone && s.headerBtnPhone]} onPress={onViewAsClient} activeOpacity={0.85}>
              <Ionicons name="eye-outline" size={14} color="#E8B923" />
              <Text style={s.requestText}>View as client</Text>
            </TouchableOpacity>
          )}
        </View>
      </LinearGradient>

      {/* Service tabs, sitting on the header like file dividers. Shown even
          for a single service, because the tab also labels what is below it. */}
      {!openFolder && (
        <View style={[s.tabBar, isPhone && s.tabBarPhone]}>
          {tabs.map(({ svc, label, docs }) => {
            const on = shownService === svc && (docs === null || docs === cfoDocs);
            return (
              <TouchableOpacity
                key={label}
                onPress={() => { setActiveService(svc); if (docs !== null) setCfoDocs(docs); }}
                style={[s.tab, isPhone && s.tabPhone, on ? s.tabOn : s.tabOff]}
                activeOpacity={0.85}
              >
                <Text style={[s.tabText, on ? s.tabTextOn : s.tabTextOff]}>{label}</Text>
                {isArchived(svc) && (
                  <Text style={[s.tabNote, on ? s.tabTextOn : s.tabTextOff]}>archived</Text>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {loading ? (
        <View style={s.center}>
          <ActivityIndicator color={Colors.primary} size="large" />
        </View>
      ) : (
        /* Level 2 — the documents inside one folder */
        openFolder ? (
          <FlatList
            data={openDocs}
            keyExtractor={d => d.id}
            renderItem={renderItem}
            contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
            ListHeaderComponent={
              <>
                {/* The folders inside this one — Belly: a folder opened can
                    have folders made in it, with the same move, delete and
                    download. Not inside the older shared folders, whose
                    children would show for every client. The TAX folders
                    take them too (Belly: TAX had no create, delete or move). */}
                {(() => {
                  const here  = subOfKey(openFolder.key);
                  const table = openFolder.key.startsWith('tbl:') ? openFolder.key.slice(4) : null;
                  if (!here && !(table && holdsFoldersInside(table))) return null;
                  const kids = kidsOf(openFolder.key);
                  const canAdd = !isTeamOne && (here ? !!here.owner_email : true);
                  const rows: FolderBucket[][] = [];
                  for (let i = 0; i < kids.length; i += folderCols) rows.push(kids.slice(i, i + folderCols));
                  return (
                    <>
                      <View style={s.subHead}>
                        <Text style={[s.sectionLabel, { marginBottom: 0 }]}>Folders</Text>
                        {canAdd && (
                          <TouchableOpacity
                            style={s.addFolderBtn}
                            onPress={() => (here ? setNewFolderIn(here) : setNewFolderInTable(table))}
                            activeOpacity={0.85}
                          >
                            <Ionicons name="add" size={15} color="#F0E9DC" />
                            <Text style={s.addFolderText}>New Folder</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                      {rows.length === 0 ? (
                        <Text style={s.subEmpty}>No folders inside this one yet.</Text>
                      ) : rows.map((r, i) => (
                        <View key={i} style={[{ flexDirection: 'row' }, s.fGridRow]}>
                          {r.map(k => <React.Fragment key={k.key}>{renderFolderCard({ item: k })}</React.Fragment>)}
                        </View>
                      ))}
                    </>
                  );
                })()}
                <Text style={s.sectionLabel}>Documents</Text>
                <DownloadSelectionBar
                  selection={dl}
                  items={openDocs}
                  zipName={`${clientSlug} — ${openFolder.title}`}
                  label="documents"
                />
              </>
            }
            ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={Colors.primary} />}
            ListEmptyComponent={
              <Text style={s.empty}>
                {kidsOf(openFolder.key).length
                  ? 'No documents in this folder itself.'
                  : 'This folder is empty.'}
              </Text>
            }
          />
        ) : cfoOverview ? (
          /* CFO — what a CFO client opens on: what we know about the business,
             then the way into their folders or into the CFO Suite, their
             financial reports. */
          <ScrollView
            contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={Colors.primary} />}
          >
            <ClientDetailsPanel clientEmail={client.email} clientName={client.full_name} />
            {/* What FTG tells the client — it shows on their dashboard. */}
            <ClientDetailsPanel shared clientEmail={client.email} clientName={client.full_name} />
            <PartnerChatPanels clientEmail={client.email} clientName={client.full_name} />
            <ClientQuestionnairePanel
              clientEmail={client.email}
              accounts={normalizeBankAccounts(client.bank_accounts)}
            />
            <ClientTaxOnboardingPanel clientId={client.id} clientEmail={client.email} services={client.services} />
            <View style={isPhone ? s.entryRowPhone : s.entryRow}>
              <TouchableOpacity
                style={isPhone ? s.entryCardPhone : s.entryCard}
                onPress={() => setCfoDocs(true)}
                activeOpacity={0.85}
              >
                <View style={s.entryArt}>
                  <Ionicons name="folder-open" size={40} color="#3A3131" />
                </View>
                <View style={s.entryBody}>
                  <View style={s.entryPill}><Text style={s.entryPillText}>CFO DOCUMENTS</Text></View>
                  <Text style={s.entryHint}>Their CFO folders and files.</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                style={[isPhone ? s.entryCardPhone : s.entryCard, !suiteReady && s.entryCardOff]}
                onPress={onOpenDashboard}
                disabled={!suiteReady}
                activeOpacity={0.85}
              >
                <View style={s.entryArt}>
                  <Ionicons name="calculator" size={38} color="#3A3131" />
                </View>
                <View style={s.entryBody}>
                  <View style={s.entryPill}><Text style={s.entryPillText}>ENTER CFO SUITE</Text></View>
                  <Text style={s.entryHint}>
                    {suiteReady ? 'Their financial reports.' : 'No financial reports set up for them yet.'}
                  </Text>
                </View>
              </TouchableOpacity>
            </View>
          </ScrollView>
        ) : (
          /* Level 1 — a folder per document type the client uploaded under */
          <FlatList
            data={visibleFolders}
            keyExtractor={f => f.key}
            renderItem={renderFolderCard}
            // A FlatList cannot change its column count in place, so a new
            // count is a new list.
            key={`folder-cols-${folderCols}`}
            numColumns={folderCols}
            columnWrapperStyle={s.fGridRow}
            contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
            ListHeaderComponent={
              <>
                {/* What the team knows about this business, where the files are,
                    and what the client told us month by month. Internal to FTG. */}
                {!isTeamOne && (
                  <>
                    {/* What they have sent on the tax documents checklist. First, so
                        coming from Tax Docs Received in the menu lands on it. */}
                    {shownService === 'TAX' && (
                      <ClientTaxDocsPanel
                        documents={documents}
                        startOpen={openTaxDocs}
                        onOpenFile={id => { const d = documents.find(x => x.id === id); if (d) handleView(d); }}
                        onLabeled={(id, name) => setDocuments(prev =>
                          prev.map(d => (d.id === id ? { ...d, name, file_name: name } : d)))}
                      />
                    )}
                    <ClientDetailsPanel clientEmail={client.email} clientName={client.full_name} />
                    {/* What FTG tells the client — it shows on their dashboard. */}
                    <ClientDetailsPanel shared clientEmail={client.email} clientName={client.full_name} />
                    {/* Each partner team and FTG talking about this client — never the client. */}
                    <PartnerChatPanels clientEmail={client.email} clientName={client.full_name} />
                    <ClientQuestionnairePanel
                      clientEmail={client.email}
                      accounts={normalizeBankAccounts(client.bank_accounts)}
                    />
                    {/* Their tax onboarding for the season, for a tax client. */}
                    <ClientTaxOnboardingPanel clientId={client.id} clientEmail={client.email} services={client.services} />
                  </>
                )}
                {isTeamOne && <TeamOneChatPanel clientEmail={client.email} clientName={client.full_name} />}
                {folders.length > 0 && (
                  <>
                    <Text style={s.sectionLabel}>Folders</Text>
                    {/* Everything this client has, in one archive. */}
                    <DownloadSelectionBar
                      selection={dl}
                      items={folders.flatMap(f => f.data)}
                      zipName={`${clientSlug} — All documents`}
                      label="documents"
                      allowSelect={false}
                    />
                  </>
                )}
              </>
            }
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={Colors.primary} />}
            ListEmptyComponent={<Text style={s.empty}>Nothing filed under {shownService} for this client.</Text>}
            ListFooterComponent={isTeamOne ? null : (
              <View style={s.addFolderRow}>
                <TouchableOpacity style={s.addFolderBtn} onPress={() => setNewFolderOpen(true)} activeOpacity={0.85}>
                  <Ionicons name="add" size={15} color="#F0E9DC" />
                  <Text style={s.addFolderText}>Add New Folder</Text>
                </TouchableOpacity>
              </View>
            )}
          />
        )
      )}

      <DownloadNotice message={dl.notice} />

      {/* Modals */}
      {viewerUrl && <DocViewerModal url={viewerUrl} onClose={() => setViewerUrl(null)} />}

      <RenameModal
        visible={newFolderOpen}
        title="New Folder"
        confirmLabel="Create"
        note="A folder of this client's own, shown on every service tab."
        current=""
        onConfirm={async name => {
          setNewFolderOpen(false);
          // The folder has to hang off one of the real tables; the catch-all
          // of the service being looked at is the least surprising home.
          const parent =
            shownService === 'BK'  ? 'bk_final_pnl' :
            shownService === 'CFO' ? 'cfo_additional_docs' :
            'tax_additional_docs';  // TAX, and YER until yer_ tables exist
          const row = await createSubfolder(parent, name, user?.email ?? null, client.email);
          // The usual failure is a folder they already have by that name.
          if (row) setSubfolders(prev => [...prev, row]);
        }}
        onCancel={() => setNewFolderOpen(false)}
      />

      {/* A folder made inside the one that is open. Same client, same folder table,
          so the database's rules for nesting hold. */}
      <RenameModal
        visible={!!newFolderIn}
        title="New Folder"
        confirmLabel="Create"
        note={newFolderIn ? `Inside ${newFolderIn.name}.` : undefined}
        current=""
        onConfirm={async name => {
          const parent = newFolderIn;
          setNewFolderIn(null);
          if (!parent) return;
          const row = await createSubfolder(parent.parent_table, name, user?.email ?? null, parent.owner_email, parent.id);
          if (row) setSubfolders(prev => [...prev, row]);
          else Alert.alert('Could not make the folder', 'There may already be a folder with that name in here.');
        }}
        onCancel={() => setNewFolderIn(null)}
      />

      {/* A folder made inside the TAX folder that is open, for this client. */}
      <RenameModal
        visible={!!newFolderInTable}
        title="New Folder"
        confirmLabel="Create"
        note={newFolderInTable ? `Inside ${folderTableLabel(newFolderInTable)}.` : undefined}
        current=""
        onConfirm={async name => {
          const table = newFolderInTable;
          setNewFolderInTable(null);
          if (!table) return;
          const row = await createSubfolder(table, name, user?.email ?? null, client.email);
          if (row) setSubfolders(prev => [...prev, row]);
          // A name is theirs once per folder, however deep, so the clash may
          // be with a folder further in.
          else Alert.alert('Could not make the folder', `There may already be a folder with that name in ${folderTableLabel(table)}.`);
        }}
        onCancel={() => setNewFolderInTable(null)}
      />

      {moveSub && (
        <MoveFolderSheet
          sub={moveSub}
          subfolders={subfolders}
          taxFolders={folders
            .filter(f => f.key.startsWith('tbl:') && holdsFoldersInside(f.key.slice(4)))
            .map(f => f.key.slice(4))}
          onClose={() => setMoveSub(null)}
          onMove={async dest => {
            // Another table is move_subfolder's work; within its own table,
            // into a folder or out to the top of it, nest_subfolder's.
            const res =
              dest.kind === 'into' ? await nestSubfolder(moveSub.id, dest.id)
              : dest.kind === 'table' && dest.table !== moveSub.parent_table
                ? await moveSubfolderToFolder(moveSub.id, dest.table)
              : await nestSubfolder(moveSub.id, null);
            if (!res.ok) return res.error;
            setMoveSub(null);
            // Its files may have changed folder table on the way, so both lists
            // are read again rather than patched.
            setSubfolders(await listSubfoldersForClient(client.email));
            load(true);
            return null;
          }}
        />
      )}

      <RenameModal
        visible={!!renameSub}
        what="Folder"
        note="The files inside stay where they are."
        current={renameSub?.name ?? ''}
        onConfirm={async name => {
          const target = renameSub;
          setRenameSub(null);
          if (!target) return;
          const row = await renameSubfolder(target.id, name);
          // A clash with another folder of that name is the usual failure; the
          // list is left untouched rather than showing a rename that did not happen.
          if (row) setSubfolders(prev => prev.map(sf => (sf.id === row.id ? row : sf)));
        }}
        onCancel={() => setRenameSub(null)}
      />

      <DeleteConfirmModal
        visible={!!deleteSub}
        title="Delete folder?"
        name={deleteSub?.name ?? ''}
        note={
          deleteSub && deleteSub.owner_email === null
            ? 'This is an older shared folder, so it goes for every client. Any files inside come back to the folder they are in — nothing is deleted.'
            : 'Any files inside come back to the folder they are in — nothing is deleted.'
        }
        onConfirm={async () => {
          const target = deleteSub;
          setDeleteSub(null);
          if (!target) return;
          // The database cascades to the folders inside it, so they go from the
          // list too. The documents are reloaded because the ones that were filed
          // in it now sit in the folder root.
          const gone = new Set([target.id, ...descendantIds(subfolders, target.id)]);
          if (await deleteSubfolder(target.id)) {
            setSubfolders(prev => prev.filter(sf => !gone.has(sf.id)));
            load(true);
          }
        }}
        onCancel={() => setDeleteSub(null)}
      />

      <RenameModal
        visible={!!renameDoc}
        current={renameDoc?.name ?? ''}
        onConfirm={name => { if (renameDoc) { handleRename(renameDoc, name); setRenameDoc(null); } }}
        onCancel={() => setRenameDoc(null)}
      />

      <DeleteConfirmModal
        visible={!!deleteDoc}
        name={deleteDoc?.name ?? ''}
        onConfirm={() => { if (deleteDoc) { handleDelete(deleteDoc); setDeleteDoc(null); } }}
        onCancel={() => setDeleteDoc(null)}
      />

      {moveDoc && (
        <MoveDocSheet
          doc={moveDoc}
          displayName={moveDoc.displayName || moveDoc.name}
          subfolders={subfolders}
          services={taken}
          onClose={() => setMoveDoc(null)}
          onMove={handleMoveDoc}
        />
      )}

      {/* The same upload used from the Documents tab — drag and drop, several
          files at once, queued by where each one is going. The client is fixed
          here, so it does not ask which one. */}
      <AdminUploadModal
        fixedClient={client}
        visible={uploadOpen}
        onClose={() => {
          setUploadOpen(false);
          // An upload can make a folder: a P&L goes in P&L Statement, made
          // again if it had been deleted (FILED_BY_LABEL).
          listSubfoldersForClient(client.email).then(setSubfolders);
        }}
        onUploaded={d => setDocuments(prev => [d, ...prev])}
      />

      {isTeamOne && (
        <TeamOneUpdateModal
          visible={updateOpen}
          client={client}
          services={teamOneSvcs}
          onClose={() => setUpdateOpen(false)}
        />
      )}

      <RequestDocModal
        client={client}
        visible={requestOpen}
        onClose={() => setRequestOpen(false)}
        onCreated={() => {}}
      />

      {manageOpen && (
        <ClientManageModal
          client={client}
          onClose={() => setManageOpen(false)}
          onSave={updated => { onClientChange?.(updated); setManageOpen(false); }}
          onFilesAdded={() => load(true)}
          // No onOpenCfo: this screen's header already has the Dashboard
          // button, so the tray's CFO card would be the same door twice.
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bgDeep },
  headerOverlay: { ...StyleSheet.absoluteFillObject, opacity: 0.04 },
  decorCircle1: { position: 'absolute', width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(232,185,35,0.06)', top: -60, right: -40 } as any,
  decorCircle2: { position: 'absolute', width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(232,185,35,0.05)', bottom: -30, left: 60 } as any,
  // Phone: lets the actions fall to a second line.
  headerPhone: { flexWrap: 'wrap', rowGap: 12 },
  headerActionsPhone: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  // Each button grows to share its line, all at one height, so a line of two
  // and a line of one both look intended.
  headerBtnPhone: { flexGrow: 1, height: 36, justifyContent: 'center' },
  // 96 wide fits three to a row on most phones; on the narrowest it would not,
  // so it takes the tile's width there, up to 96.
  folderArtPhone: { width: '100%', maxWidth: 96 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 16,
    gap: 12,
    overflow: 'hidden',
    position: 'relative',
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Colors.bgMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: Colors.white, fontSize: 15, fontWeight: '800' },
  clientName: { color: Colors.textPrimary, fontSize: 16, fontWeight: '700' },
  clientEmail: { color: Colors.textMuted, fontSize: 12, marginTop: 2 },
  docCount: { color: Colors.textMuted, fontSize: 13 },
  sendFileBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#E8B923', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  sendFileText: { color: '#3A3131', fontSize: 12, fontWeight: '700' },
  requestBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: 'rgba(232,185,35,0.5)' },
  requestText: { color: '#E8B923', fontSize: 12, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgCard,
    borderRadius: 14,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  docRowMarked: {
    backgroundColor: 'rgba(232,185,35,0.08)',
    borderColor: 'rgba(232,185,35,0.5)',
  },
  // The month over the first file of each month in an open folder.
  monthHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8, paddingHorizontal: 2 },
  monthHeadGap: { marginTop: 10 },
  monthHeadText: { fontSize: 12, fontWeight: '800', letterSpacing: 0.6, color: '#6B5E52', textTransform: 'uppercase' },
  docIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.primary + '18',
    alignItems: 'center',
    justifyContent: 'center',
  },
  docName: { color: Colors.textPrimary, fontSize: 14, fontWeight: '600' },
  docMeta: { color: Colors.textMuted, fontSize: 11 },
  docActions: { flexDirection: 'row', gap: 4 },
  // Phone: the status beside the date, the buttons on a line under them.
  docSubPhone: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  docActionsPhone: { marginTop: 8 },
  actionBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: Colors.bgMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { color: Colors.textMuted, fontSize: 14, textAlign: 'center', marginTop: 40 },

  /* Header meta pills — folder / document counts */
  metaRow:      { flexDirection: 'row', gap: 10, marginTop: 4 },
  metaPill:     { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaPillText: { color: 'rgba(255,255,255,0.5)', fontSize: 11 },

  // Account status, sitting between the client's name and the header buttons.
  acctStatus: {
    borderRadius: 7,
    paddingHorizontal: 12,
    paddingVertical: 5,
    alignSelf: 'center',
    flexShrink: 0,
  },
  acctStatusText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  manageBtn: {
    flexDirection: 'row',
    gap: 6,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    backgroundColor: '#17120F',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    flexShrink: 0,
  },
  manageBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  addFolderRow: { alignItems: 'flex-end', marginTop: 14 },
  addFolderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#7A6A5F',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  addFolderText: { color: '#F0E9DC', fontSize: 13, fontWeight: '800' },

  // Inside a folder: the "Folders" heading with New Folder beside it.
  subHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  subEmpty: { color: Colors.textMuted, fontSize: 12, marginBottom: 16 },
  moveWhere: { color: Colors.textMuted, fontSize: 11, marginTop: 1 },
  moveErr: { color: Colors.error, fontSize: 12, fontWeight: '600' },
  sectionLabel: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 10,
  },

  /* Folder cards — one per document type the client uploaded under.
     Mirrors the client's own Documents tab so both sides read the same. */
  // ── Service tabs ──────────────────────────────────────
  // They overlap the dark header above and meet the page below, so the chosen
  // one reads as the front of a set of file dividers.
  tabBar: {
    flexDirection: 'row',
    // Right-aligned, as the design places them.
    justifyContent: 'flex-end',
    gap: 4,
    backgroundColor: '#3A3131',
    paddingHorizontal: 40,
  },
  tab: {
    minWidth: 110,
    paddingVertical: 9,
    paddingHorizontal: 22,
    alignItems: 'center',
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
  },
  tabOn:  { backgroundColor: Colors.bgDeep },
  tabOff: { backgroundColor: '#C9A75C' },
  tabText: { fontSize: 13, fontWeight: '800', letterSpacing: 0.6 },
  // Says why a tab is still here for a service the client no longer takes.
  tabNote: { fontSize: 9, fontWeight: '700', letterSpacing: 0.4, opacity: 0.75, marginTop: 1 },
  tabTextOn:  { color: Colors.textPrimary },
  tabTextOff: { color: '#3A3131' },
  // Phone: tighter, so a client on several services keeps every tab on screen.
  // At 40 a side and 110 a tab, three already ran off a 375px phone.
  tabBarPhone: { paddingHorizontal: 12 },
  tabPhone: { minWidth: 0, paddingHorizontal: 12 },

  // ── CFO overview: the way into CFO DOCS or the CFO Suite ──
  entryRow: { flexDirection: 'row', gap: 16, marginTop: 6 },
  // Phone: one above the other, with no flex — in a column a flex would start
  // them at zero height.
  entryRowPhone: { gap: 12, marginTop: 6 },
  entryCard: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 18,
    backgroundColor: '#FFFBF2', borderRadius: 16, borderWidth: 1, borderColor: Colors.border,
    paddingVertical: 24, paddingHorizontal: 24,
    shadowColor: '#3A3131', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 12, elevation: 3,
  },
  entryCardPhone: {
    flexDirection: 'row', alignItems: 'center', gap: 16,
    backgroundColor: '#FFFBF2', borderRadius: 16, borderWidth: 1, borderColor: Colors.border,
    paddingVertical: 18, paddingHorizontal: 18,
    shadowColor: '#3A3131', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 12, elevation: 3,
  },
  entryCardOff: { opacity: 0.55 },
  entryArt: {
    width: 72, height: 72, borderRadius: 18, backgroundColor: '#F5ECD7',
    alignItems: 'center', justifyContent: 'center',
  },
  entryBody: { flex: 1, gap: 8, alignItems: 'flex-start' },
  entryPill: {
    backgroundColor: '#E8B923', borderRadius: 999, paddingHorizontal: 18, paddingVertical: 9,
    shadowColor: '#B5905B', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 4, elevation: 2,
  },
  entryPillText: { color: '#3A3131', fontSize: 13, fontWeight: '800', letterSpacing: 0.6 },
  entryHint: { color: Colors.textMuted, fontSize: 12 },

  // ── Folder tiles ──────────────────────────────────────
  // A multi-column FlatList cannot take an ItemSeparatorComponent, so the row
  // spacing lives here.
  fGridRow: { gap: 12, marginBottom: 14, justifyContent: 'flex-start' },
  fTile: {
    flex: 1,
    maxWidth: 150,
    minWidth: 0,
    alignItems: 'center',
    paddingVertical: 10,
    gap: 4,
  },
  // The folder shape: a small tab sitting on a larger body.
  folderArt: {
    width: 96,
    height: 74,
    justifyContent: 'flex-end',
  },
  folderTab: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 40,
    height: 14,
    backgroundColor: '#F6E4BE',
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: '#D9B87A',
  },
  folderBody: {
    width: '100%',
    height: 62,
    backgroundColor: '#FDF1D9',
    borderRadius: 7,
    borderTopLeftRadius: 2,
    borderWidth: 1,
    borderColor: '#D9B87A',
  },
  fTileBadge: {
    position: 'absolute',
    top: 8,
    right: -4,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#E8B923',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  fTileBadgeText: { color: '#3A3131', fontSize: 11, fontWeight: '800' },
  fTileName: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 4,
  },
  fTileMeta: {
    color: Colors.textMuted,
    fontSize: 11,
  },
  fTileActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 2,
  },

  fCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E8E0D0',
    gap: 14,
    shadowColor: '#3A3131',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  fIconBox: {
    width: 52, height: 52, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(232,185,35,0.12)',
  },
  fTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  fName:     { color: '#1C1713', fontSize: 15, fontWeight: '700', flex: 1 },
  fBadge: {
    minWidth: 20, height: 20, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 5, backgroundColor: '#E8B923',
  },
  fBadgeText: { color: '#2C2320', fontSize: 10, fontWeight: '800' },
  folderDlBtn: {
    width: 34, height: 34, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(232,185,35,0.12)',
    borderWidth: 1, borderColor: 'rgba(232,185,35,0.35)',
  },
  fMeta:      { color: '#A8998A', fontSize: 12, marginBottom: 8 },
  miniBar:    { height: 3, backgroundColor: '#F5F0E8', borderRadius: 2, overflow: 'hidden' },
  miniBarFill:{ height: '100%', borderRadius: 2, backgroundColor: '#E8B923' },
});
