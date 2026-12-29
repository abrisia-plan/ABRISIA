import React, { useState, useEffect } from 'react';
import { Card, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Loader2, Save, Send, RotateCcw } from 'lucide-react';
import { useToast } from '../../hooks/use-toast';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// La page des courriels : deux grands onglets (Vendeur, Dessinatrices) + les envois automatiques.
// Dans chacun, une rangée d'onglets, un par étape : on clique et on voit seulement ce courriel.
const GROUPES = [
  {
    id: 'vendeur', titre: 'Vendeur', aide: 'Du premier contact jusqu\'au contrat. Le Robot Vendeur part de ces textes.',
    etapes: [
      { titre: '1 · Premier contact', quand: 'Pour répondre à une nouvelle demande : le résumé de sa demande (aucun prix avant le devis) ; son devis suit dans les 24 heures ouvrables.', objet: 'modele_contact_objet', texte: 'modele_contact' },
      { titre: '2 · Devis', quand: 'Préparé tout seul après la demande, à approuver. Bouton : « Voir mon devis » (devis + contrat sur une page).', objet: 'modele_soumission_objet', texte: 'modele_soumission' },
      { titre: '3 · Relance', quand: 'Quand le client ne répond pas.', objet: 'modele_relance_objet', texte: 'modele_relance' },
      { titre: '4 · Discuter du prix', quand: 'Quand le client trouve le prix trop élevé.', objet: 'modele_prix_objet', texte: 'modele_prix' },
      { titre: '5 · Contrat', quand: 'Pour renvoyer le lien du devis et du contrat.', objet: 'modele_contrat_objet', texte: 'modele_contrat' },
      { titre: '6 · Remerciement (non)', quand: 'Quand le client dit non (il a trouvé ailleurs, ce n\'est plus le bon moment…). Le Robot Vendeur le prépare tout seul.', objet: 'modele_remerciement_non_objet', texte: 'modele_remerciement_non' },
    ],
  },
  {
    id: 'dessin', titre: 'Dessinatrices', aide: 'Après le paiement, jusqu\'aux plans finaux. Joignez vos PDF avec « Envoyer un courriel » dans la fiche du client.',
    etapes: [
      { titre: '1 · Premier contact', quand: 'Après le paiement : félicitations, ce qui a été approuvé, on commence le plan préliminaire.', objet: 'modele_bienvenue_objet', texte: 'modele_bienvenue' },
      { titre: '2 · Plan préliminaire', quand: 'Avec le PDF « PRÉLIMINAIRE ». Boutons : « J\'approuve » / « J\'ai des changements ».', objet: 'modele_preliminaires_objet', texte: 'modele_preliminaires' },
      { titre: '3 · Mise à jour', quand: 'À chaque avancement. Bouton : « Je suis prêt à passer en mode approbation ».', objet: 'modele_mise_a_jour_objet', texte: 'modele_mise_a_jour' },
      { titre: '4 · Révision reçue', quand: 'Quand le client demande des changements.', objet: 'modele_revision_recue_objet', texte: 'modele_revision_recue' },
      { titre: '5 · Révision prête', quand: 'Avec la nouvelle version (révisions incluses jusqu\'à l\'approbation).', objet: 'modele_revision_prete_objet', texte: 'modele_revision_prete' },
      { titre: '6 · Plan d\'approbation', quand: 'Boutons : « Oui, il me convient » (la facture du solde part toute seule) / « Non, il manque quelque chose ».', objet: 'modele_pre_final_objet', texte: 'modele_pre_final' },
      { titre: '7 · Plans finaux', quand: 'Après le paiement du solde, sans la mention PRÉLIMINAIRE.', objet: 'modele_plans_finaux_objet', texte: 'modele_plans_finaux' },
      { titre: '8 · Remerciement', quand: 'À la fin. Bouton vers la page Témoignage du site.', objet: 'modele_merci_objet', texte: 'modele_merci' },
      { titre: '9 · Visite photo', quand: 'Facultatif, seulement si le client a coché la case photo au contrat. Bouton dans sa fiche. {date} = la date choisie.', objet: 'modele_avis_photo_objet', texte: 'modele_avis_photo' },
    ],
  },
  {
    id: 'auto', titre: 'Automatiques et facture', aide: 'Ils partent tout seuls, au bon moment.',
    etapes: [
      { titre: 'Confirmation de demande', quand: 'Quand un client remplit le formulaire de devis. Le bouton « Choisir mon rendez-vous » suit cette phrase.', champs: [['confirmation_rappel', 'Phrase avant le bouton de rendez-vous']] },
      { titre: 'Confirmation de contact', quand: 'Quand quelqu\'un écrit par le formulaire de contact : un remerciement (pas la confirmation de devis).', objet: 'contact_confirmation_objet', texte: 'contact_confirmation' },
      { titre: 'Facture', quand: 'Après la signature (dépôt ou 100 %), puis le solde après l\'approbation.', champs: [['facture_objet', 'Objet'], ['facture_texte', 'Facture du dépôt'], ['facture_solde_texte', 'Facture du solde']] },
      { titre: 'Paiement', quand: 'La façon de payer, sur la facture et dans le courriel.', champs: [['contrat_paiement', 'Comment payer']] },
      { titre: 'Contrat', quand: 'Les articles du contrat ({delai} = délai selon le forfait).', champs: [['contrat_conditions', 'Les articles du contrat']] },
      { titre: 'Rappel de paiement', quand: 'Quand une facture n\'est pas encore payée.', objet: 'modele_paiement_objet', texte: 'modele_paiement' },
    ],
  },
  {
    id: 'collection', titre: 'Collection', aide: 'Achat d\'un modèle de la Collection. La facture et les plans partent avec les boutons de la commande (page « Commandes »).',
    etapes: [
      { titre: 'Commande confirmée', quand: 'Part tout seul après la commande, avec le détail et le bouton « Choisir mon rendez-vous ».',
        champs: [['kit_confirmation_objet', 'Objet'], ['kit_confirmation_payee', 'Commande payée par carte'], ['kit_confirmation_facture', 'Commande sans paiement en ligne'], ['kit_confirmation_fin', 'Fin du courriel']] },
      { titre: 'Modifications : demande reçue', quand: 'Part tout seul quand un client envoie sa demande avec « Personnaliser ». {modele} = le modèle.', objet: 'modif_recue_objet', texte: 'modif_recue' },
      { titre: 'Modifications : le prix', quand: 'Bouton « Envoyer le prix au client ». Le détail du prix et le bouton pour payer s\'ajoutent tout seuls.',
        champs: [['modif_prix_objet', 'Objet'], ['modif_prix', 'Texte avant le prix'], ['modif_prix_fin', 'Texte après le bouton pour payer']] },
      { titre: 'Modifications : paiement reçu', quand: 'Part tout seul quand le client a payé le plan et les modifications.', champs: [['modif_payee', 'Texte'], ['modif_fin', 'Fin du courriel']] },
      { titre: 'Meubles : invitation', quand: 'S\'ajoute au courriel « Commande confirmée » quand le client a acheté une maison, avec le bouton « Demander mes meubles ». {modele} = la maison.', champs: [['meubles_invitation', 'Texte']] },
      { titre: 'Meubles : demande reçue', quand: 'Part tout seul quand un client envoie « Demander mes meubles ». {modele} = la maison.', objet: 'meubles_recue_objet', texte: 'meubles_recue' },
      { titre: 'Meubles : le prix', quand: 'Bouton « Envoyer le prix au client ». Le détail du prix et le bouton pour payer s\'ajoutent tout seuls.',
        champs: [['meubles_prix_objet', 'Objet'], ['meubles_prix', 'Texte avant le prix'], ['meubles_prix_fin', 'Texte après le bouton pour payer']] },
      { titre: 'Meubles : paiement reçu', quand: 'Part tout seul quand le client a payé les plans de ses meubles.', champs: [['meubles_payee', 'Texte']] },
      { titre: 'Facture', quand: 'Bouton « Envoyer la facture » de la commande. {modele} = le modèle.', objet: 'collection_facture_objet', texte: 'collection_facture' },
      { titre: 'Plans du modèle', quand: 'Bouton « Envoyer les plans » de la commande (les plans à cartouche remplie sont joints). {modele} = le modèle.', objet: 'collection_plans_objet', texte: 'collection_plans' },
    ],
  },
  {
    id: 'site', titre: 'Textes du site', aide: 'Les phrases ajoutées au site. Enregistrez : le site les affiche à la prochaine visite.',
    etapes: [
      { titre: 'Bande dorée', quand: 'En haut de chaque page (une phrase par ligne, elles changent toutes seules).',
        champs: [['site_bandes_haut', 'Bande du haut'], ['site_pied_texte', 'Phrase du bas de page']] },
      { titre: 'Page devis', quand: 'Sous le titre, à côté du forfait Sur mesure et sous le bouton d\'envoi.',
        champs: [['site_devis_confiance', 'Phrase de confiance'], ['site_devis_rdv', 'Phrase sur le rendez-vous'], ['site_sur_mesure_phrase', 'Forfait Sur mesure'],
          ['site_rassure_titre', 'Titre sous le bouton'], ['site_rassure_texte', 'Révisions'], ['site_construction', 'Pendant la construction']] },
      { titre: 'Après la demande', quand: 'Le client arrive sur l\'agenda de rendez-vous juste après l\'envoi de sa demande de devis.',
        champs: [['site_merci_titre', 'Titre'], ['site_merci_texte', 'Phrase']] },
      { titre: 'Offre', quand: 'Encadré sur la page devis, pendant ses dates. Les places baissent toutes seules à chaque contrat signé.',
        champs: [['site_offre_afficher', 'Afficher l\'offre'], ['site_offre_titre', 'Texte'], ['site_offre_debut', 'Premier jour (AAAA-MM-JJ)'], ['site_offre_fin', 'Dernier jour (AAAA-MM-JJ)'], ['site_offre_places', 'Nombre de places']] },
      { titre: 'Parrainage', quand: 'Encadré sur la page Espace Pro.',
        champs: [['site_parrainage_afficher', 'Afficher le parrainage'], ['site_parrainage_titre', 'Titre'], ['site_parrainage_texte', 'Texte']] },
      { titre: 'À propos', quand: 'Phrase ajoutée sous « Voir grand. Commencer quelque part. Avancer à son rythme. »', champs: [['site_apropos_phrase', 'Phrase']] },
    ],
  },
];

