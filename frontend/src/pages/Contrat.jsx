import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Loader2, CheckCircle, Printer, PenLine, CreditCard } from 'lucide-react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const argent = (n) => `${Number(n || 0).toLocaleString('fr-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;
const dateFr = (d) => (d ? new Date(d) : new Date()).toLocaleDateString('fr-CA', { day: 'numeric', month: 'long', year: 'numeric' });

// Un titre de section, aux couleurs Abrisia
const Titre = ({ children }) => (
  <h2 className="text-sm font-semibold uppercase tracking-widest text-teal-800 border-b border-teal-200 pb-1 mb-3">{children}</h2>
);

// Page du lien personnel envoyé avec le courriel « Contrat » :
// le contrat à lire et signer en ligne, la facture du dépôt et la façon de payer, à enregistrer en PDF
const Contrat = () => {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('t') || '';
  const [data, setData] = useState(null);
  const [erreur, setErreur] = useState('');
  const [nom, setNom] = useState('');
  const [accepte, setAccepte] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [message, setMessage] = useState('');

  const charger = () => fetch(`${BACKEND_URL}/api/devis/contrat/${id}?t=${encodeURIComponent(token)}`)
    .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.detail || 'Lien invalide'); return j; })
    .then(setData)
    .catch((e) => setErreur(e.message || 'Lien invalide ou expiré.'));

  const sessionPaiement = searchParams.get('paiement') || '';
  const [paiement, setPaiement] = useState(false);

  // Au retour de la page de paiement Stripe : on vérifie le paiement auprès du serveur, puis on recharge
  // eslint-disable-next-line
  useEffect(() => {
    const verifier = sessionPaiement
      ? fetch(`${BACKEND_URL}/api/devis/contrat/${id}/paiement?t=${encodeURIComponent(token)}&session_id=${encodeURIComponent(sessionPaiement)}`)
        .then(r => r.json()).then(j => { if (j.paye) setMessage('Merci ! Votre dépôt est payé. Nous commençons vos plans et vous écrivons très bientôt.'); })
        .catch(() => {})
      : Promise.resolve();
    verifier.finally(charger);
  }, [id, token]);

  const payerCarte = async (choix) => {
    setPaiement(true); setMessage('');
    try {
      const r = await fetch(`${BACKEND_URL}/api/devis/contrat/${id}/payer`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: token, choix }),
      });
      const j = await r.json();
      if (!r.ok || !j.url) throw new Error(j.detail || 'Le paiement par carte n\'est pas disponible.');
      window.location.href = j.url;
    } catch (err) {
      setMessage(err.message);
      setPaiement(false);
    }
  };

  const signer = async (e) => {
    e.preventDefault();
    setEnvoi(true); setMessage('');
    try {
      const r = await fetch(`${BACKEND_URL}/api/devis/contrat/${id}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ t: token, nom, accepte }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.detail || 'La signature n\'a pas fonctionné.');
      setMessage(j.message);
      await charger();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setEnvoi(false);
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
  const signe = data.signe;

  return (
    <div className="min-h-screen pt-24 pb-16 bg-gradient-to-b from-amber-50 to-stone-50 print:bg-white print:pt-0 print:pb-0">
      <Helmet>
        <title>Votre contrat | Abrisia Plan</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      <div className="max-w-3xl mx-auto px-4 print:px-0">
        <div className="flex flex-wrap gap-3 justify-end mb-4 print:hidden">
          <button type="button" onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-full border border-teal-700 text-teal-800 px-4 py-2 text-sm font-medium hover:bg-teal-50">
            <Printer className="h-4 w-4" /> Enregistrer en PDF / imprimer
          </button>
        </div>

        <article className="bg-white rounded-2xl shadow-xl border border-stone-200 overflow-hidden print:shadow-none print:border-0 print:rounded-none">
          {/* En-tête Abrisia */}
          <header className="bg-[#0f3d3e] text-white px-6 md:px-10 py-8 flex items-center gap-5 print:bg-[#0f3d3e]" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
            <img src="/logo-abrisia.jpg" alt="Abrisia" className="h-16 w-16 rounded-full bg-white object-contain" />
            <div>
              <p className="text-2xl font-bold tracking-wide">ABRISIA PLAN</p>
              <p className="text-teal-100 text-sm">Plans résidentiels · Saguenay–Lac-Saint-Jean</p>
              <p className="text-teal-100 text-sm">contact@abrisia-plan.ca · abrisia-plan.ca</p>
            </div>
          </header>

          <div className="px-6 md:px-10 py-8 space-y-8 text-slate-800">
            <div>
              <h1 className="text-3xl font-bold text-slate-900">Contrat de services</h1>
              <p className="text-slate-500">Préparé pour {client || data.client.email} · {dateFr(data.facture.date)}</p>
              <p className="text-sm text-slate-700 mt-3">Ce contrat est conclu entre <strong>Abrisia Plan</strong> (la prestataire) et <strong>{client || data.client.email}</strong> (le client).
                Les deux parties conviennent de ce qui suit.</p>
            </div>

            <section className="grid sm:grid-cols-2 gap-6 text-sm">
              <div>
                <Titre>Le client</Titre>
                <p className="font-medium">{client}</p>
                <p>{data.client.email}</p>
                {data.client.telephone && <p>{data.client.telephone}</p>}
              </div>
              <div>
                <Titre>Le prestataire</Titre>
                <p className="font-medium">Abrisia Plan</p>
                <p>Entreprise individuelle de Noémie Dion Gaudreault, dessinatrice en bâtiment</p>
                <p>contact@abrisia-plan.ca</p>
              </div>
            </section>

            <section>
              <Titre>Votre projet</Titre>
              <dl className="space-y-1 text-sm">
                {data.recap.map(([label, valeur]) => (
                  <div key={label} className="grid grid-cols-1 sm:grid-cols-[12rem_1fr]">
                    <dt className="text-slate-500">{label}</dt><dd>{valeur}</dd>
                  </div>
                ))}
              </dl>
            </section>

            {(data.inclus.length > 0 || data.options.length > 0) && (
              <section>
                <Titre>Ce qui est inclus</Titre>
                <div className="grid sm:grid-cols-2 gap-4 text-sm">
                  {data.inclus.map(g => (
                    <div key={g.titre} className="rounded-lg border border-stone-200 bg-stone-50/60 p-4">
                      <p className="font-semibold text-teal-900 mb-2">{g.titre}</p>
                      <ul className="space-y-1">
                        {g.items.map(l => <li key={l} className="flex gap-2"><span className="text-teal-700">✓</span><span>{l}</span></li>)}
                      </ul>
                    </div>
                  ))}
                  {data.options.length > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-4">
                      <p className="font-semibold text-slate-900 mb-2">{data.forfait ? 'Plans à la carte, en plus' : 'Plans à la carte'}</p>
                      <ul className="space-y-1">{data.options.map(o => <li key={o} className="flex gap-2"><span className="text-amber-700">+</span><span>{o}</span></li>)}</ul>
                    </div>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-2">Le chauffage et la ventilation ne sont pas calculés : nous n'en choisissons ni le modèle ni la puissance.</p>
              </section>
            )}

            <section>
              <Titre>Le prix</Titre>
              {data.prix ? (
                <table className="w-full text-sm">
                  <tbody>
                    <tr><td className="py-1">Prix des services</td><td className="py-1 text-right">{argent(data.prix)}</td></tr>
                    {data.taxes_total.inscrite && <>
                      <tr><td className="py-1 text-slate-500">TPS (5 %)</td><td className="py-1 text-right">{argent(data.taxes_total.tps)}</td></tr>
                      <tr><td className="py-1 text-slate-500">TVQ (9,975 %)</td><td className="py-1 text-right">{argent(data.taxes_total.tvq)}</td></tr>
                    </>}
                    <tr className="border-t border-stone-200 font-semibold"><td className="py-2">Total</td><td className="py-2 text-right">{argent(data.taxes_total.total)}</td></tr>
                    <tr><td className="py-1">Dépôt de 50 % à la signature</td><td className="py-1 text-right">{argent(data.taxes_depot.total)}</td></tr>
                    <tr><td className="py-1">Solde à l'approbation de la version pré-finale</td><td className="py-1 text-right">{argent(data.taxes_total.total - data.taxes_depot.total)}</td></tr>
                  </tbody>
                </table>
              ) : (
                <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded p-3">Le prix sera confirmé très bientôt. Vous recevrez un courriel.</p>
              )}
              {data.prix > 0 && !data.taxes_total.inscrite && <p className="text-xs text-slate-500 mt-1">Aucune taxe n'est facturée : Abrisia Plan n'est pas inscrite aux fichiers de la TPS et de la TVQ.</p>}
            </section>

            <section>
              <Titre>Les conditions du contrat</Titre>
              <div className="text-sm space-y-3">
                {data.conditions.split('\n\n').map((bloc) => {
                  const [titre, ...reste] = bloc.split('\n');
                  return <div key={titre}><p className="font-semibold">{titre}</p><p className="text-slate-700">{reste.join(' ')}</p></div>;
                })}
              </div>
            </section>

            {/* Signatures des deux parties */}
            <section className="space-y-4">
              <Titre>Signatures</Titre>
              <div className="grid sm:grid-cols-2 gap-4 text-sm">
                <div className="rounded-xl border border-stone-200 p-4">
                  <p className="text-slate-500">Pour Abrisia Plan</p>
                  <p className="text-xl italic text-slate-900 mt-2" style={{ fontFamily: 'cursive' }}>Noémie Dion Gaudreault</p>
                  <div className="border-t border-slate-400 mt-1 pt-1 text-xs text-slate-500">Dessinatrice en bâtiment · {dateFr(data.facture.date)}</div>
                </div>
                <div className={`rounded-xl border p-4 ${signe ? 'border-teal-300 bg-teal-50/60' : 'border-dashed border-teal-400 bg-teal-50/40'}`}>
                  <p className="text-slate-500">Le client</p>
                  {signe ? (
                    <>
                      <p className="text-xl italic text-slate-900 mt-2" style={{ fontFamily: 'cursive' }}>{signe.nom}</p>
                      <div className="border-t border-slate-400 mt-1 pt-1 text-xs text-slate-500 flex items-center gap-1">
                        <CheckCircle className="h-3.5 w-3.5 text-teal-700" /> Signé électroniquement le {dateFr(signe.date)}
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-xl italic text-slate-400 mt-2" style={{ fontFamily: 'cursive' }}>{nom || '\u00a0'}</p>
                      <div className="border-t border-slate-400 mt-1 pt-1 text-xs text-slate-500">{client || 'Votre nom'} · à signer ci-dessous</div>
                    </>
                  )}
                </div>
              </div>
              {!signe && data.prix > 0 && (
                <form onSubmit={signer} className="rounded-xl border-2 border-teal-200 bg-teal-50/50 p-5 space-y-3 print:hidden">
                  <label className="block text-sm">
                    <span className="text-slate-700">Écrivez votre nom complet pour signer</span>
                    <input value={nom} onChange={(e) => setNom(e.target.value)} required minLength={3}
                      className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-lg italic" style={{ fontFamily: 'cursive' }}
                      placeholder="Prénom Nom" data-testid="contrat-nom" />
                  </label>
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" checked={accepte} onChange={(e) => setAccepte(e.target.checked)} className="mt-1" data-testid="contrat-accepte" />
                    <span>J'ai lu le contrat et je l'accepte. Je comprends que ma signature électronique a la même valeur qu'une signature à la main.</span>
                  </label>
                  <button type="submit" disabled={envoi || !accepte || nom.trim().length < 3}
                    className="inline-flex items-center gap-2 rounded-full bg-teal-800 hover:bg-teal-900 disabled:opacity-50 text-white px-6 py-3 font-semibold" data-testid="contrat-signer">
                    {envoi ? <Loader2 className="h-5 w-5 animate-spin" /> : <PenLine className="h-5 w-5" />} Je signe mon contrat
                  </button>
                </form>
              )}
              {message && <p className="text-sm text-teal-900" role="status">{message}</p>}
            </section>
          </div>
        </article>

        {/* Facture du dépôt : sur sa propre page à l'impression */}
        {data.prix > 0 && (
          <article className="mt-8 bg-white rounded-2xl shadow-xl border border-stone-200 overflow-hidden print:shadow-none print:border-0 print:rounded-none print:mt-0" style={{ breakBefore: 'page' }} data-testid="facture">
            <header className="bg-[#0f3d3e] text-white px-6 md:px-10 py-6 flex items-center justify-between gap-4" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
              <div className="flex items-center gap-4">
                <img src="/logo-abrisia.jpg" alt="Abrisia" className="h-12 w-12 rounded-full bg-white object-contain" />
                <p className="text-xl font-bold tracking-wide">ABRISIA PLAN</p>
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold">FACTURE</p>
                <p className="text-teal-100 text-sm">No {data.facture.numero}</p>
              </div>
            </header>
            <div className="px-6 md:px-10 py-8 space-y-6 text-slate-800">
              <div className="grid sm:grid-cols-2 gap-6 text-sm">
                <div>
                  <Titre>Facturé à</Titre>
                  <p className="font-medium">{client}</p>
                  <p>{data.client.email}</p>
                </div>
                <div className="sm:text-right">
                  <Titre>Date</Titre>
                  <p>{dateFr(data.facture.date)}</p>
                  {data.tout_paye
                    ? <p className="inline-block mt-2 rounded-full bg-teal-100 text-teal-900 px-3 py-1 font-semibold">PAYÉE EN ENTIER</p>
                    : data.depot_recu
                    ? <p className="inline-block mt-2 rounded-full bg-teal-100 text-teal-900 px-3 py-1 font-semibold">PAYÉE</p>
                    : <p className="inline-block mt-2 rounded-full bg-amber-100 text-amber-900 px-3 py-1 font-semibold">À payer</p>}
                </div>
              </div>
              <table className="w-full text-sm">
                <thead><tr className="text-left text-slate-500 border-b border-stone-200"><th className="py-2 font-medium">Description</th><th className="py-2 font-medium text-right">Montant</th></tr></thead>
                <tbody>
                  <tr><td className="py-2">Dépôt de 50 % – plans{data.forfait ? `, forfait ${data.forfait}` : ''}</td><td className="py-2 text-right">{argent(data.depot)}</td></tr>
                  {data.taxes_depot.inscrite && <>
                    <tr><td className="py-1 text-slate-500">TPS (5 %)</td><td className="py-1 text-right">{argent(data.taxes_depot.tps)}</td></tr>
                    <tr><td className="py-1 text-slate-500">TVQ (9,975 %)</td><td className="py-1 text-right">{argent(data.taxes_depot.tvq)}</td></tr>
                  </>}
                  <tr className="border-t-2 border-teal-800 text-lg font-bold"><td className="py-3">Total à payer</td><td className="py-3 text-right text-teal-800">{argent(data.taxes_depot.total)}</td></tr>
                </tbody>
              </table>
              {!data.taxes_depot.inscrite && <p className="text-xs text-slate-500">Aucune taxe facturée : Abrisia Plan n'est pas inscrite aux fichiers de la TPS et de la TVQ.</p>}
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-5" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
                <p className="font-semibold text-slate-900 mb-1">Comment payer</p>
                {data.carte && !data.depot_recu && (
                  <div className="mb-3 print:hidden">
                    {signe ? (
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => payerCarte('depot')} disabled={paiement} data-testid="payer-carte"
                          className="inline-flex items-center gap-2 rounded-full bg-teal-800 hover:bg-teal-900 disabled:opacity-50 text-white px-5 py-3 font-semibold">
                          {paiement ? <Loader2 className="h-5 w-5 animate-spin" /> : <CreditCard className="h-5 w-5" />} Payer le dépôt · {argent(data.taxes_depot.total)}
                        </button>
                        <button type="button" onClick={() => payerCarte('complet')} disabled={paiement} data-testid="payer-complet"
                          className="inline-flex items-center gap-2 rounded-full border-2 border-teal-800 text-teal-900 hover:bg-teal-50 disabled:opacity-50 px-5 py-3 font-semibold">
                          <CreditCard className="h-5 w-5" /> Payer le total · {argent(data.taxes_total.total)}
                        </button>
                      </div>
                    ) : <p className="text-sm text-slate-600">Signez votre contrat plus haut pour pouvoir payer par carte.</p>}
                    <p className="text-xs text-slate-500 mt-1">Paiement sécurisé par Stripe : votre carte ne passe jamais par notre site.</p>
                    <p className="text-sm font-medium mt-3">Ou par virement :</p>
                  </div>
                )}
                {data.paiement.split('\n').map(l => <p key={l} className="text-sm">{l.replace('le numéro de la facture', `le numéro ${data.facture.numero}`)}</p>)}
                <p className="text-sm mt-2 text-slate-700">Montant : <strong>{argent(data.taxes_depot.total)}</strong> pour le dépôt, ou <strong>{argent(data.taxes_total.total)}</strong> si vous préférez tout payer en une fois.</p>
              </div>
              <p className="text-center text-sm text-slate-500">Merci de votre confiance !</p>
            </div>
          </article>
        )}
      </div>
    </div>
  );
};

export default Contrat;
