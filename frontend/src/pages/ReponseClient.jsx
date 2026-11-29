import React, { useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { Textarea } from '../components/ui/textarea';
import { Loader2, Check } from 'lucide-react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// Ce que le client voit après avoir cliqué un bouton dans son courriel (soumission, remerciement).
// Il confirme d'un clic : les logiciels qui ouvrent les liens des courriels ne peuvent pas répondre à sa place.
const TEXTES = {
  envoyer_soumission: { titre: 'Oui, envoyez-moi ma soumission', bouton: 'Confirmer', aide: 'Un changement à nous signaler, ou un autre besoin ? (facultatif)',
    exemple: 'Ex. : J\'aimerais aussi un plan électrique. Le garage pourrait faire 30 pieds de large.' },
  pas_interesse: { titre: 'Non merci, pas pour l\'instant', bouton: 'Envoyer ma réponse', aide: 'Un commentaire ? (facultatif)' },
  preliminaire_ok: { titre: 'Vous approuvez le plan préliminaire', bouton: 'Confirmer', aide: 'Un commentaire ? (facultatif)', exemple: 'Ex. : Tout me convient, merci !' },
  preliminaire_changements: { titre: 'Vous avez des changements', bouton: 'Envoyer mes changements', aide: 'Vos changements',
    exemple: 'Ex. : Agrandir la chambre principale de 2 pieds. Déplacer la porte d\'entrée à gauche.' },
  pret_approbation: { titre: 'Vous êtes prêt à passer en mode approbation', bouton: 'Confirmer', aide: 'Un commentaire ? (facultatif)', exemple: '' },
  approbation_oui: { titre: 'Votre plan vous convient', bouton: 'Oui, j\'approuve mon plan', aide: 'Un commentaire ? (facultatif)', exemple: '' },
  approbation_non: { titre: 'Il manque quelque chose', bouton: 'Envoyer', aide: 'Qu\'est-ce qui manque ?', exemple: 'Ex. : Il manque une fenêtre dans la salle de bain.' },
  accepte: { titre: 'Vous acceptez la soumission', bouton: "Oui, j'accepte", aide: 'Un mot pour nous ? (facultatif)' },
  refuse: { titre: 'Vous ne donnez pas suite pour l\'instant', bouton: 'Confirmer', aide: 'Pouvez-vous nous dire pourquoi ? (facultatif, ça nous aide beaucoup)' },
  question: { titre: 'Vous avez une question', bouton: 'Envoyer ma question', aide: 'Votre question' },
  satisfait: { titre: 'Merci, vous êtes satisfait !', bouton: 'Envoyer', aide: 'Un commentaire ? (facultatif)' },
  insatisfait: { titre: 'Vous n\'êtes pas tout à fait satisfait', bouton: 'Envoyer', aide: 'Qu\'aurions-nous pu mieux faire ? (facultatif)' },
};

const ReponseClient = () => {
  const { id } = useParams();
  const [params] = useSearchParams();
  const choix = params.get('choix');
  const t = params.get('t');
  const info = TEXTES[choix];
  const [message, setMessage] = useState('');
  const [etat, setEtat] = useState('attente');
  const [retour, setRetour] = useState('');

  const envoyer = async () => {
    setEtat('envoi');
    try {
      const res = await fetch(`${BACKEND_URL}/api/devis/reponse/${id}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ t, choix, message }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.detail || 'Erreur');
      setRetour(data.message);
      setEtat('fini');
    } catch (e) {
      setRetour(e.message === 'Lien invalide ou expiré.' ? e.message : "Votre réponse n'a pas pu être envoyée. Réessayez dans une minute, ou répondez simplement à notre courriel.");
      setEtat('erreur');
    }
  };

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-16 bg-stone-50">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-sm border border-stone-200 p-8 space-y-5">
        {!info ? (
          <p className="text-slate-700">Ce lien n'est pas valide. Répondez simplement à notre courriel : nous serons heureux de vous aider.</p>
        ) : etat === 'fini' ? (
          <div className="text-center space-y-4">
            <div className="mx-auto w-14 h-14 rounded-full bg-teal-100 flex items-center justify-center"><Check className="w-7 h-7 text-teal-700" /></div>
            <p className="text-lg text-slate-800">{retour}</p>
            {choix === 'satisfait' && (
              <p className="text-sm text-slate-600">Vous pouvez aussi nous laisser un témoignage sur notre site.</p>
            )}
            <Link to="/" className="text-teal-700 underline">Retour au site Abrisia Plan</Link>
          </div>
        ) : (
          <>
            <h1 className="text-2xl font-bold text-slate-900">{info.titre}</h1>
            <div>
              <label htmlFor="reponse-message" className="text-sm font-medium text-slate-700">{info.aide}</label>
              <Textarea id="reponse-message" value={message} onChange={e => setMessage(e.target.value)} rows={4} className="mt-1 placeholder:text-slate-400"
                placeholder={choix === 'pas_interesse' ? "Ex. : Vous pouvez fermer mon dossier. Ou : relancez-moi au printemps. Ou : il me faudrait plutôt un plan de garage." : info.exemple || ''} />
            </div>
            {etat === 'erreur' && <p className="text-sm text-red-700">{retour}</p>}
            <Button onClick={envoyer} disabled={etat === 'envoi' || (['question', 'preliminaire_changements', 'approbation_non'].includes(choix) && !message.trim())} className="w-full bg-teal-700 hover:bg-teal-800">
              {etat === 'envoi' && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}{info.bouton}
            </Button>
          </>
        )}
      </div>
    </div>
  );
};

export default ReponseClient;
