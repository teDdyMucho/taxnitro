import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors } from '../../constants/colors';
import { useResponsive } from '../../hooks/useResponsive';
import { TAX_SEASON, taxYearOf } from '../../lib/taxOnboarding';
import type { Profile } from '../../db/profiles';
import { getTaxClients, type TaxClientRow, type TaxClients } from '../../db/taxDocsReceived';
import { acceptedOf, uncounted } from '../../components/ClientTaxDocsPanel';

// Tax Docs Received, from the menu: the tax clients, each with their own count,
// and the way into the one on their profile (ClientTaxDocsPanel). Nothing here
// adds clients together. Camaree, 22 Dec 2026: "a compiled view of total files
// across multiple accounts is not necessary … no multi client total view
// needed."
//
// Split in two, as the onboarding is: the screen reads, the view only draws
// what it is given, so each state can be looked at without a database.

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** A–Z by last name, the way the Clients list sorts. */
const lastNameOf = (p: Profile) =>
  (p.last_name?.trim() || (p.full_name ?? '').trim().split(/\s+/).slice(-1)[0] || p.email || '').toLowerCase();

export function TaxDocsReceivedScreen({ onOpenClient }: {
  /** Opens the client's profile at their Tax Docs Received. */
  onOpenClient: (client: Profile) => void;
}) {
  const [data, setData] = useState<TaxClients | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setData(await getTaxClients(TAX_SEASON));
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  return <TaxDocsReceivedView data={data} loading={loading} onOpenClient={onOpenClient} onRefresh={load} />;
}

export function TaxDocsReceivedView({ data, loading, onOpenClient, onRefresh }: {
  data: TaxClients | null;
  loading: boolean;
  onOpenClient: (client: Profile) => void;
  onRefresh: () => void;
}) {
  const { isPhone } = useResponsive();
  const [query, setQuery] = useState('');

  if (loading && !data) {
    return (
      <View style={s.center}>
        <ActivityIndicator color={Colors.primary} size="large" />
      </View>
    );
  }

  const q = query.trim().toLowerCase();
  const rows = (data?.rows ?? [])
    .filter(({ client: c }) => !q
      || (c.email ?? '').toLowerCase().includes(q)
      || (c.full_name ?? '').toLowerCase().includes(q)
      || (c.company_name ?? '').toLowerCase().includes(q))
    .sort((a, b) => lastNameOf(a.client).localeCompare(lastNameOf(b.client)));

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
              The {TAX_SEASON} season, for the {taxYearOf(TAX_SEASON)} tax year. Open a client to see
              their checklist, their files, and to label them. A document counts once it is accepted.
            </Text>
          </View>
          <TouchableOpacity style={s.refresh} onPress={onRefresh} disabled={loading} activeOpacity={0.8}>
            {loading
              ? <ActivityIndicator color={Colors.primary} size="small" />
              : <Ionicons name="refresh" size={17} color={Colors.primary} />}
          </TouchableOpacity>
        </View>
      </LinearGradient>

      <ScrollView contentContainerStyle={[s.body, isPhone && { padding: 14 }]}>
        {!!data?.failed.length && (
          <View style={s.warn}>
            <Ionicons name="warning-outline" size={16} color="#B7791F" />
            <Text style={s.warnText}>
              {plural(data.failed.length, 'folder')} could not be read, so the counts leave {data.failed.length === 1 ? 'it' : 'them'} out.
              Tap refresh to try again.
            </Text>
          </View>
        )}

        <View style={s.card}>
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
          {rows.length === 0
            ? <Text style={s.empty}>{q ? 'No tax client matches that.' : 'No tax clients yet.'}</Text>
            : rows.map(r => <ClientRow key={r.client.id} row={r} phone={isPhone} onOpen={() => onOpenClient(r.client)} />)}
        </View>
      </ScrollView>
    </View>
  );
}

function ClientRow({ row: { client, files }, phone, onOpen }: { row: TaxClientRow; phone: boolean; onOpen: () => void }) {
  const accepted = acceptedOf(files);
  const rest = uncounted(files);
  // What has been accepted, by what it is, most first.
  const byLabel = new Map<string, number>();
  files.filter(f => f.status === 'approved').forEach(f => {
    const name = f.kind?.label ?? f.label!;
    byLabel.set(name, (byLabel.get(name) ?? 0) + 1);
  });
  const summary = [...byLabel.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, n]) => `${name} (${n})`)
    .join(' · ');
  return (
    <TouchableOpacity style={s.client} onPress={onOpen} activeOpacity={0.8}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.clientName} numberOfLines={1}>{client.full_name || client.email}</Text>
        <Text style={s.clientMeta} numberOfLines={1}>
          {[client.company_name, client.email].filter(Boolean).join(' · ')}
          {client.services?.includes('TAX') ? '' : ' · no longer a tax client'}
        </Text>
        {!!summary && <Text style={s.clientKinds} numberOfLines={phone ? 2 : 1}>{summary}</Text>}
        {!!rest && <Text style={s.clientRest}>{rest}</Text>}
        {!summary && !rest && <Text style={s.clientNone}>Nothing labeled yet</Text>}
      </View>
      <View style={s.countBox}>
        <Text style={[s.count, accepted === 0 && s.countZero]}>{accepted}</Text>
        <Text style={s.countSub}>accepted</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
    </TouchableOpacity>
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

  card: {
    backgroundColor: Colors.bgCard, borderRadius: 16, borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6,
  },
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
  clientRest: { color: '#B7791F', fontSize: 11.5, fontWeight: '700', marginTop: 3 },
  clientNone: { color: Colors.textMuted, fontSize: 12, fontStyle: 'italic', marginTop: 3 },
  countBox: { minWidth: 56, alignItems: 'flex-end' },
  count: { color: Colors.textPrimary, fontSize: 17, fontWeight: '800' },
  countZero: { color: Colors.textMuted },
  countSub: { color: Colors.textMuted, fontSize: 10.5, fontWeight: '600', marginTop: 1 },
  empty: { color: Colors.textMuted, fontSize: 13, paddingVertical: 16, textAlign: 'center' },
});
