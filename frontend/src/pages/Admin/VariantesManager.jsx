import React, { useState, useEffect, useCallback } from 'react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Badge } from '../../components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Loader2, Plus, Trash2, Edit, Upload, FileText } from 'lucide-react';
import { useToast } from '../../hooks/use-toast';
import { resolveImageUrl } from '../../services/api';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const entetes = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` });
const VIDE = { name: '', price: '', surface_area: '', bedrooms: '', bathrooms: '', description: '', main_image: '',
  plan_file_url: '', plan_file_name: '', createur_id: '' };

// Variantes d'un modèle de base (ex. « Avec garage », « Sur sous-sol ») : prix, plan PDF, photo.
// Mêmes règles que les modèles : ajoutée par l'équipe = cachée jusqu'à ce que Noémie la publie.
const VariantesManager = ({ kit, admin, membres = [], onClose }) => {
  const { toast } = useToast();
  const [variantes, setVariantes] = useState(null);
  const [form, setForm] = useState(null); // null = liste ; objet = ajout ou modification
  const [occupe, setOccupe] = useState(false);

  const charger = useCallback(async () => {
    const res = await fetch(`${BACKEND_URL}/api/collection/admin/models/${kit.id}/variants`, { headers: entetes() });
    const d = await res.json().catch(() => ({}));
    setVariantes(d.success ? d.data : []);
  }, [kit.id]);
  useEffect(() => { charger(); }, [charger]);

  const televerser = async (fichier, prive) => {
    const fd = new FormData();
    fd.append('file', fichier);
    const res = await fetch(`${BACKEND_URL}/api/admin/${prive ? 'upload-private' : 'upload-image'}`, {
      method: 'POST', headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` }, body: fd,
    });
    const d = await res.json();
    if (!d.success) throw new Error(d.detail || 'Téléversement refusé');
    return prive ? d.file : { url: d.imageUrl };
  };

  const choisirFichier = async (e, prive) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setOccupe(true);
    try {
      const r = await televerser(f, prive);
      setForm(v => (prive ? { ...v, plan_file_url: r.url, plan_file_name: r.filename } : { ...v, main_image: r.url }));
    } catch (err) {
      toast({ title: 'Erreur', description: err.message, variant: 'destructive' });
    } finally { setOccupe(false); }
  };

  const enregistrer = async () => {
    if (!form.name.trim()) { toast({ title: 'Donnez un nom à la variante', variant: 'destructive' }); return; }
    setOccupe(true);
    try {
      const corps = { ...form, price: form.price === '' ? kit.price : Number(form.price),
        bedrooms: form.bedrooms === '' ? null : Number(form.bedrooms), bathrooms: form.bathrooms === '' ? null : Number(form.bathrooms) };
      delete corps.id;
      const url = form.id ? `${BACKEND_URL}/api/collection/admin/models/variants/${form.id}` : `${BACKEND_URL}/api/collection/admin/models/${kit.id}/variants`;
      const res = await fetch(url, { method: form.id ? 'PUT' : 'POST', headers: entetes(), body: JSON.stringify(corps) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.detail || 'Erreur');
      toast({ title: form.id ? 'Variante mise à jour' : (admin ? 'Variante ajoutée' : 'Variante envoyée à Noémie') });
      setForm(null);
      charger();
    } catch (err) {
      toast({ title: 'Erreur', description: err.message, variant: 'destructive' });
    } finally { setOccupe(false); }
  };

  const publier = async (v, visible) => {
    await fetch(`${BACKEND_URL}/api/collection/admin/models/variants/${v.id}`, { method: 'PUT', headers: entetes(), body: JSON.stringify({ is_active: visible }) });
    charger();
  };
  const supprimer = async (v) => {
    if (!window.confirm(`Supprimer la variante « ${v.name} » ?`)) return;
    await fetch(`${BACKEND_URL}/api/collection/admin/models/variants/${v.id}`, { method: 'DELETE', headers: entetes() });
    charger();
  };
  const nomMembre = (id) => (membres.find(m => m.id === id) || {}).nom || '';

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Variantes de « {kit.name} »</DialogTitle></DialogHeader>
        {form ? (
          <div className="space-y-3">
            <div>
              <Label htmlFor="v-nom">Nom de la variante *</Label>
              <Input id="v-nom" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Avec garage, Sur sous-sol, Plus petite…" className="mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="v-prix">Prix (CAD)</Label>
                <Input id="v-prix" inputMode="decimal" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} placeholder={String(kit.price ?? '')} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="v-surface">Surface</Label>
                <Input id="v-surface" value={form.surface_area} onChange={e => setForm({ ...form, surface_area: e.target.value })} placeholder="1 200 pi²" className="mt-1" />
              </div>
              <div>
                <Label htmlFor="v-ch">Chambres</Label>
                <Input id="v-ch" inputMode="numeric" value={form.bedrooms ?? ''} onChange={e => setForm({ ...form, bedrooms: e.target.value })} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="v-sdb">Salles de bain</Label>
                <Input id="v-sdb" inputMode="numeric" value={form.bathrooms ?? ''} onChange={e => setForm({ ...form, bathrooms: e.target.value })} className="mt-1" />
              </div>
            </div>
            <div>
              <Label htmlFor="v-desc">Ce qui change</Label>
              <Input id="v-desc" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Garage simple attenant, fondation sur sous-sol…" className="mt-1" />
            </div>
            <div>
              <Label htmlFor="v-createur">Créé par</Label>
              <select id="v-createur" value={form.createur_id || ''} onChange={e => setForm({ ...form, createur_id: e.target.value })}
                className="mt-1 w-full h-10 rounded-md border border-stone-300 bg-white px-3 text-sm text-gray-900">
                <option value="">— Choisir —</option>
                {membres.map(m => <option key={m.id} value={m.id}>{m.nom}</option>)}
              </select>
            </div>
            <div className="flex flex-wrap gap-4 items-center">
              <label className="inline-flex items-center gap-2 cursor-pointer text-sm border rounded-md px-3 py-2">
                <Upload className="w-4 h-4" /> Photo
                <input type="file" accept="image/*" className="hidden" onChange={e => choisirFichier(e, false)} />
              </label>
              {form.main_image && <img src={resolveImageUrl(form.main_image)} alt="" className="h-14 rounded" />}
              <label className="inline-flex items-center gap-2 cursor-pointer text-sm border rounded-md px-3 py-2">
                <FileText className="w-4 h-4" /> Plan PDF (privé)
                <input type="file" accept="application/pdf" className="hidden" onChange={e => choisirFichier(e, true)} />
              </label>
              {form.plan_file_name && <span className="text-sm text-stone-600">{form.plan_file_name}</span>}
            </div>
            <p className="text-xs text-stone-500">Sans plan PDF, c'est le plan du modèle de base qui sera utilisé. La cartouche se remplit de la même façon.</p>
            <div className="flex gap-2 pt-2">
              <Button onClick={enregistrer} disabled={occupe}>{occupe ? <Loader2 className="w-4 h-4 animate-spin" /> : (admin ? 'Enregistrer' : 'Envoyer à Noémie')}</Button>
              <Button variant="outline" onClick={() => setForm(null)}>Annuler</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-stone-600">Sur le site, « {kit.name} » reste le modèle de base et ses variantes paraissent en dessous, chacune avec son prix.</p>
            {variantes === null ? <Loader2 className="w-6 h-6 animate-spin text-foret" /> : variantes.length === 0 ? (
              <p className="text-sm text-stone-500">Aucune variante pour l'instant.</p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {variantes.map(v => (
                  <li key={v.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
                    <span className="flex-1 min-w-[12rem]">
                      <b>{v.name}</b> · {Number(v.price || 0).toLocaleString('fr-CA')} $
                      {v.createur_id && nomMembre(v.createur_id) && <span className="block text-xs text-stone-500">Créé par {nomMembre(v.createur_id)}</span>}
                    </span>
                    {v.en_attente ? <Badge className="bg-amber-600 text-white">En attente de Noémie</Badge>
                      : !v.is_active ? <Badge variant="secondary">Cachée</Badge> : null}
                    {admin && (v.is_active
                      ? <Button size="sm" variant="outline" onClick={() => publier(v, false)}>Cacher</Button>
                      : <Button size="sm" className="bg-teal-700 hover:bg-teal-800" onClick={() => publier(v, true)}>Publier sur le site</Button>)}
                    {(admin || v.en_attente) && (
                      <Button size="sm" variant="outline" onClick={() => setForm({ ...VIDE, ...v, price: v.price ?? '', bedrooms: v.bedrooms ?? '', bathrooms: v.bathrooms ?? '' })}>
                        <Edit className="w-4 h-4" />
                      </Button>
                    )}
                    {admin && <Button size="sm" variant="ghost" aria-label={`Supprimer ${v.name}`} onClick={() => supprimer(v)}><Trash2 className="w-4 h-4 text-red-600" /></Button>}
                  </li>
                ))}
              </ul>
            )}
            <Button onClick={() => setForm({ ...VIDE })}><Plus className="w-4 h-4 mr-1" /> Ajouter une variante</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default VariantesManager;
