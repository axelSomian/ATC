// Clés de stockage navigateur (localStorage) de TenCI.
// Renommées le 17/11/2026 (`atc_*` → `tenci_*`) : `migrateLegacyStorage()` reprend
// les anciennes valeurs au premier chargement — personne n'est déconnecté et les
// favoris / articles enregistrés sont conservés.

export const STORAGE_KEYS = {
  token: 'tenci_token',
  favClubs: 'tenci_fav_clubs',
  savedNews: 'tenci_saved_news',
  pushPromptDismissed: 'tenci_push_prompt_dismissed',
} as const;

const LEGACY: Record<string, string> = {
  atc_token: STORAGE_KEYS.token,
  atc_fav_clubs: STORAGE_KEYS.favClubs,
  atc_saved_news: STORAGE_KEYS.savedNews,
  atc_push_prompt_dismissed: STORAGE_KEYS.pushPromptDismissed,
};

/** À appeler avant le démarrage de l'app (main.ts). Sans effet si déjà migré. */
export function migrateLegacyStorage(): void {
  try {
    for (const [oldKey, newKey] of Object.entries(LEGACY)) {
      const value = localStorage.getItem(oldKey);
      if (value === null) continue;
      if (localStorage.getItem(newKey) === null) localStorage.setItem(newKey, value);
      localStorage.removeItem(oldKey);
    }
  } catch {
    /* stockage indisponible (navigation privée stricte) : rien à migrer */
  }
}