const champsDe = (etape) => etape.champs || [[etape.objet, 'Objet'], [etape.texte, 'Texte']];

// Aperçu simple, aux couleurs d'Abrisia
const Apercu = ({ objet, texte }) => (
  <div className="rounded-xl overflow-hidden border border-stone-200 shadow-sm">
    <div className="bg-[#0d4f4f] text-white px-5 py-4 flex items-center gap-3">
      <img src="/logo-abrisia.jpg" alt="" className="h-9 w-9 rounded-full bg-white object-contain" />
      <span className="font-bold tracking-wide">ABRISIA PLAN</span>
    </div>
    <div className="bg-white px-5 py-4 space-y-3 text-sm text-slate-800">
      {objet && <p className="text-xs text-slate-500">Objet : {objet}</p>}
      {(texte || '').replace(/\{prenom\}/g, 'Marie').replace(/\{projet\}/g, 'garage').replace(/\{resume\}/g, '• Type de projet : Garage\n• Dimensions : 30 × 28 pi')
        .split('\n\n').map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>)}
    </div>
  </div>
);

const EmailTextsManager = () => {
  const { toast } = useToast();
  const [texts, setTexts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [groupe, setGroupe] = useState('vendeur');
  const [etapeIdx, setEtapeIdx] = useState(0);

  const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` });

  // eslint-disable-next-line
  useEffect(() => {
    fetch(`${BACKEND_URL}/api/admin/email-texts`, { headers: headers() })
      .then(res => res.json())
      .then(data => setTexts(data.data || []))
      .catch(() => toast({ title: 'Erreur', description: 'Impossible de charger les textes des courriels', variant: 'destructive' }))
      .finally(() => setLoading(false));
  }, []);

  const t = (key) => texts.find(x => x.key === key);
  const setValue = (key, value) => setTexts(prev => prev.map(x => (x.key === key ? { ...x, value } : x)));

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/email-texts`, {
        method: 'PUT', headers: headers(), body: JSON.stringify(Object.fromEntries(texts.map(x => [x.key, x.value]))),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error();
      setTexts(data.data);
      toast({ title: 'Enregistré', description: 'Les prochains courriels utiliseront ces textes.' });
    } catch {
      toast({ title: 'Erreur', description: "Les textes n'ont pas été enregistrés", variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-teal-700" /></div>;

  const g = GROUPES.find(x => x.id === groupe);
  const etape = g.etapes[Math.min(etapeIdx, g.etapes.length - 1)];
  const champs = champsDe(etape);
  const objet = etape.objet ? t(etape.objet)?.value : (champs.find(([k]) => k.endsWith('_objet')) ? t(champs.find(([k]) => k.endsWith('_objet'))[0])?.value : '');
  const texteApercu = etape.texte ? t(etape.texte)?.value : t(champs[champs.length > 1 && champs[0][0].endsWith('_objet') ? 1 : 0][0])?.value;

  return (
    <div className="space-y-6" data-testid="email-texts-manager">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><Send className="w-6 h-6 text-teal-700" /> Courriels et textes du site</h2>
          <p className="text-gray-600 mt-1 text-sm">Cliquez sur une étape pour voir et modifier son courriel. Une ligne vide sépare deux paragraphes.
            Mots remplacés tout seuls : <strong>{'{prenom}'}</strong>, <strong>{'{projet}'}</strong>, <strong>{'{resume}'}</strong>.</p>
        </div>
        <Button onClick={save} disabled={saving} className="bg-teal-700 hover:bg-teal-800">
          {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />} Enregistrer
        </Button>
      </div>

      {/* Les deux grands onglets (et les envois automatiques) */}
      <div className="flex flex-wrap gap-2" role="tablist">
        {GROUPES.map(x => (
          <button key={x.id} type="button" role="tab" aria-selected={groupe === x.id} onClick={() => { setGroupe(x.id); setEtapeIdx(0); }}
            className={`rounded-full px-5 py-2 text-sm font-semibold border ${groupe === x.id ? 'bg-[#0d4f4f] text-white border-[#0d4f4f]' : 'bg-white text-slate-700 border-stone-300 hover:bg-stone-50'}`}>
            {x.titre}
          </button>
        ))}
      </div>
      <p className="text-sm text-slate-600 -mt-3">{g.aide}</p>

      {/* Une étape par onglet */}
      <div className="flex gap-1 overflow-x-auto border-b border-stone-200" role="tablist">
        {g.etapes.map((e, i) => (
          <button key={e.titre} type="button" role="tab" aria-selected={i === etapeIdx} onClick={() => setEtapeIdx(i)}
            className={`whitespace-nowrap px-3 py-2 text-sm border-b-2 -mb-px ${i === etapeIdx ? 'border-[#0d9488] text-[#0d4f4f] font-semibold' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
            {e.titre}
          </button>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card>
          <CardContent className="p-5 space-y-4">
            <div>
              <p className="font-semibold text-gray-900">{etape.titre}</p>
              <p className="text-xs text-gray-500">{etape.quand}</p>
            </div>
            {champs.map(([key, nom]) => {
              const x = t(key);
              if (!x) return null;
              const court = key.endsWith('_objet') || (key.startsWith('site_offre_') && key !== 'site_offre_titre');
              const ouiNon = key.endsWith('_afficher');
              return (
                <div key={key} className="space-y-1">
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor={`email-${key}`} className="text-sm font-medium text-gray-700">{nom}</label>
                    {x.value !== x.default && (
                      <Button type="button" variant="ghost" size="sm" onClick={() => setValue(key, x.default)}><RotateCcw className="w-4 h-4 mr-1" /> Texte d'origine</Button>
                    )}
                  </div>
                  {ouiNon ? (
                    <select id={`email-${key}`} value={String(x.value).trim().toLowerCase().startsWith('o') ? 'oui' : 'non'} onChange={(e) => setValue(key, e.target.value)}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                      <option value="non">Non, caché</option>
                      <option value="oui">Oui, affiché</option>
                    </select>
                  ) : court ? (
                    <input id={`email-${key}`} value={x.value} onChange={(e) => setValue(key, e.target.value)}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
                  ) : (
                    <textarea id={`email-${key}`} value={x.value} onChange={(e) => setValue(key, e.target.value)}
                      rows={Math.min(16, Math.max(4, Math.ceil(x.value.length / 70) + 2))}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
        <div className="space-y-2">
          <p className="text-sm font-medium text-slate-600">Aperçu</p>
          <Apercu objet={objet} texte={texteApercu} />
        </div>
      </div>
    </div>
  );
};

export default EmailTextsManager;
