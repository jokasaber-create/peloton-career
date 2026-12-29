import { ProRider, RiderRatings, RiderRole, Team, TeamTier } from '../types/game';

export const TEAMS_2026: Team[] = [
  // TIER 1 — UCI CONTINENTAL (9 teams)
  {
    id: 'coloquick',
    name: 'Team ColoQuick',
    shortName: 'ColoQuick',
    code: 'TCQ',
    country: 'DEN',
    tier: 'continental',
    bikeBrand: 'Bianchi',
    kit: { primary: '#16a34a', secondary: '#0f172a', accent: '#facc15', shorts: '#0f172a', helmet: '#16a34a', bike: '#2dd4bf', design: 'panel' },
    minReputation: 0,
    baseSalary: 320,
    prestige: 34,
  },
  {
    id: 'bhs-bornholm',
    name: 'BHS - PL Beton Bornholm',
    shortName: 'BHS Bornholm',
    code: 'BPC',
    country: 'DEN',
    tier: 'continental',
    bikeBrand: 'Trek',
    kit: { primary: '#2563eb', secondary: '#f8fafc', accent: '#ef4444', shorts: '#0f172a', helmet: '#f8fafc', bike: '#1d4ed8', design: 'hoops' },
    minReputation: 0,
    baseSalary: 300,
    prestige: 32,
  },
  {
    id: 'airtox-carl-ras',
    name: 'Airtox - Carl Ras',
    shortName: 'Airtox-Carl Ras',
    code: 'ACR',
    country: 'DEN',
    tier: 'continental',
    bikeBrand: 'Orbea',
    kit: { primary: '#dc2626', secondary: '#111827', accent: '#ffffff', shorts: '#111827', helmet: '#dc2626', bike: '#991b1b', design: 'sash' },
    minReputation: 0,
    baseSalary: 310,
    prestige: 33,
  },
  {
    id: 'give-steel',
    name: 'Team Give Steel',
    shortName: 'Give Steel',
    code: 'GST',
    country: 'DEN',
    tier: 'continental',
    bikeBrand: 'Cervélo',
    kit: { primary: '#0f172a', secondary: '#38bdf8', accent: '#f8fafc', shorts: '#0f172a', helmet: '#38bdf8', bike: '#0284c7', design: 'fade' },
    minReputation: 0,
    baseSalary: 290,
    prestige: 30,
  },
  {
    id: 'visma-dev',
    name: 'Team Visma | Lease a Bike Dev',
    shortName: 'Visma Dev',
    code: 'VLD',
    country: 'NED',
    tier: 'continental',
    bikeBrand: 'Cervélo',
    kit: { primary: '#facc15', secondary: '#111827', accent: '#f8fafc', shorts: '#111827', helmet: '#facc15', bike: '#eab308', design: 'sides' },
    minReputation: 40,
    baseSalary: 380,
    prestige: 42,
  },
  {
    id: 'lotto-dev',
    name: 'Lotto Development Team',
    shortName: 'Lotto Dev',
    code: 'LDD',
    country: 'BEL',
    tier: 'continental',
    bikeBrand: 'Orbea',
    kit: { primary: '#b91c1c', secondary: '#f8fafc', accent: '#0f172a', shorts: '#111827', helmet: '#b91c1c', bike: '#dc2626', design: 'chevron' },
    minReputation: 25,
    baseSalary: 360,
    prestige: 40,
  },
  {
    id: 'coop-repsol',
    name: 'Team Coop - Repsol',
    shortName: 'Coop-Repsol',
    code: 'TCR',
    country: 'NOR',
    tier: 'continental',
    bikeBrand: 'Wilier',
    kit: { primary: '#ea580c', secondary: '#1e3a8a', accent: '#f8fafc', shorts: '#1e3a8a', helmet: '#ea580c', bike: '#c2410c', design: 'shards' },
    minReputation: 0,
    baseSalary: 340,
    prestige: 38,
  },
  {
    id: 'rembe-radnet',
    name: 'REMBE | rad-net',
    shortName: 'REMBE rad-net',
    code: 'RNW',
    country: 'GER',
    tier: 'continental',
    bikeBrand: 'Orbea',
    kit: { primary: '#0f172a', secondary: '#14b8a6', accent: '#facc15', shorts: '#0f172a', helmet: '#14b8a6', bike: '#0d9488', design: 'quarters' },
    minReputation: 0,
    baseSalary: 335,
    prestige: 37,
  },
  {
    id: 'groupama-conti',
    name: 'Groupama - FDJ Conti',
    shortName: 'GFDJ Conti',
    code: 'CGF',
    country: 'FRA',
    tier: 'continental',
    bikeBrand: 'Wilier',
    kit: { primary: '#1d4ed8', secondary: '#ffffff', accent: '#ef4444', shorts: '#1e3a8a', helmet: '#ffffff', bike: '#2563eb', design: 'panel' },
    minReputation: 20,
    baseSalary: 370,
    prestige: 43,
  },

  // TIER 2 — UCI PROTEAMS (6 teams)
  {
    id: 'tudor',
    name: 'Tudor Pro Cycling Team',
    shortName: 'Tudor Pro',
    code: 'TUD',
    country: 'SUI',
    tier: 'proteam',
    bikeBrand: 'BMC',
    kit: { primary: '#111827', secondary: '#dc2626', accent: '#ffffff', shorts: '#111827', helmet: '#111827', bike: '#dc2626', design: 'hoops' },
    minReputation: 170,
    baseSalary: 880,
    prestige: 66,
  },
  {
    id: 'q365',
    name: 'Pinarello - Q36.5 Pro Cycling',
    shortName: 'Pinarello-Q36.5',
    code: 'Q36',
    country: 'SUI',
    tier: 'proteam',
    bikeBrand: 'Pinarello',
    kit: { primary: '#0f172a', secondary: '#f59e0b', accent: '#ffffff', shorts: '#0f172a', helmet: '#f59e0b', bike: '#f59e0b', design: 'sash' },
    minReputation: 165,
    baseSalary: 860,
    prestige: 65,
  },
  {
    id: 'unibet-rose',
    name: 'Unibet Rose Rockets',
    shortName: 'Unibet Rockets',
    code: 'URR',
    country: 'FRA',
    tier: 'proteam',
    bikeBrand: 'Rose',
    kit: { primary: '#06b6d4', secondary: '#ec4899', accent: '#ffffff', shorts: '#0f172a', helmet: '#06b6d4', bike: '#0891b2', design: 'fade' },
    minReputation: 140,
    baseSalary: 740,
    prestige: 58,
  },
  {
    id: 'totalenergies',
    name: 'Team TotalEnergies',
    shortName: 'TotalEnergies',
    code: 'TEN',
    country: 'FRA',
    tier: 'proteam',
    bikeBrand: 'ENVE',
    kit: { primary: '#f8fafc', secondary: '#ef4444', accent: '#2563eb', shorts: '#1e3a8a', helmet: '#f8fafc', bike: '#2563eb', design: 'sides' },
    minReputation: 135,
    baseSalary: 710,
    prestige: 56,
  },
  {
    id: 'flanders-baloise',
    name: 'Team Flanders - Baloise',
    shortName: 'Flanders-Baloise',
    code: 'TFB',
    country: 'BEL',
    tier: 'proteam',
    bikeBrand: 'Eddy Merckx',
    kit: { primary: '#1e3a8a', secondary: '#f8fafc', accent: '#fbbf24', shorts: '#1e3a8a', helmet: '#f8fafc', bike: '#1d4ed8', design: 'chevron' },
    minReputation: 120,
    baseSalary: 680,
    prestige: 52,
  },
  {
    id: 'cofidis',
    name: 'Cofidis',
    shortName: 'Cofidis',
    code: 'COF',
    country: 'FRA',
    tier: 'proteam',
    bikeBrand: 'Look',
    kit: { primary: '#e11d48', secondary: '#f8fafc', accent: '#facc15', shorts: '#111827', helmet: '#e11d48', bike: '#be123c', design: 'shards' },
    minReputation: 150,
    baseSalary: 780,
    prestige: 60,
  },

  // TIER 3 — UCI WORLDTOUR (8 teams)
  {
    id: 'uae',
    name: 'UAE Team Emirates XRG',
    shortName: 'UAE Emirates',
    code: 'UAD',
    country: 'UAE',
    tier: 'worldtour',
    bikeBrand: 'Colnago',
    kit: { primary: '#f8fafc', secondary: '#0f172a', accent: '#ef4444', shorts: '#0f172a', helmet: '#f8fafc', bike: '#111827', design: 'quarters' },
    minReputation: 460,
    baseSalary: 1510,
    prestige: 98,
  },
  {
    id: 'visma',
    name: 'Team Visma | Lease a Bike',
    shortName: 'Visma-LAB',
    code: 'TVL',
    country: 'NED',
    tier: 'worldtour',
    bikeBrand: 'Cervélo',
    kit: { primary: '#facc15', secondary: '#0f172a', accent: '#ffffff', shorts: '#0f172a', helmet: '#facc15', bike: '#facc15', design: 'panel' },
    minReputation: 440,
    baseSalary: 1480,
    prestige: 96,
  },
  {
    id: 'redbull-bora',
    name: 'Red Bull - BORA - hansgrohe',
    shortName: 'Red Bull-BORA',
    code: 'RBH',
    country: 'GER',
    tier: 'worldtour',
    bikeBrand: 'Specialized',
    kit: { primary: '#0f172a', secondary: '#1d4ed8', accent: '#ef4444', shorts: '#0f172a', helmet: '#e2e8f0', bike: '#dc2626', design: 'hoops' },
    minReputation: 430,
    baseSalary: 1440,
    prestige: 95,
  },
  {
    id: 'lidl-trek',
    name: 'Lidl - Trek',
    shortName: 'Lidl-Trek',
    code: 'LTK',
    country: 'USA',
    tier: 'worldtour',
    bikeBrand: 'Trek',
    kit: { primary: '#1d4ed8', secondary: '#facc15', accent: '#ef4444', shorts: '#1e3a8a', helmet: '#facc15', bike: '#ef4444', design: 'sash' },
    minReputation: 400,
    baseSalary: 1330,
    prestige: 91,
  },
  {
    id: 'alpecin',
    name: 'Alpecin - Premier Tech',
    shortName: 'Alpecin-PT',
    code: 'APT',
    country: 'BEL',
    tier: 'worldtour',
    bikeBrand: 'Canyon',
    kit: { primary: '#1e3a8a', secondary: '#e2e8f0', accent: '#dc2626', shorts: '#0f172a', helmet: '#1e3a8a', bike: '#2563eb', design: 'fade' },
    minReputation: 380,
    baseSalary: 1260,
    prestige: 88,
  },
  {
    id: 'unox',
    name: 'Uno-X Mobility',
    shortName: 'Uno-X',
    code: 'UXM',
    country: 'NOR',
    tier: 'worldtour',
    bikeBrand: 'Ridley',
    kit: { primary: '#f59e0b', secondary: '#dc2626', accent: '#111827', shorts: '#111827', helmet: '#f59e0b', bike: '#ef4444', design: 'sides' },
    minReputation: 340,
    baseSalary: 1120,
    prestige: 80,
  },
  {
    id: 'ineos',
    name: 'INEOS Grenadiers',
    shortName: 'INEOS',
    code: 'IGD',
    country: 'GBR',
    tier: 'worldtour',
    bikeBrand: 'Pinarello',
    kit: { primary: '#ea580c', secondary: '#0f172a', accent: '#f8fafc', shorts: '#0f172a', helmet: '#ea580c', bike: '#f97316', design: 'chevron' },
    minReputation: 360,
    baseSalary: 1210,
    prestige: 85,
  },
  {
    id: 'soudal',
    name: 'Soudal Quick-Step',
    shortName: 'Soudal QS',
    code: 'SOQ',
    country: 'BEL',
    tier: 'worldtour',
    bikeBrand: 'Specialized',
    kit: { primary: '#2563eb', secondary: '#f8fafc', accent: '#38bdf8', shorts: '#1e3a8a', helmet: '#2563eb', bike: '#3b82f6', design: 'shards' },
    minReputation: 370,
    baseSalary: 1220,
    prestige: 84,
  },
];

