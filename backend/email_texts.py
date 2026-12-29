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
    "confirmation_rappel": "Pas encore choisi votre rendez-vous ? Choisissez le moment qui vous convient, "
                           "par téléphone, en vidéo ou en personne.",
    "depot_objet": "Dépôt reçu – votre projet est lancé !",
    "depot_intro": "Bonjour {prenom}, merci pour votre confiance ! Nous avons bien reçu votre dépôt. Pour la suite, "
                   "nous restons en contact par courriel, et lors de vos rendez-vous si vous en prenez. Vous recevrez aussi par courriel les messages de suivi de votre projet.",
    "depot_permis": "Nous commençons dès maintenant vos plans pour permis. Le forfait se fait en environ 3 semaines au total : "
                    "vous recevrez une première version bien avant.",
    "depot_complet": _TEXTE_COMPLET.replace("plans techniques. ", "plans techniques. Le forfait se fait en environ 1 mois et demi. ", 1),
    "depot_sur_mesure": ("Nous commençons dès maintenant le dessin de votre maison, pièce par pièce. Le forfait Sur mesure se fait en "
                         "environ 3 mois : nous prenons le temps de la faire à votre image. "
                         + _TEXTE_COMPLET.split("plans techniques. ", 1)[1]
                         + "\n\nVous trouverez aussi votre fiche de choix. Nous vous accompagnerons dans le choix de vos appareils."),
    # Modèles pré-rédigés, envoyés à la main depuis la fiche du client (bouton « Envoyer un courriel »)
    "modele_contact_objet": "Votre projet avec Abrisia Plan",
    "modele_contact": "Bonjour {prenom},\n\nMerci pour votre demande de devis pour votre projet : {projet}.\n\n"
                      "Voici ce que nous avons compris :\n{resume}\n\n"
                      "Si quelque chose est à corriger, répondez simplement à ce courriel. "
                      "Votre devis suit dans les 24 heures ouvrables.\n\n"
                      "Vous trouverez aussi notre guide, qui explique ce que comprend chaque forfait.",
    "modele_soumission_objet": "Votre devis – Abrisia Plan",
    "modele_soumission": "Bonjour {prenom},\n\nVotre devis pour votre projet ({projet}) est prêt.\n\n"
                         "Cliquez sur « Voir mon devis » : votre forfait, ce qu'il comprend, le délai, le prix et le contrat "
                         "sont sur une seule page. Vous pouvez l'accepter en ligne, ou nous dire ce que vous aimeriez changer.\n\n"
                         "Une question ? Répondez à ce courriel, ou choisissez votre rendez-vous sur www.abrisia-plan.ca/rendez-vous.",
    "modele_relance_objet": "Un petit suivi pour votre projet",
    "modele_relance": "Bonjour {prenom},\n\nUn petit suivi pour votre projet : {projet}. "
                      "Avez-vous eu le temps de regarder votre devis ?\n\n"
                      "Si quelque chose vous fait hésiter, on peut l'ajuster ensemble. Choisissez votre rendez-vous sur "
                      "www.abrisia-plan.ca/rendez-vous, ou répondez simplement à ce courriel.",
    "modele_prix_objet": "Trouvons ensemble la formule qui vous convient",
    "modele_prix": "Bonjour {prenom},\n\nMerci pour votre retour au sujet de votre devis pour votre projet : {projet}. "
                   "Nous comprenons que le budget compte, et nous voulons trouver avec vous une formule qui vous convient.\n\n"
                   "Voici quelques possibilités :\n"
                   "• choisir un autre forfait (par exemple le Plan pour permis, puis ajouter des éléments plus tard);\n"
                   "• retirer certaines options pour l'instant;\n"
                   "• payer en deux fois, comme prévu au contrat : un dépôt de 50 % pour commencer, puis le reste quand vous approuvez votre plan.\n\n"
                   "Répondez-nous par courriel avec ce qui vous convient, ou choisissez votre rendez-vous sur "
                   "www.abrisia-plan.ca/rendez-vous. Nous ajusterons votre devis.",
    "modele_contrat_objet": "Votre contrat et votre facture – Abrisia Plan",
    "modele_contrat": "Bonjour {prenom},\n\nMerci d'avoir accepté votre devis ! C'est un plaisir de travailler avec vous.\n\n"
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
                             "Nous les intégrons et nous vous envoyons la version mise à jour. "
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
                           "nous vous aiderons à y répondre.\n\n"
                           "Pendant votre construction, nous restons disponibles pour répondre à vos questions sur les plans "
                           "et pour prendre vos commentaires.",
    "modele_paiement_objet": "Petit rappel – votre facture Abrisia Plan",
    "modele_paiement": "Bonjour {prenom},\n\nNous nous permettons un petit rappel au sujet de votre facture pour votre projet : {projet}.\n\n"
                       "Si le paiement est déjà fait, merci, et ne tenez pas compte de ce message. "
                       "Sinon, n'hésitez pas à nous écrire si vous avez une question ou besoin d'un arrangement.",
    "modele_merci_objet": "Merci d'avoir choisi Abrisia Plan",
    "modele_merci": "Bonjour {prenom},\n\nVotre projet ({projet}) est terminé : merci de nous avoir fait confiance !\n\n"
                    "Un petit témoignage nous aiderait énormément : le bouton « Laisser un témoignage » est juste en dessous.\n\n"
                    "Quand votre construction sera finie, envoyez-nous une photo en répondant à ce courriel : nous adorons "
                    "voir nos plans devenir de vraies maisons.\n\n"
                    "Bonne construction !",
}

