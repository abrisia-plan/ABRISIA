import React, { useState } from 'react';
import { Armchair, ArrowRight, Loader2 } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Checkbox } from './ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';

// « Demander mes meubles » : les plans des meubles d'une maison de la Collection, aux mesures de cette maison.
// Même parcours que « Personnaliser » : demande gratuite, prix par courriel, paiement, puis dessin.
const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

const PIECES = [
  ['Salle de bain', ['Vanité', 'Lingerie']],
  ['Chambre', ['Lit', 'Garde-robe', 'Commode', 'Table de chevet']],
  ['Salon', ['Bibliothèque', 'Meuble télé']],
  ['Entrée', ['Banc d\'entrée', 'Vestiaire']],
  ['Cuisine et salle à manger', ['Armoires de cuisine', 'Table', 'Banc']],
];

// Même règle dans backend/routes/payments.py (_maison_achetee)
export const estMaison = (modele) =>
  /maison|chalet/i.test(modele?.typeModele || '') || !/meuble|garage|remise|cabanon/i.test(modele?.typeModele || '');

export const LigneMeubles = ({ onClick }) => (
  <p className="text-sm text-gray-600 text-center">
    Envie de meubles faits pour cette maison ?{' '}
    <button type="button" onClick={onClick} className="text-teal-700 font-medium underline underline-offset-2" data-testid="meubles-lien">
      Demandez les plans de vos meubles
    </button>
  </p>
);

export const InvitationMeubles = ({ onClick }) => (
  <div className="bg-teal-50 rounded-lg p-4 mt-4 text-center" data-testid="meubles-invitation">
    <p className="font-semibold text-slate-800">Des meubles faits pour votre maison Abrisia</p>
    <p className="text-sm text-slate-600 mt-1 mb-3">
      Vanité, garde-robe, commode, bibliothèque : demandez les plans de meubles dessinés aux mesures exactes de votre maison.
    </p>
    <Button onClick={onClick} className="bg-teal-700 hover:bg-teal-800" data-testid="meubles-bouton">
      <Armchair className="w-4 h-4 mr-2" /> Demander mes meubles
    </Button>
  </div>
);

const VIDE = { first_name: '', last_name: '', email: '', phone: '', address: '', autre: '', changees: false, mesures: '' };

