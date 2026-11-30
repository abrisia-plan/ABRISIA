import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Loader2, CheckCircle, Printer, PenLine, X } from 'lucide-react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const argent = (n) => `${Number(n || 0).toLocaleString('fr-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;
export const dateFr = (d) => (d ? new Date(d) : new Date()).toLocaleDateString('fr-CA', { day: 'numeric', month: 'long', year: 'numeric' });

// Un titre de section, aux couleurs Abrisia
export const Titre = ({ children }) => (
  <h2 className="text-sm font-semibold uppercase tracking-widest text-[#0d4f4f] border-b border-teal-200 pb-1 mb-3">{children}</h2>
);

// L'en-tête Abrisia (logo sur fond foncé), aussi à l'impression
export const EnTete = ({ droite }) => (
  <header className="bg-[#0d4f4f] text-white px-6 md:px-10 py-7 flex items-center justify-between gap-4" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
    <div className="flex items-center gap-4">
      <img src="/logo-abrisia.jpg" alt="Abrisia" className="h-14 w-14 rounded-full bg-white object-contain" />
      <div>
        <p className="text-2xl font-bold tracking-wide">ABRISIA PLAN</p>
        <p className="text-teal-100 text-sm">contact@abrisia-plan.ca · abrisia-plan.ca</p>
      </div>
    </div>
    {droite}
  </header>
);


