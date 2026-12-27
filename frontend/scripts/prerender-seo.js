/*
 * Après « craco build » : écrit une copie de index.html pour chaque page publique
 * (build/<page>/index.html) avec son propre titre, sa description, son adresse
 * canonique et son texte principal. Voir seo/pages.js.
 */
const fs = require('fs');
const path = require('path');
const pages = require('../seo/pages');

const SITE = 'https://www.abrisia-plan.ca';
const buildDir = path.join(__dirname, '..', 'build');
const template = fs.readFileSync(path.join(buildDir, 'index.html'), 'utf8');

// Pages cachées dans l'admin (Menu du site) : demandées au serveur au moment de la construction.
// Si le serveur ne répond pas, on garde la dernière liste connue.
const CACHEES_PAR_DEFAUT = ['/a-propos', '/about', '/espace-pro', '/plan-de-plex'];
const pagesCachees = async () => {
  const url = process.env.REACT_APP_BACKEND_URL;
  if (!url || typeof fetch !== 'function') return CACHEES_PAR_DEFAUT;
  try {
    // Le serveur gratuit peut dormir : on lui laisse une minute pour se réveiller
    const res = await fetch(`${url}/api/navigation/hidden-pages`, { signal: AbortSignal.timeout(60000) });
    const data = await res.json();
    if (data.success && Array.isArray(data.hidden)) return data.hidden;
  } catch (e) {
    console.warn('Pages cachées : serveur injoignable, liste par défaut utilisée');
  }
  return CACHEES_PAR_DEFAUT;
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const setMeta = (html, attr, key, value) => {
  const re = new RegExp(`<meta ${attr}="${key}" content="[^"]*"\\s*/?>`);
  const tag = `<meta ${attr}="${key}" content="${esc(value)}"/>`;
  return re.test(html) ? html.replace(re, tag) : html.replace('</head>', `${tag}</head>`);
};

const body = (page, cachees = []) => {
  let out = `<header><a href="/">Abrisia Plan</a></header><main><h1>${esc(page.h1)}</h1>`;
  for (const s of page.sections || []) {
    if (s.h2) out += `<h2>${esc(s.h2)}</h2>`;
    for (const p of s.p || []) out += `<p>${esc(p)}</p>`;
    if (s.list) out += `<ul>${s.list.map((li) => `<li>${esc(li)}</li>`).join('')}</ul>`;
  }
  // Jamais de lien vers une page masquée dans l'admin
  const liens = (page.links || []).filter((l) => !cachees.includes(l.href));
  if (liens.length) {
    out += `<nav><ul>${liens.map((l) => `<li><a href="${esc(l.href)}">${esc(l.text)}</a></li>`).join('')}</ul></nav>`;
  }
  return out + '</main>';
};

const main = async () => {
const cachees = await pagesCachees();
const visibles = [];

for (const page of pages) {
  const cachee = cachees.includes(page.path);
  if (!cachee) visibles.push(page.path);
  const url = SITE + (page.path === '/' ? '/' : page.path);
  let html = template;
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(page.title)}</title>`);
  html = setMeta(html, 'name', 'description', page.description);
  html = setMeta(html, 'property', 'og:title', page.title);
  html = setMeta(html, 'property', 'og:description', page.description);
  if (page.path !== '/') html = setMeta(html, 'property', 'og:url', url);
  html = setMeta(html, 'name', 'twitter:title', page.title);
  html = setMeta(html, 'name', 'twitter:description', page.description);
  // Pas d'adresse canonique sur la page d'accueil : son fichier sert aussi de secours
  // pour toutes les autres adresses (admin, pages légales...), qui ont la leur.
  if (page.path !== '/') html = html.replace('</head>', `<link rel="canonical" href="${url}"/></head>`);
  // Page cachée sur le site : Google la retire de ses résultats
  if (cachee) html = html.replace('</head>', '<meta name="robots" content="noindex, follow"/></head>');
  // Texte pour Google, caché à l'écran (Google le lit quand même) : plus de page blanche avec du texte au rechargement
  html = html.replace('<div id="root"></div>', `<div id="root"><div class="seo-statique">${body(page, cachees)}</div></div>`);

  const outDir = page.path === '/' ? buildDir : path.join(buildDir, page.path);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
}

// Sur Render : page de secours pour les adresses sans fichier (admin, contrats, factures...). Vercel le fait déjà tout seul.
if (process.env.RENDER) fs.copyFileSync(path.join(buildDir, 'index.html'), path.join(buildDir, '404.html'));

// Plan du site pour Google : seulement les pages visibles
const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
  + visibles.map((p) => `  <url><loc>${SITE}${p === '/' ? '/' : p}</loc></url>`).join('\n')
  + '\n</urlset>\n';
fs.writeFileSync(path.join(buildDir, 'sitemap.xml'), sitemap);

// llms.txt (résumé pour les IA) : on retire les lignes qui mènent à une page masquée
const llms = path.join(buildDir, 'llms.txt');
if (fs.existsSync(llms)) {
  const lignes = fs.readFileSync(llms, 'utf8').split('\n').filter((ligne) => {
    const m = ligne.match(/\]\(https:\/\/www\.abrisia-plan\.ca(\/[^)]*)\)/);
    return !(m && m[1] !== '/' && cachees.includes(m[1]));
  });
  fs.writeFileSync(llms, lignes.join('\n'));
}

console.log(`Pages pré-remplies pour les robots : ${pages.length} (cachées : ${cachees.join(', ') || 'aucune'})`);
};

main();
