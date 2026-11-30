import React, { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Textarea } from '../../components/ui/textarea';
import { Loader2, Phone } from 'lucide-react';
import { useToast } from '../../hooks/use-toast';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// « Préparer l'appel » : le plan d'appel du client (présentation, questions qui manquent, démarches, prix, fin).
// Les réponses écrites pendant l'appel vont dans le dossier.
const PreparerAppel = ({ devisId }) => {
  const { toast } = useToast();
  const [plan, setPlan] = useState(null);
  const [reponses, setReponses] = useState({});
  const [notes, setNotes] = useState('');
  const [occupe, setOccupe] = useState(false);
  const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` });

  const ouvrir = async () => {
    setOccupe(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/devis/${devisId}/appel`, { headers: headers() });
      const d = await res.json();
      if (!res.ok) throw new Error(d.detail || 'Erreur');
      setPlan(d.data); setReponses({}); setNotes('');
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setOccupe(false);
    }
  };

  const enregistrer = async () => {
    setOccupe(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/devis/${devisId}/appel`, {
        method: 'POST', headers: headers(),
        body: JSON.stringify({ reponses: plan.questions.map((q, i) => ({ question: q, reponse: reponses[i] || '' })), notes }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.detail || 'Erreur');
      toast({ title: '✅ ' + d.message });
      setPlan(null);
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setOccupe(false);
    }
  };

  if (!plan) {
    return (
      <Button variant="outline" onClick={ouvrir} disabled={occupe} className="border-teal-300 text-teal-800" data-testid="preparer-appel">
        {occupe ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Phone className="w-4 h-4 mr-2" />} Préparer l'appel
      </Button>
    );
  }

  const Titre = ({ children }) => <p className="font-semibold text-teal-900 mt-3">{children}</p>;
  return (
    <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-4 text-sm space-y-1" data-testid="plan-appel">
      <p className="text-base font-bold text-slate-900">📞 Appel {plan.client}{plan.projet ? ` — ${plan.projet.toLowerCase()}` : ''}</p>
      <p className="text-slate-700">
        {plan.telephone && <>Téléphone : <a href={`tel:${plan.telephone}`} className="text-teal-700 underline">{plan.telephone}</a> · </>}
        Courriel : {plan.email}{plan.ville ? ` · ${plan.ville}` : ''}
      </p>
      {plan.dejaRecu.length > 0 && (<><Titre>Ce qu'on sait déjà</Titre>{plan.dejaRecu.map(l => <p key={l} className="text-slate-600">• {l}</p>)}</>)}
      <Titre>Présentation</Titre>
      {plan.presentation.map(l => <p key={l}>{l}</p>)}
      <Titre>Questions (seulement ce qui manque)</Titre>
      {plan.questions.map((q, i) => (
        <div key={q} className="space-y-1">
          <p>{i + 1}. {q}</p>
          <Textarea rows={1} value={reponses[i] || ''} onChange={e => setReponses(r => ({ ...r, [i]: e.target.value }))} placeholder="Réponse" className="bg-white" />
        </div>
      ))}
      <Titre>Ses démarches</Titre>
      {plan.demarches.map(l => <p key={l}>• {l}</p>)}
      <Titre>Le prix</Titre>
      <p>{plan.prix}</p>
      <Titre>Pour finir</Titre>
      <p>{plan.fin}</p>
      <Titre>Autres notes (visite, date, adresse…)</Titre>
      <Textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} className="bg-white" />
      <div className="flex flex-wrap justify-end gap-6 pt-3">
        <Button variant="outline" onClick={() => setPlan(null)}>Fermer</Button>
        <Button onClick={enregistrer} disabled={occupe} className="bg-teal-700 hover:bg-teal-800" data-testid="enregistrer-appel">
          {occupe && <Loader2 className="w-4 h-4 mr-2 animate-spin" />} Enregistrer dans le dossier
        </Button>
      </div>
    </div>
  );
};

export default PreparerAppel;
