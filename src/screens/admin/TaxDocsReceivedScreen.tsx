import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, ActivityIndicator, Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors } from '../../constants/colors';
import { useResponsive } from '../../hooks/useResponsive';
import { TAX_SEASON, taxYearOf } from '../../lib/taxOnboarding';
import { clientSortName, avatarGradient, mkInitials } from '../../lib/clientCard';
import type { Profile } from '../../db/profiles';
import { getTaxClients, type TaxClientRow, type TaxClients } from '../../db/taxDocsReceived';
import { acceptedOf, uncounted } from '../../components/ClientTaxDocsPanel';

// Tax Docs Received, from the menu: the tax clients, each with their own count,
// and the way into the one on their profile (ClientTaxDocsPanel). Nothing here
// adds clients together. Camaree, 22 Dec 2026: "a compiled view of total files
// across multiple accounts is not necessary … no multi client total view
// needed", and the page should "show the boxes w. client names similar to how
// the clients page looks with the client cards stacked in 3 columns in
// alphabetical order." A–Z as the Clients page sorts (lib/clientCard.ts).
//
// Split in two, as the onboarding is: the screen reads, the view only draws
// what it is given, so each state can be looked at without a database.

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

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
  const { isPhone, isTablet } = useResponsive();
  const cols = isPhone ? 1 : isTablet ? 2 : 3;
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
    .sort((a, b) => clientSortName(a.client).localeCompare(clientSortName(b.client)));

  // Rows of cards, three across. A short last row keeps its cards the width of
  // the others rather than stretching them.
  const grid: TaxClientRow[][] = [];
  for (let i = 0; i < rows.length; i += cols) grid.push(rows.slice(i, i + cols));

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

        <View style={s.search}>
          <Ionicons name="search-outline" size={16} color={Colors.textMuted} />
          <TextInput
            style={s.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder="Search by client name, business name or email…"
            placeholderTextColor={Colors.textMuted}
          />
          {!!query && (
            <TouchableOpacity onPress={() => setQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close-circle" size={16} color={Colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        <Text style={s.sectionLabel}>
          {q ? `${plural(rows.length, 'result')}` : `${plural(rows.length, 'tax client')} · A–Z`}
        </Text>

        {rows.length === 0
          ? <Text style={s.empty}>{q ? 'No tax client matches that.' : 'No tax clients yet.'}</Text>
          : grid.map((line, i) => (
              <View key={i} style={s.gridRow}>
                {line.map(r => (
                  <ClientCard key={r.client.id} row={r} onOpen={() => onOpenClient(r.client)} />
                ))}
                {/* Empty places, so a short last row lines up with the rest. */}
                {Array.from({ length: cols - line.length }, (_, k) => <View key={`gap${k}`} style={s.cardGap} />)}
              </View>
            ))}
      </ScrollView>
    </View>
  );
}

/** A client's card, drawn as the Clients page draws one, with their count. */
function ClientCard({ row: { client, files }, onOpen }: { row: TaxClientRow; onOpen: () => void }) {
  const company = client.company_name?.trim() || '';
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
    <TouchableOpacity style={s.card} onPress={onOpen} activeOpacity={0.85}>
      {client.avatar_url ? (
        <Image source={{ uri: client.avatar_url }} style={s.avatar} />
      ) : (
        <LinearGradient colors={avatarGradient(company || client.full_name)} style={s.avatar} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
          <Text style={s.avatarText}>{mkInitials(company || client.full_name)}</Text>
        </LinearGradient>
      )}
      <View style={s.cardBody}>
        {!!company && <Text style={s.name} numberOfLines={1}>{company}</Text>}
        <Text style={company ? s.person : s.name} numberOfLines={1}>{client.full_name || client.email}</Text>
        {!client.services?.includes('TAX') && <Text style={s.former}>No longer a tax client</Text>}
        {!!summary && <Text style={s.kinds} numberOfLines={2}>{summary}</Text>}
        {!!rest && <Text style={s.rest} numberOfLines={1}>{rest}</Text>}
        {!summary && !rest && <Text style={s.none}>Nothing labeled yet</Text>}
      </View>
      <View style={s.countBox}>
        <Text style={[s.count, accepted === 0 && s.countZero]}>{accepted}</Text>
        <Text style={s.countSub}>accepted</Text>
      </View>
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
  body: { padding: 20, gap: 12, maxWidth: 1100, width: '100%', alignSelf: 'center' },

  warn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#FEF3E2', borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: 'rgba(183,121,31,0.3)',
  },
  warnText: { flex: 1, color: '#8A5A12', fontSize: 12.5, lineHeight: 18 },

  search: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: Colors.bgCard, borderRadius: 12, borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: 12, paddingVertical: 10,
  },
  searchInput: { flex: 1, color: Colors.textPrimary, fontSize: 13.5, paddingVertical: 0, outlineWidth: 0 } as any,
  sectionLabel: { color: Colors.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase', marginTop: 2 },

  // The Clients page's card (ClientListScreen), with the count at its end.
  gridRow: { flexDirection: 'row', gap: 12 },
  // The padding a card has, so an empty place takes the same share of the row.
  cardGap: { flex: 1, paddingHorizontal: 12 },
  card: {
    flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: Colors.white, borderRadius: 14, minHeight: 92, padding: 12,
    shadowColor: '#000', shadowOffset: { width: 0, height: 7 }, shadowOpacity: 0.26, shadowRadius: 18, elevation: 9,
  },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  avatarText: { color: Colors.white, fontSize: 14, fontWeight: '800' },
  cardBody: { flex: 1, minWidth: 0, gap: 2 },
  name: { color: Colors.textPrimary, fontSize: 12.5, fontWeight: '700', lineHeight: 16 },
  person: { color: Colors.textSecondary, fontSize: 11, fontWeight: '600', lineHeight: 14 },
  former: { color: Colors.textMuted, fontSize: 10.5, fontStyle: 'italic' },
  kinds: { color: Colors.primaryDark, fontSize: 11, fontWeight: '600', marginTop: 3, lineHeight: 15 },
  rest: { color: '#B7791F', fontSize: 10.5, fontWeight: '700', marginTop: 1 },
  none: { color: Colors.textMuted, fontSize: 11, fontStyle: 'italic', marginTop: 3 },
  countBox: { minWidth: 48, alignItems: 'flex-end' },
  count: { color: Colors.textPrimary, fontSize: 18, fontWeight: '800' },
  countZero: { color: Colors.textMuted },
  countSub: { color: Colors.textMuted, fontSize: 10, fontWeight: '600', marginTop: 1 },
  empty: { color: Colors.textMuted, fontSize: 13, paddingVertical: 16, textAlign: 'center' },
});
