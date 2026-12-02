import { useEffect, useState } from 'react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const CACHE_KEY = 'abrisia-menu';

// Pages toujours sûres à montrer pendant que le serveur se réveille
const MINIMAL_MENU = [
  { name: 'Accueil', href: '/' },
  { name: 'Demander un devis', href: '/devis' },
];

const readCache = () => {
  try {
    const pages = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    return Array.isArray(pages) && pages.length ? pages : null;
  } catch {
    return null;
  }
};

/**
 * Pages du menu choisies dans l'admin (Navigation), sans jamais montrer une page masquée.
 * Pendant que le serveur répond (il peut dormir jusqu'à une minute), on garde le dernier
 * menu reçu sur cet appareil, sinon seulement Accueil et Demander un devis.
 * `fallback` ne sert que si le serveur ne répond pas du tout et qu'aucun menu n'est connu.
 */
const useMenu = (fallback) => {
  const [pages, setPages] = useState(() => readCache() || MINIMAL_MENU);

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
      .catch(() => {
        if (active && !readCache()) setPages(fallback);
      });
    return () => { active = false; };
  }, []);

  return pages;
};

export default useMenu;
