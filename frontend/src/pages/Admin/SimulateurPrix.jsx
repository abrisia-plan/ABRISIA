import React, { useEffect, useState } from 'react';
import { Card, CardContent } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Calculator } from 'lucide-react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const argent = (n) => `${Math.round(n).toLocaleString('fr-CA')} $`;
const prixNombre = (p) => { const m = String(p || '').replace(/\s/g, '').match(/(\d+(?:[.,]\d+)?)\$?/); return m ? parseFloat(m[1].replace(',', '.')) : 0; };

// Calculateur de Noémie : un projet, et le détail du prix ligne par ligne, avec la grille affichée à l'écran
// (même pas encore enregistrée). Même formule que le calculateur du site et le Robot Vendeur.
const SimulateurPrix = ({ grille, forfaits }) => {
  const [type, setType] = useState(grille.types[0]?.type || '');
  const [forfait, setForfait] = useState('complet');
  const [largeur, setLargeur] = useState('30');
  const [profondeur, setProfondeur] = useState('28');
  const [etages, setEtages] = useState('1');
  const [plans, setPlans] = useState([]);
  const [choisis, setChoisis] = useState([]);

  useEffect(() => {
    fetch(`${BACKEND_URL}/api/plan-options`).then(r => r.json())
      .then(d => setPlans((d.data || []).filter(o => o.category === 'plans' && !/^\s*forfait/i.test(o.name || '') && prixNombre(o.price) > 0)))
      .catch(() => {});
  }, []);

  const ligne = grille.types.find(t => t.type === type);
  const f = parseFloat(etages) || 1;
  const surface = (parseFloat(largeur) || 0) * (parseFloat(profondeur) || 0) * f;
  const surfaceMax = Number(ligne?.surface_max) || 0;
  const surfacePrix = surfaceMax > 0 ? Math.min(surface, surfaceMax) : surface;
  const tarif = Number(ligne?.tarifs?.[forfait]) || 0;
  const brut = surfacePrix * tarif;
  const supplementPct = f > 1 ? Number(grille.etages?.[f < 2 ? String(f) : String(Math.min(f, 3))]) || 0 : 0;
  const avecEtages = brut * (1 + supplementPct / 100);
  const minimum = Number(grille.minimums?.[forfait]) || 0;
  const maximum = Number(grille.maximums?.[forfait]) || 0;
  let prix = Math.max(minimum, Math.round(avecEtages));
  if (maximum > 0) prix = Math.min(prix, maximum);
  const options = plans.filter(p => choisis.includes(p.id));
  const totalOptions = options.reduce((s, p) => s + prixNombre(p.price), 0);

  const Ligne = ({ nom, valeur, fort }) => (
    <div className={`flex justify-between gap-3 py-1 ${fort ? 'border-t border-teal-300 mt-1 pt-2 font-bold text-lg text-teal-900' : 'text-sm'}`}>
      <span>{nom}</span><span className="whitespace-nowrap">{valeur}</span>
    </div>
  );

  return (
    <Card className="border-teal-300" data-testid="simulateur-prix">
      <CardContent className="p-4 space-y-4">
        <div>
          <h3 className="font-semibold flex items-center gap-2"><Calculator className="w-5 h-5 text-teal-700" /> Mon calculateur</h3>
          <p className="text-xs text-slate-500">Essayez un projet : le détail du prix s'affiche. Si vous changez un tarif dans la grille, le calcul change tout de suite (même avant d'enregistrer).</p>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-sm">
          <label className="col-span-2 md:col-span-1">Type
            <select value={type} onChange={e => setType(e.target.value)} className="mt-1 w-full rounded-md border border-input bg-white px-2 py-2">
              {grille.types.map(t => <option key={t.type} value={t.type}>{t.type || '(sans nom)'}</option>)}
            </select>
          </label>
          <label className="col-span-2 md:col-span-1">Forfait
            <select value={forfait} onChange={e => setForfait(e.target.value)} className="mt-1 w-full rounded-md border border-input bg-white px-2 py-2">
              {forfaits.map(([cle, nom]) => <option key={cle} value={cle}>{nom}</option>)}
            </select>
          </label>
          <label>Largeur (pi)<Input type="number" value={largeur} onChange={e => setLargeur(e.target.value)} className="mt-1" /></label>
          <label>Profondeur (pi)<Input type="number" value={profondeur} onChange={e => setProfondeur(e.target.value)} className="mt-1" /></label>
          <label className="col-span-2 md:col-span-1">Étages
            <select value={etages} onChange={e => setEtages(e.target.value)} className="mt-1 w-full rounded-md border border-input bg-white px-2 py-2">
              <option value="1">1 étage</option><option value="1.25">1 étage avec mezzanine</option><option value="1.5">1 étage et demi</option><option value="2">2 étages</option><option value="3">3 étages</option>
            </select>
          </label>
        </div>
        {plans.length > 0 && (
          <div className="flex flex-wrap gap-3 text-sm">
            <span className="text-slate-500">Plans à la carte en plus :</span>
            {plans.map(p => (
              <label key={p.id} className="flex items-center gap-1">
                <input type="checkbox" checked={choisis.includes(p.id)} onChange={e => setChoisis(c => (e.target.checked ? [...c, p.id] : c.filter(x => x !== p.id)))} />
                {p.name} ({p.price})
              </label>
            ))}
          </div>
        )}
        <div className="rounded-lg bg-teal-50 border border-teal-200 p-4">
          <Ligne nom={`Surface : ${Math.round(surface).toLocaleString('fr-CA')} pi²${surfaceMax > 0 && surface > surfaceMax ? ` (comptée jusqu'à ${surfaceMax} pi², le maximum du type)` : ''}`} valeur="" />
          <Ligne nom={`${Math.round(surfacePrix).toLocaleString('fr-CA')} pi² × ${tarif} $/pi²`} valeur={argent(brut)} />
          {supplementPct > 0 && <Ligne nom={`Supplément d'étages (+${supplementPct} %)`} valeur={`+ ${argent(avecEtages - brut)}`} />}
          {Math.round(avecEtages) < minimum && <Ligne nom={`Monté au minimum du forfait`} valeur={argent(minimum)} />}
          {maximum > 0 && Math.round(avecEtages) > maximum && <Ligne nom={`Ramené au maximum du forfait`} valeur={argent(maximum)} />}
          <Ligne nom="Prix du forfait" valeur={argent(prix)} />
          {options.map(o => <Ligne key={o.id} nom={`+ ${o.name}`} valeur={argent(prixNombre(o.price))} />)}
          <Ligne nom="Total" valeur={argent(prix + totalOptions)} fort />
          <p className="text-xs text-slate-500 mt-1">Dépôt de 50 % : {argent((prix + totalOptions) / 2)}</p>
        </div>
      </CardContent>
    </Card>
  );
};

export default SimulateurPrix;
