import { useEffect, useState } from 'react';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

// Textes du site modifiables dans l'admin (page « Courriels », onglet « Site ») :
// bandes dorées, phrases de la page devis, offre, parrainage. Les mêmes textes par défaut que le serveur,
// pour que rien ne manque pendant que le serveur se réveille.
export const TEXTES_PAR_DEFAUT = {
  site_bandes_haut: "Pour bâtir au printemps, les plans se font l'hiver.\nVotre maison, à votre image, enfin sur papier.\nConstruire au lieu d'acheter, c'est choisir chaque pièce.",
  site_bande_bas: 'Votre maison, à votre image, enfin sur papier.',
  site_pied_texte: 'Plans résidentiels pour permis partout au Québec, 100 % en ligne, en français.',
  site_devis_confiance: "Une vraie personne d'ici, qui vous répond en 24 heures ouvrables.",
  site_devis_rdv: "Vous préférez en parler ? Réservez un appel gratuit d'environ 15 à 20 minutes, selon vos disponibilités.",
  site_sur_mesure_phrase: 'La maison de vos rêves, pièce par pièce, prête à construire.',
  site_rassure_titre: 'Des plans prêts pour votre permis, sans mauvaise surprise.',
  site_rassure_texte: "Révisions incluses jusqu'à votre approbation. Une correction à faire ? Nous la réglons avec vous.",
  site_construction: 'Pendant votre construction, nous restons disponibles pour répondre à vos questions sur les plans et pour prendre vos commentaires.',
  site_merci_titre: 'Merci, votre demande est envoyée !',
  site_merci_texte: 'Choisissez maintenant votre rendez-vous. Nous regardons votre projet ensemble, sans attendre.',
  site_apropos_phrase: "Construire au lieu d'acheter, c'est choisir chaque pièce.",
  site_offre_afficher: 'non',
  site_offre_titre: "Offre de janvier 2027 : un rabais sur nos 5 premiers plans de l'année.",
  site_offre_debut: '2027-01-01',
  site_offre_fin: '2027-01-31',
  site_offre_places: '5',
  site_parrainage_afficher: 'non',
  site_parrainage_titre: 'Vous nous référez un client ou un autre entrepreneur ?',
  site_parrainage_texte: 'Quand il commande ses plans, vous recevez un rabais sur votre prochain plan.',
  offre_places_restantes: null,
};

let cache = null;
let pending = null;

const load = () => {
  if (cache) return Promise.resolve(cache);
  if (!pending) {
    pending = fetch(`${BACKEND_URL}/api/site-textes`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!data?.data) { pending = null; return TEXTES_PAR_DEFAUT; }
        cache = { ...TEXTES_PAR_DEFAUT, ...data.data };
        return cache;
      })
      .catch(() => { pending = null; return TEXTES_PAR_DEFAUT; });
  }
  return pending;
};

const useTextesSite = () => {
  const [textes, setTextes] = useState(cache || TEXTES_PAR_DEFAUT);
  useEffect(() => {
    let alive = true;
    load().then(t => { if (alive) setTextes(t); });
    return () => { alive = false; };
  }, []);
  return textes;
};

// « oui » dans l'admin : l'élément s'affiche
export const estOui = (v) => String(v || '').trim().toLowerCase().startsWith('o');

// L'offre s'affiche seulement si l'admin dit « oui », pendant ses dates (heure du Québec), et s'il reste des places
export const offreActive = (t, maintenant = new Date()) => {
  if (!estOui(t.site_offre_afficher)) return false;
  const jour = maintenant.toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
  if (t.site_offre_debut && jour < t.site_offre_debut.trim()) return false;
  if (t.site_offre_fin && jour > t.site_offre_fin.trim()) return false;
  return t.offre_places_restantes === null || t.offre_places_restantes === undefined || t.offre_places_restantes > 0;
};

export default useTextesSite;
