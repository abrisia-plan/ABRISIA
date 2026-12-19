import React, { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { KeyRound, Loader2 } from 'lucide-react';
import { useToast } from '../../hooks/use-toast';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// Bouton « Mot de passe » de l'en-tête de l'admin : changer son propre mot de passe
const MonMotDePasse = () => {
  const { toast } = useToast();
  const [ouvert, setOuvert] = useState(false);
  const [f, setF] = useState({ actuel: '', nouveau: '', confirmer: '' });
  const [busy, setBusy] = useState(false);

  const envoyer = async (e) => {
    e.preventDefault();
    if (f.nouveau !== f.confirmer) {
      toast({ title: 'Oups', description: 'Les deux nouveaux mots de passe ne sont pas pareils.', variant: 'destructive' });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/auth/me/password`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` },
        body: JSON.stringify({ actuel: f.actuel, nouveau: f.nouveau }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.detail || 'Erreur');
      toast({ title: '🔒 Mot de passe changé', description: 'Utilisez le nouveau à votre prochaine connexion.' });
      setF({ actuel: '', nouveau: '', confirmer: '' });
      setOuvert(false);
    } catch (err) {
      toast({ title: 'Erreur', description: err.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const champ = (cle, label) => (
    <div>
      <Label htmlFor={`mdp-${cle}`}>{label}</Label>
      <Input id={`mdp-${cle}`} type="password" autoComplete={cle === 'actuel' ? 'current-password' : 'new-password'}
        value={f[cle]} onChange={e => setF({ ...f, [cle]: e.target.value })} className="mt-1" required />
    </div>
  );

  return (
    <>
      <Button variant="outline" onClick={() => setOuvert(true)} className="border-slate-300">
        <KeyRound className="w-4 h-4 mr-2" /> Mot de passe
      </Button>
      <Dialog open={ouvert} onOpenChange={setOuvert}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Changer mon mot de passe</DialogTitle></DialogHeader>
          <form onSubmit={envoyer} className="space-y-3">
            {champ('actuel', 'Mot de passe actuel')}
            {champ('nouveau', 'Nouveau mot de passe (10 caractères ou plus)')}
            {champ('confirmer', 'Nouveau mot de passe, encore une fois')}
            <p className="text-xs text-slate-500">Astuce : une petite phrase facile à retenir, par exemple « MonChalet-au-Lac2026 ».</p>
            <Button type="submit" disabled={busy} className="w-full bg-teal-700 hover:bg-teal-800">
              {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />} Changer le mot de passe
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default MonMotDePasse;