function mk(
  id: string,
  name: string,
  teamId: string,
  nationality: string,
  age: number,
  weightKg: number,
  role: RiderRole,
  r: [number, number, number, number, number, number, number, number, number],
  isStar = false
): ProRider {
  const ratings: RiderRatings = {
    flat: r[0],
    mountain: r[1],
    hills: r[2],
    sprint: r[3],
    accel: r[4],
    tt: r[5],
    cobbles: r[6],
    stamina: r[7],
    recovery: r[8],
  };
  return { id, name, teamId, nationality, age, weightKg, role, ratings, isStar };
}

// Tuple order: [flat, mountain, hills, sprint, accel, tt, cobbles, stamina, recovery]
export const RIDERS_2026: ProRider[] = [
  // ================= TIER 1 — CONTINENTAL =================
  // Team ColoQuick
  mk('tcq-1', 'Andreas Stokbro', 'coloquick', 'DEN', 28, 74, 'puncheur', [72, 62, 71, 71, 72, 66, 70, 70, 68], true),
  mk('tcq-2', 'Joshua Gudnitz', 'coloquick', 'DEN', 24, 72, 'sprinter', [70, 58, 66, 72, 73, 62, 67, 66, 65]),
  mk('tcq-3', 'Tobias Aagaard Hansen', 'coloquick', 'DEN', 23, 75, 'sprinter', [70, 56, 64, 73, 72, 64, 65, 65, 64]),
  mk('tcq-4', 'Conrad Haugsted', 'coloquick', 'DEN', 20, 69, 'puncheur', [67, 65, 69, 64, 67, 63, 64, 66, 65]),
  mk('tcq-5', 'Morten Aalling Nørtoft', 'coloquick', 'DEN', 23, 71, 'domestique', [68, 63, 67, 63, 65, 64, 64, 66, 64]),
  mk('tcq-6', 'Sebastian Nielsen', 'coloquick', 'DEN', 25, 73, 'domestique', [69, 60, 65, 66, 66, 63, 66, 67, 64]),

  // BHS - PL Beton Bornholm
  mk('bpc-1', 'Martin Toft Madsen', 'bhs-bornholm', 'DEN', 41, 76, 'tt_specialist', [73, 58, 64, 60, 61, 75, 63, 72, 66], true),
  mk('bpc-2', 'Marcus Sander Hansen', 'bhs-bornholm', 'DEN', 24, 72, 'puncheur', [69, 63, 69, 67, 69, 64, 66, 67, 65]),
  mk('bpc-3', 'Emil Schandorff Iwersen', 'bhs-bornholm', 'DEN', 23, 74, 'sprinter', [69, 57, 65, 71, 71, 61, 65, 65, 64]),
  mk('bpc-4', 'Andreas Aidel Brixen', 'bhs-bornholm', 'DEN', 22, 68, 'climber', [66, 67, 68, 61, 64, 62, 61, 66, 65]),
  mk('bpc-5', 'Boas Lysgaard', 'bhs-bornholm', 'DEN', 21, 71, 'tt_specialist', [68, 62, 66, 62, 63, 71, 63, 66, 64]),
  mk('bpc-6', 'Tobias Hansen', 'bhs-bornholm', 'DEN', 22, 74, 'domestique', [68, 59, 64, 65, 65, 62, 65, 66, 63]),

  // Airtox - Carl Ras
  mk('acr-1', 'Lucas Toftemark', 'airtox-carl-ras', 'DEN', 21, 71, 'tt_specialist', [70, 63, 67, 64, 66, 71, 65, 68, 66], true),
  mk('acr-2', 'Daniel Stampe', 'airtox-carl-ras', 'DEN', 29, 73, 'puncheur', [70, 62, 71, 68, 70, 64, 69, 68, 65]),
  mk('acr-3', 'Mads Andersen', 'airtox-carl-ras', 'DEN', 25, 75, 'sprinter', [70, 57, 64, 71, 72, 62, 66, 65, 64]),
  mk('acr-4', 'Gustav Frederik Dahl', 'airtox-carl-ras', 'DEN', 23, 69, 'climber', [66, 68, 69, 62, 65, 61, 61, 66, 65]),
  mk('acr-5', 'Kasper Andersen', 'airtox-carl-ras', 'DEN', 24, 73, 'domestique', [68, 60, 65, 66, 66, 63, 67, 66, 64]),
  mk('acr-6', 'Stian Rosenlund', 'airtox-carl-ras', 'DEN', 23, 70, 'domestique', [67, 63, 66, 63, 65, 64, 63, 65, 64]),

  // Team Give Steel
  mk('gst-1', 'Simon Bak', 'give-steel', 'DEN', 25, 71, 'puncheur', [69, 64, 70, 66, 68, 65, 65, 68, 66], true),
  mk('gst-2', 'Lucca Bennetzen', 'give-steel', 'DEN', 22, 68, 'climber', [65, 67, 67, 61, 64, 61, 60, 65, 64]),
  mk('gst-3', 'Marius Hobolth', 'give-steel', 'DEN', 21, 73, 'sprinter', [68, 57, 64, 70, 70, 61, 64, 64, 63]),
  mk('gst-4', 'Kasper Jul Øhlenschlæger', 'give-steel', 'DEN', 22, 72, 'domestique', [68, 61, 65, 64, 65, 63, 64, 65, 64]),
  mk('gst-5', 'Aksel Skot-Hansen', 'give-steel', 'DEN', 21, 70, 'puncheur', [67, 63, 67, 63, 65, 62, 63, 65, 64]),
  mk('gst-6', 'Oliver Søndergaard', 'give-steel', 'DEN', 22, 72, 'domestique', [67, 60, 64, 65, 65, 62, 63, 65, 63]),

  // Visma | Lease a Bike Development
  mk('vld-1', 'Menno Huising', 'visma-dev', 'NED', 22, 69, 'puncheur', [71, 68, 72, 66, 69, 67, 67, 70, 68], true),
  mk('vld-2', 'Pietro Mattio', 'visma-dev', 'ITA', 21, 66, 'climber', [68, 71, 70, 62, 66, 65, 62, 69, 68]),
  mk('vld-3', 'Ashlin Barry', 'visma-dev', 'USA', 19, 71, 'tt_specialist', [70, 64, 68, 67, 68, 71, 65, 68, 67]),
  mk('vld-4', 'Jonas Kind Høydahl', 'visma-dev', 'NOR', 21, 73, 'sprinter', [70, 60, 66, 72, 72, 63, 66, 67, 65]),
  mk('vld-5', 'Tom Schellekens', 'visma-dev', 'NED', 22, 68, 'climber', [67, 69, 69, 62, 65, 64, 62, 68, 66]),
  mk('vld-6', 'Jesse Kramer', 'visma-dev', 'NED', 22, 74, 'domestique', [70, 61, 67, 68, 68, 64, 68, 68, 65]),

  // Lotto Development Team
  mk('ldd-1', 'Matys Grisel', 'lotto-dev', 'FRA', 21, 72, 'puncheur', [70, 63, 71, 70, 71, 64, 69, 68, 66], true),
  mk('ldd-2', 'Mathieu Kockelmann', 'lotto-dev', 'LUX', 22, 71, 'tt_specialist', [71, 62, 67, 68, 69, 70, 66, 67, 65]),
  mk('ldd-3', 'Felix Ørn-Kristoff', 'lotto-dev', 'NOR', 20, 74, 'sprinter', [70, 59, 66, 72, 72, 64, 69, 67, 65]),
  mk('ldd-4', 'Kamiel Eeman', 'lotto-dev', 'BEL', 21, 67, 'climber', [66, 69, 69, 61, 64, 62, 61, 67, 66]),
  mk('ldd-5', 'Robin Orins', 'lotto-dev', 'BEL', 23, 73, 'domestique', [69, 61, 66, 65, 66, 64, 69, 68, 65]),
  mk('ldd-6', 'Steffen De Schuyteneer', 'lotto-dev', 'BEL', 21, 72, 'sprinter', [69, 59, 66, 71, 71, 63, 68, 66, 64]),

  // Team Coop - Repsol (NOR)
  mk('cop-1', 'Anton Stensby', 'coop-repsol', 'NOR', 24, 71, 'puncheur', [70, 64, 71, 68, 70, 65, 66, 69, 67], true),
  mk('cop-2', 'Eirik Vang Aas', 'coop-repsol', 'NOR', 23, 68, 'climber', [66, 69, 69, 62, 65, 64, 61, 68, 66]),
  mk('cop-3', 'Halvor Dolven', 'coop-repsol', 'NOR', 22, 74, 'tt_specialist', [71, 61, 66, 65, 66, 72, 66, 67, 65]),
  mk('cop-4', 'Johan Ravnøy', 'coop-repsol', 'NOR', 23, 73, 'sprinter', [69, 58, 65, 72, 72, 63, 66, 66, 64]),
  mk('cop-5', 'Storm Ingebrigtsen', 'coop-repsol', 'NOR', 21, 71, 'puncheur', [68, 64, 69, 66, 68, 64, 65, 67, 65]),
  mk('cop-6', 'Magnus Wæhre', 'coop-repsol', 'NOR', 24, 72, 'domestique', [68, 62, 66, 64, 65, 65, 65, 67, 65]),

  // REMBE | rad-net (GER)
  mk('rnb-1', 'Johannes Adamietz', 'rembe-radnet', 'GER', 28, 65, 'climber', [67, 71, 71, 61, 64, 66, 60, 70, 68], true),
  mk('rnb-2', 'Ole Theiler', 'rembe-radnet', 'GER', 24, 74, 'tt_specialist', [72, 60, 66, 64, 65, 73, 66, 69, 66]),
  mk('rnb-3', 'Miguel Heidemann', 'rembe-radnet', 'GER', 28, 75, 'domestique', [72, 61, 66, 62, 63, 72, 67, 70, 66]),
  mk('rnb-4', 'Jon Knolle', 'rembe-radnet', 'GER', 27, 76, 'sprinter', [70, 56, 64, 72, 71, 64, 66, 66, 64]),
  mk('rnb-5', 'Julian Borresch', 'rembe-radnet', 'GER', 24, 70, 'puncheur', [68, 64, 69, 66, 68, 64, 65, 67, 65]),
  mk('rnb-6', 'Tobias Müller', 'rembe-radnet', 'GER', 22, 72, 'domestique', [68, 61, 66, 65, 65, 64, 65, 66, 64]),

  // Groupama - FDJ Conti (FRA)
  mk('gfc-1', 'Brieuc Rolland', 'groupama-conti', 'FRA', 23, 66, 'puncheur', [69, 71, 73, 65, 69, 65, 63, 70, 69], true),
  mk('gfc-2', 'Noah Hobbs', 'groupama-conti', 'GBR', 22, 73, 'sprinter', [70, 59, 67, 73, 74, 63, 66, 67, 65]),
  mk('gfc-3', 'Lewis Bower', 'groupama-conti', 'NZL', 22, 72, 'sprinter', [70, 59, 66, 72, 73, 64, 66, 67, 65]),
  mk('gfc-4', 'Ronan Augé', 'groupama-conti', 'FRA', 22, 71, 'puncheur', [69, 64, 70, 67, 69, 65, 67, 68, 66]),
  mk('gfc-5', 'Jens Verbrugghe', 'groupama-conti', 'BEL', 22, 74, 'tt_specialist', [70, 62, 66, 63, 64, 71, 67, 67, 65]),
  mk('gfc-6', 'Eliott Boulet', 'groupama-conti', 'FRA', 21, 70, 'domestique', [68, 64, 67, 64, 66, 64, 64, 67, 65]),

  // ================= TIER 2 — PROTEAMS =================
  // Tudor Pro Cycling Team
  mk('tud-1', 'Julian Alaphilippe', 'tudor', 'FRA', 34, 62, 'puncheur', [74, 73, 80, 74, 79, 71, 72, 77, 75], true),
  mk('tud-2', 'Marc Hirschi', 'tudor', 'SUI', 28, 65, 'puncheur', [75, 74, 80, 74, 78, 72, 69, 76, 75], true),
  mk('tud-3', 'Michael Storer', 'tudor', 'AUS', 29, 64, 'climber', [71, 78, 75, 62, 67, 69, 60, 76, 76]),
  mk('tud-4', 'Arvid de Kleijn', 'tudor', 'NED', 32, 77, 'sprinter', [74, 58, 66, 78, 77, 63, 68, 71, 70]),
  mk('tud-5', 'Matteo Trentin', 'tudor', 'ITA', 37, 74, 'domestique', [75, 64, 74, 73, 73, 69, 76, 76, 73]),
  mk('tud-6', 'Rick Pluimers', 'tudor', 'NED', 25, 71, 'domestique', [72, 65, 72, 70, 71, 66, 70, 72, 70]),

  // Pinarello - Q36.5 Pro Cycling
  mk('q36-1', 'Tom Pidcock', 'q365', 'GBR', 27, 58, 'leader', [74, 77, 81, 73, 79, 72, 76, 77, 76], true),
  mk('q36-2', 'David de la Cruz', 'q365', 'ESP', 37, 65, 'climber', [70, 75, 72, 61, 65, 71, 59, 74, 74]),
  mk('q36-3', 'Matteo Moschetti', 'q365', 'ITA', 30, 75, 'sprinter', [72, 57, 64, 77, 77, 62, 66, 70, 69]),
  mk('q36-4', 'Fabio Christen', 'q365', 'SUI', 24, 67, 'puncheur', [72, 70, 74, 68, 72, 68, 67, 72, 70]),
  mk('q36-5', 'Frederik Frison', 'q365', 'BEL', 34, 77, 'domestique', [75, 60, 66, 64, 65, 72, 74, 74, 71]),
  mk('q36-6', 'Milan Vader', 'q365', 'NED', 30, 63, 'climber', [69, 73, 74, 64, 69, 65, 64, 72, 71]),

  // Unibet Rose Rockets
  mk('urr-1', 'Niklas Larsen', 'unibet-rose', 'DEN', 29, 73, 'tt_specialist', [75, 62, 69, 70, 69, 76, 70, 74, 71], true),
  mk('urr-2', 'Lukas Kubis', 'unibet-rose', 'SVK', 26, 74, 'sprinter', [73, 62, 70, 75, 76, 66, 72, 72, 70], true),
  mk('urr-3', 'Rory Townsend', 'unibet-rose', 'IRL', 31, 72, 'puncheur', [72, 63, 71, 73, 73, 65, 72, 72, 69]),
  mk('urr-4', 'Jelle Johannink', 'unibet-rose', 'NED', 30, 69, 'puncheur', [71, 67, 73, 67, 70, 65, 68, 72, 69]),
  mk('urr-5', 'Adrien Maire', 'unibet-rose', 'FRA', 25, 65, 'climber', [69, 73, 72, 62, 66, 65, 60, 72, 70]),
  mk('urr-6', 'Hartthijs de Vries', 'unibet-rose', 'NED', 30, 74, 'domestique', [73, 62, 69, 66, 67, 68, 71, 73, 70]),

  // Team TotalEnergies
  mk('ten-1', 'Anthony Turgis', 'totalenergies', 'FRA', 32, 72, 'puncheur', [74, 66, 75, 74, 75, 66, 78, 76, 73], true),
  mk('ten-2', 'Steff Cras', 'totalenergies', 'BEL', 30, 64, 'climber', [70, 76, 74, 62, 67, 69, 60, 74, 74]),
  mk('ten-3', 'Emilien Jeannière', 'totalenergies', 'FRA', 28, 71, 'sprinter', [72, 60, 69, 76, 76, 64, 69, 71, 69]),
  mk('ten-4', 'Mathieu Burgaudeau', 'totalenergies', 'FRA', 28, 66, 'puncheur', [71, 70, 74, 69, 72, 66, 66, 74, 72]),
  mk('ten-5', 'Sandy Dujardin', 'totalenergies', 'FRA', 29, 72, 'domestique', [72, 61, 70, 72, 72, 64, 70, 72, 69]),
  mk('ten-6', 'Jordan Jegat', 'totalenergies', 'FRA', 27, 63, 'climber', [68, 74, 72, 61, 65, 64, 59, 72, 71]),

  // Team Flanders - Baloise
  mk('tfb-1', 'Tom Crabbe', 'flanders-baloise', 'BEL', 21, 73, 'sprinter', [71, 59, 67, 74, 74, 63, 70, 69, 67], true),
  mk('tfb-2', 'Henri Vandenabeele', 'flanders-baloise', 'BEL', 26, 64, 'climber', [68, 73, 71, 60, 65, 65, 61, 71, 70]),
  mk('tfb-3', 'Kamiel Bonneu', 'flanders-baloise', 'BEL', 27, 65, 'puncheur', [70, 71, 73, 66, 70, 64, 65, 72, 70]),
  mk('tfb-4', 'Noah Vandenbranden', 'flanders-baloise', 'BEL', 24, 74, 'domestique', [72, 60, 67, 65, 66, 70, 71, 71, 68]),
  mk('tfb-5', 'Brem Deman', 'flanders-baloise', 'BEL', 24, 72, 'domestique', [71, 61, 68, 66, 67, 66, 71, 70, 68]),
  mk('tfb-6', 'Milan Van Den Haute', 'flanders-baloise', 'BEL', 21, 74, 'sprinter', [71, 58, 66, 73, 73, 64, 70, 69, 67]),

  // Cofidis
  mk('cof-1', 'Alex Aranburu', 'cofidis', 'ESP', 31, 69, 'puncheur', [74, 69, 77, 75, 76, 68, 70, 75, 73], true),
  mk('cof-2', 'Emanuel Buchmann', 'cofidis', 'GER', 34, 59, 'climber', [69, 77, 73, 59, 64, 69, 57, 76, 75]),
  mk('cof-3', 'Bryan Coquard', 'cofidis', 'FRA', 34, 60, 'sprinter', [72, 63, 73, 78, 79, 64, 68, 73, 72]),
  mk('cof-4', 'Dylan Teuns', 'cofidis', 'BEL', 34, 64, 'puncheur', [73, 72, 78, 70, 75, 67, 71, 75, 73]),
  mk('cof-5', 'Ion Izagirre', 'cofidis', 'ESP', 37, 64, 'climber', [71, 75, 75, 64, 68, 72, 62, 75, 74]),
  mk('cof-6', 'Piet Allegaert', 'cofidis', 'BEL', 31, 76, 'domestique', [74, 59, 66, 71, 71, 66, 75, 73, 70]),

  // ================= TIER 3 — WORLDTOUR =================
  // UAE Team Emirates XRG
  mk('uae-1', 'Tadej Pogačar', 'uae', 'SLO', 28, 66, 'leader', [80, 85, 85, 77, 84, 83, 78, 85, 85], true),
  mk('uae-2', 'Isaac del Toro', 'uae', 'MEX', 23, 64, 'climber', [76, 82, 81, 71, 76, 76, 67, 80, 81], true),
  mk('uae-3', 'João Almeida', 'uae', 'POR', 28, 63, 'climber', [76, 82, 79, 68, 72, 79, 62, 82, 82]),
  mk('uae-4', 'Adam Yates', 'uae', 'GBR', 34, 58, 'climber', [73, 82, 79, 65, 73, 73, 60, 80, 80]),
  mk('uae-5', 'Tim Wellens', 'uae', 'BEL', 35, 70, 'domestique', [77, 72, 79, 72, 76, 72, 78, 79, 77]),
  mk('uae-6', 'Nils Politt', 'uae', 'GER', 32, 80, 'domestique', [81, 65, 72, 69, 68, 77, 82, 81, 78]),

  // Team Visma | Lease a Bike
  mk('vis-1', 'Jonas Vingegaard', 'visma', 'DEN', 30, 60, 'leader', [76, 85, 82, 68, 77, 82, 64, 84, 85], true),
  mk('vis-2', 'Wout van Aert', 'visma', 'BEL', 32, 78, 'puncheur', [81, 74, 81, 80, 80, 81, 83, 83, 80], true),
  mk('vis-3', 'Matteo Jorgenson', 'visma', 'USA', 27, 70, 'climber', [77, 81, 80, 68, 73, 78, 74, 81, 80]),
  mk('vis-4', 'Sepp Kuss', 'visma', 'USA', 32, 61, 'climber', [72, 81, 76, 61, 69, 67, 58, 80, 81]),
  mk('vis-5', 'Christophe Laporte', 'visma', 'FRA', 34, 77, 'domestique', [79, 65, 74, 77, 77, 72, 81, 79, 76]),
  mk('vis-6', 'Simon Yates', 'visma', 'GBR', 34, 58, 'climber', [73, 81, 78, 67, 74, 73, 60, 79, 79]),

  // Red Bull - BORA - hansgrohe
  mk('rbh-1', 'Remco Evenepoel', 'redbull-bora', 'BEL', 26, 61, 'leader', [80, 83, 84, 74, 79, 85, 74, 83, 82], true),
  mk('rbh-2', 'Florian Lipowitz', 'redbull-bora', 'GER', 26, 65, 'climber', [75, 81, 78, 64, 70, 76, 62, 80, 80]),
  mk('rbh-3', 'Primož Roglič', 'redbull-bora', 'SLO', 37, 65, 'leader', [76, 82, 82, 73, 79, 81, 66, 81, 81], true),
  mk('rbh-4', 'Giulio Pellizzari', 'redbull-bora', 'ITA', 23, 61, 'climber', [72, 80, 77, 64, 70, 71, 61, 78, 79]),
  mk('rbh-5', 'Aleksandr Vlasov', 'redbull-bora', 'RUS', 30, 68, 'domestique', [74, 79, 78, 66, 71, 75, 65, 79, 78]),
  mk('rbh-6', 'Laurence Pithie', 'redbull-bora', 'NZL', 24, 71, 'sprinter', [76, 64, 74, 77, 78, 68, 76, 76, 73]),

  // Lidl - Trek
  mk('ltk-1', 'Mads Pedersen', 'lidl-trek', 'DEN', 31, 78, 'puncheur', [80, 68, 79, 82, 81, 76, 83, 83, 79], true),
  mk('ltk-2', 'Jonathan Milan', 'lidl-trek', 'ITA', 26, 84, 'sprinter', [79, 59, 68, 85, 84, 75, 73, 77, 74], true),
  mk('ltk-3', 'Mattias Skjelmose', 'lidl-trek', 'DEN', 26, 65, 'climber', [75, 80, 81, 70, 76, 77, 67, 79, 79]),
  mk('ltk-4', 'Filippo Ganna', 'lidl-trek', 'ITA', 30, 83, 'tt_specialist', [84, 65, 71, 70, 69, 85, 79, 82, 76], true),
  mk('ltk-5', 'Søren Kragh Andersen', 'lidl-trek', 'DEN', 32, 74, 'domestique', [78, 66, 75, 73, 74, 75, 77, 77, 74]),
  mk('ltk-6', 'Mathias Vacek', 'lidl-trek', 'CZE', 24, 73, 'domestique', [76, 68, 75, 73, 75, 75, 74, 76, 74]),

  // Alpecin - Premier Tech
  mk('apt-1', 'Mathieu van der Poel', 'alpecin', 'NED', 31, 75, 'puncheur', [81, 72, 84, 81, 84, 74, 85, 83, 79], true),
  mk('apt-2', 'Jasper Philipsen', 'alpecin', 'BEL', 28, 75, 'sprinter', [78, 62, 72, 85, 84, 68, 77, 78, 75], true),
  mk('apt-3', 'Tibor Del Grosso', 'alpecin', 'NED', 23, 71, 'puncheur', [75, 68, 76, 75, 78, 69, 77, 76, 74]),
  mk('apt-4', 'Kaden Groves', 'alpecin', 'AUS', 28, 75, 'sprinter', [75, 62, 71, 81, 80, 66, 72, 76, 74]),
  mk('apt-5', 'Gianni Vermeersch', 'alpecin', 'BEL', 34, 72, 'domestique', [76, 64, 73, 71, 72, 68, 78, 76, 73]),
  mk('apt-6', 'Johan Price-Pejtersen', 'alpecin', 'DEN', 27, 78, 'tt_specialist', [78, 61, 67, 62, 64, 78, 69, 74, 71]),

  // Uno-X Mobility
  mk('uxm-1', 'Magnus Cort', 'unox', 'DEN', 33, 70, 'puncheur', [76, 68, 77, 77, 78, 72, 72, 78, 75], true),
  mk('uxm-2', 'Søren Wærenskjold', 'unox', 'NOR', 26, 86, 'sprinter', [79, 59, 69, 79, 78, 78, 78, 76, 73]),
  mk('uxm-3', 'Tobias H. Johannessen', 'unox', 'NOR', 27, 62, 'climber', [72, 79, 78, 68, 74, 70, 64, 77, 77]),
  mk('uxm-4', 'Rasmus Tiller', 'unox', 'NOR', 30, 77, 'domestique', [76, 63, 73, 74, 74, 70, 78, 77, 73]),
  mk('uxm-5', 'Alexander Kamp', 'unox', 'DEN', 33, 73, 'domestique', [74, 65, 74, 71, 73, 66, 71, 75, 72]),
  mk('uxm-6', 'Carl-Frederik Bévort', 'unox', 'DEN', 23, 75, 'tt_specialist', [76, 62, 69, 68, 69, 76, 72, 74, 71]),

  // INEOS Grenadiers
  mk('igd-1', 'Egan Bernal', 'ineos', 'COL', 29, 60, 'leader', [74, 81, 78, 65, 71, 75, 62, 80, 80], true),
  mk('igd-2', 'Thymen Arensman', 'ineos', 'NED', 27, 68, 'climber', [75, 80, 76, 62, 68, 78, 62, 80, 79]),
  mk('igd-3', 'Carlos Rodríguez', 'ineos', 'ESP', 25, 67, 'climber', [74, 81, 78, 65, 70, 76, 62, 80, 80]),
  mk('igd-4', 'Joshua Tarling', 'ineos', 'GBR', 22, 78, 'tt_specialist', [81, 66, 71, 66, 67, 84, 76, 78, 74], true),
  mk('igd-5', 'Magnus Sheffield', 'ineos', 'USA', 24, 72, 'puncheur', [76, 72, 77, 72, 74, 78, 74, 76, 74]),
  mk('igd-6', 'Axel Laurance', 'ineos', 'FRA', 25, 68, 'puncheur', [74, 69, 77, 76, 77, 68, 71, 75, 73]),

  // Soudal Quick-Step
  mk('soq-1', 'Tim Merlier', 'soudal', 'BEL', 34, 74, 'sprinter', [76, 58, 68, 84, 85, 64, 75, 75, 73], true),
  mk('soq-2', 'Mikel Landa', 'soudal', 'ESP', 37, 60, 'climber', [71, 80, 76, 61, 67, 69, 59, 80, 79]),
  mk('soq-3', 'Paul Magnier', 'soudal', 'FRA', 22, 72, 'sprinter', [75, 64, 74, 81, 82, 66, 76, 76, 74], true),
  mk('soq-4', 'Valentin Paret-Peintre', 'soudal', 'FRA', 25, 56, 'climber', [70, 79, 76, 62, 69, 66, 58, 78, 78]),
  mk('soq-5', 'Yves Lampaert', 'soudal', 'BEL', 35, 75, 'domestique', [78, 62, 71, 68, 68, 75, 81, 78, 74]),
  mk('soq-6', 'Ilan Van Wilder', 'soudal', 'BEL', 26, 63, 'domestique', [74, 78, 77, 65, 70, 75, 63, 78, 77]),
];

