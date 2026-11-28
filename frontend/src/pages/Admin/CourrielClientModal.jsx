import React, { useState, useEffect } from 'react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Loader2, Send, Mail } from 'lucide-react';
import { useToast } from '../../hooks/use-toast';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// Guides proposés selon le modèle choisi (on peut toujours cocher ou décocher)
const GUIDES_PAR_MODELE = {
  contact: ['guide_1'],
  soumission: ['guide_1'],
  relance: [],
  contrat: ['guide_2'],
  revision_recue: [],
  revision_prete: [],
  plans_finaux: ['guide_3'],
  paiement: [],
  merci: [],
};

// Bouton « Envoyer un courriel » de la fiche du client : modèle pré-rédigé, guides en liens, aperçu modifiable
const CourrielClientModal = ({ isOpen, onClose, devis, onSent }) => {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [modeles, setModeles] = useState([]);
  const [guides, setGuides] = useState([]);
  const [expediteurs, setExpediteurs] = useState([]);
  const [de, setDe] = useState('contact');
  const [modele, setModele] = useState('');
  const [objet, setObjet] = useState('');
  const [texte, setTexte] = useState('');
  const [choisis, setChoisis] = useState([]);

  const headers = () => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${localStorage.getItem('authToken')}`,
  });

  useEffect(() => {
    if (!isOpen || !devis) return;
    setLoading(true);
    setModele(''); setObjet(''); setTexte(''); setChoisis([]);
    fetch(`${BACKEND_URL}/api/admin/devis/${devis.id}/courriel/modeles`, { headers: headers() })
      .then(res => res.json())
      .then(data => {
        setModeles(data.data?.modeles || []);
        setGuides(data.data?.guides || []);
        setExpediteurs(data.data?.expediteurs || []);
      })
      .catch(() => toast({ title: 'Erreur', description: 'Impossible de charger les modèles', variant: 'destructive' }))
      .finally(() => setLoading(false));
  }, [isOpen, devis]);

  const choisirModele = (m) => {
    setModele(m.key);
    setObjet(m.objet);
    setTexte(m.texte);
    setChoisis(GUIDES_PAR_MODELE[m.key] || []);
  };

  const basculerGuide = (key) =>
    setChoisis(prev => (prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]));

  const envoyer = async () => {
    setSending(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/devis/${devis.id}/courriel`, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ objet, texte, guides: choisis, modele: modele || null, de }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.detail || "Le courriel n'est pas parti");
      toast({ title: '✅ Courriel envoyé', description: `Envoyé à ${devis.email}` });
      onSent && onSent();
      onClose(false);
    } catch (e) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setSending(false);
    }
  };

  if (!devis) return null;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto" data-testid="courriel-client-modal">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Mail className="w-5 h-5 text-teal-700" />
            Courriel à {devis.prenom} {devis.nom}
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-teal-700" /></div>
        ) : (
          <div className="space-y-4">
            {expediteurs.length > 0 && (
              <div>
                <Label htmlFor="courriel-de">Signé par :</Label>
                <select id="courriel-de" value={de} onChange={e => setDe(e.target.value)}
                  className="mt-1 w-full rounded-md border border-input bg-white px-3 py-2 text-sm">
                  {expediteurs.map(x => <option key={x.key} value={x.key}>{x.signature.split('\n')[0]}</option>)}
                </select>
                <p className="text-xs text-gray-500 mt-1">Le courriel part toujours de contact@abrisia-plan.ca, et la réponse du client y revient.</p>
              </div>
            )}
            <div>
              <Label>1. Choisissez un modèle (ou écrivez votre propre courriel)</Label>
              <div className="flex flex-wrap gap-2 mt-2">
                {modeles.map(m => (
                  <Button key={m.key} type="button" size="sm"
                    variant={modele === m.key ? 'default' : 'outline'}
                    className={modele === m.key ? 'bg-teal-700 hover:bg-teal-800' : ''}
                    onClick={() => choisirModele(m)}>
                    {m.label}
                  </Button>
                ))}
              </div>
            </div>

            <div>
              <Label htmlFor="courriel-objet">2. Objet</Label>
              <Input id="courriel-objet" value={objet} onChange={e => setObjet(e.target.value)} className="mt-1" />
            </div>

            <div>
              <Label htmlFor="courriel-texte">3. Texte (modifiable ; une ligne vide sépare deux paragraphes)</Label>
              <Textarea id="courriel-texte" value={texte} onChange={e => setTexte(e.target.value)} rows={10} className="mt-1" />
              <p className="text-xs text-gray-500 mt-1">Signature ajoutée à la fin : « Au plaisir, {(expediteurs.find(x => x.key === de) || {}).signature || 'Abrisia Plan'} »</p>
            </div>

            <div>
              <Label>4. Guides à joindre (en liens)</Label>
              <div className="grid sm:grid-cols-2 gap-2 mt-2">
                {guides.map(g => (
                  <label key={g.key} className="flex items-center gap-2 text-sm cursor-pointer">
                    <input type="checkbox" checked={choisis.includes(g.key)} onChange={() => basculerGuide(g.key)} />
                    {g.nom}
                  </label>
                ))}
              </div>
            </div>

            <div className="flex gap-3 pt-4 border-t">
              <Button onClick={envoyer} disabled={sending || !objet.trim() || !texte.trim()}
                className="flex-1 bg-teal-700 hover:bg-teal-800">
                {sending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
                Envoyer à {devis.email}
              </Button>
              <Button variant="outline" onClick={() => onClose(false)}>Annuler</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default CourrielClientModal;
