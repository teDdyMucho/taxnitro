import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors } from '../../constants/colors';
import { getAllClients, type Profile } from '../../db/profiles';
import { useResponsive } from '../../hooks/useResponsive';
import { clientSortName } from '../../lib/clientCard';
import { allDashboardEntries, dashboardForClient, type ClientDashboard } from '../../lib/clientDashboards';
import { ClientDashboardScreen } from './ClientDashboardScreen';

// Financial Reports — the clients whose dashboard has been built.
//
// A dashboard is made from a client's own workbook, so this lists whoever
// actually has one rather than every client on the books.
//
// The list shows even when only one client has a dashboard. Opening straight
// into it would save a tap, but this tab used to go directly to one client's
// report and that is the thing being fixed: the button leads to whoever has a
// dashboard, and you pick.
//
// Daja asked for each client tagged Monthly or Quarterly CFO, the level FTG's
// client sheet gives them, read from the dashboard's cfoLevel.
//
// Camaree, 22 Dec 2026: "Can this one be formatted in the same way that the
// Tax Docs Received page is? Instead of the long scroll, it's client card in 3
// columns in alphabetical order?" So cards, three across, A–Z by the business
// as the Clients page sorts (lib/clientCard.ts). It went by last name before.

interface WithDashboard {
  /**
   * The client this dashboard belongs to, once they have a portal account.
   *
   * Null until then. A workbook usually arrives before the client is set up,
   * and the report is finished and checked either way — so it is listed, opened
   * and read here, and only the client's own view of it waits on the account.
   * The card says so rather than leaving staff wondering where it went.
   */
  client: Profile | null;
  dashboard: ClientDashboard;
}

/**
 * The Clients list's own tag colours: Monthly in its CFO gold, Quarterly in its
 * dark brown, so the two tell apart at a glance.
 */
const LEVEL_COLORS: Record<NonNullable<ClientDashboard['cfoLevel']>, { bg: string; text: string }> = {
  Monthly:   { bg: '#C9A75C', text: '#1C1713' },
  Quarterly: { bg: '#4A3E3E', text: '#FFFFFF' },
};

/** The business a dashboard is for: the company on their profile, else the workbook's own name. */
const businessOf = (r: WithDashboard) => r.client?.company_name?.trim() || r.dashboard.name;

const mkInitials = (name: string) =>
  (name || '?').split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);

