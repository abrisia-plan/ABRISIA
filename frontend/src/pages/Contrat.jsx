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


// « Voir mon devis » (bouton du courriel) : le devis, puis « J'accepte le devis » ou « Je refuse le devis ».
// J'accepte : le contrat s'ouvre en dessous ; il écrit son nom dans l'encadré « Le client » et signe (la facture part par courriel).
// Je refuse : « Demander une révision » ou « Fermer mon dossier » (Noémie est avertie, rien n'est effacé).
const Contrat = () => {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('t') || '';
  const [data, setData] = useState(null);
  const [erreur, setErreur] = useState('');
  const [nom, setNom] = useState('');
  const [accepte, setAccepte] = useState(false);
  const [commentaire, setCommentaire] = useState('');
  // Article 12 : deux cases facultatives (photos de la construction finie ; prénom et ville avec les photos)
  const [photos, setPhotos] = useState(false);
  const [prenomVille, setPrenomVille] = useState(false);
  const [etape, setEtape] = useState(''); // '' : les deux boutons ; 'oui' : le contrat à signer ; 'non' : révision ou fermer
  const [changements, setChangements] = useState('');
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
        body: JSON.stringify({ t: token, choix, nom, accepte, commentaire, photos, prenom_ville: photos && prenomVille }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.detail || 'Votre réponse n\'a pas pu être envoyée.');
      setMessage(j.message);
      await charger();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setEnvoi('');
    }
  };

  // Il refuse : « Demander une révision » (avec ce qu'il aimerait changer) ou « Fermer mon dossier ». Noémie est avertie.
  const repondreRefus = async (choix) => {
    setEnvoi(choix); setMessage('');
    try {
      const r = await fetch(`${BACKEND_URL}/api/devis/autre-devis/${id}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ t: token, choix, commentaire: changements }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.detail || 'Votre réponse n\'a pas pu être envoyée.');
      setEtape('');
      setChangements('');
      setMessage(j.message);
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

  return (
    <div className="min-h-screen pt-24 pb-16 bg-gradient-to-b from-amber-50 to-stone-50 print:bg-white print:pt-0 print:pb-0">
      <Helmet>
        <title>Mon devis | Abrisia Plan</title>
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
              <h1 className="text-3xl font-bold text-slate-900">Votre devis</h1>
              <p className="text-slate-500">Préparé pour {client || data.client.email} · {dateFr(data.date)}</p>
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
                    <div className="rounded-lg border border-stone-200 bg-stone-50/60 p-4 sm:col-span-2">
                      <ul className="space-y-1">
                        {data.groupes.flatMap(g => g.items).map(l => <li key={l} className="flex gap-2"><span className="text-teal-700">✓</span><span>{l}</span></li>)}
                      </ul>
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
                <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded p-3">Le prix sera confirmé dans les 24 heures ouvrables. Vous recevrez un courriel.</p>
              )}
              {data.prix > 0 && !data.taxes_total.inscrite && <p className="text-xs text-slate-500 mt-1">Sans taxes.</p>}
            </section>

            {/* Sa réponse au devis : « J'accepte le devis » ou « Je refuse le devis ». Le contrat s'ouvre seulement s'il accepte. */}
            {!signe && (
              <section className="space-y-4 print:hidden" data-testid="devis-reponse">
                <Titre>Votre réponse</Titre>
                {data.ferme && <p className="text-sm text-amber-800">Votre dossier est fermé. Vous pouvez quand même accepter le devis ici.</p>}
                {!data.ferme && data.refus && <p className="text-sm text-amber-800">Vous nous avez répondu non le {dateFr(data.refus.date)}. Vous pouvez quand même accepter le devis ici.</p>}
                {!(data.prix > 0) && (
                  <p className="text-sm text-amber-900" data-testid="contrat-attente-prix">
                    Vous pourrez accepter le devis ici dès que le prix sera confirmé.
                  </p>
                )}
                {!etape && (
                  <div className="flex flex-wrap gap-3">
                    {data.prix > 0 && (
                      <button type="button" onClick={() => { setEtape('oui'); setMessage(''); }}
                        className="inline-flex items-center gap-2 rounded-full bg-[#0d9488] hover:bg-teal-700 text-white px-6 py-3 font-semibold" data-testid="devis-accepter">
                        <CheckCircle className="h-5 w-5" /> J'accepte le devis
                      </button>
                    )}
                    <button type="button" onClick={() => { setEtape('non'); setMessage(''); }}
                      className="inline-flex items-center gap-2 rounded-full border-2 border-slate-300 text-slate-700 hover:bg-slate-50 px-6 py-3 font-semibold" data-testid="devis-refuser">
                      <X className="h-5 w-5" /> Je refuse le devis
                    </button>
                  </div>
                )}
                {etape === 'non' && (
                  <div className="rounded-xl border-2 border-stone-200 bg-stone-50 p-5 space-y-4" data-testid="devis-refus">
                    <p className="font-semibold text-slate-900">Que souhaitez-vous faire ?</p>
                    <label className="block text-sm">
                      <span className="text-slate-700">Ce que vous aimeriez changer dans le devis</span>
                      <textarea value={changements} onChange={(e) => setChangements(e.target.value)} rows={3}
                        className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 placeholder:text-slate-400"
                        placeholder="Ex. : Pourriez-vous enlever un plan ou revoir le prix ?" data-testid="devis-changements" />
                    </label>
                    <div className="flex flex-wrap gap-3">
                      <button type="button" onClick={() => repondreRefus('autre')} disabled={!!envoi || changements.trim().length < 3}
                        className="inline-flex items-center gap-2 rounded-full bg-slate-700 hover:bg-slate-800 disabled:opacity-50 text-white px-6 py-3 font-semibold" data-testid="devis-revision">
                        {envoi === 'autre' && <Loader2 className="h-5 w-5 animate-spin" />} Demander une révision
                      </button>
                      <button type="button" onClick={() => repondreRefus('fermer')} disabled={!!envoi}
                        className="inline-flex items-center gap-2 rounded-full border-2 border-slate-300 text-slate-700 hover:bg-white disabled:opacity-50 px-6 py-3 font-semibold" data-testid="devis-fermer">
                        {envoi === 'fermer' && <Loader2 className="h-5 w-5 animate-spin" />} Fermer mon dossier
                      </button>
                    </div>
                    <p className="text-xs text-slate-500">Pour une révision, écrivez ce que vous aimeriez changer. Vous recevrez votre nouveau devis dans les 24 heures ouvrables.</p>
                    <button type="button" onClick={() => setEtape('')} className="text-sm text-teal-700 underline">Revenir au devis</button>
                  </div>
                )}
                {message && !etape && <p className="text-sm text-teal-900" role="status">{message}</p>}
              </section>
            )}

            {/* Le contrat : visible seulement quand le client accepte le devis (ou une fois signé) */}
            {(signe || etape === 'oui') && (
              <section data-testid="contrat-texte">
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
            )}

            {(signe || etape === 'oui') && (
              <section className="space-y-4">
                <Titre>Signatures</Titre>
                <div className="grid sm:grid-cols-2 gap-4 text-sm">
                  <div className="rounded-xl border border-stone-200 p-4">
                    <p className="text-slate-500">La prestataire</p>
                    <p className="text-xl italic text-slate-900 mt-2" style={{ fontFamily: 'cursive' }}>Abrisia Plan</p>
                    <div className="border-t border-slate-400 mt-1 pt-1 text-xs text-slate-500">Devis émis le {dateFr(data.date)}</div>
                  </div>
                  <div className={`rounded-xl border p-4 ${signe ? 'border-teal-300 bg-teal-50/60' : 'border-2 border-teal-500 bg-white'}`}>
                    <p className="text-slate-500">Le client {!signe && <span className="text-teal-800 font-medium">· écrivez votre nom complet ici</span>}</p>
                    {signe ? (
                      <p className="text-xl italic mt-2 text-slate-900" style={{ fontFamily: 'cursive' }}>{signe.nom}</p>
                    ) : (
                      <input value={nom} onChange={(e) => setNom(e.target.value)} autoFocus
                        aria-label="Votre nom complet (signature)"
                        className="mt-2 w-full bg-transparent border-0 border-b-2 border-slate-400 focus:border-teal-700 focus:outline-none px-0 py-1 text-xl italic text-slate-900 placeholder:text-slate-300"
                        style={{ fontFamily: 'cursive' }} placeholder={client || 'Prénom Nom'} data-testid="contrat-nom" />
                    )}
                    <div className={`${signe ? 'border-t border-slate-400 ' : ''}mt-1 pt-1 text-xs text-slate-500 flex items-center gap-1`}>
                      {signe ? <><CheckCircle className="h-3.5 w-3.5 text-teal-700" /> Accepté et signé électroniquement le {dateFr(signe.date)}</> : 'Signature électronique'}
                    </div>
                  </div>
                </div>

                {signe ? (
                  <div className="rounded-xl bg-teal-50 border border-teal-200 p-4 text-sm text-teal-900 print:hidden">
                    Merci ! Votre facture vous a été envoyée par courriel.{' '}
                    <Link to={`/facture/${id}?t=${encodeURIComponent(token)}`} className="underline font-medium">Voir ma facture et payer</Link>
                  </div>
                ) : (
                  <div className="rounded-xl border-2 border-teal-200 bg-teal-50/50 p-5 space-y-4 print:hidden">
                    <label className="flex items-start gap-2 text-sm">
                      <input type="checkbox" checked={accepte} onChange={(e) => setAccepte(e.target.checked)} className="mt-1" data-testid="contrat-accepte" />
                      <span>J'ai lu le contrat et je l'accepte. Je comprends que ma signature électronique a la même valeur qu'une signature à la main.</span>
                    </label>
                    <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 space-y-2 text-sm" data-testid="contrat-photos">
                      <p className="font-medium text-slate-700">Facultatif (article 12) : vous pouvez signer sans cocher ces cases.</p>
                      <label className="flex items-start gap-2 text-slate-700">
                        <input type="checkbox" checked={photos} onChange={(e) => { setPhotos(e.target.checked); if (!e.target.checked) setPrenomVille(false); }} className="mt-1" data-testid="contrat-case-photos" />
                        <span>J'accepte qu'Abrisia publie des photos de ma construction finie sur son site et sa page Facebook, sans mon adresse, et revienne la photographier à l'occasion, au fil des saisons, toujours de la rue, sans déranger. Je peux retirer mon accord en tout temps.</span>
                      </label>
                      <label className={`flex items-start gap-2 ${photos ? 'text-slate-700' : 'text-slate-400'}`}>
                        <input type="checkbox" checked={prenomVille} disabled={!photos} onChange={(e) => setPrenomVille(e.target.checked)} className="mt-1" data-testid="contrat-case-prenom" />
                        <span>J'accepte que mon prénom et ma ville accompagnent ces photos.</span>
                      </label>
                    </div>
                    <label className="block text-sm">
                      <span className="text-slate-700">Un commentaire ? (facultatif)</span>
                      <textarea value={commentaire} onChange={(e) => setCommentaire(e.target.value)} rows={2}
                        className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 placeholder:text-slate-400"
                        placeholder="Ex. : Pouvez-vous commencer en janvier ?" data-testid="contrat-commentaire" />
                    </label>
                    <div className="flex flex-wrap items-center gap-3">
                      <button type="button" onClick={() => repondre('accepte')} disabled={!!envoi || !accepte || nom.trim().length < 3}
                        className="inline-flex items-center gap-2 rounded-full bg-[#0d9488] hover:bg-teal-700 disabled:opacity-50 text-white px-6 py-3 font-semibold" data-testid="contrat-signer">
                        {envoi === 'accepte' ? <Loader2 className="h-5 w-5 animate-spin" /> : <PenLine className="h-5 w-5" />} Je signe le contrat
                      </button>
                      <button type="button" onClick={() => setEtape('')} className="text-sm text-teal-700 underline">Revenir au devis</button>
                    </div>
                    {(!accepte || nom.trim().length < 3) && (
                      <p className="text-sm text-slate-600" data-testid="contrat-manque">
                        Pour signer : {[!accepte && 'cochez la case', nom.trim().length < 3 && 'écrivez votre nom complet dans l\'encadré « Le client »'].filter(Boolean).join(' et ')}.
                      </p>
                    )}
                  </div>
                )}
                {message && <p className="text-sm text-teal-900" role="status">{message}</p>}
              </section>
            )}
          </div>
        </article>
      </div>
    </div>
  );
};

export default Contrat;
