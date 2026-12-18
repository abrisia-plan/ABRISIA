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
    "confirmation_rappel": "Nous vous écrivons par courriel. Si vous préférez un appel, dites-le-nous. "
                           "Les messages de suivi de votre projet vous sont envoyés automatiquement par courriel.",
    "depot_objet": "Dépôt reçu – votre projet est lancé !",
    "depot_intro": "Bonjour {prenom}, merci pour votre confiance ! Nous avons bien reçu votre dépôt. Pour la suite, "
                   "nous restons en contact par courriel (ou par téléphone, si vous l'avez demandé), et vous recevrez par courriel les messages de suivi de votre projet.",
    "depot_permis": "Nous commençons dès maintenant vos plans pour permis, et nous vous revenons très bientôt avec une première version.",
    "depot_complet": _TEXTE_COMPLET,
    "depot_sur_mesure": _TEXTE_COMPLET + "\n\nVous trouverez aussi votre fiche de choix. Nous vous accompagnerons dans le choix de vos appareils.",
    # Modèles pré-rédigés, envoyés à la main depuis la fiche du client (bouton « Envoyer un courriel »)
    "modele_contact_objet": "Votre projet avec Abrisia Plan",
    "modele_contact": "Bonjour {prenom},\n\nMerci pour votre demande de devis pour votre projet : {projet}.\n\n"
                      "Voici ce que nous avons compris :\n{resume}\n\n"
                      "Nous préparons votre devis et vous l'envoyons dans les 24 heures ouvrables. "
                      "Si quelque chose est à corriger, répondez simplement à ce courriel.\n\n"
                      "Faites-nous savoir si vous souhaitez être contacté par téléphone. Sinon, les échanges se poursuivront par courriel.\n\n"
                      "Vous trouverez aussi notre guide, qui explique ce que comprend chaque forfait.",
    "modele_soumission_objet": "Votre devis – Abrisia Plan",
    "modele_soumission": "Bonjour {prenom},\n\nVoici notre proposition pour votre projet : {projet}.\n\n"
                         "Cliquez sur « Voir mon devis » : vous y trouverez votre forfait, ce qu'il comprend, le prix et le contrat, "
                         "sur une seule page. Vous pourrez l'accepter en ligne, ou nous dire ce qu'il faudrait changer.\n\n"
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
                   "• payer en deux fois, comme prévu au contrat : un dépôt de 50 % pour commencer, puis le reste quand vous approuvez votre plan.\n\n"
                   "Répondez-nous par courriel avec ce qui vous convient, ou demandez-nous un appel. Nous ajusterons votre devis.",
    "modele_contrat_objet": "Votre contrat et votre facture – Abrisia Plan",
    "modele_contrat": "Bonjour {prenom},\n\nMerci d'avoir accepté notre proposition ! C'est un plaisir de travailler avec vous.\n\n"
                      "Votre contrat est prêt. En cliquant sur le bouton ci-dessous, vous pourrez :\n"
                      "• le lire tranquillement;\n"
                      "• le signer en ligne, en quelques secondes;\n"
                      "• voir votre facture du dépôt et la façon de payer;\n"
                      "• tout enregistrer en PDF.\n\n"
                      "Dès que le contrat est signé et le dépôt reçu, nous commençons vos plans. "
                      "Si une clause n'est pas claire, écrivez-nous : nous vous l'expliquerons avec plaisir.",
    # Parcours dessin (après le dépôt) : premier contact, croquis, préliminaires, révisions, pré-final, final
    "modele_bienvenue_objet": "Félicitations, votre projet commence !",
    "modele_bienvenue": "Bonjour {prenom},\n\nFélicitations, et merci d'avoir choisi Abrisia Plan ! Nous avons bien reçu votre paiement : "
                        "votre projet ({projet}) commence.\n\n"
                        "Voici ce qui a été approuvé et ce que nous allons faire :\n{resume}\n\n"
                        "Nous commençons votre plan préliminaire selon ce que nous avons compris. Vous pourrez y voir les premiers "
                        "détails et nous dire ce que vous aimez ou voulez changer.\n\n"
                        "Si vous avez un certificat de localisation, envoyez-le-nous en répondant à ce courriel : il nous aide à "
                        "placer votre projet sur le terrain.\n\n"
                        "Les plans préliminaires ne peuvent pas être utilisés pour une construction.",
    "modele_preliminaires_objet": "Votre plan préliminaire",
    "modele_preliminaires": "Bonjour {prenom},\n\nVoici la première version de votre plan préliminaire pour votre projet : {projet}. "
                            "Il porte la mention « PRÉLIMINAIRE – ne pas utiliser pour construction ».\n\n"
                            "Quelques questions pour vous aider à le vérifier :\n"
                            "• La grandeur des pièces vous convient-elle ?\n"
                            "• Aimeriez-vous d'autres dimensions ?\n"
                            "• Les portes et les fenêtres sont-elles à la bonne place ?\n"
                            "• Manque-t-il quelque chose ?\n\n"
                            "Les portes sont dessinées en grandeur standard, et nous utilisons des appareils standards, sauf si vous "
                            "nous demandez autre chose. D'autres mises à jour préliminaires suivront selon vos commentaires.\n\n"
                            "Nous attendons votre retour : répondez d'un clic ci-dessous.",
    "modele_mise_a_jour_objet": "Une mise à jour de votre plan préliminaire",
    "modele_mise_a_jour": "Bonjour {prenom},\n\nNous avons pris en compte vos demandes. Voici une petite mise à jour de votre plan "
                          "préliminaire.\n\nQuand le plan sera bien à votre goût, nous passerons en mode approbation.",
    "modele_pre_final_objet": "Félicitations, nous passons en approbation !",
    "modele_pre_final": "Bonjour {prenom},\n\nFélicitations, nous passons en approbation ! Voici votre plan.\n\n"
                        "Est-ce qu'il vous convient ? Si oui, cliquez « Oui » : vous recevrez la facture du solde, et nous vous "
                        "enverrons votre plan final dans un délai d'un jour ouvrable après la réception de votre paiement.\n\n"
                        "S'il manque quelque chose, dites-le-nous : nous continuons les mises à jour jusqu'à ce que tout vous convienne.",
    "modele_revision_recue_objet": "Vos demandes de modification sont bien reçues",
    "modele_revision_recue": "Bonjour {prenom},\n\nMerci pour vos commentaires sur les plans de votre projet : {projet}. "
                             "Nous avons bien noté les modifications demandées.\n\n"
                             "Nous les intégrons et vous revenons avec une version mise à jour très bientôt. "
                             "Si un changement a un effet sur le prix ou sur l'échéancier, nous vous en aviserons "
                             "avant d'aller plus loin.\n\nMerci de votre confiance.",
    "modele_revision_prete_objet": "Vos plans révisés sont prêts",
    "modele_revision_prete": "Bonjour {prenom},\n\nBonne nouvelle : la version révisée des plans de votre projet ({projet}) est prête.\n\n"
                             "Prenez le temps de la regarder. Les révisions sont incluses jusqu'à l'approbation de votre plan : "
                             "si vous souhaitez d'autres ajustements, indiquez-les-nous. Nous sommes là pour que le résultat vous ressemble.",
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
                    "Si vous avez aimé travailler avec nous, un petit témoignage sur notre site ou un mot à vos proches "
                    "nous aiderait énormément. Et pour vos prochains projets, nous serons toujours là.\n\n"
                    "Bonne construction !",
}

