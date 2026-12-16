import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Label } from '../../components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { useToast } from '../../hooks/use-toast';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// La case « Paiement » de la fiche du client : à côté du statut, pas un statut.
// Choisir « Dépôt reçu » ou « Payé » note un virement Interac reçu ; le montant vient du « Prix convenu ».
export const CHOIX_PAIEMENT = {
  attente: 'En attente de paiement',
  depot: 'Dépôt reçu (50 %)',
  paye: 'Payé (100 %)',
};

const PaiementsInterac = ({ devisId, prix, paiement = 'attente', onChange }) => {
  const { toast } = useToast();
  const [valeur, setValeur] = useState(paiement);
  const [occupe, setOccupe] = useState(false);

  const changer = async (nouveau) => {
    if (nouveau === valeur) return;
    if (nouveau === 'attente' || (valeur === 'paye')) {
      toast({ title: 'Paiement déjà noté', description: 'Un paiement noté ne s’enlève pas ici.' });
      return;
    }
    if (!prix) {
      toast({ title: 'Prix convenu manquant', description: 'Écrivez d’abord le « Prix convenu » dans la fiche.', variant: 'destructive' });
      return;
    }
    // Payé (100 %) : le prix complet si rien n'est payé, sinon le solde
    const choix = nouveau === 'depot' ? 'depot' : valeur === 'depot' ? 'solde' : 'complet';
    const montant = choix === 'complet' ? prix : prix / 2;
    const quoi = choix === 'complet' ? '100 %' : choix === 'depot' ? 'dépôt de 50 %' : 'solde';
    if (!window.confirm(`Noter un virement Interac reçu de ${montant.toLocaleString('fr-CA')} $ (${quoi}) ?`)) return;
    setOccupe(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/devis/${devisId}/paiement-recu`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` },
        body: JSON.stringify({ choix }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Erreur');
      toast({ title: '💳 ' + data.message });
      setValeur(nouveau);
      if (onChange) onChange(nouveau);
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setOccupe(false);
    }
  };

  return (
    <div>
      <Label className="flex items-center gap-1">Paiement {occupe && <Loader2 className="w-3 h-3 animate-spin" />}</Label>
      <Select value={valeur} onValueChange={changer} disabled={occupe}>
        <SelectTrigger className="mt-1" data-testid="case-paiement"><SelectValue /></SelectTrigger>
        <SelectContent>
          {Object.entries(CHOIX_PAIEMENT).map(([cle, texte]) => (
            <SelectItem key={cle} value={cle}>{texte}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
};

export default PaiementsInterac;
