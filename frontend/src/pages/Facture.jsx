import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Loader2, Printer, CreditCard } from 'lucide-react';
import { argent, dateFr, Titre, EnTete } from './Contrat';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// La facture du client (lien du courriel envoyé après la signature) : dépôt de 50 % ou prix complet,
// puis le solde après l'approbation du plan. Paiement par carte (Stripe) ou virement Interac.
const Facture = () => {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('t') || '';
  const sessionPaiement = searchParams.get('paiement') || '';
  const [data, setData] = useState(null);
  const [erreur, setErreur] = useState('');
  const [message, setMessage] = useState('');
  const [paiement, setPaiement] = useState('');

  const charger = () => fetch(`${BACKEND_URL}/api/devis/facture/${id}?t=${encodeURIComponent(token)}`)
    .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.detail || 'Lien invalide'); return j; })
    .then(setData)
    .catch((e) => setErreur(e.message || 'Lien invalide ou expiré.'));

  // Au retour de la page de paiement : on vérifie le paiement auprès du serveur, puis on recharge
  // eslint-disable-next-line
  useEffect(() => {
    const verifier = sessionPaiement
      ? fetch(`${BACKEND_URL}/api/devis/contrat/${id}/paiement?t=${encodeURIComponent(token)}&session_id=${encodeURIComponent(sessionPaiement)}`)
        .then(r => r.json()).then(j => { if (j.paye) setMessage('Merci ! Votre paiement est reçu. Nous commençons vos plans et nous vous écrivons dans les 24 heures ouvrables.'); })
        .catch(() => {})
      : Promise.resolve();
    verifier.finally(charger);
  }, [id, token]);

  const [interac, setInterac] = useState(false);
  const interacEnvoye = async () => {
    setPaiement('interac'); setMessage('');
    try {
      const r = await fetch(`${BACKEND_URL}/api/devis/facture/${id}/interac-envoye`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: token, choix: data?.sorte === 'solde' ? 'solde' : 'depot' }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.detail || 'Erreur');
      setMessage(j.message); setInterac(false);
    } catch (err) {
      setMessage(err.message);
    } finally {
      setPaiement('');
    }
  };

  const payerCarte = async (choix) => {
    setPaiement(choix); setMessage('');
    try {
      const r = await fetch(`${BACKEND_URL}/api/devis/contrat/${id}/payer`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: token, choix }),
      });
      const j = await r.json();
      if (!r.ok || !j.url) throw new Error(j.detail || 'Le paiement par carte n\'est pas disponible.');
      window.location.href = j.url;
    } catch (err) {
      setMessage(err.message);
      setPaiement('');
    }
  };

  if (erreur) {
    return (
      <div className="min-h-screen pt-28 pb-16 bg-gradient-to-b from-amber-50 to-stone-50 px-4">
        <div className="max-w-xl mx-auto bg-white rounded-xl border border-stone-200 p-8 text-center text-slate-700">
          <p className="mb-2">{erreur}</p>
          <p className="text-sm">Utilisez le lien reçu par courriel, ou écrivez-nous à contact@abrisia-plan.ca.</p>
        </div>
      </div>
    );
  }
  if (!data) return <div className="min-h-screen pt-28 flex justify-center"><Loader2 className="h-8 w-8 animate-spin text-teal-700" /></div>;

  const client = `${data.client.prenom} ${data.client.nom}`.trim();
  const solde = data.sorte === 'solde';
  const paye = solde ? data.tout_paye : data.depot_recu;
  const surface = data.superficie > 0 ? ` (${Number(data.superficie).toLocaleString('fr-CA')} pi²)` : '';
  // Ce que comprend le forfait, en mots simples pour le client (ex. « plans prêts pour le permis de la ville, plomberie… »)
  const motsSimples = {
    'Ce que la ville exige pour le permis': 'plans prêts pour le permis de la ville',
    'Équipements et meubles standards': 'équipements et meubles de base',
  };
  const comprend = data.inclus.map((l) => motsSimples[l] || (l.charAt(0).toLowerCase() + l.slice(1)));
  const forfaitNom = data.forfait ? `Forfait ${data.forfait.charAt(0).toUpperCase()}${data.forfait.slice(1)}` : 'Plans';

  return (
    <div className="min-h-screen pt-24 pb-16 bg-gradient-to-b from-amber-50 to-stone-50 print:bg-white print:pt-0 print:pb-0">
      <Helmet>
        <title>Ma facture | Abrisia Plan</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>
      <div className="max-w-3xl mx-auto px-4 print:px-0">
        <div className="flex flex-wrap gap-3 justify-end mb-4 print:hidden">
          <button type="button" onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-full border border-teal-700 text-teal-800 px-4 py-2 text-sm font-medium hover:bg-teal-50">
            <Printer className="h-4 w-4" /> Enregistrer en PDF / imprimer
          </button>
        </div>

        <article className="bg-white rounded-2xl shadow-xl border border-stone-200 overflow-hidden print:shadow-none print:border-0 print:rounded-none" data-testid="facture">
          <EnTete droite={<div className="text-right"><p className="text-2xl font-bold">FACTURE</p><p className="text-teal-100 text-sm">No {data.numero}</p></div>} />
          <div className="px-6 md:px-10 py-8 space-y-6 text-slate-800">
            {message && <p className="rounded-lg bg-teal-50 border border-teal-200 p-3 text-teal-900" role="status">{message}</p>}
            <div className="grid sm:grid-cols-2 gap-6 text-sm">
              <div>
                <Titre>Facturé à</Titre>
                <p className="font-medium">{client}</p>
                <p>{data.client.email}</p>
                {data.client.adresse && <p>{data.client.adresse}</p>}
              </div>
              <div className="sm:text-right">
                <Titre>Date</Titre>
                <p>{dateFr(data.date_facture)}</p>
                {data.tout_paye
                  ? <p className="inline-block mt-2 rounded-full bg-teal-100 text-teal-900 px-3 py-1 font-semibold">PAYÉE EN ENTIER</p>
                  : paye
                    ? <p className="inline-block mt-2 rounded-full bg-teal-100 text-teal-900 px-3 py-1 font-semibold">PAYÉE</p>
                    : <p className="inline-block mt-2 rounded-full bg-amber-100 text-amber-900 px-3 py-1 font-semibold">À payer</p>}
              </div>
            </div>

            <table className="w-full text-sm">
              <thead><tr className="text-left text-slate-500 border-b border-stone-200"><th className="py-2 font-medium">Description</th><th className="py-2 font-medium text-right">Montant</th></tr></thead>
              <tbody>
                <tr><td className="py-2 align-top">
                  <p className="font-medium">{solde ? 'Solde de 50 %' : 'Dépôt de 50 %'} – {forfaitNom}{surface}</p>
                  {comprend.length > 0 && <p className="text-xs text-slate-500 mt-1">Comprend : {comprend.join(', ')}.</p>}
                  {data.options.length > 0 && <p className="text-xs text-slate-500">Plans à la carte : {data.options.join(', ')}.</p>}
                  <p className="text-xs text-slate-500">
                    Prix total du plan : {argent(data.taxes_total.total)}.{' '}
                    {solde ? 'Le dépôt de 50 % est déjà payé.' : `Solde de ${argent(data.taxes_solde.total)} à l'approbation de votre plan.`}
                  </p>
                </td><td className="py-2 text-right align-top">{argent(solde ? data.taxes_solde.total : data.taxes_depot.total)}</td></tr>
                <tr className="border-t-2 border-[#0d4f4f] text-lg font-bold"><td className="py-3">Total à payer</td><td className="py-3 text-right whitespace-nowrap text-[#0d4f4f]">{argent(solde ? data.taxes_solde.total : data.taxes_depot.total)}</td></tr>
                {!solde && !paye && <tr><td className="py-1 text-slate-600">ou le prix complet, en une fois</td><td className="py-1 text-right text-slate-600">{argent(data.taxes_total.total)}</td></tr>}
              </tbody>
            </table>
            {!data.taxes_total.inscrite && <p className="text-xs text-slate-500">Sans taxes.</p>}

            {!data.tout_paye && !paye && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-5 space-y-3" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                <p className="font-semibold text-slate-900">Comment payer</p>
                {data.carte && (
                  <div className="print:hidden">
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => payerCarte(solde ? 'solde' : 'depot')} disabled={!!paiement} data-testid="payer-carte"
                        className="inline-flex items-center gap-2 rounded-full bg-[#0d9488] hover:bg-teal-700 disabled:opacity-50 text-white px-5 py-3 font-semibold">
                        {paiement && paiement !== 'complet' ? <Loader2 className="h-5 w-5 animate-spin" /> : <CreditCard className="h-5 w-5" />}
                        {solde ? `Payer par carte · solde ${argent(data.taxes_solde.total)}` : `Payer par carte · dépôt ${argent(data.taxes_depot.total)}`}
                      </button>
                      {!solde && (
                        <button type="button" onClick={() => payerCarte('complet')} disabled={!!paiement} data-testid="payer-complet"
                          className="inline-flex items-center gap-2 rounded-full border-2 border-[#0d4f4f] text-[#0d4f4f] hover:bg-teal-50 disabled:opacity-50 px-5 py-3 font-semibold">
                          {paiement === 'complet' ? <Loader2 className="h-5 w-5 animate-spin" /> : <CreditCard className="h-5 w-5" />} Payer par carte · prix complet {argent(data.taxes_total.total)}
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1">Paiement par carte sécurisé : votre carte ne passe jamais par notre site.</p>
                    <p className="text-sm font-medium mt-3">Ou :</p>
                  </div>
                )}
                {/* Interac : un bouton qui ouvre les étapes, avec les infos à copier, puis « J'ai envoyé mon virement » */}
                <div className="print:hidden">
                  {!interac ? (
                    <button type="button" onClick={() => setInterac(true)} data-testid="payer-interac"
                      className="inline-flex items-center gap-2 rounded-full bg-[#0d4f4f] hover:bg-teal-900 text-white px-5 py-3 font-semibold">
                      Payer par virement Interac · {argent(solde ? data.taxes_solde.total : data.taxes_depot.total)}
                    </button>
                  ) : (
                    <div className="rounded-lg bg-white border border-amber-200 p-4 space-y-2 text-sm" data-testid="etapes-interac">
                      <p className="font-semibold">Dans l'application de votre banque, envoyez un virement Interac :</p>
                      {[['Destinataire', 'contact@abrisia-plan.ca'],
                        ['Montant', `${(solde ? data.taxes_solde.total : data.taxes_depot.total).toFixed(2)} $`],
                        ['Message', `${client} – facture ${data.numero}`]].map(([nomChamp, valeur]) => (
                        <div key={nomChamp} className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-1">
                          <span><span className="text-slate-500">{nomChamp} : </span><strong>{valeur}</strong></span>
                          <button type="button" onClick={() => { navigator.clipboard?.writeText(valeur); setMessage(`${nomChamp} copié.`); }}
                            className="text-xs text-teal-700 underline">Copier</button>
                        </div>
                      ))}
                      {!solde && <p className="text-xs text-slate-500">Vous préférez payer le prix complet ? Envoyez {argent(data.taxes_total.total)}.</p>}
                      <p className="text-xs text-slate-500">Le dépôt automatique est activé : pas de question de sécurité.</p>
                      <button type="button" onClick={interacEnvoye} disabled={paiement === 'interac'} data-testid="interac-envoye"
                        className="inline-flex items-center gap-2 rounded-full bg-[#0d9488] hover:bg-teal-700 disabled:opacity-50 text-white px-5 py-2 font-semibold">
                        {paiement === 'interac' && <Loader2 className="h-4 w-4 animate-spin" />} J'ai envoyé mon virement
                      </button>
                    </div>
                  )}
                </div>
                <div className="hidden print:block">
                  {data.paiement.split('\n').map(l => <p key={l} className="text-sm">{l.replace('le numéro de la facture', `le numéro ${data.numero}`)}</p>)}
                </div>
                <p className="text-sm text-slate-700">{solde
                  ? 'Nous vous enverrons votre plan final dans un délai d\'un jour ouvrable après la réception de votre paiement.'
                  : 'Dès la réception de votre paiement, votre dessinatrice communique avec vous.'}</p>
              </div>
            )}
            <p className="text-sm print:hidden"><Link to={`/contrat/${id}?t=${encodeURIComponent(token)}`} className="text-teal-700 underline">Voir mon contrat signé</Link></p>
            <p className="text-center text-sm text-slate-500">Merci de votre confiance !</p>
          </div>
        </article>
      </div>
    </div>
  );
};

export default Facture;
