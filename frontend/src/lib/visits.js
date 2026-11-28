// Compte un visiteur par jour (anonyme). Le navigateur de la propriétaire n'est jamais compté :
// il est marqué dès qu'on se connecte à l'admin (marquerAppareilAdmin).
const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const KEY_ID = 'abrisia_visitor_id';
const KEY_DAY = 'abrisia_visit_day';
const KEY_ADMIN = 'abrisia_admin_device';

const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* navigation privée */ } },
};

export const marquerAppareilAdmin = () => store.set(KEY_ADMIN, '1');

// On ne compte que les vrais visiteurs du vrai site : pas l'équipe (admin ou employée connectée),
// pas les copies de test (adresses de prévisualisation), pas les robots qui s'annoncent.
const aCompter = () => {
  if (store.get(KEY_ADMIN) || store.get('authToken') || store.get('employeeToken')) return false;
  const host = window.location.hostname;
  if (host !== 'abrisia-plan.ca' && host !== 'www.abrisia-plan.ca') return false;
  if (navigator.webdriver || /bot|crawl|spider|slurp|headless|lighthouse|preview/i.test(navigator.userAgent)) return false;
  return true;
};

export const enregistrerVisite = (path) => {
  if (!aCompter()) return;
  const today = new Date().toISOString().slice(0, 10);
  if (store.get(KEY_DAY) === today) return;
  let id = store.get(KEY_ID);
  if (!id) {
    id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    store.set(KEY_ID, id);
  }
  store.set(KEY_DAY, today);
  fetch(`${BACKEND_URL}/api/visit`, {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitor_id: id, path: path || '/' }),
  }).catch(() => {});
};

// Provenance du visiteur (une fois par session) : Facebook, Google, Instagram, lien direct...
const SOURCES = [
  ['facebook', 'Facebook'], ['fb.', 'Facebook'], ['instagram', 'Instagram'], ['google', 'Google'],
  ['bing', 'Bing'], ['kijiji', 'Kijiji'], ['marketplace', 'Facebook'], ['tiktok', 'TikTok'],
  ['linkedin', 'LinkedIn'], ['pinterest', 'Pinterest'], ['yahoo', 'Yahoo'], ['duckduckgo', 'DuckDuckGo'],
];
const nomSource = (texte) => {
  const t = (texte || '').toLowerCase();
  const trouve = SOURCES.find(([mot]) => t.includes(mot));
  return trouve ? trouve[1] : t.replace(/^www\./, '').slice(0, 40);
};
const provenance = () => {
  try {
    if (sessionStorage.getItem('abrisia_source_envoyee')) return '';
    sessionStorage.setItem('abrisia_source_envoyee', '1');
    const utm = new URLSearchParams(window.location.search).get('utm_source');
    if (utm) return nomSource(utm);
    if (!document.referrer) return 'Lien direct';
    const host = new URL(document.referrer).hostname;
    if (host === window.location.hostname) return '';
    return nomSource(host);
  } catch {
    return '';
  }
};

// Chaque page vue est comptée (anonyme : seulement la page et la provenance)
export const enregistrerPage = (path) => {
  if (!aCompter()) return;
  fetch(`${BACKEND_URL}/api/page-view`, {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: path || '/', source: provenance() }),
  }).catch(() => {});
};
