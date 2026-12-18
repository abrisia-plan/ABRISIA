// Fiche imprimable (demande de devis, partenaire de l'Espace Pro…) :
// « Imprimer » ou « Enregistrer en PDF » dans la fenêtre du navigateur. Aucun prix n'y est mis.
const echapper = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// sections : [{ titre, lignes: [[étiquette, valeur], …] } | { titre, texte } | { titre, liste: [texte, …] }]
export function imprimerFiche({ titre, sousTitre = '', sections = [], date = new Date() }) {
  const jour = new Date(date).toLocaleDateString('fr-CA', { year: 'numeric', month: 'long', day: 'numeric' });
  const corps = sections.map((s) => {
    let contenu = '';
    if (s.lignes) {
      const lignes = s.lignes.filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '');
      if (!lignes.length) return '';
      contenu = `<table>${lignes.map(([k, v]) => `<tr><th>${echapper(k)}</th><td>${echapper(v)}</td></tr>`).join('')}</table>`;
    } else if (s.liste) {
      if (!s.liste.length) return '';
      contenu = `<ul>${s.liste.map((l) => `<li>${echapper(l)}</li>`).join('')}</ul>`;
    } else if (s.texte) {
      contenu = `<p class="texte">${echapper(s.texte)}</p>`;
    } else {
      return '';
    }
    return `<h2>${echapper(s.titre)}</h2>${contenu}`;
  }).join('');

  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">
<title>${echapper(titre)} — Abrisia</title>
<style>
  body{font-family:Helvetica,Arial,sans-serif;color:#222;margin:28px;font-size:12px}
  header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #0e4d4d;padding-bottom:10px;margin-bottom:16px}
  .logo{font-family:Georgia,serif;font-size:28px;color:#0e4d4d;letter-spacing:1px}
  .logo small{display:block;font-family:Helvetica,Arial,sans-serif;font-size:11px;color:#666;letter-spacing:0}
  h1{font-size:18px;margin:0 0 4px} h2{font-size:14px;margin:18px 0 6px;color:#0e4d4d}
  .info{color:#555} table{width:100%;border-collapse:collapse}
  th,td{padding:5px 6px;border-bottom:1px solid #ddd;vertical-align:top;text-align:left}
  th{width:35%;font-weight:normal;color:#555} .texte{white-space:pre-wrap;margin:0}
  ul{margin:0;padding-left:18px} li{margin:2px 0}
  @media print{body{margin:12mm}}
</style></head><body>
<header><div class="logo">Abrisia<small>abrisia-plan.ca</small></div>
<div class="info" style="text-align:right">Imprimé le ${echapper(jour)}</div></header>
<h1>${echapper(titre)}</h1>
${sousTitre ? `<p class="info">${echapper(sousTitre)}</p>` : ''}
${corps}
<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script>
</body></html>`;

  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  return true;
}
