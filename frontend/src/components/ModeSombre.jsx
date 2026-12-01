import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

// Mode sombre de l'admin (et de l'espace employé) : choisi par défaut, retenu sur cet appareil.
// Il s'enlève en quittant l'admin, pour que le site public reste en clair.
const CLE = 'abrisia-admin-theme';

const lire = () => {
  try { return localStorage.getItem(CLE) || 'sombre'; } catch (e) { return 'sombre'; }
};

const ModeSombre = () => {
  const [theme, setTheme] = useState(lire);
  useEffect(() => {
    const html = document.documentElement;
    html.classList.toggle('mode-sombre', theme === 'sombre');
    try { localStorage.setItem(CLE, theme); } catch (e) { /* rien */ }
    return () => html.classList.remove('mode-sombre');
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
