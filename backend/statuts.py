"""Les 6 statuts d'un dossier client, dans l'ordre (choisis par Noémie le 2026-12-16).
Le paiement (en attente, dépôt 50 %, payé 100 %) et la fin d'un dossier fermé (gagné ou perdu)
sont des cases à part, pas des statuts."""

NOUVELLE = "Nouvelle demande"
ENVOYE = "Devis envoyé"
A_REVISER = "Devis à réviser"
SIGNE = "Contrat signé"
EN_COURS = "Plan en cours"
FERME = "Dossier fermé"

TOUS = [NOUVELLE, ENVOYE, A_REVISER, SIGNE, EN_COURS, FERME]

# Fin d'un dossier fermé
ISSUES = {"gagne": "Gagné et terminé", "perdu": "Perdu"}

# Anciens statuts -> nouveaux (pour ranger les anciens dossiers, rien n'est effacé)
ANCIENS = {
    "En attente": NOUVELLE, "Contacté": NOUVELLE,
    "Soumission envoyée": ENVOYE, "À relancer": ENVOYE, "Réponse non : à lire": ENVOYE,
    "Soumission à réviser": A_REVISER,
    "Soumission acceptée": SIGNE, "Dépôt reçu (50 %)": SIGNE,
    "En cours": EN_COURS, "Plan approuvé": EN_COURS, "Solde payé": EN_COURS,
    "Terminé": FERME, "Rejeté": FERME,
}


def paiement(devis: dict) -> str:
    """La case Paiement, d'après les paiements notés : attente, depot ou paye."""
    if devis.get("solde_paye"):
        return "paye"
    if devis.get("depot_recu"):
        return "depot"
    return "attente"
