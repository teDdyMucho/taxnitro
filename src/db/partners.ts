import { supabase } from '../lib/supabase';
import type { ClientService } from '../context/AuthContext';

// Partner Access: FTG's outside teams (database/partner_teams.sql). Team One
// was the first; LaFrenz Nickle CPA, a CPA firm that only works on TAX, the
// second, and staff can add more by name. Each team sees only the clients
// assigned to it, and only its own updates and its own chat with FTG.
//
// A partner login has the role 'team_one' whatever its team; which team is on
// its profile (AuthUser.partnerTeam).

export interface PartnerTeam {
  key: string;
  name: string;
  /** What the team may be given. Team One: everything; LaFrenz Nickle CPA: TAX. */
  services: ClientService[];
}

/** Team One: what every login, assignment, update and chat from before teams belongs to. */
export const TEAM_ONE = 'team_one';

/** Until the list is read, or if it cannot be (partner_teams.sql not run): Team One alone, as before. */
export const FALLBACK_TEAMS: PartnerTeam[] = [
  { key: TEAM_ONE, name: 'Team One', services: ['TAX', 'YER', 'BK', 'CFO'] },
];

const SERVICE_ORDER: ClientService[] = ['TAX', 'YER', 'BK', 'CFO'];
const inOrder = (services: readonly string[] | null | undefined): ClientService[] =>
  SERVICE_ORDER.filter(s => (services ?? []).includes(s));

/** Every team for staff, a partner login's own for it; oldest first, so Team One leads. */
export async function listPartnerTeams(): Promise<PartnerTeam[]> {
  const { data, error } = await supabase
    .from('partner_teams')
    .select('key, name, services')
    .order('created_at', { ascending: true });
  if (error) { console.warn('listPartnerTeams:', error.message); return FALLBACK_TEAMS; }
  if (!data?.length) return FALLBACK_TEAMS;
  return data.map(t => ({ key: t.key as string, name: t.name as string, services: inOrder(t.services as string[]) }));
}

/** A new team's key, from its name: "LaFrenz Nickle CPA" → "lafrenz_nickle_cpa". */
export const teamKeyFrom = (name: string) =>
  name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

/** Add a team. Null when it could not be, most often because a team by that name exists. */
export async function createPartnerTeam(
  name: string,
  services: ClientService[],
  createdBy: string | null,
): Promise<PartnerTeam | null> {
  const key = teamKeyFrom(name);
  if (!key || !services.length) return null;
  const { data, error } = await supabase
    .from('partner_teams')
    .insert({ key, name: name.trim(), services: inOrder(services), created_by: createdBy })
    .select('key, name, services')
    .single();
  if (error) { console.error('createPartnerTeam:', error.message); return null; }
  return { key: data.key, name: data.name, services: inOrder(data.services) };
}

/** A team's name from its key; Team One for a missing key, as before teams. */
export function teamName(teams: readonly PartnerTeam[], key: string | null | undefined): string {
  const k = key || TEAM_ONE;
  return teams.find(t => t.key === k)?.name ?? (k === TEAM_ONE ? 'Team One' : k);
}
