import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SignedInAs, authUserFromRow } from '../context/AuthContext';
import type { Profile } from '../db/profiles';
import { clientViewShown } from '../lib/clientView';

// "View as client", opened from a client's profile on the staff side. Staff had
// asked for clients' logins to see the portal from their side; this was the
// answer instead (1 Dec 2026). It is the real client portal, the same screens
// the client gets, drawn for one client while the staff member stays signed in
// as themselves. Everything in it is read-only: lib/clientView.ts explains why
// and refuses anything that would change something.

interface ClientViewValue {
  /** Who is being viewed, "First Last". */
  name: string;
  /** Back to the client's profile on the staff side. */
  exit: () => void;
  /** A short line under the bar saying why something tried here did nothing. */
  notify: (message: string) => void;
}

const ClientViewContext = createContext<ClientViewValue | null>(null);

/**
 * Set inside a client view. Screens use it to explain what would change
 * something instead of opening it; the guard refuses it regardless.
 */
export function useClientView() {
  return useContext(ClientViewContext);
}

const GOLD = '#E8B923';
const INK = '#1C1713';
const DARK = '#3A3131';

export function ClientView({ client, onExit, children }: {
  client: Profile; onExit: () => void; children: React.ReactNode;
}) {
  const { width } = useWindowDimensions();
  const isPhone = width < 640;
  const asClient = useMemo(
    () => ({ ...authUserFromRow(client, client.id, client.email), role: 'client' as const }),
    [client],
  );
  const name = asClient.name.trim() || 'This client';
  const first = name.split(' ')[0];

  // Read-only from the click that opened it until just after it has gone.
  useEffect(() => clientViewShown(), []);

  const [notice, setNotice] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const notify = useCallback((message: string) => {
    setNotice(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(null), 4000);
  }, []);

  const value = useMemo(() => ({ name, exit: onExit, notify }), [name, onExit, notify]);

  return (
    <ClientViewContext.Provider value={value}>
      <View style={s.root}>
        <View style={s.bar}>
          <View style={s.what}>
            <Ionicons name="eye-outline" size={16} color={GOLD} />
            <Text style={s.label}>CLIENT VIEW</Text>
            <Text style={s.desc} numberOfLines={1}>
              {isPhone ? `${first} · read-only` : `${name}'s portal, as they see it. Read-only.`}
            </Text>
          </View>
          <TouchableOpacity
            style={s.exit}
            onPress={onExit}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Exit client view"
          >
            <Ionicons name="close" size={15} color={DARK} />
            <Text style={s.exitText}>{isPhone ? 'Exit' : 'Exit client view'}</Text>
          </TouchableOpacity>
        </View>
        <View style={s.portal}>
          <SignedInAs client={asClient} onLeave={onExit}>{children}</SignedInAs>
          {notice && (
            <View style={s.noticeWrap} pointerEvents="none">
              <View style={s.notice}>
                <Ionicons name="lock-closed-outline" size={14} color={GOLD} />
                <Text style={s.noticeText}>{notice}</Text>
              </View>
            </View>
          )}
        </View>
      </View>
    </ClientViewContext.Provider>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  bar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12,
    backgroundColor: INK, paddingHorizontal: 16, paddingVertical: 9,
    borderBottomWidth: 2, borderBottomColor: GOLD,
  },
  what: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, minWidth: 0 },
  label: { color: GOLD, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  desc: { color: '#F5F0E8', fontSize: 13, flexShrink: 1 },
  exit: {
    flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: GOLD,
    borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7,
  },
  exitText: { color: DARK, fontSize: 13, fontWeight: '800' },
  portal: { flex: 1 },
  noticeWrap: { position: 'absolute', top: 14, left: 16, right: 16, alignItems: 'center', zIndex: 1000 },
  notice: {
    flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: 520,
    backgroundColor: INK, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10,
    borderWidth: 1, borderColor: 'rgba(232,185,35,0.5)',
    shadowColor: '#000000', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.18, shadowRadius: 16, elevation: 8,
  },
  noticeText: { color: '#F5F0E8', fontSize: 13, fontWeight: '600', flexShrink: 1 },
});