# Contrat en ligne (page /contrat) : conditions et façon de payer, modifiables dans l'admin
DEFAULTS["contact_confirmation_objet"] = "Merci pour votre message – Abrisia Plan"
DEFAULTS["contact_confirmation"] = (
    "Bonjour {prenom},\n\nMerci d'avoir écrit à Abrisia Plan. Nous avons bien reçu votre message et nous vous répondons dans les 24 heures ouvrables.\n\n"
    "Vous préférez en parler ? Choisissez votre rendez-vous sur www.abrisia-plan.ca/rendez-vous.\n\n"
    "Vous voulez ajouter un détail ? Répondez simplement à ce courriel.")
# Espace Pro : accusé de réception envoyé à l'entrepreneur (aucun prix)
DEFAULTS["pro_confirmation_objet"] = "Nous avons bien reçu votre demande – Abrisia Plan"
DEFAULTS["pro_confirmation"] = (
    "Bonjour {prenom},\n\nMerci pour votre demande à l'Espace Pro d'Abrisia Plan. Nous l'avons bien reçue, avec vos fichiers s'il y en avait.\n\n"
    "Nous la regardons et nous vous envoyons votre devis par courriel dans les 24 heures ouvrables.\n\n"
    "Vous préférez en parler ? Choisissez votre rendez-vous sur www.abrisia-plan.ca/rendez-vous?pour=entrepreneur.\n\n"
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
    "électroniquement ; la signature électronique a la même valeur qu'une signature à la main. Le contrat est régi par les lois du Québec.\n\n"
    "12. Photos de la construction (facultatif)\nSi le Client coche la case prévue à cet effet, Abrisia peut publier des photos de sa "
    "construction finie sur son site et sa page Facebook, sans l'adresse, et revenir la photographier à l'occasion, au fil des saisons, toujours de la rue, sans déranger. "
    "Le prénom et la ville du Client accompagnent les photos seulement s'il coche la seconde case. Le Client peut retirer son accord "
    "en tout temps, par courriel.")

# Facture (envoyée toute seule après la signature, puis pour le solde)
DEFAULTS["facture_objet"] = "Votre facture – Abrisia Plan"
DEFAULTS["facture_texte"] = ("Bonjour {prenom},\n\nMerci d'avoir signé votre contrat ! Nous sommes heureux de commencer votre projet.\n\n"
                             "Voici votre facture. Vous pouvez payer le dépôt de 50 % ou le prix complet, par carte ou par virement Interac.\n\n"
                             "Dès la réception de votre paiement, nous commençons vos plans et nous vous écrivons.")
DEFAULTS["facture_solde_texte"] = ("Bonjour {prenom},\n\nMerci d'avoir approuvé votre plan ! Voici la facture du solde.\n\n"
                                   "Nous vous enverrons votre plan final dans un délai d'un jour ouvrable après la réception de votre paiement.")

# Devis refusé (part tout seul quand le client répond « Non » sur la page de son devis), avec deux boutons :
# « Recevoir un autre devis » et « Fermer mon dossier »
DEFAULTS["refus_devis_objet"] = "Votre devis Abrisia"
DEFAULTS["refus_devis_texte"] = ("Bonjour {prenom},\n\nVous avez refusé votre devis pour votre demande de plan. "
                                 "Souhaitez-vous un autre devis, ou préférez-vous fermer votre dossier ?")


