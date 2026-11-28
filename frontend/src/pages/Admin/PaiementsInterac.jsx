import React, { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Loader2 } from 'lucide-react';
import { useToast } from '../../hooks/use-toast';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// Dans la fiche du client : noter un virement Interac reçu (dépôt de 50 % ou 100 %, puis le solde).
// Le montant vient du « Prix convenu » : le site écrit le vrai montant, rien n'est deviné.
const PaiementsInterac = ({ devisId, prix, paiements = [] }) => {
  const { toast } = useToast();
  const [occupe, setOccupe] = useState('');
  const [notes, setNotes] = useState(paiements.map(p => p.quoi));
  const depotPaye = notes.includes('Dépôt');
  const soldePaye = notes.includes('Solde');
  if (!prix || soldePaye) return null;

  const noter = async (choix) => {
    const montant = choix === 'complet' ? prix : prix / 2;
    if (!window.confirm(`Noter un virement Interac reçu de ${montant.toLocaleString('fr-CA')} $ (${choix === 'complet' ? '100 %' : choix === 'depot' ? 'dépôt de 50 %' : 'solde'}) ?`)) return;
    setOccupe(choix);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/devis/${devisId}/paiement-recu`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` },
        body: JSON.stringify({ choix }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Erreur');
      toast({ title: '💳 ' + data.message });
      setNotes(prev => [...prev, ...(choix === 'complet' ? ['Dépôt', 'Solde'] : choix === 'depot' ? ['Dépôt'] : ['Solde'])]);
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setOccupe('');
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <span className="text-slate-600">Virement Interac reçu :</span>
      {!depotPaye ? (
        <>
          <Button size="sm" variant="outline" disabled={!!occupe} onClick={() => noter('depot')}>
            {occupe === 'depot' && <Loader2 className="w-3 h-3 mr-1 animate-spin" />} Dépôt 50 % · {(prix / 2).toLocaleString('fr-CA')} $
          </Button>
          <Button size="sm" variant="outline" disabled={!!occupe} onClick={() => noter('complet')}>
            {occupe === 'complet' && <Loader2 className="w-3 h-3 mr-1 animate-spin" />} 100 % · {Number(prix).toLocaleString('fr-CA')} $
          </Button>
        </>
      ) : (
        <Button size="sm" variant="outline" disabled={!!occupe} onClick={() => noter('solde')}>
          {occupe === 'solde' && <Loader2 className="w-3 h-3 mr-1 animate-spin" />} Solde · {(prix / 2).toLocaleString('fr-CA')} $
        </Button>
      )}
    </div>
  );
};

export default PaiementsInterac;