export function getTeamById(id: string | null): Team {
  return TEAMS_2026.find((t) => t.id === id) ?? TEAMS_2026[0];
}

export function getTeamsByTier(tier: TeamTier): Team[] {
  return TEAMS_2026.filter((t) => t.tier === tier);
}

/** The rival after a change of team. He and the man whose place he takes swap teams. */
export interface RiderTransfer {
  riderId: string;
  teamId: string;
  replacesId: string;
}

/** A helper who came along with the player, and where they are now. */
export interface FollowerMove {
  riderId: string;
  teamId: string;
}

const tierOfRider = (r: ProRider) => getTeamById(r.teamId).tier;

/** Places of a team that start next to the player, without the last one: that is for the young rider. */
const FOLLOWER_PLACES = 4;

function rosterAfter(riders: ProRider[], t: RiderTransfer): ProRider[] {
  const mover = riders.find((r) => r.id === t.riderId);
  const replaced = riders.find((r) => r.id === t.replacesId);
  if (!mover || !replaced || replaced.teamId !== t.teamId || mover.teamId === t.teamId) return riders;
  // Up a level he has grown with the rider he chases, so he is as good as the man he replaces
  const isStepUp = tierOfRider(mover) !== tierOfRider(replaced);
  const inNewTeam: ProRider = { ...mover, teamId: replaced.teamId, ...(isStepUp ? { ratings: replaced.ratings, isStar: false } : {}) };
  const inOldTeam: ProRider = { ...replaced, teamId: mover.teamId };
  return riders.map((r) => (r === replaced ? inNewTeam : r === mover ? inOldTeam : r));
}