# Contrat en ligne (page /contrat) : conditions et façon de payer, modifiables dans l'admin
DEFAULTS["contact_confirmation_objet"] = "Merci pour votre message – Abrisia Plan"
DEFAULTS["contact_confirmation"] = (
    "Bonjour {prenom},\n\nMerci d'avoir écrit à Abrisia Plan. Nous avons bien reçu votre message et nous vous répondons très bientôt.\n\n"
    "Vous voulez ajouter un détail ? Répondez simplement à ce courriel.")
# Espace Pro : accusé de réception envoyé à l'entrepreneur (aucun prix)
DEFAULTS["pro_confirmation_objet"] = "Nous avons bien reçu votre demande – Abrisia Plan"
DEFAULTS["pro_confirmation"] = (
    "Bonjour {prenom},\n\nMerci pour votre demande à l'Espace Pro d'Abrisia Plan. Nous l'avons bien reçue, avec vos fichiers s'il y en avait.\n\n"
    "Nous la regardons et nous vous envoyons votre devis par courriel dans les 24 heures ouvrables.\n\n"
    "Vous voulez ajouter un détail ou un fichier ? Répondez simplement à ce courriel.")
DEFAULTS["modele_remerciement_non_objet"] = "Merci de nous avoir répondu – Abrisia Plan"
DEFAULTS["modele_remerciement_non"] = (
    "Bonjour {prenom},\n\nMerci d'avoir pris le temps de nous répondre. Nous comprenons tout à fait votre choix "
    "et nous vous souhaitons beaucoup de succès dans votre projet.\n\n"
    "Si jamais vos plans changent, ou pour un prochain projet (chalet, mini-maison, garage…), nous serons heureux "
    "de vous aider. Votre dossier reste ouvert : il suffit de répondre à ce courriel.\n\n"
    "Merci encore d'avoir pensé à nous !")