// « Voir ma soumission » (bouton du courriel) : sa soumission puis le contrat, sur une seule page.
// En bas : la case « J'ai lu le contrat et je l'accepte », puis « Oui, j'accepte » (avec sa signature) ou « Non »,
// et un commentaire facultatif. Pas de facture ici : elle part par courriel après la signature.
const Contrat = () => {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('t') || '';
  const [data, setData] = useState(null);
  const [erreur, setErreur] = useState('');
  const [nom, setNom] = useState('');
  const [accepte, setAccepte] = useState(false);
  const [commentaire, setCommentaire] = useState('');
  const [non, setNon] = useState(false);
  const [envoi, setEnvoi] = useState('');
  const [message, setMessage] = useState('');

  const charger = () => fetch(`${BACKEND_URL}/api/devis/contrat/${id}?t=${encodeURIComponent(token)}`)
    .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.detail || 'Lien invalide'); return j; })
    .then(setData)
    .catch((e) => setErreur(e.message || 'Lien invalide ou expiré.'));

  // eslint-disable-next-line
  useEffect(() => { charger(); }, [id, token]);

  const repondre = async (choix) => {
    setEnvoi(choix); setMessage('');
    try {
      const r = await fetch(`${BACKEND_URL}/api/devis/contrat/${id}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ t: token, choix, nom, accepte, commentaire }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.detail || 'Votre réponse n\'a pas pu être envoyée.');
      setMessage(j.message);
      setNon(false);
      await charger();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setEnvoi('');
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
  const exemple = non ? "Ex. : Vous pouvez fermer mon dossier. Ou : relancez-moi au printemps. Ou : pourriez-vous revoir le prix ou enlever un plan ?" : 'Ex. : Pouvez-vous commencer en janvier ? J\'aimerais aussi une galerie à l\'avant.';

  return (
    <div className="min-h-screen pt-24 pb-16 bg-gradient-to-b from-amber-50 to-stone-50 print:bg-white print:pt-0 print:pb-0">
      <Helmet>
        <title>Ma soumission | Abrisia Plan</title>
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
          <EnTete />

          <div className="px-6 md:px-10 py-8 space-y-8 text-slate-800">
            <div>
              <h1 className="text-3xl font-bold text-slate-900">Votre soumission</h1>
              <p className="text-slate-500">Préparée pour {client || data.client.email} · {dateFr(data.date)}</p>
            </div>

            <section>
              <Titre>Votre projet</Titre>
              <dl className="space-y-1 text-sm">
                {data.client.adresse && (
                  <div className="grid grid-cols-1 sm:grid-cols-[12rem_1fr]"><dt className="text-slate-500">Adresse du projet</dt><dd>{data.client.adresse}</dd></div>
                )}
                {data.recap.map(([label, valeur]) => (
                  <div key={label} className="grid grid-cols-1 sm:grid-cols-[12rem_1fr]">
                    <dt className="text-slate-500">{label}</dt><dd>{valeur}</dd>
                  </div>
                ))}
                {data.superficie > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-[12rem_1fr]"><dt className="text-slate-500">Superficie</dt><dd>{Number(data.superficie).toLocaleString('fr-CA')} pi²</dd></div>
                )}
              </dl>
            </section>

            {(data.inclus.length > 0 || data.options.length > 0) && (
              <section>
                <Titre>Ce que comprend votre forfait{data.forfait ? ` ${data.forfait}` : ''}</Titre>
                <div className="grid sm:grid-cols-2 gap-4 text-sm">
                  {(data.groupes || []).length > 0 ? (
                    <div className="rounded-lg border border-stone-200 bg-stone-50/60 p-4 space-y-3 sm:col-span-2">
                      {data.groupes.map(g => (
                        <div key={g.titre}>
                          <p className="font-semibold text-slate-900 mb-1">{g.titre}</p>
                          <ul className="space-y-1">
                            {g.items.map(l => <li key={l} className="flex gap-2"><span className="text-teal-700">✓</span><span>{l}</span></li>)}
                          </ul>
                        </div>
                      ))}
                    </div>
                  ) : data.inclus.length > 0 && (
                    <div className="rounded-lg border border-stone-200 bg-stone-50/60 p-4">
                      <ul className="space-y-1">
                        {data.inclus.map(l => <li key={l} className="flex gap-2"><span className="text-teal-700">✓</span><span>{l}</span></li>)}
                      </ul>
                    </div>
                  )}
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
                    <tr className="font-semibold"><td className="py-2">Prix total</td><td className="py-2 text-right text-lg text-[#0d4f4f]">{argent(data.taxes_total.total)}</td></tr>
                    <tr><td className="py-1">Dépôt de 50 % à la signature (ou le prix complet, au choix)</td><td className="py-1 text-right">{argent(data.taxes_depot.total)}</td></tr>
                    <tr><td className="py-1">Solde à l'approbation du plan</td><td className="py-1 text-right">{argent(data.taxes_solde.total)}</td></tr>
                  </tbody>
                </table>
              ) : (
                <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded p-3">Le prix sera confirmé très bientôt. Vous recevrez un courriel.</p>
              )}
              {data.prix > 0 && !data.taxes_total.inscrite && <p className="text-xs text-slate-500 mt-1">Sans taxes.</p>}
            </section>

            <section>
              <Titre>Le contrat</Titre>
              <p className="text-sm text-slate-700 mb-3">Ce contrat est conclu entre <strong>Abrisia Plan</strong>, entreprise individuelle de <strong>Noémie Gaudreault</strong> (la prestataire), et <strong>{client || data.client.email}</strong> (le client).
                Les deux parties conviennent de ce qui suit.</p>
              <div className="text-sm space-y-3">
                {data.conditions.split('\n\n').map((bloc) => {
                  const [titre, ...reste] = bloc.split('\n');
                  return <div key={titre}><p className="font-semibold">{titre}</p><p className="text-slate-700">{reste.join(' ')}</p></div>;
                })}
              </div>
            </section>

            {/* Signatures et réponse */}
            <section className="space-y-4">
              <Titre>Votre réponse</Titre>
              <div className="grid sm:grid-cols-2 gap-4 text-sm">
                <div className="rounded-xl border border-stone-200 p-4">
                  <p className="text-slate-500">Pour Abrisia Plan</p>
                  <p className="text-xl italic text-slate-900 mt-2" style={{ fontFamily: 'cursive' }}>Noémie DG, pour Abrisia Plan</p>
                  <div className="border-t border-slate-400 mt-1 pt-1 text-xs text-slate-500">Dessinatrice en bâtiment · {dateFr(data.date)}</div>
                </div>
                <div className={`rounded-xl border p-4 ${signe ? 'border-teal-300 bg-teal-50/60' : 'border-dashed border-teal-400 bg-teal-50/40'}`}>
                  <p className="text-slate-500">Le client</p>
                  <p className={`text-xl italic mt-2 ${signe ? 'text-slate-900' : 'text-slate-400'}`} style={{ fontFamily: 'cursive' }}>{signe ? signe.nom : (nom || ' ')}</p>
                  <div className="border-t border-slate-400 mt-1 pt-1 text-xs text-slate-500 flex items-center gap-1">
                    {signe ? <><CheckCircle className="h-3.5 w-3.5 text-teal-700" /> Accepté et signé électroniquement le {dateFr(signe.date)}</> : `${client || 'Votre nom'} · à signer ci-dessous`}
                  </div>
                </div>
              </div>

              {signe ? (
                <div className="rounded-xl bg-teal-50 border border-teal-200 p-4 text-sm text-teal-900 print:hidden">
                  Merci ! Votre facture vous a été envoyée par courriel.{' '}
                  <Link to={`/facture/${id}?t=${encodeURIComponent(token)}`} className="underline font-medium">Voir ma facture et payer</Link>
                </div>
              ) : !(data.prix > 0) ? (
                <p className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900 print:hidden" data-testid="contrat-attente-prix">
                  Vous pourrez accepter et signer ici dès que le prix sera confirmé. Nous vous écrivons très bientôt.
                </p>
              ) : (
                <div className="rounded-xl border-2 border-teal-200 bg-teal-50/50 p-5 space-y-4 print:hidden">
                  {data.refus && <p className="text-sm text-amber-800">Vous nous avez répondu non le {dateFr(data.refus.date)}. Vous pouvez quand même accepter la soumission ici.</p>}
                  {!non && (
                    <>
                      <label className="flex items-start gap-2 text-sm">
                        <input type="checkbox" checked={accepte} onChange={(e) => setAccepte(e.target.checked)} className="mt-1" data-testid="contrat-accepte" />
                        <span>J'ai lu le contrat et je l'accepte. Je comprends que ma signature électronique a la même valeur qu'une signature à la main.</span>
                      </label>
                      <label className="block text-sm">
                        <span className="text-slate-700">Votre nom complet (signature)</span>
                        <input value={nom} onChange={(e) => setNom(e.target.value)}
                          className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-lg italic" style={{ fontFamily: 'cursive' }}
                          placeholder="Prénom Nom" data-testid="contrat-nom" />
                      </label>
                    </>
                  )}
                  <label className="block text-sm">
                    <span className="text-slate-700">Un commentaire ? (facultatif)</span>
                    <textarea value={commentaire} onChange={(e) => setCommentaire(e.target.value)} rows={2}
                      className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 placeholder:text-slate-400" placeholder={exemple} data-testid="contrat-commentaire" />
                  </label>
                  {!non ? (
                    <div className="flex flex-wrap gap-3">
                      <button type="button" onClick={() => repondre('accepte')} disabled={!!envoi || !accepte || nom.trim().length < 3}
                        className="inline-flex items-center gap-2 rounded-full bg-[#0d9488] hover:bg-teal-700 disabled:opacity-50 text-white px-6 py-3 font-semibold" data-testid="contrat-signer">
                        {envoi === 'accepte' ? <Loader2 className="h-5 w-5 animate-spin" /> : <PenLine className="h-5 w-5" />} Oui, j'accepte la soumission
                      </button>
                      <button type="button" onClick={() => setNon(true)} disabled={!!envoi}
                        className="inline-flex items-center gap-2 rounded-full border-2 border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50 px-6 py-3 font-semibold" data-testid="contrat-non">
                        <X className="h-5 w-5" /> Non
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-3">
                      <button type="button" onClick={() => repondre('refuse')} disabled={!!envoi}
                        className="inline-flex items-center gap-2 rounded-full bg-slate-700 hover:bg-slate-800 disabled:opacity-50 text-white px-6 py-3 font-semibold" data-testid="contrat-refuser">
                        {envoi === 'refuse' && <Loader2 className="h-5 w-5 animate-spin" />} Envoyer ma réponse
                      </button>
                      <button type="button" onClick={() => setNon(false)} className="text-sm text-teal-700 underline">Revenir à la signature</button>
                    </div>
                  )}
                  {!non && <p className="text-xs text-slate-500">« Oui » demande la case cochée et votre nom.</p>}
                </div>
              )}
              {message && <p className="text-sm text-teal-900" role="status">{message}</p>}
            </section>
          </div>
        </article>
      </div>
    </div>
  );
};

export default Contrat;
