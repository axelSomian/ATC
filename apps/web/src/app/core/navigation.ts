/**
 * Navigation joueur — source unique pour la barre du bas (mobile), le menu
 * latéral (desktop) et les sous-onglets des pages (17/11/2026).
 *
 * 5 sections regroupées par usage : Accueil · Compétition · Terrains · Matchs · Moi.
 * Les anciennes routes (/tournois, /rankings, /members, /licence…) restent
 * inchangées : une section « s'allume » dès que l'URL commence par l'une de ses routes.
 */

export type NavSectionId = 'accueil' | 'competition' | 'terrains' | 'matchs' | 'moi';

export interface NavLink {
  label: string;
  route: string;
  /** Libellé court pour les petits écrans. */
  short?: string;
  /** Paramètres d'URL qui distinguent l'onglet (ex. /matchs?vue=mes-matchs). */
  query?: Record<string, string>;
  /** Onglet actif quand la page est ouverte sans ces paramètres. */
  isDefault?: boolean;
}

export interface NavSection {
  id: NavSectionId;
  label: string;
  /** Route ouverte quand on touche l'onglet. */
  route: string;
  /** Préfixes d'URL qui rendent la section active. */
  match: string[];
  /** Sous-rubriques, affichées en onglets en haut des pages concernées. */
  children?: NavLink[];
  icon: string;
}

const svg = (body: string, size = 22) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const NAV_ICONS = {
  accueil: '<path d="M3 9.5 12 3l9 6.5"/><path d="M5 10v10h14V10"/><path d="M9.5 20v-6h5v6"/>',
  competition: '<path d="M8 21h8M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  terrains: '<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M12 3v18M3 12h18M7 3v18M17 3v18"/>',
  matchs: '<circle cx="12" cy="12" r="10"/><path d="M5.6 5.6c3.5 3.5 3.5 9.3 0 12.8M18.4 5.6c-3.5 3.5-3.5 9.3 0 12.8"/>',
  moi: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  actualite: '<path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/><path d="M18 14h-8M15 18h-5M10 6h8v4h-8V6Z"/>',
  clubs: '<path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-5h6v5"/><path d="M9 11h.01M15 11h.01"/>',
  messages: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
} as const;

export function navIcon(name: keyof typeof NAV_ICONS, size = 22): string {
  return svg(NAV_ICONS[name], size);
}

export const NAV_SECTIONS: NavSection[] = [
  { id: 'accueil', label: 'Accueil', route: '/accueil', match: ['/accueil'], icon: 'accueil' },
  {
    id: 'competition', label: 'Compétition', route: '/tournois', match: ['/tournois', '/rankings'], icon: 'competition',
    children: [{ label: 'Tournois', route: '/tournois' }, { label: 'Classement', route: '/rankings' }],
  },
  { id: 'terrains', label: 'Terrains', route: '/terrains', match: ['/terrains'], icon: 'terrains' },
  {
    id: 'matchs', label: 'Matchs', route: '/matchs', match: ['/matchs', '/members'], icon: 'matchs',
    children: [
      { label: 'Trouver un adversaire', short: 'Trouver', route: '/matchs', query: { vue: 'trouver' }, isDefault: true },
      { label: 'Mes matchs', route: '/matchs', query: { vue: 'mes-matchs' } },
      { label: 'Joueurs', route: '/members' },
    ],
  },
  {
    id: 'moi', label: 'Moi', route: '/profile', match: ['/profile', '/licence'], icon: 'moi',
    children: [{ label: 'Profil', route: '/profile' }, { label: 'Licence', route: '/licence' }],
  },
];

/** Rubriques secondaires (menu desktop ; sur mobile : barre du haut et accueil). */
export const NAV_EXTRAS: (NavLink & { icon: keyof typeof NAV_ICONS })[] = [
  { label: 'Actualité', route: '/actualite', icon: 'actualite' },
  { label: 'Clubs', route: '/clubs', icon: 'clubs' },
];

export function sectionForUrl(url: string): NavSectionId | null {
  const path = url.split(/[?#]/)[0];
  for (const s of NAV_SECTIONS) {
    if (s.match.some((m) => path === m || path.startsWith(m + '/'))) return s.id;
  }
  return null;
}
