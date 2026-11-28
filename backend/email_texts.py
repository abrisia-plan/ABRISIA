"""Textes des courriels automatiques, modifiables dans l'admin (page « Courriels »).

Les textes sont gardés dans la collection `settings` (document `email_texts`) et
gardés en mémoire pour l'envoi des courriels. Un texte vide reprend sa valeur
par défaut. Des mots entre accolades sont remplacés à l'envoi : {prenom},
{moyen} (le moyen de communication choisi par le client) et, dans les modèles
envoyés à la main, {projet} (le type de projet).
"""
import html
import logging
from database import get_database

logger = logging.getLogger(__name__)

_TEXTE_COMPLET = ("Nous commençons dès maintenant vos plans techniques. Pour la suite, voici la liste des dimensions "
                  "standards des appareils que nous utilisons. Faites vos choix selon vos besoins : chaque appareil "
                  "existe en version mini, standard ou grand, et en différents types.")

# Textes de Noémie (résumé du 3 novembre 2026)
DEFAULTS = {
    "confirmation_rappel": "Nous communiquerons avec vous selon le moyen de communication que vous préférez. "
                           "Les messages de suivi de votre projet vous sont envoyés automatiquement par courriel.",
    "depot_objet": "Dépôt reçu – votre projet est lancé !",
    "depot_intro": "Bonjour {prenom}, merci pour votre confiance ! Nous avons bien reçu votre dépôt. Pour la suite, "
                   "nous restons en contact par {moyen}, et vous recevrez par courriel les messages de suivi de votre projet.",
    "depot_permis": "Nous commençons dès maintenant vos plans pour permis, et nous vous revenons très bientôt avec une première version.",
    "depot_complet": _TEXTE_COMPLET,
    "depot_sur_mesure": _TEXTE_COMPLET + "\n\nVous trouverez aussi votre fiche de choix. Nous vous accompagnerons dans le choix de vos appareils.",
    # Modèles pré-rédigés, envoyés à la main depuis la fiche du client (bouton « Envoyer un courriel »)
    "modele_contact_objet": "Votre projet avec Abrisia Plan",
    "modele_contact": "Bonjour {prenom},\n\nMerci pour votre demande de devis pour votre projet : {projet}. "
                      "Nous l'avons bien lue et nous avons hâte de vous aider.\n\n"
                      "Pour vous préparer une soumission juste, nous aimerions en discuter quelques minutes avec vous. "
                      "Quand seriez-vous disponible pour un court appel ?\n\n"
                      "Vous trouverez ci-dessous un guide qui explique les prochaines étapes.",
    "modele_soumission_objet": "Votre soumission – Abrisia Plan",
    "modele_soumission": "Bonjour {prenom},\n\nVoici notre proposition pour votre projet : {projet}.\n\n"
                         "Pour lancer les plans, nous demandons un dépôt de 50 %. Dès sa réception, nous commençons "
                         "et vous recevez par courriel les prochaines étapes.\n\n"
                         "N'hésitez pas à nous écrire si vous avez des questions.",
    "modele_relance_objet": "Un petit suivi pour votre projet",
    "modele_relance": "Bonjour {prenom},\n\nNous faisons un petit suivi au sujet de votre projet : {projet}. "
                      "Avez-vous eu le temps de regarder notre dernier message ?\n\n"
                      "Nous restons disponibles pour répondre à vos questions ou ajuster la proposition.",
    "modele_prix_objet": "Trouvons ensemble la formule qui vous convient",
    "modele_prix": "Bonjour {prenom},\n\nMerci pour votre retour au sujet de notre proposition pour votre projet : {projet}. "
                   "Nous comprenons que le budget compte, et nous voulons trouver avec vous une formule qui vous convient.\n\n"
                   "Voici quelques possibilités :\n"
                   "• choisir un autre forfait (par exemple le Plan pour permis, puis ajouter des éléments plus tard);\n"
                   "• retirer certaines options pour l'instant;\n"
                   "• étaler le paiement en plusieurs versements.\n\n"
                   "Seriez-vous disponible pour un court appel afin d'en discuter ? Nous ajusterons la soumission selon ce qui vous convient.",
    "modele_contrat_objet": "Votre contrat – Abrisia Plan",
    "modele_contrat": "Bonjour {prenom},\n\nMerci d'avoir accepté notre proposition pour votre projet : {projet}. "
                      "C'est un plaisir de travailler avec vous.\n\n"
                      "Vous trouverez votre contrat de services. Prenez le temps de le lire tranquillement. "
                      "Une fois signé et le dépôt de 50 % reçu, nous commençons vos plans.\n\n"
                      "Si une clause n'est pas claire, écrivez-nous : nous vous l'expliquerons avec plaisir.",
    "modele_bienvenue_objet": "Bienvenue chez Abrisia Plan – vos plans commencent !",
    "modele_bienvenue": "Bonjour {prenom},\n\nFélicitations, et merci d'avoir choisi Abrisia Plan pour votre projet : {projet} ! "
                        "Nous sommes très heureuses de travailler avec vous.\n\n"
                        "Voici comment ça va se passer :\n"
                        "• votre dessinatrice étudie votre dossier et commence vos plans;\n"
                        "• nous vous envoyons une première version à regarder tranquillement;\n"
                        "• vous nous dites ce que vous aimez et ce que vous voulez changer, et nous ajustons.\n\n"
                        "Pour toute question, écrivez-nous en répondant simplement à ce courriel (contact@abrisia-plan.ca) : "
                        "votre message nous arrive directement, à Noémie et à Claudia.\n\n"
                        "Au plaisir de dessiner votre projet avec vous !",
    "modele_revision_recue_objet": "Vos demandes de modification sont bien reçues",
    "modele_revision_recue": "Bonjour {prenom},\n\nMerci pour vos commentaires sur les plans de votre projet : {projet}. "
                             "Nous avons bien noté les modifications demandées.\n\n"
                             "Nous les intégrons et vous revenons avec une version mise à jour très bientôt. "
                             "Si un changement a un effet sur le prix ou sur l'échéancier, nous vous en aviserons "
                             "avant d'aller plus loin.\n\nMerci de votre confiance.",
    "modele_revision_prete_objet": "Vos plans révisés sont prêts",
    "modele_revision_prete": "Bonjour {prenom},\n\nBonne nouvelle : la version révisée des plans de votre projet ({projet}) est prête.\n\n"
                             "Prenez le temps de la regarder. Si tout vous convient, répondez simplement « J'approuve » "
                             "et nous préparerons la version finale. Si vous souhaitez d'autres ajustements, "
                             "indiquez-les-nous : nous sommes là pour que le résultat vous ressemble.",
    "modele_plans_finaux_objet": "Vos plans finaux – Abrisia Plan",
    "modele_plans_finaux": "Bonjour {prenom},\n\nVoici les plans finaux de votre projet : {projet}. "
                           "Ils sont prêts à être déposés à votre municipalité.\n\n"
                           "Vous trouverez aussi notre guide pour les démarches auprès de la ville. "
                           "Si votre municipalité demande une précision, transmettez-nous sa demande : "
                           "nous vous aiderons à y répondre.",
    "modele_paiement_objet": "Petit rappel – votre facture Abrisia Plan",
    "modele_paiement": "Bonjour {prenom},\n\nNous nous permettons un petit rappel au sujet de votre facture pour votre projet : {projet}.\n\n"
                       "Si le paiement est déjà fait, merci, et ne tenez pas compte de ce message. "
                       "Sinon, n'hésitez pas à nous écrire si vous avez une question ou besoin d'un arrangement.",
    "modele_merci_objet": "Merci d'avoir choisi Abrisia Plan",
    "modele_merci": "Bonjour {prenom},\n\nVotre projet ({projet}) est terminé, et nous tenions à vous remercier "
                    "chaleureusement de nous avoir fait confiance.\n\n"
                    "Si vous avez aimé travailler avec nous, un petit avis Google ou un mot à vos proches "
                    "nous aiderait énormément. Et pour vos prochains projets, nous serons toujours là.\n\n"
                    "Bonne construction !",
}

