import React, { useState, useEffect, useCallback } from 'react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Badge } from '../../components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Loader2, Plus, Trash2, Edit, FileText } from 'lucide-react';
import { useToast } from '../../hooks/use-toast';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const VIDE = { name: '', description: '', plan_file_url: '', plan_file_name: '' };

const appel = async (chemin, options = {}) => {
  const res = await fetch(API + chemin, { ...options, headers: { ...options.headers, Authorization: `Bearer ${localStorage.getItem('authToken')}` } });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || d.success === false) throw new Error(typeof d.detail === 'string' ? d.detail : 'Ça n\'a pas marché. Réessaie.');
  return d;
};
const json = (method, corps) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });

// Plans des bâtiments montrés à côté de la maison (garage, abri, galerie…) :
// l'acheteur coche ceux qu'il veut, sans changement de prix. Le PDF reste privé jusqu'au paiement.
const BatimentsManager = ({ kit, onClose }) => {
  const { toast } = useToast();
  const [liste, setListe] = useState(null);
  const [form, setForm] = useState(null); // null = liste ; objet = ajout ou modification
  const [occupe, setOccupe] = useState(false);

  const refuser = useCallback((err) => toast({ title: 'Erreur', description: err.message, variant: 'destructive' }), [toast]);
  const charger = useCallback(async () => {
    try { setListe((await appel(`/collection/admin/options?product_id=${kit.id}`)).data); } catch (err) { setListe([]); refuser(err); }
  }, [kit.id, refuser]);
  useEffect(() => { charger(); }, [charger]);

  const faire = async (action) => {
    setOccupe(true);
    try { await action(); } catch (err) { refuser(err); } finally { setOccupe(false); }
  };

  const choisirPdf = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    faire(async () => {
      const corps = new FormData();
      corps.append('file', f);
      const { file } = await appel('/admin/upload-private', { method: 'POST', body: corps });
      setForm(v => ({ ...v, plan_file_url: file.url, plan_file_name: file.filename }));
    });
  };

  const enregistrer = () => {
    if (!form.name.trim()) return toast({ title: 'Écris le nom du plan', variant: 'destructive' });
    if (!form.plan_file_url) return toast({ title: 'Ajoute le PDF de ce plan', variant: 'destructive' });
    const { id, name, description, plan_file_url, plan_file_name } = form;
    const corps = { name, description, plan_file_url, plan_file_name };
    return faire(async () => {
      if (id) await appel(`/collection/admin/options/${id}`, json('PUT', corps));
      else await appel('/collection/admin/options', json('POST', { ...corps, price: 0, is_global: false, product_ids: [kit.id] }));
      setForm(null);
      await charger();
    });
  };
  const montrer = (o) => faire(async () => { await appel(`/collection/admin/options/${o.id}`, json('PUT', { is_active: !o.is_active })); await charger(); });
  const supprimer = (o) => {
    if (!window.confirm(`Supprimer « ${o.name} » ?`)) return;
    faire(async () => { await appel(`/collection/admin/options/${o.id}`, { method: 'DELETE' }); await charger(); });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !occupe && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto" data-testid="batiments">
        <DialogHeader>
          <DialogTitle>Bâtiments à côté de « {kit.name} »</DialogTitle>
          <DialogDescription>L'acheteur coche les plans qu'il veut aussi. C'est inclus : le prix ne change pas.</DialogDescription>
        </DialogHeader>
        {form ? (
          <div className="space-y-3">
            <div>
              <Label htmlFor="b-nom">Nom du plan *</Label>
              <Input id="b-nom" value={form.name} maxLength={120} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Plan du garage" className="mt-1" />
            </div>
            <div>
              <Label htmlFor="b-desc">Ce que c'est</Label>
              <Input id="b-desc" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Garage double, 24 x 24 pi" className="mt-1" />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 cursor-pointer text-sm border rounded-md px-3 py-2">
                <FileText className="w-4 h-4" /> Plan PDF (privé) *
                <input type="file" accept="application/pdf" className="sr-only" onChange={choisirPdf} />
              </label>
              {form.plan_file_name && <span className="text-sm text-stone-600">{form.plan_file_name}</span>}
            </div>
            <p className="text-xs text-stone-500">Seul un acheteur qui a payé et coché ce plan reçoit le PDF. Sa cartouche se remplit comme celle de la maison.</p>
            <div className="flex gap-2 pt-2">
              <Button onClick={enregistrer} disabled={occupe}>{occupe ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Enregistrer'}</Button>
              <Button variant="outline" disabled={occupe} onClick={() => setForm(null)}>Annuler</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {liste === null ? <Loader2 className="w-6 h-6 animate-spin text-foret" /> : liste.length === 0 ? (
              <p className="text-sm text-stone-500">Aucun bâtiment pour l'instant. Ajoute seulement ceux dont le plan est prêt.</p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {liste.map(o => (
                  <li key={o.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
                    <span className="flex-1 min-w-[12rem]">
                      <b>{o.name}</b> · {o.price > 0 ? `${Number(o.price).toLocaleString('fr-CA')} $` : 'Inclus'}
                      {o.description && <span className="block text-xs text-stone-500">{o.description}</span>}
                    </span>
                    {!o.is_active && <Badge variant="secondary">Caché</Badge>}
                    <Button size="sm" variant="outline" disabled={occupe} onClick={() => montrer(o)}>{o.is_active ? 'Cacher' : 'Montrer'}</Button>
                    <Button size="sm" variant="outline" aria-label={`Modifier ${o.name}`} onClick={() => setForm({ ...VIDE, ...o })}><Edit className="w-4 h-4" /></Button>
                    <Button size="sm" variant="ghost" aria-label={`Supprimer ${o.name}`} disabled={occupe} onClick={() => supprimer(o)}><Trash2 className="w-4 h-4 text-red-600" /></Button>
                  </li>
                ))}
              </ul>
            )}
            <Button onClick={() => setForm({ ...VIDE })}><Plus className="w-4 h-4 mr-1" /> Ajouter un bâtiment</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default BatimentsManager;
