import { useEffect, useState } from 'react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const CACHE_KEY = 'abrisia-pages-services-masquees';

const readCache = () => {
  try {
    const hidden = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    return Array.isArray(hidden) ? hidden : null;
  } catch {
    return null;
  }
};

/**
 * Pages de services (data/servicePages.json) masquées dans l'admin (Menu du site).
 * Retourne { hidden, ready } : `ready` devient vrai quand le serveur a répondu,
 * ou tout de suite si l'appareil connaît déjà la liste.
 */
const useHiddenServicePages = () => {
  const cached = readCache();
  const [hidden, setHidden] = useState(cached || []);
  const [ready, setReady] = useState(cached !== null);

  useEffect(() => {
    let active = true;
    fetch(`${BACKEND_URL}/api/navigation/service-pages`)
      .then(res => res.json())
      .then(data => {
        if (!active || !data.success) return;
        const list = Array.isArray(data.hidden) ? data.hidden : [];
        setHidden(list);
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(list)); } catch { /* stockage indisponible */ }
      })
      .catch(() => {})
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  return { hidden, ready };
};

export default useHiddenServicePages;