# Modèles du bouton « Envoyer un courriel » : nom affiché -> (clé de l'objet, clé du texte),
# dans l'ordre du parcours client
MODELES = {
    "contact": ("Premier contact (devis)", "modele_contact_objet", "modele_contact"),
    "soumission": ("Soumission", "modele_soumission_objet", "modele_soumission"),
    "relance": ("Relance", "modele_relance_objet", "modele_relance"),
    "prix": ("Discuter du prix", "modele_prix_objet", "modele_prix"),
    "contrat": ("Contrat", "modele_contrat_objet", "modele_contrat"),
    "bienvenue": ("Premier contact (dessin) : bienvenue", "modele_bienvenue_objet", "modele_bienvenue"),
    "revision_recue": ("Révision reçue", "modele_revision_recue_objet", "modele_revision_recue"),
    "revision_prete": ("Plans révisés prêts", "modele_revision_prete_objet", "modele_revision_prete"),
    "plans_finaux": ("Plans finaux", "modele_plans_finaux_objet", "modele_plans_finaux"),
    "paiement": ("Rappel de paiement", "modele_paiement_objet", "modele_paiement"),
    "merci": ("Remerciement", "modele_merci_objet", "modele_merci"),
}

# Libellés de la page « Courriels » de l'admin, dans l'ordre d'affichage
LABELS = {
    "confirmation_rappel": "Demande de devis : rappel de communication",
    "depot_objet": "Dépôt reçu : objet du courriel",
    "depot_intro": "Dépôt reçu : début commun",
    "depot_permis": "Dépôt reçu : Plan pour permis",
    "depot_complet": "Dépôt reçu : Plan complet",
    "depot_sur_mesure": "Dépôt reçu : Sur mesure",
    "modele_contact_objet": "Modèle « Premier contact (devis) » : objet",
    "modele_contact": "Modèle « Premier contact (devis) » : texte",
    "modele_soumission_objet": "Modèle « Soumission » : objet",
    "modele_soumission": "Modèle « Soumission » : texte",
    "modele_relance_objet": "Modèle « Relance » : objet",
    "modele_relance": "Modèle « Relance » : texte",
    "modele_prix_objet": "Modèle « Discuter du prix » : objet",
    "modele_prix": "Modèle « Discuter du prix » : texte",
    "modele_contrat_objet": "Modèle « Contrat » : objet",
    "modele_contrat": "Modèle « Contrat » : texte",
    "modele_bienvenue_objet": "Modèle « Premier contact (dessin) : bienvenue » : objet",
    "modele_bienvenue": "Modèle « Premier contact (dessin) : bienvenue » : texte",
    "modele_revision_recue_objet": "Modèle « Révision reçue » : objet",
    "modele_revision_recue": "Modèle « Révision reçue » : texte",
    "modele_revision_prete_objet": "Modèle « Plans révisés prêts » : objet",
    "modele_revision_prete": "Modèle « Plans révisés prêts » : texte",
    "modele_plans_finaux_objet": "Modèle « Plans finaux » : objet",
    "modele_plans_finaux": "Modèle « Plans finaux » : texte",
    "modele_paiement_objet": "Modèle « Rappel de paiement » : objet",
    "modele_paiement": "Modèle « Rappel de paiement » : texte",
    "modele_merci_objet": "Modèle « Remerciement » : objet",
    "modele_merci": "Modèle « Remerciement » : texte",
}

