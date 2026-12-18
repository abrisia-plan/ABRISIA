// Page imprimable d'un calcul de matériaux : « Imprimer » ou « Enregistrer en PDF » dans la fenêtre du navigateur
import { CHAMPS, calculer, couts, argent, f } from './calculateurMateriaux';

const echapper = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const cote = (vals, [id, , , , q, unite]) => (q === null
  ? `${vals[`${id}p`] ?? ''} ${unite || ''}`
  : `${vals[`${id}p`] ?? 0} pi ${vals[`${id}i`] ?? 0} po`);

export function imprimerCalcul({ vals, prix, client = '', titre = '', date = new Date() }) {
  const r = calculer(vals);
  const c = couts(r.liste, prix);
  const jour = new Date(date).toLocaleDateString('fr-CA', { year: 'numeric', month: 'long', day: 'numeric' });
  const rangees = [...CHAMPS.projet, ...CHAMPS.beton]
    .map(d => `<tr><td>${echapper(d[1])}</td><td class="n">${echapper(cote(vals, d))}</td></tr>`);
  const moitie = Math.ceil(rangees.length / 2);
  const lignes = r.liste.map((l, i) => {
    const k = c.lignes[i];
    return `<tr class="${k.option ? 'opt' : ''}"><td>${echapper(l[0])}</td><td>${echapper(l[1])}${k.option ? '<br><small>Option : hors du total</small>' : ''}</td>`
      + `<td class="n">${echapper(`${l[2].q} ${l[2].u}`)}</td><td class="n">${k.pu !== null ? argent(k.pu) : '—'}</td><td class="n"><b>${k.cout !== null ? argent(k.cout) : '—'}</b></td></tr>`;
  }).join('');

  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">
<title>${echapper(titre || 'Calcul de matériaux')} — Abrisia</title>
<style>
  body{font-family:Helvetica,Arial,sans-serif;color:#222;margin:28px;font-size:12px}
  header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #0e4d4d;padding-bottom:10px;margin-bottom:16px}
  .logo{font-family:Georgia,serif;font-size:28px;color:#0e4d4d;letter-spacing:1px}
  .logo small{display:block;font-family:Helvetica,Arial,sans-serif;font-size:11px;color:#666;letter-spacing:0}
  h1{font-size:18px;margin:0 0 4px} h2{font-size:14px;margin:18px 0 6px;color:#0e4d4d}
  .info{color:#555} table{width:100%;border-collapse:collapse} td,th{padding:5px 6px;border-bottom:1px solid #ddd;vertical-align:top;text-align:left}
  th{font-size:11px;color:#666} .n{text-align:right;white-space:nowrap} .opt{color:#888} small{color:#888}
  .cotes{display:grid;grid-template-columns:1fr 1fr;gap:0 24px}
  .total td{border:none;font-size:15px;padding-top:12px} .total .n{color:#0e4d4d;font-weight:bold}
  footer{margin-top:18px;font-size:10px;color:#777}
  @media print{body{margin:12mm} button{display:none}}
</style></head><body>
<header><div class="logo">Abrisia<small>abrisia-plan.ca</small></div>
<div class="info" style="text-align:right">${echapper(jour)}</div></header>
<h1>${echapper(titre || 'Calcul de matériaux')}</h1>
${client ? `<p class="info">Client : <b>${echapper(client)}</b></p>` : ''}
<h2>Cotes du projet</h2>
<div class="cotes"><table>${rangees.slice(0, moitie).join('')}</table><table>${rangees.slice(moitie).join('')}</table></div>
<p class="info">Béton total : ${echapper(r.beton.gros)} (${echapper(f(r.beton.totalPi3))} pi³, sans perte)</p>
<h2>Liste de matériaux par division du devis</h2>
<table><thead><tr><th>Code</th><th>Matériau</th><th class="n">Quantité</th><th class="n">Prix</th><th class="n">Coût</th></tr></thead>
<tbody>${lignes}
<tr class="total"><td colspan="4" class="n"><b>Total des matériaux (avant taxes)</b></td><td class="n">${argent(c.total)}</td></tr></tbody></table>
<footer>Estimation selon le module 14 (Détermination des quantités). Quantités arrondies à l'unité supérieure, perte incluse.
Prix du marché au Québec, avant taxes et sans livraison. La charpente et les fenêtres ne sont pas incluses. À confirmer avec le fournisseur avant de commander.</footer>
<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script>
</body></html>`;

  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  return true;
}