export function FinancialReportsScreen() {
  const [rows, setRows] = useState<WithDashboard[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const { isPhone, isTablet } = useResponsive();
  const cols = isPhone ? 1 : isTablet ? 2 : 3;

  useEffect(() => {
    let live = true;
    getAllClients().then(clients => {
      if (!live) return;
      // Every dashboard that has been built, each matched to its client where
      // one exists. Built from the dashboards rather than from the client list,
      // which is what leaves room for a report whose client has no account yet.
      const withDash: WithDashboard[] = allDashboardEntries().map(({ dashboard }) => ({
        dashboard,
        client: clients.find(c => dashboardForClient(c)?.key === dashboard.key) ?? null,
      }));
      // By the business on the card, then as the Clients page would.
      const sortKey = (r: WithDashboard) =>
        clientSortName({ company_name: businessOf(r), last_name: r.client?.last_name, full_name: r.client?.full_name ?? '' });
      withDash.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
      setRows(withDash);
    });
    return () => { live = false; };
  }, []);

  if (rows == null) {
    return (
      <View style={s.center}>
        <ActivityIndicator color={Colors.primary} size="large" />
      </View>
    );
  }

  const open = rows.find(r => r.dashboard.key === openId);
  if (open) {
    // Staff and admin see the whole report, internal tabs included. Back always
    // returns to the list, because that is where it was opened from.
    return (
      <ClientDashboardScreen
        dashboard={open.dashboard}
        staffView
        onBack={() => setOpenId(null)}
        backLabel="Back to Financial Reports"
      />
    );
  }

  return (
    <View style={s.root}>
      <LinearGradient
        colors={['#3A3131', '#4A3E3E', '#3A3131']}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={s.header}
      >
        <Text style={s.title}>Financial Reports</Text>
        <Text style={s.sub}>
          Restated statements, the live forecast model and the monthly commentary,
          built from each client's own workbook. Pick a client to open theirs.
        </Text>
      </LinearGradient>

      <ScrollView contentContainerStyle={[s.body, isPhone && { padding: 14 }]}>
        {rows.length === 0 ? (
          <View style={s.empty}>
            <Ionicons name="stats-chart-outline" size={40} color={Colors.textMuted} />
            <Text style={s.emptyTitle}>No dashboards built yet</Text>
            <Text style={s.emptyText}>
              A dashboard is built from a client's own workbook. Once one is ready,
              name the client in lib/clientDashboards.ts and they appear here.
            </Text>
          </View>
        ) : (
          <>
            <Text style={s.sectionLabel}>{rows.length} client{rows.length === 1 ? '' : 's'} · A–Z</Text>
            {grid(rows, cols).map((line, i) => (
              <View key={i} style={s.gridRow}>
                {line.map(r => <ReportCard key={r.dashboard.key} row={r} onOpen={() => setOpenId(r.dashboard.key)} />)}
                {/* Empty places, so a short last row lines up with the rest. */}
                {Array.from({ length: cols - line.length }, (_, k) => <View key={`gap${k}`} style={s.cardGap} />)}
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

/** Rows of cards, `cols` across. */
function grid<T>(items: T[], cols: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += cols) out.push(items.slice(i, i + cols));
  return out;
}

/** A client's card: their mark, the business and the person, and their CFO level. */
function ReportCard({ row, onOpen }: { row: WithDashboard; onOpen: () => void }) {
  const { client, dashboard } = row;
  const business = businessOf(row);
  return (
    <TouchableOpacity style={s.card} activeOpacity={0.85} onPress={onOpen}>
      {/*
        The same motif behind every card: what the list is for. Held to the
        right and fading out to the left, so it dissolves into the card with no
        line where it stops. Behind everything, and takes no touches.
      */}
      <View style={s.motif} pointerEvents="none">
        <Image
          source={require('../../../assets/report-row-motif.png')}
          style={s.motifImg}
          resizeMode="contain"
        />
        <LinearGradient
          colors={[Colors.white, 'rgba(255,255,255,0.6)', 'rgba(255,255,255,0)']}
          locations={[0, 0.4, 1]}
          start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }}
          style={s.motifFade}
        />
      </View>
      {dashboard.logo ? (
        // The client's own mark, on a light tile: these are lifted off a
        // white sheet and several are dark ink on transparency.
        <View style={[s.avatar, s.avatarLogo]}>
          <Image source={dashboard.logo} style={s.avatarImg} resizeMode="contain" />
        </View>
      ) : (
        // 2G3B Eats has no mark in their workbook, so they keep initials
        // rather than an empty circle where everyone else has a logo.
        <LinearGradient
          colors={[Colors.primary, Colors.accent]}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={s.avatar}
        >
          <Text style={s.avatarText}>{mkInitials(business)}</Text>
        </LinearGradient>
      )}
      <View style={s.cardBody}>
        <Text style={s.cardName} numberOfLines={1}>{business}</Text>
        {client
          ? <Text style={s.cardPerson} numberOfLines={1}>{client.full_name}</Text>
          // Not their email as well: it ran off the end of a card this narrow.
          : <Text style={s.noAccount} numberOfLines={1}>No portal account yet</Text>}
        <View style={s.tags}>
          {!!dashboard.cfoLevel && (
            <View style={[s.level, { backgroundColor: LEVEL_COLORS[dashboard.cfoLevel].bg }]}>
              <Text style={[s.levelText, { color: LEVEL_COLORS[dashboard.cfoLevel].text }]}>
                {dashboard.cfoLevel.toUpperCase()} CFO
              </Text>
            </View>
          )}
        </View>
      </View>
      <View style={s.pill} accessibilityLabel={dashboard.label}>
        <Ionicons name="stats-chart-outline" size={14} color={Colors.primaryDeep} />
      </View>
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bgDeep },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.bgDeep },
  header: { paddingHorizontal: 24, paddingTop: 26, paddingBottom: 22 },
  title: { color: Colors.white, fontSize: 23, fontWeight: '800' },
  sub: { color: 'rgba(255,255,255,0.5)', fontSize: 12.5, lineHeight: 19, marginTop: 6, maxWidth: 640 },
  body: { padding: 20, gap: 12, maxWidth: 1100, width: '100%', alignSelf: 'center' },
  sectionLabel: { color: Colors.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase' },
  // The Clients page's card, laid out three across as Tax Docs Received lays them.
  gridRow: { flexDirection: 'row', gap: 12 },
  // The padding a card has, so an empty place takes the same share of the row.
  cardGap: { flex: 1, paddingHorizontal: 12 },
  card: {
    flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: Colors.white, borderRadius: 14, minHeight: 92, padding: 12,
    // The motif runs to the edge, so it is clipped to the rounded corners.
    overflow: 'hidden',
    shadowColor: '#000', shadowOffset: { width: 0, height: 7 }, shadowOpacity: 0.26, shadowRadius: 18, elevation: 9,
  },
  // Held to the right at the motif's own proportions, so its width follows the
  // card's height and the chart is never cropped.
  motif: {
    position: 'absolute', top: 0, bottom: 0, right: 0,
    aspectRatio: 620 / 250, opacity: 0.5,
  },
  motifImg: { width: '100%', height: '100%' },
  // Laid over its leading edge, so it dissolves into the card instead of
  // starting on a line.
  motifFade: { position: 'absolute', top: 0, bottom: 0, left: 0, width: '62%' },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  avatarText: { color: Colors.primaryDeep, fontWeight: '800', fontSize: 14 },
  avatarLogo: {
    backgroundColor: Colors.white, padding: 5,
    borderWidth: 1, borderColor: Colors.border,
  },
  avatarImg: { width: '100%', height: '100%' },
  cardBody: { flex: 1, minWidth: 0, gap: 2 },
  cardName: { fontSize: 12.5, fontWeight: '700', lineHeight: 16, color: Colors.textPrimary },
  cardPerson: { fontSize: 11, fontWeight: '600', lineHeight: 14, color: Colors.textSecondary },
  noAccount: { fontSize: 10.5, fontStyle: 'italic', color: Colors.textMuted },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  level: { borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 },
  levelText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.4 },
  pill: {
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.primary, borderRadius: 9, width: 32, height: 32,
  },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 60, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: Colors.textPrimary },
  emptyText: { fontSize: 12.5, color: Colors.textMuted, textAlign: 'center', lineHeight: 19, maxWidth: 420 },
});