# Visite photo (facultatif) : seulement si le client a coché la case photo au contrat (bouton dans sa fiche)
DEFAULTS["modele_avis_photo_objet"] = "Visite photo de votre maison"
DEFAULTS["modele_avis_photo"] = ("Bonjour {prenom},\n\nJe passerai photographier votre maison le {date}. "
                                 "Si ce moment ne vous convient pas, répondez simplement à ce courriel.\n\n"
                                 "Merci encore de partager votre projet avec nous !")

# Collection (achat d'un modèle) : confirmation de commande, facture et envoi des plans
DEFAULTS["kit_confirmation_objet"] = "Votre commande est confirmée – Abrisia Plan"
DEFAULTS["kit_confirmation_payee"] = ("Merci pour votre commande ! Votre paiement est reçu.\n\n"
                                      "Nous vous envoyons les plans de votre modèle par courriel dans un délai d'un jour ouvrable.")
DEFAULTS["kit_confirmation_facture"] = ("Merci pour votre commande !\n\n"
                                        "Nous vous envoyons votre facture dans les 24 heures ouvrables. Dès votre paiement reçu, "
                                        "nous vous envoyons les plans de votre modèle dans un délai d'un jour ouvrable.")
DEFAULTS["kit_confirmation_fin"] = ("Une question, ou une petite modification à faire au modèle ? "
                                    "Répondez à ce courriel, ou choisissez votre rendez-vous.")
DEFAULTS["collection_facture_objet"] = "Votre facture – Abrisia Plan"
DEFAULTS["collection_facture"] = ("Bonjour {prenom},\n\nMerci pour votre commande ! Voici votre facture pour le modèle {modele}. "
                                  "Vous pouvez payer par virement Interac.\n\n"
                                  "Dès votre paiement reçu, nous vous envoyons vos plans dans un délai d'un jour ouvrable.")
DEFAULTS["collection_plans_objet"] = "Les plans de votre modèle – Abrisia Plan"
DEFAULTS["collection_plans"] = ("Bonjour {prenom},\n\nVoici les plans de votre modèle {modele}. "
                                "Ils sont prêts à être déposés à votre municipalité.\n\n"
                                "Vous trouverez aussi notre guide pour les démarches auprès de la ville.\n\n"
                                "Pendant votre construction, nous restons disponibles pour répondre à vos questions sur les plans "
                                "et pour prendre vos commentaires.")

# Collection, plan avec modifications : demande gratuite, prix donné par Noémie, paiement, puis dessin
DEFAULTS["modif_recue_objet"] = "Votre demande de modifications – Abrisia Plan"
DEFAULTS["modif_recue"] = ("Bonjour {prenom},\n\nMerci de votre intérêt pour le modèle {modele}. Votre demande est gratuite et ne vous engage à rien.\n\n"
                           "La suite :\n"
                           "1. Nous regardons vos changements et nous vous envoyons le prix par courriel dans les 24 heures ouvrables.\n"
                           "2. S'il vous convient, vous payez le plan et les modifications en ligne.\n"
                           "3. Nous dessinons, puis vous recevez un plan préliminaire à vérifier.\n"
                           "4. Quand vous l'approuvez, vous recevez votre plan final.\n\n"
                           "Un détail à ajouter ? Répondez simplement à ce courriel.")
DEFAULTS["modif_prix_objet"] = "Le prix de vos modifications – Abrisia Plan"
DEFAULTS["modif_prix"] = "Bonjour {prenom},\n\nNous avons regardé vos changements pour le modèle {modele}. Voici le prix :"
DEFAULTS["modif_prix_fin"] = ("Après votre paiement, vous recevrez un plan préliminaire à vérifier, puis votre plan final quand vous l'aurez approuvé.\n\n"
                              "Une question, ou un changement à corriger ? Répondez simplement à ce courriel avant de payer.")
DEFAULTS["modif_payee"] = ("Merci pour votre commande ! Votre paiement est reçu : nous commençons à dessiner vos modifications.\n\n"
                           "Vous recevrez d'abord un plan préliminaire à vérifier, puis votre plan final quand vous l'aurez approuvé.")
# Collection, « Demander mes meubles » : même parcours, le client paie seulement les plans de ses meubles
DEFAULTS["meubles_invitation"] = ("Des meubles faits pour votre maison {modele} ? Vanité, garde-robe, commode, bibliothèque : "
                                  "demandez les plans de meubles dessinés aux mesures exactes de votre maison. La demande est gratuite.")