DEFAULTS["contrat_paiement"] = ("Virement Interac à contact@abrisia-plan.ca\n"
                                "Dans le message du virement, écrivez votre nom et le numéro de la facture.")
DEFAULTS["contrat_conditions"] = (
    "1. Objet du contrat\nAbrisia Plan, entreprise individuelle (ci-après « Abrisia »), s'engage à concevoir et dessiner les plans "
    "du projet décrit plus haut, selon le forfait et les options indiqués dans ce contrat (devis accepté par le Client).\n\n"
    "2. Ce qui est inclus et ce qui ne l'est pas\nInclus : les plans décrits au forfait choisi, en format PDF, ainsi que les guides Abrisia "
    "utiles au projet. Non inclus, sauf entente écrite : le sceau d'un architecte ou d'un ingénieur, les calculs de structure, le calcul et le "
    "choix du chauffage et de la ventilation, le certificat de localisation, l'arpentage, les études de sol, les frais de permis municipaux, "
    "la surveillance des travaux et les fichiers modifiables (DWG) si le forfait ne les prévoit pas.\n\n"
    "3. Statut d'Abrisia, rôle de la municipalité et responsabilité\nAbrisia n'est membre ni de l'Ordre des architectes du Québec ni de "
    "l'Ordre des ingénieurs du Québec, et ses plans ne sont pas scellés. Ils sont réalisés pour des bâtiments résidentiels qui, selon la loi, "
    "peuvent être conçus sans le sceau d'un architecte. Le Client vérifie auprès de sa municipalité les exigences applicables à son projet ; "
    "si un sceau professionnel est exigé, ses frais sont à la charge du Client et Abrisia collabore avec le professionnel choisi. Abrisia "
    "exécute son travail avec soin et selon les règles de l'art, dans la mesure prévue par la loi. Le Client ou son entrepreneur vérifie les "
    "mesures sur place avant de construire et respecte le Code de construction du Québec et les règlements municipaux. Les plans "
    "préliminaires ne peuvent pas être utilisés pour une construction.\n\n"
    "4. Prix et paiement\nLe prix total est indiqué plus haut, sans taxes. Un dépôt de 50 % est payé à la "
    "signature (le Client peut aussi payer le prix complet). Le solde est payé quand le Client approuve le plan d'approbation. "
    "Les plans finaux sont envoyés dans un délai d'un jour ouvrable après la réception du paiement du solde. Paiement par carte de crédit "
    "(lien sécurisé ; Abrisia ne conserve aucun renseignement de carte) ou par virement Interac.\n\n"
    "5. Échéancier\nLes travaux commencent à la réception du dépôt et des informations demandées. Délai maximal estimé : {delai}. "
    "C'est un délai maximal : dans la plupart des cas, les plans sont prêts plus rapidement. "
    "Les délais dépendent aussi des réponses du Client ; Abrisia avise le Client de tout retard prévisible.\n\n"
    "6. Révisions\nLes révisions sont incluses jusqu'à l'approbation finale du plan. Si le Client change complètement d'idée et qu'il faut "
    "recommencer le plan, deux recommencements sont inclus au maximum ; au-delà, des frais de 300 $ par recommencement s'ajoutent, "
    "avec l'accord écrit du Client avant de commencer.\n\n"
    "7. Engagements du Client\nLe Client fournit des informations exactes et complètes (dimensions, terrain, croquis, règlements de sa "
    "municipalité), répond dans un délai raisonnable et vérifie chaque version reçue. Abrisia n'est pas responsable d'une erreur provenant "
    "d'une information inexacte fournie par le Client.\n\n"
    "8. Droits d'auteur\nAbrisia demeure titulaire des droits d'auteur sur les plans. Une fois le prix payé en entier, le Client obtient le "
    "droit de les utiliser pour une seule construction, à l'adresse du projet. Toute reproduction pour un autre terrain ou une revente des "
    "plans par le Client exige l'accord écrit d'Abrisia. Le Client accepte qu'Abrisia puisse réutiliser et vendre le modèle dans sa "
    "Collection, sans aucune information personnelle du Client ni l'adresse du projet. Le Client qui souhaite l'exclusivité du modèle "
    "peut la demander, moyennant un supplément convenu par écrit.\n\n"
    "9. Fin du contrat\nLe Client peut mettre fin au contrat en tout temps par écrit ; il paie alors le travail fait et les frais engagés "
    "jusqu'à l'avis, et reçoit le remboursement de toute somme payée en trop (Code civil du Québec, art. 2125 et 2129). Abrisia peut y "
    "mettre fin pour un motif sérieux, sans préjudice pour le Client (art. 2126).\n\n"
    "10. Renseignements personnels\nLes renseignements du Client servent uniquement à réaliser son projet et à la facturation. Ils ne sont "
    "ni vendus ni partagés, sauf avec un professionnel ou une autorité quand le projet l'exige, avec l'accord du Client. Responsable de la "
    "protection des renseignements personnels : la propriétaire d'Abrisia Plan, contact@abrisia-plan.ca. Politique complète : "
    "abrisia-plan.ca/politique-confidentialite.\n\n"
    "11. Communications, signature et loi applicable\nLes avis et approbations par courriel sont valides. Le contrat peut être signé "
    "électroniquement ; la signature électronique a la même valeur qu'une signature à la main. Le contrat est régi par les lois du Québec.")

