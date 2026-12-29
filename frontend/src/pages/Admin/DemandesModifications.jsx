import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Loader2, Send } from 'lucide-react';
import { useToast } from '../../hooks/use-toast';

const URL_API = `${process.env.REACT_APP_BACKEND_URL}/api/admin/modifications`;

const argent = (v) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' }).format(v || 0);

const ETATS = {
  nouvelle: ['1. Donne ton prix', 'bg-amber-100 text-amber-800'],
  prix_envoye: ['2. Prix envoyé, le client n\'a pas encore payé', 'bg-gray-100 text-gray-800'],
  a_dessiner: ['3. Payé : dessine le plan (Préliminaire)', 'bg-green-100 text-green-800'],
  final: ['4. Approuvé par le client (Plan final)', 'bg-teal-100 text-teal-800'],
};

const appel = async (chemin = '', corps) => {
  const res = await fetch(URL_API + chemin, {
    method: corps ? 'PUT' : 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` },
    body: corps && JSON.stringify(corps),
  });
  const d = await res.json();
  if (!res.ok) throw new Error(typeof d.detail === 'string' ? d.detail : 'Vérifie le prix et la liste des modifications.');
  return d;
};

const Demande = ({ d, onChange }) => {
  const { toast } = useToast();
  const [ouvert, setOuvert] = useState(d.etat === 'nouvelle');
  const [prix, setPrix] = useState(d.offre ? String(d.offre.prix) : '');
  const [liste, setListe] = useState(d.offre?.liste || d.demande);
  const [mot, setMot] = useState(d.offre?.message || '');
  const [dejaPaye, setDejaPaye] = useState(d.offre ? d.offre.plan_deja_paye : !d.meubles && !!d.deja_achete);
  const [occupe, setOccupe] = useState(false);
  const [nom, couleur] = ETATS[d.etat];
  const montant = prix.trim() === '' ? NaN : Number(prix.replace(/\s/g, '').replace(',', '.'));
  const paye = d.etat === 'a_dessiner' || d.etat === 'final';

  const faire = async (action) => {
    setOccupe(true);
    try { await action(); await onChange(); } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally { setOccupe(false); }
  };
  const envoyer = () => faire(async () => {
    const r = await appel(`/${d.id}/prix`, { prix: montant, liste, message: mot, plan_deja_paye: dejaPaye });
    toast(r.envoye ? { title: 'Prix envoyé au client' }
      : { title: 'Le courriel n\'est pas parti', description: 'Le prix est gardé. Copie le lien du client et envoie-le-lui toi-même.', variant: 'destructive' });
    if (r.envoye) setOuvert(false);
  });
  const statut = (final) => faire(() => appel(`/${d.id}/statut`, { final }));

  return (
    <Card data-testid="demande-modification">
      <CardContent className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className={`text-xs font-medium rounded-full px-3 py-1 ${couleur}`}>{nom}</span>
          <span className="text-sm text-gray-500">{new Date(`${d.date}Z`).toLocaleDateString('fr-CA', { year: 'numeric', month: 'long', day: 'numeric' })}</span>
          {d.commande && <span className="font-mono text-sm text-teal-700">{d.commande}</span>}
        </div>
        <div>
          <p className="font-semibold text-lg">{d.meubles && 'Meubles pour : '}{d.modele || 'Modèle non précisé'}</p>
          {d.options.length > 0 && <p className="text-sm text-gray-600">Options : {d.options.join(', ')}</p>}
          <p className="text-sm text-gray-600">
            {d.nom} · <a href={`mailto:${d.courriel}`} className="text-teal-700 underline">{d.courriel}</a>{d.telephone && ` · ${d.telephone}`}
          </p>
          <p className="text-sm text-gray-600">Adresse du projet : {d.adresse || 'pas encore donnée'}</p>
        </div>
        <div className="bg-gray-50 rounded-lg p-3 text-sm">
          <p className="text-gray-500">{paye ? d.meubles ? 'Meubles à dessiner :' : 'Modifications à dessiner :' : 'Ce que le client demande :'}</p>
          <p className="whitespace-pre-wrap text-gray-900">{(paye ? d.offre?.liste : d.demande) || 'Aucun détail écrit'}</p>
        </div>

        {paye ? (
          <Button size="sm" variant="outline" disabled={occupe} onClick={() => statut(d.etat !== 'final')}>
            {d.etat === 'final' ? 'Remettre à « Préliminaire »' : 'Le client a approuvé : passer à « Plan final »'}
          </Button>
        ) : !d.plan_trouve ? (
          <p className="text-sm text-red-700">Ce modèle n'est plus dans ta Collection : réponds au client par courriel.</p>
        ) : !ouvert ? (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            {d.offre && <span>{d.meubles ? 'Plans de meubles' : 'Modifications'} : {argent(d.offre.prix)}. Total à payer : <strong>{argent(d.offre.total)}</strong></span>}
            <Button size="sm" variant="outline" onClick={() => setOuvert(true)}>Changer le prix</Button>
          </div>
        ) : (
          <div className="space-y-3 border-t pt-3">
            {d.deja_achete && <p className="text-sm text-teal-800">Ce client a déjà acheté ce plan (commande {d.deja_achete}).</p>}
            <div>
              <Label htmlFor={`liste-${d.id}`}>{d.meubles ? 'Meubles compris' : 'Modifications comprises'} dans ton prix (le client les voit)</Label>
              <Textarea id={`liste-${d.id}`} value={liste} onChange={(e) => setListe(e.target.value)} rows={3} className="mt-1" />
            </div>
            <div>
              <Label htmlFor={`prix-${d.id}`}>Prix des {d.meubles ? 'plans de meubles' : 'modifications'} ($)</Label>
              <Input id={`prix-${d.id}`} inputMode="decimal" value={prix} onChange={(e) => setPrix(e.target.value)} className="mt-1 max-w-[10rem]" />
            </div>
            <div>
              <Label htmlFor={`mot-${d.id}`}>Un mot pour le client (facultatif)</Label>
              <Textarea id={`mot-${d.id}`} value={mot} onChange={(e) => setMot(e.target.value)} rows={2} className="mt-1" />
            </div>
            {!d.meubles && <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={dejaPaye} onChange={(e) => setDejaPaye(e.target.checked)} />
              Il a déjà payé le plan : lui demander seulement les modifications
            </label>}
            {montant >= 0 && (
              <p className="text-sm text-gray-700">
                {d.meubles ? 'Plans de meubles seulement' : dejaPaye ? 'Modifications seulement' : `Plan ${argent(d.prix_plan)} + modifications ${argent(montant)}`} = <strong>{argent((dejaPaye || d.meubles ? 0 : d.prix_plan) + montant)}</strong> avant taxes
              </p>
            )}
            <Button onClick={envoyer} disabled={occupe || !(montant >= 0) || !liste.trim()} className="bg-teal-700 hover:bg-teal-800" data-testid="envoyer-prix">
              {occupe ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />} Envoyer le prix au client
            </Button>
          </div>
        )}
        {!paye && d.lien && <p className="text-xs text-gray-500 break-all">Lien du client : {d.lien}</p>}
      </CardContent>
    </Card>
  );
};

// Les clients qui veulent un plan avec des modifications : ton prix, leur paiement, puis le dessin.
const DemandesModifications = () => {
  const [demandes, setDemandes] = useState(null);
  const [erreur, setErreur] = useState(false);
  const charger = useCallback(() => appel().then((r) => { setDemandes(r.data); setErreur(false); }).catch(() => setErreur(true)), []);
  useEffect(() => { charger(); }, [charger]);

  if (erreur && !demandes) return <p className="text-sm text-red-700">Les demandes de modifications ne se chargent pas. <button type="button" className="underline" onClick={charger}>Réessayer</button></p>;
  if (!demandes?.length) return null;
  return (
    <section className="space-y-3" data-testid="demandes-modifications">
      <div>
        <h3 className="text-xl font-bold text-gray-900">Plans avec modifications et meubles demandés</h3>
        <p className="text-gray-600 text-sm">Commence à dessiner seulement quand c'est payé.</p>
      </div>
      {demandes.map((d) => <Demande key={`${d.id}-${d.etat}`} d={d} onChange={charger} />)}
    </section>
  );
};

export default DemandesModifications;
