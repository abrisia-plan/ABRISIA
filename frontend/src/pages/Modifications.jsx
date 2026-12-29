import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Loader2, CreditCard, Check } from 'lucide-react';
import { argent } from './Contrat';
import { InvitationMeubles } from '../components/DemanderMeubles';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// Lien personnel du courriel « Le prix de vos modifications » : le client voit le prix du plan et des
// modifications, puis paie les deux d'un coup. Le dessin commence seulement une fois payé.
const Modifications = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const t = params.get('t') || '';
  const retour = params.get('paiement') === 'ok';
  const [data, setData] = useState(null);
  const [erreur, setErreur] = useState('');
  const [message, setMessage] = useState('');
  const [adresse, setAdresse] = useState('');
  const [conditions, setConditions] = useState(false);
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    let actif = true;
    let minuterie;
    const charger = async (essais) => {
      try {
        const r = await fetch(`${BACKEND_URL}/api/modifications/${id}?t=${encodeURIComponent(t)}`);
        const j = await r.json();
        if (!actif) return;
        if (!r.ok) { setErreur(j.detail || 'Lien invalide ou expiré.'); return; }
        setData(j);
        setAdresse(j.adresse || '');
        // Retour de la page de paiement : la confirmation peut prendre quelques secondes
        if (retour && !j.paye && essais > 0) minuterie = setTimeout(() => charger(essais - 1), 3000);
      } catch {
        if (!actif) return;
        if (essais > 0) minuterie = setTimeout(() => charger(essais - 1), 5000);
        else setErreur('Le site ne répond pas. Réessayez dans une minute.');
      }
    };
    charger(4);
    return () => { actif = false; clearTimeout(minuterie); };
  }, [id, t, retour]);

  const payer = async () => {
    setEnvoi(true);
    setMessage('');
    try {
      const r = await fetch(`${BACKEND_URL}/api/modifications/${id}/payer`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ t, total: data.total, conditions, project_address: adresse }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(typeof j.detail === 'string' ? j.detail : "Le paiement n'a pas pu démarrer.");
      if (j.paye) window.location.reload();
      else window.location.href = j.url;
    } catch (e) {
      setMessage(e.message);
      setEnvoi(false);
    }
  };

  return (
    <div className="min-h-screen pt-28 pb-16 bg-stone-50 px-4">
      <Helmet>
        <title>Mes modifications | Abrisia Plan</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <div className="max-w-xl mx-auto bg-white rounded-2xl shadow-sm border border-stone-200 p-6 md:p-8 space-y-5 text-slate-800" data-testid="modifications">
        {erreur ? (
          <div className="text-center">
            <p className="mb-2">{erreur}</p>
            <p className="text-sm">Utilisez le lien reçu par courriel, ou écrivez-nous à contact@abrisia-plan.ca.</p>
          </div>
        ) : !data ? (
          <div className="flex justify-center py-10"><Loader2 className="h-8 w-8 animate-spin text-teal-700" /></div>
        ) : data.paye ? (
          <div className="text-center space-y-4" data-testid="modifications-payees">
            <div className="mx-auto w-14 h-14 rounded-full bg-teal-100 flex items-center justify-center"><Check className="w-7 h-7 text-teal-700" /></div>
            <h1 className="text-2xl font-bold">Merci, votre paiement est reçu !</h1>
            <p>Commande {data.commande} : {data.meubles ? `plans de meubles pour la maison ${data.modele}.` : `${data.modele}, avec vos modifications.`}</p>
            <p>Nous commençons à dessiner. {data.meubles ? "Vous recevrez d'abord des plans préliminaires à vérifier, puis vos plans finaux quand vous les aurez approuvés." : "Vous recevrez d'abord un plan préliminaire à vérifier, puis votre plan final quand vous l'aurez approuvé."}</p>
            {data.meubles_pour && <InvitationMeubles onClick={() => navigate(`/collection?meubles=${data.meubles_pour.id}`)} />}
          </div>
        ) : (
          <>
            <h1 className="text-2xl font-bold">{data.meubles ? 'Vos plans de meubles' : 'Votre plan avec vos modifications'}</h1>
            {retour && <p className="rounded-lg bg-teal-50 border border-teal-200 p-3 text-teal-900" role="status">Nous vérifions votre paiement. Ne payez pas une deuxième fois : vous recevrez une confirmation par courriel.</p>}
            <p>Bonjour {data.prenom}, {data.meubles ? `voici le prix des plans de meubles pour votre maison ${data.modele}. Vous achetez les plans, pas les meubles.` : 'voici le prix pour votre projet.'}</p>
            {data.message && <p className="whitespace-pre-wrap">{data.message}</p>}
            <div className="rounded-lg border border-stone-200 divide-y divide-stone-200">
              {!data.meubles && <div className="flex justify-between gap-4 p-3">
                <div>
                  <p className="font-medium">Plan {data.modele}</p>
                  {data.options.length > 0 && <p className="text-sm text-slate-600">{data.options.join(', ')}</p>}
                </div>
                <span className="whitespace-nowrap">{data.plan_deja_paye ? 'Déjà payé' : argent(data.prix_plan)}</span>
              </div>}
              <div className="flex justify-between gap-4 p-3">
                <div>
                  <p className="font-medium">{data.meubles ? 'Plans de meubles' : 'Modifications'}</p>
                  <p className="text-sm text-slate-600 whitespace-pre-wrap">{data.liste}</p>
                </div>
                <span className="whitespace-nowrap">{argent(data.prix_modifications)}</span>
              </div>
              {data.taxes > 0 && (
                <div className="flex justify-between gap-4 p-3"><span>Taxes (TPS + TVQ)</span><span>{argent(data.taxes)}</span></div>
              )}
              <div className="flex justify-between gap-4 p-3 font-bold text-lg"><span>Total</span><span className="text-teal-700" data-testid="modifications-total">{argent(data.total)}</span></div>
            </div>
            <div>
              <label htmlFor="adresse-projet" className="text-sm font-medium">Adresse du projet</label>
              <input id="adresse-projet" value={adresse} onChange={(e) => setAdresse(e.target.value)} maxLength={200}
                placeholder="123, rue des Érables, Alma" className="mt-1 w-full h-10 rounded-md border border-stone-300 bg-white px-3 text-slate-900" />
              <p className="text-xs text-slate-600 mt-1">Votre nom et cette adresse seront inscrits sur votre plan. Pas encore d'adresse ? Laissez la case vide.</p>
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={conditions} onChange={(e) => setConditions(e.target.checked)} data-testid="modifications-conditions" />
              <span>J'accepte les <a href="/conditions-de-vente" target="_blank" rel="noopener noreferrer" className="text-teal-700 underline">conditions de vente</a>.</span>
            </label>
            {message && <p className="text-sm text-red-700" role="alert">{message}</p>}
            {data.en_ligne ? (
              <button type="button" onClick={payer} disabled={envoi || !conditions} data-testid="modifications-payer"
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-teal-700 text-white py-3 font-medium hover:bg-teal-800 disabled:opacity-50">
                {envoi ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />} Payer {argent(data.total)} par carte
              </button>
            ) : <p>Le paiement par carte n'est pas disponible pour l'instant. Répondez à notre courriel et nous vous aiderons.</p>}
            <p className="text-sm text-slate-600">Le dessin commence une fois le paiement reçu. Une question, ou un changement à corriger ? Répondez à notre courriel avant de payer.</p>
          </>
        )}
      </div>
    </div>
  );
};

export default Modifications;