# Facture (envoyée toute seule après la signature, puis pour le solde)
DEFAULTS["facture_objet"] = "Votre facture – Abrisia Plan"
DEFAULTS["facture_texte"] = ("Bonjour {prenom},\n\nMerci d'avoir signé votre contrat ! Nous sommes heureux de commencer votre projet.\n\n"
                             "Voici votre facture. Vous pouvez payer le dépôt de 50 % ou le prix complet, par carte ou par virement Interac.\n\n"
                             "Dès la réception de votre paiement, votre dessinatrice communique avec vous.")
DEFAULTS["facture_solde_texte"] = ("Bonjour {prenom},\n\nMerci d'avoir approuvé votre plan ! Voici la facture du solde.\n\n"
                                   "Nous vous enverrons votre plan final dans un délai d'un jour ouvrable après la réception de votre paiement.")

# Devis refusé (part tout seul quand le client répond « Non » sur la page de son devis), avec deux boutons :
# « Recevoir un autre devis » et « Fermer mon dossier »
DEFAULTS["refus_devis_objet"] = "Votre devis Abrisia"
DEFAULTS["refus_devis_texte"] = ("Bonjour {prenom} {nom},\n\nVous avez refusé votre devis pour votre demande de plan. "
                                 "Souhaitez-vous un autre devis, ou préférez-vous fermer votre dossier ?")

# Modèles du bouton « Envoyer un courriel » : nom affiché -> (clé de l'objet, clé du texte),
# dans l'ordre du parcours client
MODELES = {
    "contact": ("Confirmation de la demande de devis (résumé et prix estimé)", "modele_contact_objet", "modele_contact"),
    "soumission": ("Le devis (bouton « Voir mon devis »)", "modele_soumission_objet", "modele_soumission"),
    "relance": ("Relance (le client ne répond pas)", "modele_relance_objet", "modele_relance"),
    "prix": ("Discuter du prix", "modele_prix_objet", "modele_prix"),
    "contrat": ("Renvoyer le devis et le contrat", "modele_contrat_objet", "modele_contrat"),
    "remerciement_non": ("Remerciement (le client dit non)", "modele_remerciement_non_objet", "modele_remerciement_non"),
    "refus_devis": ("Devis refusé (boutons « Recevoir un autre devis » et « Fermer mon dossier »)", "refus_devis_objet", "refus_devis_texte"),
    "bienvenue": ("Début du plan : félicitations", "modele_bienvenue_objet", "modele_bienvenue"),
    "preliminaires": ("Plan préliminaire (avec le PDF)", "modele_preliminaires_objet", "modele_preliminaires"),
    "mise_a_jour": ("Mise à jour du plan préliminaire", "modele_mise_a_jour_objet", "modele_mise_a_jour"),
    "revision_recue": ("Changements reçus", "modele_revision_recue_objet", "modele_revision_recue"),
    "revision_prete": ("Nouvelle version prête", "modele_revision_prete_objet", "modele_revision_prete"),
    "pre_final": ("Plan à approuver", "modele_pre_final_objet", "modele_pre_final"),
    "plans_finaux": ("Plans finaux", "modele_plans_finaux_objet", "modele_plans_finaux"),
    "merci": ("Remerciement de fin (lien pour un témoignage)", "modele_merci_objet", "modele_merci"),
    "paiement": ("Rappel de paiement", "modele_paiement_objet", "modele_paiement"),
}

