import { useEffect, useState } from 'react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// Logo, image d'accueil et coordonnées choisis dans l'admin (Design & Images).
// Chargés une seule fois pour tout le site ; chaque page garde ses valeurs par défaut.
let cache = null;
let pending = null;

const load = () => {
  if (cache) return Promise.resolve(cache);
  if (!pending) {
    pending = fetch(`${BACKEND_URL}/api/site-settings`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        cache = data?.settings || {};
        // Un seul courriel public partout : contact@abrisia-plan.ca (il redirige vers la boîte de Noémie)
        if (!cache.contact_email || cache.contact_email.includes('gmail')) cache.contact_email = 'contact@abrisia-plan.ca';
        return cache;
      })
      .catch(() => { pending = null; return {}; });
  }
  return pending;
};

const useSiteSettings = () => {
  const [settings, setSettings] = useState(cache || {});
  useEffect(() => {
    let alive = true;
    load().then(s => { if (alive) setSettings(s); });
    return () => { alive = false; };
  }, []);
  return settings;
};

export default useSiteSettings;
