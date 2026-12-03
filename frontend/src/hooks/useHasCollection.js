import { useEffect, useState } from 'react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const CACHE_KEY = 'abrisia-collection-a-des-modeles';

/**
 * Vrai quand la Collection ABRISIA a au moins un modèle en vente.
 * Sans modèle, le site cache ses boutons et cartes vers la Collection.
 */
const useHasCollection = () => {
  const [hasModels, setHasModels] = useState(() => {
    try { return localStorage.getItem(CACHE_KEY) === '1'; } catch { return false; }
  });

  useEffect(() => {
    let active = true;
    fetch(`${BACKEND_URL}/api/products?per_page=1`)
      .then(res => res.json())
      .then(data => {
        if (!active || !data.success) return;
        const value = Number(data.total) > 0;
        setHasModels(value);
        try { localStorage.setItem(CACHE_KEY, value ? '1' : '0'); } catch { /* stockage indisponible */ }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  return hasModels;
};

export default useHasCollection;
