import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

// Bouton lune/soleil du site public. Par défaut, le site suit le réglage de l'appareil ;
// le bouton permet de choisir soi-même, et le choix est retenu sur cet appareil.
const CLE = 'abrisia-theme';
const media = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null);

const lireChoix = () => {
  try { return localStorage.getItem(CLE); } catch (e) { return null; }
};
const estSombre = () => {
  const choix = lireChoix();
  if (choix === 'sombre') return true;
  if (choix === 'clair') return false;
  return !!media()?.matches;
};

const ThemeBouton = ({ className = '' }) => {
  const [sombre, setSombre] = useState(estSombre);

  useEffect(() => {
    document.documentElement.classList.toggle('theme-sombre', sombre);
  }, [sombre]);

  // Sans choix du visiteur, on suit l'appareil s'il change de mode
  useEffect(() => {
    const m = media();
    if (!m) return undefined;
    const suivre = () => { if (!lireChoix()) setSombre(m.matches); };
    m.addEventListener ? m.addEventListener('change', suivre) : m.addListener(suivre);
    return () => { m.removeEventListener ? m.removeEventListener('change', suivre) : m.removeListener(suivre); };
  }, []);

  const changer = () => {
    const nouveau = !sombre;
    // Même choix pour l'Espace équipe et l'admin
    try { localStorage.setItem(CLE, nouveau ? 'sombre' : 'clair'); localStorage.setItem('abrisia-admin-theme', nouveau ? 'sombre' : 'clair'); } catch (e) { /* navigation privée */ }
    setSombre(nouveau);
  };

  const libelle = sombre ? 'Passer en mode clair' : 'Passer en mode sombre';
  return (
    <button
      type="button"
      onClick={changer}
      aria-label={libelle}
      title={libelle}
      data-testid="theme-bouton"
      className={`inline-flex items-center justify-center w-9 h-9 rounded-full border border-stone-300 text-slate-600 hover:text-teal-700 transition-colors ${className}`}
    >
      {sombre ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
    </button>
  );
};

export default ThemeBouton;