MAX_LENGTH = 5000
_current = dict(DEFAULTS)


def get(key: str) -> str:
    return _current.get(key) or DEFAULTS[key]


def as_html(text: str, **values) -> str:
    """Texte -> paragraphes HTML ; une ligne vide sépare deux paragraphes.
    {prenom} et {moyen} sont remplacés par leurs valeurs (échappées)."""
    escaped = html.escape(text)
    for key, value in values.items():
        escaped = escaped.replace("{" + key + "}", html.escape(str(value or "")))
    paragraphs = [p.strip() for p in escaped.split("\n\n") if p.strip()]
    return "".join(f"<p>{p.replace(chr(10), '<br>')}</p>" for p in paragraphs)


def fill(text: str, **values) -> str:
    """Le même texte, en texte simple (objet du courriel)."""
    for key, value in values.items():
        text = text.replace("{" + key + "}", str(value or ""))
    return text


async def load():
    """Au démarrage : textes enregistrés dans l'admin, sinon ceux par défaut."""
    try:
        doc = await get_database().settings.find_one({"_id": "email_texts"}) or {}
        for key in DEFAULTS:
            if doc.get(key):
                _current[key] = doc[key]
    except Exception as e:
        logger.warning(f"Textes des courriels non chargés, valeurs par défaut utilisées : {e}")


async def save(values: dict) -> dict:
    """Enregistre les textes connus ; un texte vide revient à sa valeur par défaut."""
    clean = {key: str(values.get(key) or "").strip()[:MAX_LENGTH] for key in DEFAULTS if key in values}
    await get_database().settings.update_one({"_id": "email_texts"}, {"$set": clean}, upsert=True)
    for key, value in clean.items():
        _current[key] = value or DEFAULTS[key]
    return all_texts()


def all_texts() -> list:
    return [{"key": key, "label": LABELS[key], "value": get(key), "default": DEFAULTS[key]} for key in LABELS]