// modele : { id, name }. Monté seulement quand on ouvre la demande : le formulaire repart vide.
export const DialogueMeubles = ({ modele, onClose }) => {
  const [choix, setChoix] = useState([]);
  const [f, setF] = useState(VIDE);
  const [etat, setEtat] = useState('');
  const [erreur, setErreur] = useState('');
  const champ = (cle) => ({ value: f[cle], onChange: (e) => { const v = e.target.value; setF(x => ({ ...x, [cle]: v })); } });
  const basculer = (m) => setChoix(c => (c.includes(m) ? c.filter(x => x !== m) : [...c, m]));

  const envoyer = async () => {
    if (!choix.length && !f.autre.trim()) return setErreur('Cochez au moins un meuble, ou décrivez-le dans « Autre meuble ou détail ».');
    if (!f.first_name.trim() || !f.last_name.trim() || !f.email.trim()) return setErreur('Remplissez votre prénom, votre nom et votre courriel.');
    if (f.changees && !f.mesures.trim()) return setErreur('Écrivez les mesures qui ont changé.');
    setErreur('');
    setEtat('envoi');
    const lignes = PIECES.map(([piece, meubles]) => [piece, meubles.filter(m => choix.includes(`${piece} : ${m}`))])
      .filter(([, m]) => m.length).map(([piece, m]) => `${piece} : ${m.join(', ')}`);
    if (f.autre.trim()) lignes.push(`Autre meuble ou détail : ${f.autre.trim()}`);
    lignes.push(f.changees ? `Mesures changées pendant la construction : ${f.mesures.trim()}` : 'Mesures : comme sur le plan');
    try {
      const res = await fetch(`${BACKEND_URL}/api/zoho/lead/customize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ first_name: f.first_name.trim(), last_name: f.last_name.trim(), email: f.email.trim(), phone: f.phone,
          project_address: f.address, message: lignes.join('\n'), product_id: modele.id, model_name: modele.name,
          demande_type: 'meubles', source: 'Demander mes meubles' }),
      });
      if (!res.ok) throw new Error();
      setEtat('envoyee');
    } catch {
      setEtat('');
      setErreur('Impossible d\'envoyer la demande. Réessayez.');
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto" data-testid="meubles-modal">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Armchair className="w-5 h-5 text-teal-700" /> {etat === 'envoyee' ? 'Demande envoyée !' : 'Demander mes meubles'}
          </DialogTitle>
        </DialogHeader>
        {etat === 'envoyee' ? (
          <p className="text-slate-700" data-testid="meubles-envoyee">
            Nous regardons vos meubles et envoyons le prix des plans à <strong>{f.email}</strong>. Vous n'avez rien à payer pour l'instant.
          </p>
        ) : (
          <div className="space-y-4 pt-2">
            <div className="bg-teal-50 p-3 rounded-lg text-sm">
              <p className="font-medium">Pour la maison {modele.name}</p>
              <p className="text-gray-600">Votre demande est gratuite et ne vous engage à rien. Nous vous envoyons le prix des plans par courriel. Vous achetez les plans, pas les meubles.</p>
            </div>
            <div className="space-y-3">
              <p className="font-semibold text-sm">Quels meubles voulez-vous ?</p>
              {PIECES.map(([piece, meubles]) => (
                <div key={piece}>
                  <p className="text-sm text-gray-500 mb-1">{piece}</p>
                  <div className="flex flex-wrap gap-x-5 gap-y-2">
                    {meubles.map(m => {
                      const cle = `${piece} : ${m}`;
                      return (
                        <label key={cle} className="flex items-center gap-2 text-sm cursor-pointer py-1">
                          <Checkbox checked={choix.includes(cle)} onCheckedChange={() => basculer(cle)} /> {m}
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <div>
              <Label htmlFor="meubles-autre">Autre meuble ou détail</Label>
              <textarea id="meubles-autre" className="w-full mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm min-h-[60px]"
                placeholder="Ex. : le lit avec des tiroirs, en bois franc" maxLength={2000} {...champ('autre')} />
            </div>
            <div>
              <label className="flex items-start gap-2 text-sm cursor-pointer">
                <Checkbox className="mt-0.5" checked={f.changees} onCheckedChange={(v) => setF(x => ({ ...x, changees: !!v }))} data-testid="meubles-changees" />
                Des mesures ont changé pendant la construction
              </label>
              {f.changees && (
                <textarea aria-label="Mesures changées" className="w-full mt-2 rounded-md border border-input bg-background px-3 py-2 text-sm min-h-[60px]"
                  placeholder="Ex. : la salle de bain fait 8 pi 4 po au lieu de 8 pi" maxLength={2000} data-testid="meubles-mesures" {...champ('mesures')} />
              )}
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              {[['first_name', 'Prénom *', 'text', 'given-name'], ['last_name', 'Nom *', 'text', 'family-name'], ['email', 'Courriel *', 'email', 'email'], ['phone', 'Téléphone', 'tel', 'tel']].map(([cle, nom, type, auto]) => (
                <div key={cle}>
                  <Label htmlFor={`meubles-${cle}`}>{nom}</Label>
                  <Input id={`meubles-${cle}`} type={type} autoComplete={auto} {...champ(cle)} />
                </div>
              ))}
            </div>
            <div>
              <Label htmlFor="meubles-address">Adresse de la maison</Label>
              <Input id="meubles-address" maxLength={200} {...champ('address')} />
              <p className="text-xs text-slate-500 mt-1">Pas encore d'adresse ? Laissez la case vide.</p>
            </div>
            {erreur && <p className="text-sm text-red-600" role="alert" data-testid="meubles-erreur">{erreur}</p>}
            <Button className="w-full bg-teal-700 hover:bg-teal-800" onClick={envoyer} disabled={etat === 'envoi'} data-testid="meubles-envoyer">
              {etat === 'envoi' ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <ArrowRight className="w-4 h-4 mr-2" />}
              Envoyer ma demande
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
