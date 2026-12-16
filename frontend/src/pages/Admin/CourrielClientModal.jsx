import React, { useState, useEffect } from 'react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../../components/ui/dialog';
import { Loader2, Send, Mail, X } from 'lucide-react';
import { useToast } from '../../hooks/use-toast';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// La nuit (20 h à 8 h, heure du Québec), un courriel au client peut attendre 8 h
const estLaNuit = () => {
  const h = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
  return h < 8 || h >= 20;
};

// Guides proposés selon le modèle choisi (on peut toujours cocher ou décocher)
const GUIDES_PAR_MODELE = {
  contact: ['guide_1'],
  soumission: ['guide_2'],
  relance: [],
  contrat: ['guide_2'],
  bienvenue: [],
  preliminaires: [],
  mise_a_jour: [],
  pre_final: [],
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
  // Plans joints (PDF, DWG…) : envoyés avec le courriel, jamais gardés sur le site
  const [fichiers, setFichiers] = useState([]);
  const tailleTotale = fichiers.reduce((s, f) => s + f.size, 0);
  const tropGros = tailleTotale > 35 * 1024 * 1024;
  const ajouterFichiers = (liste) => setFichiers(prev => [...prev, ...Array.from(liste)].slice(0, 10));
  const enleverFichier = (i) => setFichiers(prev => prev.filter((_, j) => j !== i));
  const mo = (n) => `${(n / 1024 / 1024).toFixed(1)} Mo`;

  const headers = () => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${localStorage.getItem('authToken')}`,
  });

  useEffect(() => {
    if (!isOpen || !devis) return;
    setLoading(true);
    setModele(''); setObjet(''); setTexte(''); setChoisis([]); setFichiers([]);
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

  const nuit = estLaNuit();

  const envoyer = async (envoi = 'maintenant') => {
    setSending(true);
    try {
      let res;
      if (fichiers.length) {
        const form = new FormData();
        form.append('objet', objet);
        form.append('texte', texte);
        form.append('guides', JSON.stringify(choisis));
        form.append('modele', modele || '');
        form.append('de', de);
        form.append('envoi', envoi);
        fichiers.forEach(f => form.append('fichiers', f));
        res = await fetch(`${BACKEND_URL}/api/admin/devis/${devis.id}/courriel-fichiers`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` },
          body: form,
        });
      } else {
        res = await fetch(`${BACKEND_URL}/api/admin/devis/${devis.id}/courriel`, {
          method: 'POST',
          headers: headers(),
          body: JSON.stringify({ objet, texte, guides: choisis, modele: modele || null, de, envoi }),
        });
      }
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.detail || "Le courriel n'est pas parti");
      if ((data.message || '').startsWith('Programmé')) {
        toast({ title: '🕗 Courriel programmé', description: data.message });
      } else {
        toast({ title: '✅ Courriel envoyé', description: `Envoyé à ${devis.email}` });
      }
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

            <div>
              <Label htmlFor="courriel-fichiers">5. Joindre des plans (PDF, DWG, DXF, images, ZIP)</Label>
              <input id="courriel-fichiers" type="file" multiple
                accept=".pdf,.dwg,.dxf,.jpg,.jpeg,.png,.webp,.zip"
                onChange={e => { ajouterFichiers(e.target.files); e.target.value = ''; }}
                className="mt-2 block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-teal-700 file:px-4 file:py-2 file:text-white hover:file:bg-teal-800" />
              {fichiers.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm">
                  {fichiers.map((f, i) => (
                    <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 bg-gray-50 rounded px-2 py-1">
                      <span className="truncate">📎 {f.name} <span className="text-gray-500">({mo(f.size)})</span></span>
                      <Button type="button" variant="ghost" size="sm" onClick={() => enleverFichier(i)} aria-label={`Enlever ${f.name}`}>
                        <X className="w-4 h-4" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <p className={`text-xs mt-1 ${tropGros ? 'text-red-700 font-medium' : 'text-gray-500'}`}>
                {fichiers.length ? `Total : ${mo(tailleTotale)} sur 35 Mo maximum.` : 'Jusqu\'à 10 fichiers, 35 Mo au total.'}
                {tropGros && ' Trop gros : envoyez les plans en deux courriels.'}
              </p>
            </div>

            {nuit && (
              <p className="text-sm text-slate-600 pt-4 border-t" data-testid="courriel-nuit">
                Il est la nuit (heure du Québec). Le courriel peut attendre 8 h pour arriver chez {devis.email}.
                {fichiers.length > 0 && ' Avec des fichiers joints, il doit partir maintenant (ou revenez après 8 h).'}
              </p>
            )}
            <div className={`flex flex-wrap gap-3 ${nuit ? 'pt-2' : 'pt-4 border-t'}`}>
              {nuit ? (
                <>
                  <Button onClick={() => envoyer('8h')} disabled={sending || tropGros || fichiers.length > 0 || !objet.trim() || !texte.trim()}
                    className="flex-1 bg-teal-700 hover:bg-teal-800" data-testid="courriel-envoyer-8h">
                    {sending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
                    Envoyer à 8 h
                  </Button>
                  <Button variant="outline" onClick={() => envoyer('maintenant')} disabled={sending || tropGros || !objet.trim() || !texte.trim()}
                    data-testid="courriel-envoyer-maintenant">
                    Envoyer maintenant
                  </Button>
                </>
              ) : (
                <Button onClick={() => envoyer('auto')} disabled={sending || tropGros || !objet.trim() || !texte.trim()}
                  className="flex-1 bg-teal-700 hover:bg-teal-800">
                  {sending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
                  Envoyer à {devis.email}
                </Button>
              )}
              <Button variant="outline" onClick={() => onClose(false)}>Annuler</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default CourrielClientModal;
