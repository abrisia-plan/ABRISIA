// Les 6 statuts d'un dossier client, dans l'ordre (les mêmes que backend/statuts.py).
// Le paiement (case « Paiement ») et la fin d'un dossier fermé (gagné ou perdu) sont des cases à part.
export const NOUVELLE = 'Nouvelle demande';
export const ENVOYE = 'Devis envoyé';
export const A_REVISER = 'Devis à réviser';
export const SIGNE = 'Contrat signé';
export const EN_COURS = 'Plan en cours';
export const STATUT_FERME = 'Dossier fermé';

export const STATUTS = [NOUVELLE, ENVOYE, A_REVISER, SIGNE, EN_COURS, STATUT_FERME];
