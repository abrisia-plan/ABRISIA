import React, { useState } from 'react';
import { Card, CardContent } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Calculator } from 'lucide-react';

const argent = (n) => `${Math.round(n).toLocaleString('fr-CA')} $`;

// Calculateur de Noémie : un projet, et le détail du prix ligne par ligne, avec la grille affichée à l'écran
// (même pas encore enregistrée). Même formule que le calculateur du site et le Robot Vendeur.
const SimulateurPrix = ({ grille, forfaits }) => {
  const [type, setType] = useState(grille.types[0]?.type || '');
  const [forfait, setForfait] = useState('complet');
  const [largeur, setLargeur] = useState('30');
  const [profondeur, setProfondeur] = useState('28');
  const [etages, setEtages] = useState('1');
  // Au choix : largeur × profondeur, ou la superficie totale en pi²
  const [modeSuperficie, setModeSuperficie] = useState(false);
  const [superficie, setSuperficie] = useState('1400');
  const [sousSol, setSousSol] = useState('non');
  const ligne = grille.types.find(t => t.type === type);
  const f = parseFloat(etages) || 1;
  const surface = modeSuperficie ? (parseFloat(superficie) || 0) : (parseFloat(largeur) || 0) * (parseFloat(profondeur) || 0) * f;
  const surfaceMax = Number(ligne?.surface_max) || 0;
  const surfacePrix = surfaceMax > 0 ? Math.min(surface, surfaceMax) : surface;
  const tarif = Number(ligne?.tarifs?.[forfait]) || 0;
  const brut = surfacePrix * tarif;
  const supplementPct = (f > 1 ? Number(grille.etages?.[f < 2 ? String(f) : String(Math.min(f, 3))]) || 0 : 0)
    + (sousSol === 'oui' ? Number(grille.etages?.sous_sol) || 0 : 0);
  const avecEtages = brut * (1 + supplementPct / 100);
  const minimum = Number(grille.minimums?.[forfait]) || 0;
  const maximum = Number(grille.maximums?.[forfait]) || 0;
  let prix = Math.max(minimum, Math.round(avecEtages));
  if (maximum > 0) prix = Math.min(prix, maximum);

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
          <button type="button" onClick={() => setModeSuperficie(m => !m)} className="text-xs text-teal-700 underline">
            {modeSuperficie ? 'Entrer plutôt la largeur et la profondeur' : 'Entrer plutôt la superficie totale (pi²)'}
          </button>
          <p className="text-xs text-slate-500">Essayez un projet : le détail du prix s'affiche. Si vous changez un tarif dans la grille, le calcul change tout de suite (même avant d'enregistrer).</p>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-2 text-sm">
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
          {modeSuperficie ? (
            <label className="col-span-2">Superficie totale (pi²)<Input type="number" value={superficie} onChange={e => setSuperficie(e.target.value)} className="mt-1" /></label>
          ) : (<>
            <label>Largeur (pi)<Input type="number" value={largeur} onChange={e => setLargeur(e.target.value)} className="mt-1" /></label>
            <label>Profondeur (pi)<Input type="number" value={profondeur} onChange={e => setProfondeur(e.target.value)} className="mt-1" /></label>
          </>)}
          <label className="col-span-2 md:col-span-1">Étages
            <select value={etages} onChange={e => setEtages(e.target.value)} className="mt-1 w-full rounded-md border border-input bg-white px-2 py-2">
              <option value="1">Rez-de-chaussée</option><option value="1.25">Rez-de-chaussée avec mezzanine</option><option value="1.5">Rez-de-chaussée et demi-étage</option><option value="2">Rez-de-chaussée et 1 étage</option><option value="3">Rez-de-chaussée et 2 étages</option>
            </select>
          </label>
          <label className="col-span-2 md:col-span-1">Sous-sol
            <select value={sousSol} onChange={e => setSousSol(e.target.value)} className="mt-1 w-full rounded-md border border-input bg-white px-2 py-2">
              <option value="non">Sans sous-sol</option><option value="oui">Avec sous-sol</option>
            </select>
          </label>
        </div>
        <div className="rounded-lg bg-teal-50 border border-teal-200 p-4">
          <Ligne nom={`Surface : ${Math.round(surface).toLocaleString('fr-CA')} pi²${surfaceMax > 0 && surface > surfaceMax ? ` (comptée jusqu'à ${surfaceMax} pi², le maximum du type)` : ''}`} valeur="" />
          <Ligne nom={`${Math.round(surfacePrix).toLocaleString('fr-CA')} pi² × ${tarif} $/pi²`} valeur={argent(brut)} />
          {supplementPct > 0 && <Ligne nom={`Supplément d'étages${sousSol === 'oui' ? ' et sous-sol' : ''} (+${supplementPct} %)`} valeur={`+ ${argent(avecEtages - brut)}`} />}
          {Math.round(avecEtages) < minimum && <Ligne nom={`Monté au minimum du forfait`} valeur={argent(minimum)} />}
          {maximum > 0 && Math.round(avecEtages) > maximum && <Ligne nom={`Ramené au maximum du forfait`} valeur={argent(maximum)} />}
          <Ligne nom="Prix du forfait" valeur={argent(prix)} fort />
          <p className="text-xs text-slate-500 mt-1">Dépôt de 50 % : {argent(prix / 2)}</p>
        </div>
      </CardContent>
    </Card>
  );
};

export default SimulateurPrix;
