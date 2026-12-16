import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

// Mode sombre de l'admin (et de l'espace employé) : choisi par défaut, retenu sur cet appareil.
// Il s'enlève en quittant l'admin, pour que le site public reste en clair.
// Le même choix que le bouton lune/soleil du site : un seul mode pour le site, l'Espace équipe et l'admin.
const CLE = 'abrisia-admin-theme';
const CLE_SITE = 'abrisia-theme';

export const lireModeEquipe = () => {
  try { return localStorage.getItem(CLE) || localStorage.getItem(CLE_SITE) || 'sombre'; } catch (e) { return 'sombre'; }
};

// Applique le mode choisi tant que la page est ouverte (page de connexion de l'Espace équipe, admin, employé)
export const useModeEquipe = (theme = lireModeEquipe()) => {
  useEffect(() => {
    const html = document.documentElement;
    html.classList.toggle('mode-sombre', theme === 'sombre');
    return () => html.classList.remove('mode-sombre');
  }, [theme]);
};

const ModeSombre = () => {
  const [theme, setTheme] = useState(lireModeEquipe);
  useModeEquipe(theme);
  useEffect(() => {
    try { localStorage.setItem(CLE, theme); localStorage.setItem(CLE_SITE, theme); } catch (e) { /* rien */ }
  }, [theme]);
  const sombre = theme === 'sombre';
  return (
    <button type="button" onClick={() => setTheme(sombre ? 'clair' : 'sombre')}
      className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
      title={sombre ? 'Passer en mode clair' : 'Passer en mode sombre'} data-testid="mode-sombre">
      {sombre ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      {sombre ? 'Mode clair' : 'Mode sombre'}
    </button>
  );
};

export default ModeSombre;
