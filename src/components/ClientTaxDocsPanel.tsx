import React, { useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Modal, Pressable, ScrollView, ActivityIndicator, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../constants/colors';
import { useResponsive } from '../hooks/useResponsive';
import { useSheetStyles } from '../hooks/useSheetStyles';
import { TAX_SEASON, taxYearOf } from '../lib/taxOnboarding';
import {
  TAX_CHECKLIST, TAX_EXTRA_KINDS, TAX_UPLOAD_GROUPS, type TaxChecklistLine, type TaxDocKind,
} from '../lib/taxDocKinds';
import type { Document } from '../db/documents';
import { labelTaxDocument, taxDocFilesOf, type TaxDocFile } from '../db/taxDocsReceived';

// Tax Docs Received, on a client's profile: FTG's tax documents checklist with
// what this client has sent on each line. Camaree, 22 Dec 2026: "Tax documents
// don't ever need to be pooled … let's change the tax docs received to also be
// visible once we are actually in the client profile."
//
// "docs should only add to client individual count once accepted/approved", so
// every number here is accepted files. One still waiting, or sent back, is
// listed on its line and says so, without adding to the count.
//
// "team should be able to label": every file has a label button, and the ones
// with no label are listed first, since nothing counts them until they have one.

/** Unlabeled files listed before "Show all". */
const FEW = 6;

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

const newestFirst = (a: TaxDocFile, b: TaxDocFile) => b.createdAt.localeCompare(a.createdAt);

function look(f: TaxDocFile): { label: string; color: string; bg: string } {
  if (f.status === 'approved') return { label: 'Accepted', color: Colors.viewed, bg: '#E7F6EC' };
  if (f.status === 'rejected') return { label: 'Sent back', color: Colors.error, bg: '#FDECEC' };
  return { label: f.fromFtg ? 'Waiting on client' : 'Waiting on review', color: '#B7791F', bg: '#FEF3E2' };
}

export const acceptedOf = (files: TaxDocFile[]) => files.filter(f => f.status === 'approved').length;

/** "1 waiting on review · 1 sent back": what is here and not counted. */
export function uncounted(files: TaxDocFile[]): string {
  const pending = files.filter(f => f.status === 'pending');
  const onClient = pending.filter(f => f.fromFtg).length;
  const back = files.filter(f => f.status === 'rejected').length;
  return [
    pending.length - onClient > 0 && `${pending.length - onClient} waiting on review`,
    onClient > 0 && `${onClient} waiting on client`,
    back > 0 && `${back} sent back`,
  ].filter(Boolean).join(' · ');
}

export function ClientTaxDocsPanel({ documents, onOpenFile, onLabeled, startOpen = false }: {
  /** Everything this client has, as their profile read it. */
  documents: Document[];
  onOpenFile: (documentId: string) => void;
  /** A file has a new name, its label in front. */
  onLabeled: (documentId: string, name: string) => void;
  startOpen?: boolean;
}) {
  const { isPhone } = useResponsive();
  const [open, setOpen] = useState(startOpen);
  const [season, setSeason] = useState(TAX_SEASON);
  const [labeling, setLabeling] = useState<TaxDocFile | null>(null);
  const [allUnlabeled, setAllUnlabeled] = useState(false);

  const everything = useMemo(() => taxDocFilesOf(documents).sort(newestFirst), [documents]);
  // This season, and any earlier one there are files from: a file labeled now
  // still counts for the season it was sent in.
  const seasons = useMemo(
    () => [...new Set([TAX_SEASON, ...everything.map(f => f.season)])].sort((a, b) => b.localeCompare(a)),
    [everything],
  );

  const files = everything.filter(f => f.season === season);
  const labeled = files.filter(f => f.label !== null);
  const unlabeled = files.filter(f => f.label === null);
  // Labeled from the onboarding with no line on the checklist: counted as themselves.
  const others = useMemo(() => {
    const byLabel = new Map<string, TaxDocFile[]>();
    labeled.filter(f => !f.kind).forEach(f => byLabel.set(f.label!, [...(byLabel.get(f.label!) ?? []), f]));
    return [...byLabel.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [labeled]);
  const extras = TAX_EXTRA_KINDS
    .map(k => ({ kind: k, files: ofKinds(labeled, [k]) }))
    .filter(x => x.files.length > 0);

  const summary = [
    `${acceptedOf(labeled)} accepted`,
    uncounted(labeled),
    unlabeled.length > 0 && `${unlabeled.length} with no label`,
  ].filter(Boolean).join(' · ');

  const list = (these: TaxDocFile[]) => (
    <FileRows files={these} phone={isPhone} onOpen={f => onOpenFile(f.id)} onLabel={setLabeling} />
  );

  return (
    <View style={s.panel}>
      <TouchableOpacity style={s.head} onPress={() => setOpen(o => !o)} activeOpacity={0.7}>
        <View style={s.headIcon}>
          <Ionicons name="file-tray-full-outline" size={16} color={Colors.primaryDark} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.headTitle}>Tax Docs Received</Text>
          <Text style={s.headSub} numberOfLines={isPhone ? 2 : 1}>{season} season · {summary}</Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.textMuted} />
      </TouchableOpacity>

      {open && (
        <View style={s.body}>
          {seasons.length > 1 && (
            <View style={s.seasons}>
              {seasons.map(y => (
                <TouchableOpacity
                  key={y}
                  style={[s.season, y === season && s.seasonOn]}
                  onPress={() => { setSeason(y); setAllUnlabeled(false); }}
                  activeOpacity={0.8}
                >
                  <Text style={[s.seasonText, y === season && s.seasonTextOn]}>{y} season</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
          <Text style={s.muted}>
            For the {taxYearOf(season)} tax year. A document counts once it is accepted, on the Documents page.
          </Text>

          {unlabeled.length > 0 && (
            <View style={[s.block, s.blockTodo]}>
              <Text style={s.blockTitle}>No label yet · {unlabeled.length}</Text>
              <Text style={s.muted}>These are not on the checklist until someone says what they are.</Text>
              {list(allUnlabeled ? unlabeled : unlabeled.slice(0, FEW))}
              {unlabeled.length > FEW && (
                <TouchableOpacity onPress={() => setAllUnlabeled(v => !v)} activeOpacity={0.7}>
                  <Text style={s.toggle}>{allUnlabeled ? 'Show fewer' : `Show all ${unlabeled.length}`}</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          <View style={s.block}>
            <View style={s.blockHead}>
              <Text style={s.blockTitle}>Tax documents checklist</Text>
              <Text style={s.blockHint}>Accepted</Text>
            </View>
            {TAX_CHECKLIST.map(line => (
              <ChecklistLine key={line.n} line={line} files={labeled} list={list} />
            ))}
          </View>

          {(extras.length > 0 || others.length > 0) && (
            <View style={s.block}>
              <View style={s.blockHead}>
                <Text style={s.blockTitle}>Not on the checklist</Text>
                <Text style={s.blockHint}>Accepted</Text>
              </View>
              {extras.map(x => <Counted key={x.kind.key} title={x.kind.label} files={x.files} list={list} />)}
              {others.map(([label, these]) => (
                <Counted key={label} title={label} note="From the onboarding" files={these} list={list} />
              ))}
            </View>
          )}
        </View>
      )}

      {labeling && (
        <LabelSheet
          file={labeling}
          onClose={() => setLabeling(null)}
          onLabeled={name => { onLabeled(labeling.id, name); setLabeling(null); }}
        />
      )}
    </View>
  );
}

const ofKinds = (files: TaxDocFile[], kinds: TaxDocKind[]) =>
  files.filter(f => f.kind && kinds.some(k => k.key === f.kind!.key));

// ── The checklist ────────────────────────────────────────────────────────────

type List = (files: TaxDocFile[]) => React.ReactNode;

function ChecklistLine({ line, files, list }: { line: TaxChecklistLine; files: TaxDocFile[]; list: List }) {
  if (line.covered) {
    return (
      <View style={s.line}>
        <Text style={s.lineN}>{line.n}</Text>
        <Text style={[s.lineTitle, { flex: 1 }]}>{line.title}</Text>
        <View style={s.covered}>
          <Ionicons name="checkmark-done-circle" size={14} color={Colors.viewed} />
          <Text style={s.coveredText}>{line.covered}</Text>
        </View>
      </View>
    );
  }
  const mine = ofKinds(files, line.kinds);
  // Proof of income is four kinds, each with a count of its own.
  const split = line.kinds.length > 1;
  return (
    <Counted n={line.n} title={line.title} note={line.note} files={mine} list={split ? null : list}>
      {split && line.kinds.map(k => (
        <Counted key={k.key} nested title={k.label} files={ofKinds(mine, [k])} list={list} />
      ))}
    </Counted>
  );
}

/** One line: its name, its accepted count, and the files under it. */
function Counted({ n, title, note, files, list, nested, children }: {
  n?: number; title: string; note?: string; files: TaxDocFile[];
  /** Draws the files. Null where the lines inside list them. */
  list: List | null;
  nested?: boolean;
  children?: React.ReactNode;
}) {
  const accepted = acceptedOf(files);
  const rest = uncounted(files);
  return (
    <View style={nested ? s.nested : s.lineWrap}>
      <View style={nested ? s.nestedRow : s.lineRow}>
        {n !== undefined && <Text style={s.lineN}>{n}</Text>}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={nested ? s.nestedTitle : s.lineTitle}>{title}</Text>
          {!!note && <Text style={s.lineNote}>{note}</Text>}
          {!!rest && list && <Text style={s.lineRest}>{rest}</Text>}
        </View>
        <Text style={[nested ? s.nestedCount : s.count, accepted === 0 && s.countZero]}>{accepted}</Text>
      </View>
      {list && files.length > 0 && list(files)}
      {children}
    </View>
  );
}

function FileRows({ files, phone, onOpen, onLabel }: {
  files: TaxDocFile[]; phone: boolean; onOpen: (f: TaxDocFile) => void; onLabel: (f: TaxDocFile) => void;
}) {
  return (
    <View style={s.files}>
      {files.map(f => {
        const st = look(f);
        // Sent from the onboarding, it was asked for by a name of its own.
        const asked = f.kind && f.label !== f.kind.label ? f.label : null;
        const pill = (
          <View style={[s.pill, { backgroundColor: st.bg }]}>
            <Text style={[s.pillText, { color: st.color }]}>{st.label}</Text>
          </View>
        );
        return (
          <View key={`${f.table}:${f.id}`} style={s.file}>
            <TouchableOpacity style={s.fileMain} onPress={() => onOpen(f)} activeOpacity={0.7}>
              <Ionicons name="document-outline" size={15} color={Colors.primaryDark} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.fileName} numberOfLines={1}>{f.fileName}</Text>
                <Text style={s.fileMeta} numberOfLines={1}>
                  {fmtDate(f.createdAt)}{asked ? ` · ${asked}` : ''}
                </Text>
                {phone && <View style={{ flexDirection: 'row', marginTop: 4 }}>{pill}</View>}
              </View>
              {!phone && pill}
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.labelBtn, !f.label && s.labelBtnTodo]}
              onPress={() => onLabel(f)}
              accessibilityLabel={f.label ? 'Change label' : 'Add label'}
              activeOpacity={0.8}
            >
              <Ionicons name="pricetag-outline" size={13} color={Colors.primaryDark} />
              <Text style={s.labelBtnText}>{f.label ? 'Change' : 'Label'}</Text>
            </TouchableOpacity>
          </View>
        );
      })}
    </View>
  );
}

// ── Saying what a file is ────────────────────────────────────────────────────

function LabelSheet({ file, onClose, onLabeled }: {
  file: TaxDocFile;
  onClose: () => void;
  onLabeled: (name: string) => void;
}) {
  const sheet = useSheetStyles('md');
  const [pick, setPick] = useState<string | null>(file.kind?.key ?? null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const save = async (kind: TaxDocKind | null) => {
    setBusy(true); setFailed(false);
    const name = await labelTaxDocument(file, kind);
    if (name === null) { setBusy(false); setFailed(true); return; }
    onLabeled(name);
  };
  const picked = TAX_UPLOAD_GROUPS.flatMap(g => g.kinds).find(k => k.key === pick);
  const same = !!picked && picked.label === file.label;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={busy ? undefined : onClose}>
      <Pressable style={[s.overlay, sheet.overlay]} onPress={busy ? undefined : onClose}>
        <Pressable style={[s.sheet, sheet.sheet]} onPress={() => {}}>
          <Text style={s.sheetTitle}>What is this document?</Text>
          <Text style={s.sheetSub} numberOfLines={2}>{file.fileName}</Text>
          <ScrollView style={{ maxHeight: 380 }}>
            {TAX_UPLOAD_GROUPS.map(g => (
              <React.Fragment key={g.title}>
                <Text style={s.group}>{g.title.replace('Tax · ', '')}</Text>
                {g.kinds.map(k => {
                  const on = pick === k.key;
                  return (
                    <TouchableOpacity
                      key={k.key}
                      style={[s.option, on && s.optionOn]}
                      onPress={() => setPick(k.key)}
                      disabled={busy}
                      activeOpacity={0.8}
                    >
                      <Ionicons
                        name={on ? 'radio-button-on' : 'radio-button-off'}
                        size={17}
                        color={on ? Colors.primaryDark : Colors.textMuted}
                      />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={[s.optionText, on && s.optionTextOn]}>{k.label}</Text>
                        {!!k.hint && <Text style={s.optionHint}>{k.hint}</Text>}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </React.Fragment>
            ))}
          </ScrollView>
          {failed && <Text style={s.err}>The label was not saved. Please try again.</Text>}
          {file.label !== null && (
            <TouchableOpacity onPress={() => save(null)} disabled={busy} activeOpacity={0.7}>
              <Text style={s.remove}>Remove the label</Text>
            </TouchableOpacity>
          )}
          <View style={s.buttons}>
            <TouchableOpacity style={s.cancelBtn} onPress={onClose} disabled={busy}>
              <Text style={s.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.saveBtn, (!picked || same || busy) && { opacity: 0.5 }]}
              onPress={() => picked && save(picked)}
              disabled={!picked || same || busy}
            >
              {busy ? <ActivityIndicator color="#3A3131" size="small" /> : <Text style={s.saveText}>Save Label</Text>}
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  panel: {
    backgroundColor: Colors.bgCard, borderWidth: 1, borderColor: Colors.border,
    borderRadius: 16, overflow: 'hidden', marginBottom: 14,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 },
  headIcon: {
    width: 30, height: 30, borderRadius: 9, backgroundColor: '#FDF8EC',
    alignItems: 'center', justifyContent: 'center',
  },
  headTitle: { fontSize: 14, fontWeight: '800', color: Colors.textPrimary },
  headSub: { fontSize: 11.5, color: Colors.textMuted, marginTop: 2 },
  body: { paddingHorizontal: 14, paddingBottom: 14, gap: 10 },
  muted: { fontSize: 11.5, color: Colors.textMuted, lineHeight: 17 },

  seasons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  season: {
    borderRadius: 999, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bgMid,
    paddingHorizontal: 12, paddingVertical: 6,
  },
  seasonOn: { borderColor: 'rgba(232,185,35,0.6)', backgroundColor: 'rgba(232,185,35,0.14)' },
  seasonText: { fontSize: 12, fontWeight: '700', color: Colors.textMuted },
  seasonTextOn: { color: Colors.primaryDark },

  block: {
    backgroundColor: Colors.bgDeep, borderWidth: 1, borderColor: Colors.borderLight,
    borderRadius: 12, padding: 12, gap: 4,
  },
  blockTodo: { borderColor: 'rgba(183,121,31,0.35)' },
  blockHead: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  blockTitle: { flex: 1, fontSize: 13, fontWeight: '800', color: Colors.textPrimary },
  blockHint: { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase', color: Colors.textMuted },
  toggle: { fontSize: 11.5, fontWeight: '700', color: Colors.primaryDark, paddingTop: 8 },

  line: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderTopWidth: 1, borderTopColor: Colors.borderLight, paddingVertical: 9,
  },
  lineWrap: { borderTopWidth: 1, borderTopColor: Colors.borderLight, paddingVertical: 9 },
  lineRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  lineN: { width: 20, fontSize: 12.5, fontWeight: '800', color: Colors.textMuted },
  lineTitle: { fontSize: 13, fontWeight: '700', color: Colors.textPrimary },
  lineNote: { fontSize: 11, fontStyle: 'italic', color: Colors.textMuted, marginTop: 1 },
  lineRest: { fontSize: 11, fontWeight: '700', color: '#B7791F', marginTop: 2 },
  count: { minWidth: 28, textAlign: 'right', fontSize: 16, fontWeight: '800', color: Colors.textPrimary },
  countZero: { color: Colors.textMuted },
  covered: {
    flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '50%',
    backgroundColor: '#E7F6EC', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4,
  },
  coveredText: { flexShrink: 1, fontSize: 11, fontWeight: '700', color: Colors.viewed },

  nested: { marginLeft: 30, marginTop: 8 },
  nestedRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  nestedTitle: { fontSize: 12.5, fontWeight: '600', color: Colors.textSecondary },
  nestedCount: { minWidth: 28, textAlign: 'right', fontSize: 13.5, fontWeight: '800', color: Colors.textPrimary },

  files: { gap: 6, marginTop: 7 },
  file: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: Colors.bgCard, borderWidth: 1, borderColor: Colors.borderLight,
    borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7,
  },
  fileMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  fileName: { fontSize: 12.5, fontWeight: '600', color: Colors.textPrimary },
  fileMeta: { fontSize: 11, color: Colors.textMuted, marginTop: 1 },
  pill: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  pillText: { fontSize: 10, fontWeight: '800' },
  labelBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    borderRadius: 8, borderWidth: 1, borderColor: Colors.border, paddingHorizontal: 9, paddingVertical: 6,
  },
  labelBtnTodo: { borderColor: 'rgba(232,185,35,0.6)', backgroundColor: 'rgba(232,185,35,0.14)' },
  labelBtnText: { fontSize: 11.5, fontWeight: '700', color: Colors.primaryDark },

  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: Colors.bgCard, borderTopLeftRadius: 28, borderTopRightRadius: 28,
    padding: 24, paddingBottom: Platform.OS === 'ios' ? 36 : 28, gap: 8, maxHeight: '90%',
  },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: Colors.textPrimary },
  sheetSub: { fontSize: 13, color: Colors.textMuted, marginBottom: 2 },
  group: {
    fontSize: 11, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase',
    color: Colors.textMuted, marginTop: 8, marginBottom: 6,
  },
  option: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6,
    borderRadius: 12, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.bgMid,
    paddingHorizontal: 12, paddingVertical: 9,
  },
  optionOn: { borderColor: 'rgba(232,185,35,0.5)', backgroundColor: 'rgba(232,185,35,0.1)' },
  optionText: { fontSize: 13.5, color: Colors.textSecondary },
  optionTextOn: { fontWeight: '700', color: Colors.textPrimary },
  optionHint: { fontSize: 11, color: Colors.textMuted, marginTop: 1 },
  err: { fontSize: 12.5, fontWeight: '600', color: Colors.error },
  remove: { fontSize: 12.5, fontWeight: '700', color: Colors.error, paddingVertical: 4 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 6 },
  cancelBtn: {
    flex: 1, alignItems: 'center', borderRadius: 14, paddingVertical: 13,
    backgroundColor: Colors.bgMid, borderWidth: 1, borderColor: Colors.border,
  },
  cancelText: { fontSize: 14, fontWeight: '600', color: Colors.textSecondary },
  saveBtn: { flex: 2, alignItems: 'center', borderRadius: 14, paddingVertical: 13, backgroundColor: '#E8B923' },
  saveText: { fontSize: 14, fontWeight: '700', color: '#3A3131' },
});