DEFAULTS["meubles_recue_objet"] = "Votre demande de meubles – Abrisia Plan"
DEFAULTS["meubles_recue"] = ("Bonjour {prenom},\n\nMerci ! Nous avons reçu votre demande de plans de meubles pour la maison {modele}. "
                             "Votre demande est gratuite et ne vous engage à rien.\n\n"
                             "La suite :\n"
                             "1. Nous regardons vos meubles et nous vous envoyons le prix des plans par courriel dans les 24 heures ouvrables.\n"
                             "2. S'il vous convient, vous payez en ligne.\n"
                             "3. Nous dessinons, puis vous recevez des plans préliminaires à vérifier.\n"
                             "4. Quand vous les approuvez, vous recevez vos plans finaux : construisez vos meubles vous-même ou remettez les plans à votre ébéniste.\n\n"
                             "Vous achetez les plans, pas les meubles. Un détail à ajouter ? Répondez simplement à ce courriel.")
DEFAULTS["meubles_prix_objet"] = "Le prix de vos plans de meubles – Abrisia Plan"
DEFAULTS["meubles_prix"] = "Bonjour {prenom},\n\nNous avons regardé les meubles demandés pour votre maison {modele}. Voici le prix des plans :"
DEFAULTS["meubles_prix_fin"] = ("Vous achetez les plans, pas les meubles. Après votre paiement, vous recevrez des plans préliminaires à vérifier, puis vos plans finaux quand vous les aurez approuvés.\n\n"
                                "Une mesure a changé pendant la construction ? Répondez simplement à ce courriel avant de payer.")
DEFAULTS["meubles_payee"] = ("Merci pour votre commande ! Votre paiement est reçu : nous commençons à dessiner vos meubles.\n\n"
                             "Vous recevrez d'abord des plans préliminaires à vérifier, puis vos plans finaux quand vous les aurez approuvés.")
DEFAULTS["modif_fin"] = "Une question ? Répondez à ce courriel, ou choisissez votre rendez-vous."

# Textes du site (page « Courriels et textes » de l'admin, onglet « Site ») : lus par le site public
SITE_KEYS = (
    "site_bandes_haut", "site_bande_bas", "site_pied_texte",
    "site_devis_confiance", "site_devis_rdv", "site_sur_mesure_phrase",
    "site_rassure_titre", "site_rassure_texte", "site_construction",
    "site_merci_titre", "site_merci_texte", "site_apropos_phrase",
    "site_offre_afficher", "site_offre_titre", "site_offre_debut", "site_offre_fin", "site_offre_places",
    "site_parrainage_afficher", "site_parrainage_titre", "site_parrainage_texte",
)
DEFAULTS.update({
    "site_bandes_haut": ("Pour bâtir au printemps, les plans se font l'hiver.\n"
                         "Votre maison, à votre image, enfin sur papier.\n"
                         "Construire au lieu d'acheter, c'est choisir chaque pièce."),
    "site_bande_bas": "Votre maison, à votre image, enfin sur papier.",
    "site_pied_texte": "Plans résidentiels pour permis partout au Québec, 100 % en ligne, en français.",
    "site_devis_confiance": "Une vraie personne d'ici, qui vous répond en 24 heures ouvrables.",
    "site_devis_rdv": "Vous préférez en parler ? Réservez un appel gratuit d'environ 15 à 20 minutes, selon vos disponibilités.",
    "site_sur_mesure_phrase": "La maison de vos rêves, pièce par pièce, prête à construire.",
    "site_rassure_titre": "Des plans prêts pour votre permis, sans mauvaise surprise.",
    "site_rassure_texte": "Révisions incluses jusqu'à votre approbation. Une correction à faire ? Nous la réglons avec vous.",
    "site_construction": ("Pendant votre construction, nous restons disponibles pour répondre à vos questions sur les plans "
                          "et pour prendre vos commentaires."),
    "site_merci_titre": "Merci, votre demande est envoyée !",
    "site_merci_texte": "Choisissez maintenant votre rendez-vous. Nous regardons votre projet ensemble, sans attendre.",
    "site_apropos_phrase": "Construire au lieu d'acheter, c'est choisir chaque pièce.",
    "site_offre_afficher": "non",
    "site_offre_titre": "Offre de janvier 2027 : un rabais sur nos 5 premiers plans de l'année.",
    "site_offre_debut": "2027-01-01",
    "site_offre_fin": "2027-01-31",
    "site_offre_places": "5",
    "site_parrainage_afficher": "non",
    "site_parrainage_titre": "Vous nous référez un client ou un autre entrepreneur ?",
    "site_parrainage_texte": "Quand il commande ses plans, vous recevez un rabais sur votre prochain plan.",
})

