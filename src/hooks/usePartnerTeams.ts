import { useEffect, useState } from 'react';
import { FALLBACK_TEAMS, listPartnerTeams, type PartnerTeam } from '../db/partners';

// The partner teams, read once and shared: every screen that names a team
// would otherwise read the same short list again.
let cache: PartnerTeam[] | null = null;
let reading: Promise<PartnerTeam[]> | null = null;

function read(): Promise<PartnerTeam[]> {
  if (!reading) {
    reading = listPartnerTeams().then(t => { cache = t; return t; }).finally(() => { reading = null; });
  }
  return reading;
}

/** The teams: Team One alone until they are read. */
export function usePartnerTeams(): PartnerTeam[] {
  const [teams, setTeams] = useState<PartnerTeam[]>(cache ?? FALLBACK_TEAMS);
  useEffect(() => {
    let live = true;
    read().then(t => { if (live) setTeams(t); });
    return () => { live = false; };
  }, []);
  return teams;
}

/** After adding a team, so the next screen reads the list again. */
export function forgetPartnerTeams(): void {
  cache = null;
}
