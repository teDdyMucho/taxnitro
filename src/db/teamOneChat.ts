import { supabase } from '../lib/supabase';
import { emailFtgTeamOneMessage, emailTeamOneAbout } from '../lib/activityEmail';
import { TEAM_ONE } from './partners';

// The chat between a partner team and FTG on a client's profile
// (database/team_one_chat.sql). Daja, through Camaree: "a chat inside of each
// client profile that will allow them to communicate with FTG. This chat will
// only be visible to Team 1 and FTG. clients will not be able to see this on
// their end."
//
// One thread per team and client (database/partner_teams.sql): where two teams
// share a client, each talks to FTG in its own thread and never sees the
// other's. Where no team is given it is Team One, as before teams.
//
// The database decides who sees which thread: FTG all of them, a team its own
// assigned clients', the client none. Nothing here widens that.

export interface ChatMessage {
  id: string;
  client_email: string;
  sender_id: string;
  sender_name: string | null;
  sender_role: 'team_one' | 'staff' | 'admin';
  message: string;
  /** Read by the other side. */
  is_read: boolean;
  created_at: string;
  /** The team whose thread it is. Absent before partner_teams.sql: Team One. */
  team?: string;
}

/** A partner team as the chat needs it: its key for the thread, its name for FTG's email. */
export interface ChatTeam { key: string; name: string | null }
const TEAM_ONE_CHAT: ChatTeam = { key: TEAM_ONE, name: 'Team One' };

const key = (email: string) => email.trim().toLowerCase();

/** Whose messages someone in this role reads, and is told about. */
export const otherSide = (role: string | null | undefined): ChatMessage['sender_role'][] =>
  role === 'team_one' ? ['staff', 'admin'] : ['team_one'];

/** A client's thread with one team, oldest first. */
export async function listChat(clientEmail: string, team: string = TEAM_ONE): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from('team_one_chat')
    .select('*')
    .eq('client_email', key(clientEmail))
    .eq('team', team)
    .order('created_at', { ascending: true });
  if (error) { console.warn('listChat:', error.message); return []; }
  return (data ?? []) as ChatMessage[];
}

/** Send it, and tell the other side by email: a team's words go to FTG's inbox. */
export async function sendChat(
  clientEmail: string,
  message: string,
  me: { id: string; name?: string | null; role: string },
  clientName?: string | null,
  team: ChatTeam = TEAM_ONE_CHAT,
): Promise<ChatMessage | null> {
  const text = message.trim();
  if (!text) return null;
  const { data, error } = await supabase
    .from('team_one_chat')
    .insert({
      client_email: key(clientEmail),
      sender_id: me.id,
      sender_name: me.name ?? null,
      sender_role: me.role,
      message: text,
      team: team.key,
    })
    .select('*')
    .single();
  if (error) { console.error('sendChat:', error.message); return null; }
  if (me.role === 'team_one') emailFtgTeamOneMessage(clientEmail, clientName, text, team);
  else emailTeamOneAbout(clientEmail, 'messages', team);
  return data as ChatMessage;
}

/** The other side's messages in this team's thread, as read. */
export async function markChatRead(clientEmail: string, team: string = TEAM_ONE): Promise<void> {
  const { error } = await supabase.rpc('read_team_one_chat', { p_email: key(clientEmail), p_team: team });
  if (error) console.warn('markChatRead:', error.message);
}

export interface UnreadThread { client_email: string; team: string; count: number; last: ChatMessage }

/** Threads with unread messages from the other side, newest first; one team's when named. */
export async function unreadChats(role: string | null | undefined, team?: string): Promise<UnreadThread[]> {
  let q = supabase
    .from('team_one_chat')
    .select('*')
    .eq('is_read', false)
    .in('sender_role', otherSide(role))
    .order('created_at', { ascending: false })
    .limit(500);
  if (team) q = q.eq('team', team);
  const { data, error } = await q;
  if (error) return [];
  const m = new Map<string, UnreadThread>();
  for (const row of (data ?? []) as ChatMessage[]) {
    const t = row.team || TEAM_ONE;
    const k = `${t}|${row.client_email}`;
    const thread = m.get(k);
    if (thread) thread.count += 1;
    else m.set(k, { client_email: row.client_email, team: t, count: 1, last: row });
  }
  return [...m.values()];
}

/** How many unread messages wait for someone in this role; one team's when named. */
export async function countUnreadChat(role: string | null | undefined, team?: string): Promise<number> {
  let q = supabase
    .from('team_one_chat')
    .select('id', { count: 'exact', head: true })
    .eq('is_read', false)
    .in('sender_role', otherSide(role));
  if (team) q = q.eq('team', team);
  const { count, error } = await q;
  if (error) return 0;
  return count ?? 0;
}
