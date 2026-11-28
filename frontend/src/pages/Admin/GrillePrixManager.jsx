import React, { useState, useEffect } from 'react';
import { Card, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Loader2, Save, Plus, Trash2, Grid3x3 } from 'lucide-react';
import { useToast } from '../../hooks/use-toast';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const FORFAITS_GRILLE = [
  ['permis', 'Plan pour permis'],
  ['complet', 'Plan complet'],
  ['sur_mesure', 'Sur mesure'],
];
const PI2_PAR_M2 = 10.7639;

// Grille de prix du calculateur : un prix au pi² par type de construction et par forfait,
// un pourcentage en plus selon les étages, et un prix minimum par forfait.
const GrillePrixManager = () => {
  const { toast } = useToast();
  const [grille, setGrille] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`${BACKEND_URL}/api/grille-prix`)
      .then(r => r.json())
      .then(d => setGrille(d.data))
      .catch(() => toast({ title: 'Erreur', description: 'Impossible de charger la grille', variant: 'destructive' }));
  }, []);

  const setTarif = (i, f, v) => setGrille(g => ({
    ...g, types: g.types.map((t, j) => (j === i ? { ...t, tarifs: { ...t.tarifs, [f]: v } } : t)),
  }));
  const setNom = (i, v) => setGrille(g => ({ ...g, types: g.types.map((t, j) => (j === i ? { ...t, type: v } : t)) }));
  const ajouter = () => setGrille(g => ({
    ...g, types: [...g.types, { type: '', tarifs: { permis: 0, complet: 0, sur_mesure: 0 } }],
  }));
  const enlever = (i) => {
    if (window.confirm(`Enlever « ${grille.types[i].type || 'ce type'} » de la grille ?`)) {
      setGrille(g => ({ ...g, types: g.types.filter((_, j) => j !== i) }));
    }
  };

  const enregistrer = async () => {
    setSaving(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/grille-prix`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` },
        body: JSON.stringify({ types: grille.types, etages: grille.etages, minimums: grille.minimums, bases: grille.bases || {}, maximums: grille.maximums || {} }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.detail || 'Erreur');
      setGrille(data.data);
      toast({ title: '✅ Grille enregistrée', description: 'Le calculateur du site utilise maintenant ces prix.' });
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  if (!grille) return <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-teal-700" /></div>;

  const champ = 'w-24 text-right';
  return (
    <div className="space-y-6" data-testid="grille-prix-manager">
      <div>
        <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <Grid3x3 className="w-6 h-6 text-teal-700" /> Grille de prix du calculateur
        </h2>
        <p className="text-gray-600 mt-1">
          Prix = <strong>prix de base du forfait</strong> + <strong>pieds carrés × prix au pi²</strong> du type de construction,
          + supplément selon les étages (jamais sous le prix minimum). Le client voit son estimation sur la page de devis,
          et le Robot Devis utilise la même formule pour ses soumissions.
        </p>
        {!grille.configuree && (
          <p className="mt-3 rounded-md bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">
            La grille n'est pas encore enregistrée : le site utilise encore votre tarif général. Elle est remplie avec
            ce tarif comme point de départ. Ajustez les cases, puis cliquez sur « Enregistrer la grille ».
          </p>
        )}
      </div>

      <Card>
        <CardContent className="p-4 space-y-3">
          <h3 className="font-semibold">1. Prix de base de chaque forfait</h3>
          <p className="text-xs text-slate-500">Le montant de départ du forfait. Le prix au pied carré (tableau ci-dessous) s'y ajoute.</p>
          <div className="grid sm:grid-cols-3 gap-3">
            {FORFAITS_GRILLE.map(([f, nom]) => (
              <label key={f} className="flex items-center justify-between gap-3 text-sm bg-gray-50 rounded-md px-3 py-2">
                {nom}
                <span className="flex items-center gap-1">
                  <Input type="number" min="0" step="50" className={champ} value={(grille.bases || {})[f] ?? 0}
                    onChange={ev => setGrille(g => ({ ...g, bases: { ...(g.bases || {}), [f]: ev.target.value } }))} /> $
                </span>
              </label>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4 overflow-x-auto">
          <h3 className="font-semibold mb-2">2. Prix au pied carré, selon le type de construction</h3>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-600">
                <th className="py-2 pr-2">Type de construction</th>
                {FORFAITS_GRILLE.map(([f, nom]) => <th key={f} className="py-2 px-2 text-right">{nom}<br /><span className="font-normal text-xs">$ / pi²</span></th>)}
                <th className="py-2 px-2 text-right">Surface max.<br /><span className="font-normal text-xs">pi² (vide = aucune)</span></th>
                <th />
              </tr>
            </thead>
            <tbody>
              {grille.types.map((t, i) => (
                <tr key={i} className="border-t">
                  <td className="py-2 pr-2 min-w-[200px]">
                    <Input value={t.type} onChange={e => setNom(i, e.target.value)} placeholder="Ex. : Bi-génération" aria-label="Type de construction" />
                  </td>
                  {FORFAITS_GRILLE.map(([f, nom]) => (
                    <td key={f} className="py-2 px-2 text-right">
                      <Input type="number" min="0" step="0.05" className={`${champ} ml-auto`} value={t.tarifs[f]}
                        onChange={e => setTarif(i, f, e.target.value)} aria-label={`${t.type} — ${nom}`} />
                      <span className="text-xs text-slate-400">≈ {(Number(t.tarifs[f] || 0) * PI2_PAR_M2).toFixed(2)} $/m²</span>
                    </td>
                  ))}
                  <td className="py-2 px-2 text-right">
                    <Input type="number" min="0" step="10" className={`${champ} ml-auto`} value={t.surface_max ?? ''} placeholder="—"
                      onChange={e => setGrille(g => ({ ...g, types: g.types.map((x, j) => (j === i ? { ...x, surface_max: e.target.value } : x)) }))}
                      aria-label={`${t.type} — surface maximum`} />
                  </td>
                  <td className="py-2 pl-2">
                    <Button variant="ghost" size="sm" onClick={() => enlever(i)} aria-label={`Enlever ${t.type}`}>
                      <Trash2 className="w-4 h-4 text-red-600" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Button variant="outline" size="sm" className="mt-3" onClick={ajouter}>
            <Plus className="w-4 h-4 mr-1" /> Ajouter un type de construction
          </Button>
        </CardContent>
      </Card>

      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <CardContent className="p-4 space-y-3">
            <h3 className="font-semibold">Supplément selon les étages</h3>
            <p className="text-xs text-slate-500">En plus de la surface de chaque étage. Mettez 0 pour aucun supplément.</p>
            {['1.5', '2', '3'].map(e => (
              <label key={e} className="flex items-center justify-between gap-3 text-sm">
                {e === '1.5' ? '1 étage et demi' : `${e} étages`} : +
                <span className="flex items-center gap-1">
                  <Input type="number" min="0" className={champ} value={grille.etages[e] ?? 0}
                    onChange={ev => setGrille(g => ({ ...g, etages: { ...g.etages, [e]: ev.target.value } }))} /> %
                </span>
              </label>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 space-y-3">
            <h3 className="font-semibold">Prix minimum et maximum par forfait</h3>
            <p className="text-xs text-slate-500">Minimum : les petits projets demandent quand même beaucoup de travail. Maximum : le prix ne dépasse jamais ce montant (0 = pas de maximum).</p>
            {FORFAITS_GRILLE.map(([f, nom]) => (
              <label key={f} className="flex items-center justify-between gap-3 text-sm">
                {nom}
                <span className="flex items-center gap-1">
                  <span className="text-xs text-slate-500">min.</span>
                  <Input type="number" min="0" step="50" className={champ} value={grille.minimums[f] ?? 0} aria-label={`${nom} : minimum`}
                    onChange={ev => setGrille(g => ({ ...g, minimums: { ...g.minimums, [f]: ev.target.value } }))} /> $
                  <span className="text-xs text-slate-500 ml-2">max.</span>
                  <Input type="number" min="0" step="50" className={champ} value={(grille.maximums || {})[f] ?? 0} aria-label={`${nom} : maximum`}
                    onChange={ev => setGrille(g => ({ ...g, maximums: { ...(g.maximums || {}), [f]: ev.target.value } }))} /> $
                </span>
              </label>
            ))}
          </CardContent>
        </Card>
      </div>

      <Button onClick={enregistrer} disabled={saving} className="bg-teal-700 hover:bg-teal-800">
        {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
        Enregistrer la grille
      </Button>
    </div>
  );
};

export default GrillePrixManager;
