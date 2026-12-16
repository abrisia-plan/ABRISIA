import { useEffect, useState } from 'react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const CACHE_KEY = 'abrisia-pages-cachees';
// Dernière liste connue, utilisée tant que le serveur (qui peut dormir) n'a pas répondu :
// une page masquée ne doit jamais apparaître, même une seconde. Garder pareil que scripts/prerender-seo.js.
const CACHEES_PAR_DEFAUT = ['/a-propos', '/about', '/espace-pro', '/plan-de-plex'];

const readCache = () => {
  try {
    const list = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
};

// Une seule demande au serveur pour toutes les pages ouvertes pendant la visite
let promesse = null;
const charger = () => {
  if (!promesse) {
    promesse = fetch(`${BACKEND_URL}/api/navigation/hidden-pages`)
      .then(res => res.json())
      .then(data => {
        if (!data.success || !Array.isArray(data.hidden)) return null;
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(data.hidden)); } catch { /* stockage indisponible */ }
        return data.hidden;
      })
      .catch(() => null);
  }
  return promesse;
};

/**
 * Adresses des pages cachées sur le site (Menu du site dans l'admin).
 * Ces pages sont marquées « noindex » pour que Google les retire de ses résultats.
 */
const useHiddenPages = () => {
  const [hidden, setHidden] = useState(() => readCache() || CACHEES_PAR_DEFAUT);

  useEffect(() => {
    let active = true;
    charger().then(list => { if (active && list) setHidden(list); });
    return () => { active = false; };
  }, []);

  return hidden;
};

export default useHiddenPages;
