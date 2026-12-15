import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, TextInput, Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors } from '../../constants/colors';
import { useResponsive } from '../../hooks/useResponsive';
import { TAX_SEASON, taxYearOf } from '../../lib/taxOnboarding';
import { TAX_CHECKLIST, TAX_EXTRA_KINDS, type TaxChecklistLine, type TaxDocKind } from '../../lib/taxDocKinds';
import { getTaxDocsReceived, type TaxDocsReceived, type TaxDocFile, type TaxFileStatus } from '../../db/taxDocsReceived';
import type { Profile } from '../../db/profiles';

// Tax Docs Received: what tax clients have sent this season, on FTG's own
// checklist, totalled by what each client said each file is when uploading
// it. Camaree: "a Tax Docs Received Overview page that shows the totals of
// everything based on the selection and how it was labeled."
//
// All tax clients at once, or one client, with their files under each line.
// Split in two, as the onboarding is: the screen reads, the view only draws
// what it is given, so each state can be looked at without a database.

const STATUS: Record<TaxFileStatus, { label: string; color: string; bg: string }> = {
  approved: { label: 'Accepted',          color: Colors.viewed, bg: '#E7F6EC' },
  pending:  { label: 'Waiting on review', color: '#B7791F',     bg: '#FEF3E2' },
  rejected: { label: 'Sent back',         color: Colors.error,  bg: '#FDECEC' },
};

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const openFile = (url: string) => { if (url) Linking.openURL(url).catch(() => {}); };

// ── Totals ───────────────────────────────────────────────────────────────────

interface Tally {
  files: TaxDocFile[];
  approved: number;
  pending: number;
  rejected: number;
  /** The clients with at least one file here. */
  clients: Set<string>;
}

function tally(files: TaxDocFile[]): Tally {
  const t: Tally = { files, approved: 0, pending: 0, rejected: 0, clients: new Set() };
  for (const f of files) { t[f.status] += 1; t.clients.add(f.email); }
  return t;
}

/** The files of these kinds, newest first. */
const ofKinds = (files: TaxDocFile[], kinds: TaxDocKind[]) =>
  files.filter(f => f.kind && kinds.some(k => k.key === f.kind!.key));

const newestFirst = (a: TaxDocFile, b: TaxDocFile) => b.createdAt.localeCompare(a.createdAt);

/** A–Z by last name, the way the Clients list sorts. */
const lastNameOf = (p: Profile) =>
  (p.last_name?.trim() || (p.full_name ?? '').trim().split(/\s+/).slice(-1)[0] || p.email || '').toLowerCase();

// ── The screen: reading ──────────────────────────────────────────────────────

export function TaxDocsReceivedScreen() {
  const season = TAX_SEASON;
  const [data, setData] = useState<TaxDocsReceived | null>(null);
  const [loading, setLoading] = useState(true);
  const [clientEmail, setClientEmail] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const d = await getTaxDocsReceived(season);
    setData(d);
    setLoading(false);
  }, [season]);

  useEffect(() => { load(); }, [load]);

  return (
    <TaxDocsReceivedView
      season={season}
      data={data}
      loading={loading}
      clientEmail={clientEmail}
      onPickClient={setClientEmail}
      onRefresh={load}
    />
  );
}

// ── The view: drawing ────────────────────────────────────────────────────────

export interface TaxDocsReceivedViewProps {
  season: string;
  data: TaxDocsReceived | null;
  loading: boolean;
  /** The client being looked at; null for every tax client. */
  clientEmail: string | null;
  onPickClient: (email: string | null) => void;
  onRefresh: () => void;
}

