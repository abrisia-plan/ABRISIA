import React from 'react';
import { Card, CardContent } from '../../components/ui/card';

// Noms lisibles des pages du site
const NOMS_PAGES = {
  '/': 'Accueil', '/inspiration': 'Inspiration', '/collection': 'Collection', '/devis': 'Demande de devis',
  '/contact': 'Contact', '/a-propos': 'À propos', '/about': 'À propos', '/temoignage': 'Laisser un témoignage',
  '/kit': 'Collection (modèle)', '/espace-pro': 'Espace pro', '/faq': 'FAQ', '/carrieres': 'Carrières',
  '/plans-maison-saguenay-lac-saint-jean': 'Plans maison Saguenay–Lac-Saint-Jean', '/plan-de-chalet': 'Plan de chalet',
  '/mentions-legales': 'Mentions légales', '/politique-confidentialite': 'Politique de confidentialité',
  '/suivi': 'Questionnaire client (lien personnel)', '/feedback': 'Commentaires',
  '/reponse': 'Client : accepter / refuser une soumission',
};
const nomPage = (p) => NOMS_PAGES[p] || NOMS_PAGES[`/${String(p).split('/')[1]}`] || p.replace(/^\//, '').replace(/[-/]/g, ' ') || 'Accueil';

const Barres = ({ lignes, couleur }) => {
  const max = Math.max(1, ...lignes.map(l => l.n));
  if (!lignes.length) return <p className="text-sm text-slate-500">Pas encore de données : elles arrivent avec les prochaines visites.</p>;
  return (
    <div className="space-y-2">
      {lignes.map(l => (
        <div key={l.nom} className="text-sm">
          <div className="flex justify-between gap-2"><span className="truncate">{l.nom}</span><span className="font-semibold">{l.n}</span></div>
          <div className="h-2 bg-stone-100 rounded-full overflow-hidden">
            <div className={`h-full rounded-full ${couleur}`} style={{ width: `${(l.n / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
};

// Graphique des visiteurs (30 jours), provenance et pages les plus vues
// typesSeulement : tableau de l'équipe, qui ne montre que les types de projet demandés
const GraphiquesVisiteurs = ({ data, typesSeulement = false }) => {
  const jours = data.visites_par_jour || [];
  const max = Math.max(1, ...jours.map(j => j.n));
  const total = jours.reduce((s, j) => s + j.n, 0); // pour la description du graphique
  return (
    <div className="space-y-4">
      <Card className="border-stone-200">
        <CardContent className="p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <h3 className="font-semibold text-slate-800">Visiteurs par jour (30 derniers jours)</h3>
            <span className="text-sm text-slate-500">Chaque personne est comptée une seule fois par jour</span>
          </div>
          <div className="flex items-end gap-[2px] h-40" role="img" aria-label={`Graphique : ${total} visiteurs-jours en 30 jours`}>
            {jours.map(j => (
              <div key={j.jour} className="flex-1 h-full flex flex-col justify-end group relative">
                <div className="bg-teal-600 group-hover:bg-teal-800 rounded-t-sm min-h-[2px]" style={{ height: `${(j.n / max) * 100}%` }} />
                <span className="hidden group-hover:block absolute bottom-full left-1/2 -translate-x-1/2 mb-1 whitespace-nowrap bg-slate-800 text-white text-xs rounded px-2 py-1 z-10">
                  {new Date(j.jour + 'T12:00').toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' })} : {j.n}
                </span>
              </div>
            ))}
          </div>
          <div className="flex justify-between text-xs text-slate-500 mt-1">
            <span>il y a 30 jours</span><span>aujourd'hui</span>
          </div>
        </CardContent>
      </Card>

      <div className="grid md:grid-cols-2 gap-4">
        <Card className="border-stone-200">
          <CardContent className="p-6">
            <h3 className="font-semibold text-slate-800 mb-3">D'où viennent les visiteurs</h3>
            <p className="text-xs text-slate-500 -mt-2 mb-3">Une fois par visite (30 derniers jours)</p>
            <Barres lignes={(data.sources || []).map(s => ({ nom: s.nom, n: s.n }))} couleur="bg-amber-500" />
          </CardContent>
        </Card>
        <Card className="border-stone-200">
          <CardContent className="p-6">
            <h3 className="font-semibold text-slate-800 mb-3">Pages les plus vues</h3>
            <p className="text-xs text-slate-500 -mt-2 mb-3">Nombre de fois que la page a été ouverte (30 derniers jours)</p>
            <Barres lignes={(data.pages || []).map(p => ({ nom: nomPage(p.page), n: p.n }))} couleur="bg-teal-600" />
          </CardContent>
        </Card>
      </div>

      <h3 className="font-semibold text-slate-800 pt-2">Ce que les clients demandent le plus (12 derniers mois)</h3>
      <div className="grid md:grid-cols-3 gap-4">
        {[
          ['Options cochées', data.options_populaires, 'bg-indigo-500'],
          ['Types de projet', data.types_populaires, 'bg-emerald-600'],
          ['Forfaits choisis au calculateur', data.forfaits_populaires, 'bg-rose-500'],
        ].filter(([titre]) => !typesSeulement || titre === 'Types de projet').map(([titre, lignes, couleur]) => (
          <Card key={titre} className="border-stone-200">
            <CardContent className="p-6">
              <h4 className="font-semibold text-slate-800 mb-3">{titre}</h4>
              <Barres lignes={lignes || []} couleur={couleur} />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
};

export default GraphiquesVisiteurs;