# Modèles du bouton « Envoyer un courriel » : nom affiché -> (clé de l'objet, clé du texte),
# dans l'ordre du parcours client
MODELES = {
    "contact": ("Premier contact (résumé de la demande)", "modele_contact_objet", "modele_contact"),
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
    "avis_photo": ("Avis de visite photo (si le client a coché la case photo)", "modele_avis_photo_objet", "modele_avis_photo"),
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
    "modele_avis_photo_objet": "Avis de visite photo : objet",
    "modele_avis_photo": "Avis de visite photo : texte ({date} = la date choisie)",
    "kit_confirmation_objet": "Collection : objet de la confirmation de commande",
    "kit_confirmation_payee": "Collection : commande payée par carte",
    "kit_confirmation_facture": "Collection : commande sans paiement en ligne (facture à venir)",
    "kit_confirmation_fin": "Collection : fin de la confirmation (avant le bouton de rendez-vous)",
    "collection_facture_objet": "Collection : objet de la facture",
    "collection_facture": "Collection : texte de la facture ({modele} = le modèle)",
    "collection_plans_objet": "Collection : objet de l'envoi des plans",
    "collection_plans": "Collection : texte de l'envoi des plans ({modele} = le modèle)",
    "modif_recue_objet": "Collection, modifications : objet de la demande reçue",
    "modif_recue": "Collection, modifications : demande reçue ({modele} = le modèle)",
    "modif_prix_objet": "Collection, modifications : objet du courriel du prix",
    "modif_prix": "Collection, modifications : texte avant le prix ({modele} = le modèle)",
    "modif_prix_fin": "Collection, modifications : texte après le bouton pour payer",
    "modif_payee": "Collection, modifications : paiement reçu",
    "meubles_invitation": "Collection, confirmation d'achat d'une maison : invitation à demander ses meubles ({modele} = la maison)",
    "meubles_recue_objet": "Collection, meubles : objet de la demande reçue",
    "meubles_recue": "Collection, meubles : demande reçue ({modele} = la maison)",
    "meubles_prix_objet": "Collection, meubles : objet du courriel du prix",
    "meubles_prix": "Collection, meubles : texte avant le prix ({modele} = la maison)",
    "meubles_prix_fin": "Collection, meubles : texte après le bouton pour payer",
    "meubles_payee": "Collection, meubles : paiement reçu",
    "modif_fin": "Collection, modifications : fin du courriel de paiement reçu",
    "site_bandes_haut": "Site : bande dorée du haut (une phrase par ligne, elles changent toutes seules)",
    "site_bande_bas": "Site : bande dorée du bas",
    "site_pied_texte": "Site : phrase du bas de page",
    "site_devis_confiance": "Site, page devis : phrase de confiance",
    "site_devis_rdv": "Site, page devis : phrase sur le rendez-vous",
    "site_sur_mesure_phrase": "Site, page devis : phrase du forfait Sur mesure",
    "site_rassure_titre": "Site, page devis : titre sous le bouton d'envoi",
    "site_rassure_texte": "Site, page devis : phrase sur les révisions",
    "site_construction": "Site, page devis : phrase sur la construction",
    "site_merci_titre": "Site : titre après l'envoi de la demande de devis",
    "site_merci_texte": "Site : phrase après l'envoi de la demande de devis",
    "site_apropos_phrase": "Site, À propos : phrase ajoutée",
    "site_offre_afficher": "Offre : afficher sur la page devis (oui ou non)",
    "site_offre_titre": "Offre : texte",
    "site_offre_debut": "Offre : premier jour (AAAA-MM-JJ)",
    "site_offre_fin": "Offre : dernier jour (AAAA-MM-JJ)",
    "site_offre_places": "Offre : nombre de places",
    "site_parrainage_afficher": "Parrainage : afficher sur l'Espace Pro (oui ou non)",
    "site_parrainage_titre": "Parrainage : titre",
    "site_parrainage_texte": "Parrainage : texte",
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


def site_texts() -> dict:
    """Textes du site public (rien de secret)."""
    return {key: get(key) for key in SITE_KEYS}


def all_texts() -> list:
    return [{"key": key, "label": LABELS[key], "value": get(key), "default": DEFAULTS[key]} for key in LABELS]