/** He takes the place of the last man who rides for others, so the team keeps its stars and its size. */
function withFollower(riders: ProRider[], f: FollowerMove): ProRider[] {
  const starters = riders.filter((r) => r.teamId === f.teamId).slice(0, FOLLOWER_PLACES);
  const seat = starters.filter((r) => !r.isStar).pop();
  const mover = riders.find((r) => r.id === f.riderId);
  if (!seat || !mover || starters.includes(mover)) return riders;
  if (mover.teamId !== f.teamId) return rosterAfter(riders, { ...f, replacesId: seat.id });
  // Back in the team he came from, where he was too far down the list to start: the two change places in it
  return riders.map((r) => (r === seat ? mover : r === mover ? seat : r));
}

let roster = RIDERS_2026;
let shownTransfer = '';

/** The start lists are made from team and race alone, so the career that is open says here who has moved. */
export function applyTransfersOf(career: { rival: { transfer?: RiderTransfer } | null; teamId?: string | null; crew?: { follower: string | null } }): void {
  const t = career.rival?.transfer;
  const f = career.crew?.follower && career.teamId ? { riderId: career.crew.follower, teamId: career.teamId } : null;
  const key = `${t ? `${t.riderId}|${t.teamId}|${t.replacesId}` : ''}|${f ? `${f.riderId}|${f.teamId}` : ''}`;
  if (key === shownTransfer) return;
  shownTransfer = key;
  roster = t ? rosterAfter(RIDERS_2026, t) : RIDERS_2026;
  if (f) roster = withFollower(roster, f);
}

/** Whether a rider is still in the team he started the game with. */
export const isOnFirstTeam = (r: ProRider): boolean => RIDERS_2026.find((x) => x.id === r.id)?.teamId === r.teamId;

export function getRidersByTeam(teamId: string): ProRider[] {
  return roster.filter((r) => r.teamId === teamId);
}

export function getRiderById(id: string): ProRider | undefined {
  return roster.find((r) => r.id === id);
}

export function getRiderOverall(r: ProRider): number {
  const s = r.ratings;
  const top3 = [s.flat, s.mountain, s.hills, s.sprint, s.tt, s.cobbles].sort((a, b) => b - a).slice(0, 3);
  return Math.round((top3[0] + top3[1] + top3[2]) / 3 * 0.72 + s.stamina * 0.18 + s.recovery * 0.1);
}