export function TaxDocsReceivedView({ season, data, loading, clientEmail, onPickClient, onRefresh }: TaxDocsReceivedViewProps) {
  const { isPhone } = useResponsive();
  const [query, setQuery] = useState('');
  // A client is picked from far down the list; their page starts at its top.
  const scroller = useRef<ScrollView>(null);
  useEffect(() => { scroller.current?.scrollTo({ y: 0, animated: false }); }, [clientEmail]);

  // Every tax client, and anyone else a labeled tax file belongs to: a client
  // whose tax service was taken off still has what they sent.
  const people = useMemo(() => {
    const byEmail = new Map<string, Profile | null>();
    (data?.clients ?? []).forEach(c => byEmail.set((c.email ?? '').trim().toLowerCase(), c));
    (data?.files ?? []).forEach(f => { if (!byEmail.has(f.email)) byEmail.set(f.email, null); });
    return byEmail;
  }, [data]);

  const files = useMemo(
    () => (data?.files ?? []).filter(f => !clientEmail || f.email === clientEmail).sort(newestFirst),
    [data, clientEmail],
  );
  const all = useMemo(() => tally(files), [files]);
  const one = !!clientEmail;
  const client = clientEmail ? people.get(clientEmail) ?? null : null;

  // Labeled from the onboarding with no line on the checklist: counted as themselves.
  const others = useMemo(() => {
    const byLabel = new Map<string, TaxDocFile[]>();
    files.filter(f => !f.kind).forEach(f => byLabel.set(f.label, [...(byLabel.get(f.label) ?? []), f]));
    return [...byLabel.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [files]);

  if (loading && !data) {
    return (
      <View style={s.center}>
        <ActivityIndicator color={Colors.primary} size="large" />
      </View>
    );
  }

  // Of the tax clients, how many have sent anything.
  const taxEmails = new Set((data?.clients ?? []).map(c => (c.email ?? '').trim().toLowerCase()));
  const sentAny = new Set((data?.files ?? []).map(f => f.email).filter(e => taxEmails.has(e)));

  return (
    <View style={s.root}>
      <LinearGradient
        colors={['#3A3131', '#4A3E3E', '#3A3131']}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={s.header}
      >
        <View style={s.headRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.title}>Tax Docs Received</Text>
            <Text style={s.sub}>
              The {season} season, for the {taxYearOf(season)} tax year. Every tax document clients
              have sent, on FTG's checklist, totalled by what they said each one is when they
              uploaded it.
            </Text>
          </View>
          <TouchableOpacity style={s.refresh} onPress={onRefresh} disabled={loading} activeOpacity={0.8}>
            {loading
              ? <ActivityIndicator color={Colors.primary} size="small" />
              : <Ionicons name="refresh" size={17} color={Colors.primary} />}
          </TouchableOpacity>
        </View>
      </LinearGradient>

      <ScrollView ref={scroller} contentContainerStyle={[s.body, isPhone && { padding: 14 }]}>
        {!!data?.failed.length && (
          <View style={s.warn}>
            <Ionicons name="warning-outline" size={16} color="#B7791F" />
            <Text style={s.warnText}>
              {plural(data.failed.length, 'folder')} could not be read, so the totals leave {data.failed.length === 1 ? 'it' : 'them'} out.
              Tap refresh to try again.
            </Text>
          </View>
        )}

        {/* Whose documents. */}
        {one ? (
          <View style={s.scope}>
            <TouchableOpacity style={s.backLink} onPress={() => onPickClient(null)} activeOpacity={0.7}>
              <Ionicons name="chevron-back" size={16} color={Colors.primaryDark} />
              <Text style={s.backText}>All tax clients</Text>
            </TouchableOpacity>
            <Text style={s.scopeName} numberOfLines={1}>{client?.full_name || clientEmail}</Text>
            <Text style={s.scopeMeta} numberOfLines={1}>
              {[client?.company_name, clientEmail].filter(Boolean).join(' · ')}
              {client === null ? ' · no longer a tax client' : ''}
            </Text>
          </View>
        ) : null}

        {/* The totals. */}
        <View style={s.stats}>
          <Stat label="Files received" value={all.files.length} icon="documents-outline" color={Colors.primaryDark} />
          <Stat label="Accepted" value={all.approved} icon="checkmark-circle-outline" color={STATUS.approved.color} />
          <Stat label="Waiting on review" value={all.pending} icon="time-outline" color={STATUS.pending.color} />
          <Stat label="Sent back" value={all.rejected} icon="refresh-circle-outline" color={STATUS.rejected.color} />
          {!one && (
            <Stat label="Clients who sent files" value={`${sentAny.size} of ${taxEmails.size}`} icon="people-outline" color={Colors.primaryDark} />
          )}
        </View>

        {/* The checklist. */}
        <View style={s.card}>
          <View style={s.cardHead}>
            <Text style={s.cardTitle}>Tax documents checklist</Text>
            <Text style={s.cardHint}>{one ? 'Files' : 'Files · clients'}</Text>
          </View>
          {TAX_CHECKLIST.map(line => (
            <ChecklistLine key={line.n} line={line} files={files} one={one} phone={isPhone} />
          ))}
        </View>

        {/* Not on the checklist. */}
        <View style={s.card}>
          <View style={s.cardHead}>
            <Text style={s.cardTitle}>Not on the checklist</Text>
          </View>
          {TAX_EXTRA_KINDS.map(k => (
            <KindRow key={k.key} label={k.label} icon={k.icon} t={tally(ofKinds(files, [k]))} one={one} phone={isPhone} />
          ))}
          {others.map(([label, list]) => (
            <KindRow key={label} label={label} note="From the onboarding" icon="document-outline" t={tally(list)} one={one} phone={isPhone} />
          ))}
        </View>

        {/* Each client. */}
        {!one && (
          <View style={s.card}>
            <View style={s.cardHead}>
              <Text style={s.cardTitle}>By client</Text>
              <Text style={s.cardHint}>{plural(people.size, 'client')}</Text>
            </View>
            <View style={s.search}>
              <Ionicons name="search-outline" size={15} color={Colors.textMuted} />
              <TextInput
                style={s.searchInput}
                value={query}
                onChangeText={setQuery}
                placeholder="Search by name or email"
                placeholderTextColor={Colors.textMuted}
              />
              {!!query && (
                <TouchableOpacity onPress={() => setQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Ionicons name="close-circle" size={16} color={Colors.textMuted} />
                </TouchableOpacity>
              )}
            </View>
            <ClientRows people={people} files={data?.files ?? []} query={query} onPick={onPickClient} phone={isPhone} />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

// ── Pieces ───────────────────────────────────────────────────────────────────

function Stat({ label, value, icon, color }: {
  label: string; value: number | string; icon: keyof typeof Ionicons.glyphMap; color: string;
}) {
  return (
    <View style={s.stat}>
      <Ionicons name={icon} size={17} color={color} />
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

/** "2 accepted · 1 waiting · 1 sent back", leaving out what is none. */
function StatusLine({ t }: { t: Tally }) {
  const parts = ([
    ['approved', t.approved, 'accepted'],
    ['pending', t.pending, 'waiting'],
    ['rejected', t.rejected, 'sent back'],
  ] as const).filter(([, n]) => n > 0);
  if (parts.length === 0) return null;
  return (
    <Text style={s.statusLine}>
      {parts.map(([st, n, word], i) => (
        <Text key={st} style={{ color: STATUS[st].color }}>
          {i > 0 ? ' · ' : ''}{n} {word}
        </Text>
      ))}
    </Text>
  );
}

function Count({ t, one }: { t: Tally; one: boolean }) {
  const n = t.files.length;
  return (
    <View style={s.countBox}>
      <Text style={[s.count, n === 0 && s.countZero]}>{n}</Text>
      {!one && n > 0 && <Text style={s.countSub}>{plural(t.clients.size, 'client')}</Text>}
    </View>
  );
}

function FileRows({ files }: { files: TaxDocFile[] }) {
  return (
    <View style={{ gap: 6, marginTop: 8 }}>
      {files.map(f => {
        const look = STATUS[f.status];
        // Sent from the onboarding, it was asked for by a name of its own.
        const asked = f.kind && f.label !== f.kind.label ? f.label : null;
        return (
          <TouchableOpacity key={`${f.table}:${f.id}`} style={s.file} onPress={() => openFile(f.url)} activeOpacity={0.8}>
            <Ionicons name="document-outline" size={15} color={Colors.primaryDark} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.fileName} numberOfLines={1}>{f.fileName}</Text>
              <Text style={s.fileMeta} numberOfLines={1}>
                {fmtDate(f.createdAt)}{asked ? ` · ${asked}` : ''}
              </Text>
            </View>
            <View style={[s.chip, { backgroundColor: look.bg }]}>
              <Text style={[s.chipText, { color: look.color }]}>{look.label}</Text>
            </View>
            <Ionicons name="open-outline" size={14} color={Colors.textMuted} />
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function ChecklistLine({ line, files, one, phone }: {
  line: TaxChecklistLine; files: TaxDocFile[]; one: boolean; phone: boolean;
}) {
  if (line.covered) {
    return (
      <View style={s.line}>
        <Text style={s.lineN}>{line.n}</Text>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.lineTitle}>{line.title}</Text>
        </View>
        <View style={s.covered}>
          <Ionicons name="checkmark-done-circle" size={15} color={Colors.viewed} />
          <Text style={s.coveredText}>{line.covered}</Text>
        </View>
      </View>
    );
  }

  const t = tally(ofKinds(files, line.kinds));
  const split = line.kinds.length > 1;
  return (
    <View style={s.line}>
      <Text style={s.lineN}>{line.n}</Text>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.lineTitle}>{line.title}</Text>
        {!!line.note && <Text style={s.lineNote}>{line.note}</Text>}
        <StatusLine t={t} />
        {split
          ? line.kinds.map(k => (
              <KindRow key={k.key} label={k.label} hint={k.hint} icon={k.icon} t={tally(ofKinds(files, [k]))} one={one} phone={phone} nested />
            ))
          : one && t.files.length > 0 && <FileRows files={t.files} />}
      </View>
      <Count t={t} one={one} />
    </View>
  );
}

function KindRow({ label, hint, note, icon, t, one, phone, nested }: {
  label: string; hint?: string; note?: string; icon: keyof typeof Ionicons.glyphMap;
  t: Tally; one: boolean; phone: boolean; nested?: boolean;
}) {
  return (
    <View style={[s.kind, nested && s.kindNested]}>
      <Ionicons name={icon} size={15} color={t.files.length ? Colors.primaryDark : Colors.textMuted} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.kindLabel}>{label}</Text>
        {!!note && <Text style={s.lineNote}>{note}</Text>}
        {!!hint && !phone && <Text style={s.kindHint} numberOfLines={1}>{hint}</Text>}
        {nested ? null : <StatusLine t={t} />}
        {one && t.files.length > 0 && <FileRows files={t.files} />}
      </View>
      <Count t={t} one={one} />
    </View>
  );
}

function ClientRows({ people, files, query, onPick, phone }: {
  people: Map<string, Profile | null>;
  files: TaxDocFile[];
  query: string;
  onPick: (email: string) => void;
  phone: boolean;
}) {
  const q = query.trim().toLowerCase();
  const rows = [...people.entries()]
    .map(([email, p]) => {
      const mine = files.filter(f => f.email === email).sort(newestFirst);
      return { email, p, mine, t: tally(mine) };
    })
    .filter(({ email, p }) => !q
      || email.includes(q)
      || (p?.full_name ?? '').toLowerCase().includes(q)
      || (p?.company_name ?? '').toLowerCase().includes(q))
    .sort((a, b) => (a.p ? lastNameOf(a.p) : a.email).localeCompare(b.p ? lastNameOf(b.p) : b.email));

  if (rows.length === 0) {
    return <Text style={s.empty}>{q ? 'No tax client matches that.' : 'No tax clients yet.'}</Text>;
  }

  return (
    <View>
      {rows.map(({ email, p, mine, t }) => {
        // What they sent, by what they called it, most first.
        const byLabel = new Map<string, number>();
        mine.forEach(f => {
          const name = f.kind?.label ?? f.label;
          byLabel.set(name, (byLabel.get(name) ?? 0) + 1);
        });
        const summary = [...byLabel.entries()]
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .map(([name, n]) => `${name} ${n}`)
          .join(' · ');
        return (
          <TouchableOpacity key={email} style={s.client} onPress={() => onPick(email)} activeOpacity={0.8}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.clientName} numberOfLines={1}>{p?.full_name || email}</Text>
              <Text style={s.clientMeta} numberOfLines={1}>
                {p ? [p.company_name, email].filter(Boolean).join(' · ') : 'No longer a tax client'}
              </Text>
              {mine.length > 0 ? (
                <Text style={s.clientKinds} numberOfLines={phone ? 2 : 1}>{summary}</Text>
              ) : (
                <Text style={s.clientNone}>Nothing sent yet</Text>
              )}
            </View>
            <View style={s.countBox}>
              <Text style={[s.count, mine.length === 0 && s.countZero]}>{mine.length}</Text>
              {mine.length > 0 && <Text style={s.countSub}>last {fmtDate(mine[0].createdAt).replace(/, \d{4}$/, '')}</Text>}
              {t.rejected > 0 && <Text style={[s.countSub, { color: STATUS.rejected.color }]}>{t.rejected} sent back</Text>}
            </View>
            <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bgDeep },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.bgDeep },
  header: { paddingHorizontal: 24, paddingTop: 26, paddingBottom: 22 },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  title: { color: Colors.white, fontSize: 23, fontWeight: '800' },
  sub: { color: 'rgba(255,255,255,0.5)', fontSize: 12.5, lineHeight: 19, marginTop: 6, maxWidth: 680 },
  refresh: {
    width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(232,185,35,0.12)', borderWidth: 1, borderColor: 'rgba(232,185,35,0.3)',
  },
  body: { padding: 20, gap: 14, maxWidth: 1100, width: '100%', alignSelf: 'center' },

  warn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#FEF3E2', borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: 'rgba(183,121,31,0.3)',
  },
  warnText: { flex: 1, color: '#8A5A12', fontSize: 12.5, lineHeight: 18 },

  scope: { gap: 3 },
  backLink: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start', paddingVertical: 4 },
  backText: { color: Colors.primaryDark, fontSize: 13, fontWeight: '700' },
  scopeName: { color: Colors.textPrimary, fontSize: 19, fontWeight: '800' },
  scopeMeta: { color: Colors.textMuted, fontSize: 12.5 },

  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: {
    flexGrow: 1, flexBasis: 150, gap: 3,
    backgroundColor: Colors.bgCard, borderRadius: 14, borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: 14, paddingVertical: 12,
  },
  statValue: { color: Colors.textPrimary, fontSize: 21, fontWeight: '800', marginTop: 2 },
  statLabel: { color: Colors.textMuted, fontSize: 11.5, fontWeight: '600' },

  card: {
    backgroundColor: Colors.bgCard, borderRadius: 16, borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6,
  },
  cardHead: { flexDirection: 'row', alignItems: 'baseline', gap: 10, marginBottom: 6 },
  cardTitle: { flex: 1, color: Colors.textPrimary, fontSize: 15, fontWeight: '800' },
  cardHint: { color: Colors.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },

  line: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 12,
    paddingVertical: 12, borderTopWidth: 1, borderTopColor: Colors.borderLight,
  },
  lineN: { width: 22, color: Colors.textMuted, fontSize: 13, fontWeight: '800', paddingTop: 1 },
  lineTitle: { color: Colors.textPrimary, fontSize: 14, fontWeight: '700' },
  lineNote: { color: Colors.textMuted, fontSize: 11.5, fontStyle: 'italic', marginTop: 1 },
  statusLine: { fontSize: 11.5, fontWeight: '700', marginTop: 3 },

  covered: {
    flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '45%',
    backgroundColor: '#E7F6EC', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4,
  },
  coveredText: { color: Colors.viewed, fontSize: 11.5, fontWeight: '700', flexShrink: 1 },

  kind: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    paddingVertical: 10, borderTopWidth: 1, borderTopColor: Colors.borderLight,
  },
  kindNested: { borderTopWidth: 0, paddingVertical: 7, paddingLeft: 4, marginTop: 2 },
  kindLabel: { color: Colors.textPrimary, fontSize: 13.5, fontWeight: '600' },
  kindHint: { color: Colors.textMuted, fontSize: 11.5, marginTop: 1 },

  countBox: { minWidth: 56, alignItems: 'flex-end' },
  count: { color: Colors.textPrimary, fontSize: 17, fontWeight: '800' },
  countZero: { color: Colors.border },
  countSub: { color: Colors.textMuted, fontSize: 10.5, fontWeight: '600', marginTop: 1 },

  file: {
    flexDirection: 'row', alignItems: 'center', gap: 9,
    backgroundColor: Colors.bgMid, borderRadius: 10, borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: 11, paddingVertical: 8,
  },
  fileName: { color: Colors.textPrimary, fontSize: 12.5, fontWeight: '600' },
  fileMeta: { color: Colors.textMuted, fontSize: 11, marginTop: 1 },
  chip: { borderRadius: 7, paddingHorizontal: 7, paddingVertical: 3 },
  chipText: { fontSize: 10.5, fontWeight: '800' },

  search: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: Colors.bgMid, borderRadius: 10, borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: 11, paddingVertical: 8, marginBottom: 6,
  },
  searchInput: { flex: 1, color: Colors.textPrimary, fontSize: 13.5, paddingVertical: 0 },

  client: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 12, borderTopWidth: 1, borderTopColor: Colors.borderLight,
  },
  clientName: { color: Colors.textPrimary, fontSize: 14, fontWeight: '700' },
  clientMeta: { color: Colors.textMuted, fontSize: 12, marginTop: 1 },
  clientKinds: { color: Colors.primaryDark, fontSize: 12, fontWeight: '600', marginTop: 3 },
  clientNone: { color: Colors.textMuted, fontSize: 12, fontStyle: 'italic', marginTop: 3 },
  empty: { color: Colors.textMuted, fontSize: 13, paddingVertical: 16, textAlign: 'center' },
});
