import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Loader2, CheckCircle } from 'lucide-react';
import { EnTete } from './Contrat';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// Les deux boutons du courriel « Votre devis Abrisia » (devis refusé) :
// « Recevoir un autre devis » (ce que le client aimerait changer) ou « Fermer mon dossier ».
// Aucun courriel de confirmation : le message s'affiche ici, et Noémie est avertie dans l'admin.
const AutreDevis = () => {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('t') || '';
  const [choix, setChoix] = useState(searchParams.get('choix') === 'fermer' ? 'fermer' : 'autre');
  const [data, setData] = useState(null);
  const [erreur, setErreur] = useState('');
  const [commentaire, setCommentaire] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [merci, setMerci] = useState('');
  const [probleme, setProbleme] = useState('');

  useEffect(() => {
    fetch(`${BACKEND_URL}/api/devis/autre-devis/${id}?t=${encodeURIComponent(token)}`)
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.detail || 'Lien invalide'); return j; })
      .then(setData)
      .catch((e) => setErreur(e.message || 'Lien invalide ou expiré.'));
  }, [id, token]);

  const envoyer = async (e) => {
    e.preventDefault();
    setEnvoi(true); setProbleme('');
    try {
      const r = await fetch(`${BACKEND_URL}/api/devis/autre-devis/${id}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ t: token, choix, commentaire }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.detail || "Votre demande n'a pas pu être envoyée.");
      setMerci(j.message);
    } catch (err) {
      setProbleme(err.message);
    } finally {
      setEnvoi(false);
    }
  };

  const carte = (contenu) => (
    <div className="min-h-screen pt-24 pb-16 bg-gradient-to-b from-amber-50 to-stone-50 px-4">
      <Helmet>
        <title>Votre devis | Abrisia Plan</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <article className="max-w-xl mx-auto bg-white rounded-2xl shadow-xl border border-stone-200 overflow-hidden">
        <EnTete />
        <div className="px-6 md:px-10 py-8 text-slate-800">{contenu}</div>
      </article>
    </div>
  );

  if (erreur) {
    return carte(<>
      <p className="mb-2">{erreur}</p>
      <p className="text-sm">Utilisez le lien reçu par courriel, ou écrivez-nous à contact@abrisia-plan.ca.</p>
    </>);
  }
  if (!data) return <div className="min-h-screen pt-28 flex justify-center"><Loader2 className="h-8 w-8 animate-spin text-teal-700" /></div>;

  if (merci) {
    return carte(
      <div className="text-center py-4" role="status" data-testid="autre-devis-merci">
        <CheckCircle className="h-12 w-12 text-teal-600 mx-auto mb-4" />
        <p className="text-lg font-semibold text-slate-900">{merci}</p>
      </div>
    );
  }
  if (data.signe) return carte(<p>Votre contrat est déjà signé. Merci !</p>);

  return carte(
    <form onSubmit={envoyer} className="space-y-5">
      {data.numero && <p className="text-sm text-slate-500">Devis no {data.numero}</p>}
      {choix === 'autre' ? (
        <>
          <h1 className="text-2xl font-bold text-slate-900">Dites-nous ce que vous aimeriez changer</h1>
          <textarea value={commentaire} onChange={(e) => setCommentaire(e.target.value)} rows={5} required
            className="w-full rounded-md border border-stone-300 bg-white px-3 py-2" data-testid="autre-devis-commentaire" />
          <button type="submit" disabled={envoi || !commentaire.trim()}
            className="inline-flex items-center gap-2 rounded-full bg-[#0d9488] hover:bg-teal-700 disabled:opacity-50 text-white px-6 py-3 font-semibold" data-testid="autre-devis-envoyer">
            {envoi && <Loader2 className="h-5 w-5 animate-spin" />} Envoyer ma demande de devis
          </button>
        </>
      ) : data.ferme ? (
        <p>Votre dossier est déjà fermé. Merci !</p>
      ) : (
        <>
          <h1 className="text-2xl font-bold text-slate-900">Fermer mon dossier</h1>
          <p>Vous pouvez fermer votre dossier ici.</p>
          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" disabled={envoi}
              className="inline-flex items-center gap-2 rounded-full bg-slate-700 hover:bg-slate-800 disabled:opacity-50 text-white px-6 py-3 font-semibold" data-testid="autre-devis-fermer">
              {envoi && <Loader2 className="h-5 w-5 animate-spin" />} Fermer mon dossier
            </button>
            <button type="button" onClick={() => setChoix('autre')} className="text-sm text-teal-700 underline">
              Recevoir un autre devis
            </button>
          </div>
        </>
      )}
      {probleme && <p className="text-sm text-red-700" role="alert">{probleme}</p>}
    </form>
  );
};

export default AutreDevis;
