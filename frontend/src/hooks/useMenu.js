import { useEffect, useState } from 'react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const CACHE_KEY = 'abrisia-menu';

const readCache = () => {
  try {
    const pages = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    return Array.isArray(pages) && pages.length ? pages : null;
  } catch {
    return null;
  }
};

/**
 * Pages du menu choisies dans l'admin (Menu du site).
 * Pendant que le serveur répond (il peut dormir jusqu'à une minute), on montre le dernier
 * menu reçu sur cet appareil, sinon `fallback` : le menu actuel du site, sans les pages masquées.
 */
const useMenu = (fallback) => {
  const [pages, setPages] = useState(() => readCache() || fallback);

  useEffect(() => {
    let active = true;
    fetch(`${BACKEND_URL}/api/navigation/menu`)
      .then(res => res.json())
      .then(data => {
        if (!active || !data.success || !data.pages?.length) return;
        const menu = data.pages.map(p => ({ name: p.name, href: p.href }));
        setPages(menu);
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(menu)); } catch { /* stockage indisponible */ }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  return pages;
};

export default useMenu;