# Libellés de la page « Courriels » de l'admin, dans l'ordre d'affichage
LABELS = {
    "confirmation_rappel": "Demande de devis : rappel de communication",
    "contact_confirmation_objet": "Message de contact : objet du remerciement",
    "contact_confirmation": "Message de contact : texte du remerciement",
    "pro_confirmation_objet": "Espace Pro : objet de l'accusé de réception",
    "pro_confirmation": "Espace Pro : texte de l'accusé de réception",
    "depot_objet": "Dépôt reçu : objet du courriel",
    "depot_intro": "Dépôt reçu : début commun",
    "depot_permis": "Dépôt reçu : Plan pour permis",
    "depot_complet": "Dépôt reçu : Plan complet",
    "depot_sur_mesure": "Dépôt reçu : Sur mesure",
    "modele_contact_objet": "Modèle « Premier contact (devis) » : objet",
    "modele_contact": "Modèle « Premier contact (devis) » : texte",
    "modele_soumission_objet": "Modèle « Devis » : objet",
    "modele_soumission": "Modèle « Devis » : texte",
    "modele_relance_objet": "Modèle « Relance » : objet",
    "modele_relance": "Modèle « Relance » : texte",
    "modele_prix_objet": "Modèle « Discuter du prix » : objet",
    "modele_prix": "Modèle « Discuter du prix » : texte",
    "modele_contrat_objet": "Modèle « Contrat » : objet",
    "modele_contrat": "Modèle « Contrat » : texte",
    "modele_remerciement_non_objet": "Modèle « Remerciement (non) » : objet",
    "modele_remerciement_non": "Modèle « Remerciement (non) » : texte",
    "modele_bienvenue_objet": "Dessin 1 « Premier contact » : objet",
    "modele_bienvenue": "Dessin 1 « Premier contact » : texte ({resume} = ce qui a été approuvé)",
    "modele_preliminaires_objet": "Dessin 2 « Plan préliminaire » : objet",
    "modele_preliminaires": "Dessin 2 « Plan préliminaire » : texte",
    "modele_mise_a_jour_objet": "Dessin 3 « Mise à jour » : objet",
    "modele_mise_a_jour": "Dessin 3 « Mise à jour » : texte",
    "modele_revision_recue_objet": "Modèle « Révision reçue » : objet",
    "modele_revision_recue": "Modèle « Révision reçue » : texte",
    "modele_revision_prete_objet": "Modèle « Plans révisés prêts » : objet",
    "modele_revision_prete": "Modèle « Plans révisés prêts » : texte",
    "modele_pre_final_objet": "Dessin 6 « Plan d'approbation » : objet",
    "modele_pre_final": "Dessin 6 « Plan d'approbation » : texte",
    "modele_plans_finaux_objet": "Modèle « Plans finaux » : objet",
    "modele_plans_finaux": "Modèle « Plans finaux » : texte",
    "modele_paiement_objet": "Modèle « Rappel de paiement » : objet",
    "modele_paiement": "Modèle « Rappel de paiement » : texte",
    "modele_merci_objet": "Modèle « Remerciement » : objet",
    "modele_merci": "Modèle « Remerciement » : texte",
    "contrat_paiement": "Contrat et facture : comment payer",
    "contrat_conditions": "Contrat : les articles ({delai} = délai selon le forfait)",
    "facture_objet": "Facture : objet du courriel",
    "facture_texte": "Facture du dépôt (part toute seule après la signature)",
    "facture_solde_texte": "Facture du solde (après l'approbation du plan)",
    "refus_devis_objet": "Devis refusé : objet (part tout seul)",
    "refus_devis_texte": "Devis refusé : texte (avant les boutons « Recevoir un autre devis » et « Fermer mon dossier »)",
}

MAX_LENGTH = 12000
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
