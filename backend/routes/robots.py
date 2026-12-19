"""Les robots d'Abrisia : le Robot Vendeur et le Journal des robots.

Principe : les robots PRÉPARENT, l'équipe APPROUVE. Rien ne part chez un client sans un clic
« Approuver » dans la page « À approuver » de l'admin.

- Robot Vendeur : pour chaque nouvelle demande, prépare la soumission (prix calculé avec la grille
  de prix quand c'est possible) ou un premier contact ; prépare une relance quand un client n'a
  pas eu de nouvelles depuis 3 jours ; note si le client est « chaud ».
- Journal des robots (collection `journal_robots`) : chaque robot y écrit ce qu'il fait ; tous
  les robots et l'équipe peuvent le lire.

Gratuit : aucun appel à une IA payante. Le robot utilise les modèles de courriel et la grille.
Le robot travaille quand une demande arrive et quand quelqu'un ouvre « À approuver »
(le serveur gratuit s'endort : pas de minuterie à payer).
"""
from datetime import datetime, timedelta
import logging
import re

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException

import email_texts
from auth import require_equipe, require_admin
from database import get_database
import statuts

logger = logging.getLogger(__name__)
router = APIRouter(tags=["robots"])

ROBOT_DEVIS = "Robot Vendeur"
DELAI_RELANCE = timedelta(days=3)
DELAI_PREMIER_CONTACT = timedelta(minutes=30)
RELANCES_MAX = 2
NOMS_FORFAITS = {"permis": "Plan pour permis", "complet": "Plan complet", "sur_mesure": "Sur mesure"}
_dernier_tour = {"quand": None}

# Heures d'envoi des courriels aux clients (heure du Québec) : jamais la nuit.
# Approuvé en dehors de ces heures : le courriel est programmé et part le matin à 8 h.
FUSEAU = "America/Toronto"
HEURE_DEBUT, HEURE_FIN = 8, 20


def _heure_quebec(quand: datetime = None) -> datetime:
    from zoneinfo import ZoneInfo
    return (quand or datetime.utcnow()).replace(tzinfo=ZoneInfo("UTC")).astimezone(ZoneInfo(FUSEAU))


def heure_correcte(quand: datetime = None) -> bool:
    return HEURE_DEBUT <= _heure_quebec(quand).hour < HEURE_FIN


def prochain_envoi(quand: datetime = None) -> datetime:
    """Le prochain moment correct pour envoyer (en UTC, sans fuseau, comme le reste de la base)."""
    from zoneinfo import ZoneInfo
    local = _heure_quebec(quand)
    if HEURE_DEBUT <= local.hour < HEURE_FIN:
        return quand or datetime.utcnow()
    jour = local.date() if local.hour < HEURE_DEBUT else local.date() + timedelta(days=1)
    matin = datetime(jour.year, jour.month, jour.day, HEURE_DEBUT, tzinfo=ZoneInfo(FUSEAU))
    return matin.astimezone(ZoneInfo("UTC")).replace(tzinfo=None)


def _quand_lisible(utc: datetime) -> str:
    local = _heure_quebec(utc)
    aujourdhui = _heure_quebec().date()
    jour = "aujourd'hui" if local.date() == aujourdhui else "demain" if local.date() == aujourdhui + timedelta(days=1) else local.strftime("%d/%m")
    return f"{jour} à {local.hour} h"
LIBELLES = {
    "manuel": "Courriel écrit dans la fiche",
    "remerciement": "Remerciement (le client a dit non)",
    "demande": "Courriel préparé à votre demande", "soumission": "Devis préparé", "premier_contact": "Premier contact préparé",
            "relance": "Relance préparée", "contrat": "Contrat préparé"}


async def ecrire_journal(db, robot: str, message: str, devis_id=None):
    await db.journal_robots.insert_one({"robot": robot, "message": message[:500],
                                        "devis_id": str(devis_id) if devis_id else None, "date": datetime.utcnow()})


def _resume_avec_description(devis: dict) -> str:
    """Le résumé de la demande (comme au premier contact) et la description écrite par le client."""
    try:
        from routes.devis import _resume_besoins, _recap_demande
        resume = _resume_besoins(devis)
        desc = next((v for l, v in _recap_demande(devis) if l == "Votre description"), "")
    except Exception:
        resume, desc = "", ""
    if desc:
        resume = (resume + "\n" if resume and "compléter" not in resume else "") + f"• Votre description : {desc}"
    return resume or "• (à compléter ensemble)"


def _resume_complet(devis: dict) -> str:
    """Courriel 1 : toutes les informations de la demande de devis, en résumé clair."""
    try:
        from routes.devis import _recap_demande
        recap = _recap_demande(devis)
    except Exception:
        recap = []
    lignes = [f"• {l} : {v}" for l, v in recap if l != "Votre description"]
    if devis.get("adresse_projet"):
        lignes.append(f"• Adresse du projet : {devis['adresse_projet']}")
    styles = [str(x) for x in devis.get("styles") or [] if x]
    if styles:
        lignes.append(f"• Style : {', '.join(styles)}")
    if devis.get("representation_type"):
        lignes.append(f"• Présentation souhaitée : {devis['representation_type']}")
    for q in devis.get("questionnaire") or []:
        rep = str(q.get("reponse") or "").strip()
        if rep:
            lignes.append(f"• {q.get('question')} : {rep}")
    desc = next((v for l, v in recap if l == "Votre description"), "")
    if desc:
        lignes.append(f"• Votre description : {desc}")
    if devis.get("fichiers"):
        lignes.append(f"• Fichiers reçus : {len(devis['fichiers'])}")
    if devis.get("contact_preference"):
        lignes.append(f"• Pour en discuter : {str(devis['contact_preference']).lower()}")
    return "\n".join(lignes) or "• (à compléter ensemble)"


def _nettoyer(texte: str) -> str:
    """« votre projet : votre projet » quand le client n'a pas choisi de type de projet."""
    return re.sub(r"votre projet\s*:\s*votre projet", "votre projet", texte, flags=re.I)


def _valeurs(devis: dict) -> dict:
    try:
        from routes.devis import _resume_besoins
        resume = _resume_besoins(devis)
    except Exception:
        resume = ""
    return {"prenom": devis.get("prenom") or "", "projet": (devis.get("project_type") or "votre projet").lower(), "resume": resume}


# Ce que le robot repère dans la description du client : (mots à chercher, ce qu'on écrit au client)
ELEMENTS_PROJET = [
    (("salle de bain", "sdb", "toilette", "douche"), "une salle de bain"),
    (("salle mecanique", "glycol", "plancher chauffant", "radiant", "chaudiere"), "une salle mécanique et le chauffage par le plancher"),
    (("compresseur",), "un compresseur à air"),
    (("echangeur d'air", "echangeur d air", "vrc"), "un échangeur d'air"),
    (("escalier",), "un escalier"),
    (("porte de garage", "portes de garage"), "les portes de garage"),
    (("2e etage", "deuxieme etage", "etage", "mezzanine", "habitable"), "un espace habitable à l'étage"),
    (("cuisine", "ilot"), "la cuisine"),
    (("chambre",), "les chambres"),
    (("atelier", "travailler", "etabli"), "un espace de travail"),
    (("salon", "tele", "jeux"), "un espace salon ou détente"),
    (("bureau",), "un bureau"),
    (("sous-sol", "sous sol"), "un sous-sol"),
    (("galerie", "terrasse", "patio", "balcon"), "une galerie ou terrasse"),
    (("foyer", "poele"), "un foyer ou poêle"),
    (("rangement", "walk-in", "garde-robe"), "du rangement"),
]


def etages_lisible(n) -> str:
    try:
        n = float(n or 1)
    except (TypeError, ValueError):
        return ""
    # Les mêmes mots que dans le devis : le rez-de-chaussée ne compte pas comme un étage
    return {1: "Rez-de-chaussée", 1.25: "Rez-de-chaussée avec mezzanine", 1.5: "Rez-de-chaussée et demi-étage",
            2: "Rez-de-chaussée et 1 étage", 3: "Rez-de-chaussée et 2 étages"}.get(n) or f"{n:g} étages"


def analyser_demande(devis: dict):
    """Lit la demande du client. Retourne (ce qu'on a compris, conseils pour Noémie, guides en plus)."""
    # La description du client + ses réponses au questionnaire (ex. « Garage avec étage habitable », « Salle de bain : Oui »)
    reponses_oui = [f"{q.get('question', '')} {q.get('reponse', '')}" for q in devis.get("questionnaire") or []
                    if _simple(q.get("reponse", "")) not in ("non", "aucun", "a discuter")]
    texte = _simple(" ".join([str(devis.get("notes") or ""), str(devis.get("project_type") or "")] + reponses_oui))
    compris = [phrase for mots, phrase in ELEMENTS_PROJET if any(m in texte for m in mots)]
    conseils, guides = [], []
    rep = {_simple(q.get("question", "")): str(q.get("reponse", "")) for q in devis.get("questionnaire") or []}
    def reponse(*mots):
        for q, r in rep.items():
            if all(m in q for m in mots):
                return r
        return ""
    calc = devis.get("calculateur") or {}
    if calc.get("largeur") and calc.get("profondeur"):
        compris.insert(0, f"un bâtiment d'environ {calc['largeur']:g} × {calc['profondeur']:g} pi"
                          + (f", {etages_lisible(calc.get('etages'))}" if calc.get("etages") else ""))
    ville = reponse("municipalite")
    if ville:
        compris.append(f"un terrain à {ville}")
    zonage = _simple(reponse("zonage"))
    if zonage and ("pas" in zonage or "non" in zonage):
        conseils.append("Zonage pas encore vérifié : Guide 3 ajouté, à vérifier avant de commencer les plans.")
        guides.append("guide_3")
    qui = _simple(reponse("qui", "construire"))
    if "moi" in qui or "auto" in qui:
        conseils.append("Autoconstructeur : des plans détaillés l'aideront beaucoup (le Plan complet est conseillé).")
    budget = reponse("budget")
    if budget:
        conseils.append(f"Budget de construction : {budget}.")
    quand = reponse("quand")
    if quand:
        conseils.append(f"Début des travaux souhaité : {quand}.")
    financement = _simple(reponse("financement"))
    if "approuve" in financement:
        conseils.append("Financement déjà approuvé : client sérieux.")
    forfait = forfait_du_devis(devis)
    if forfait == "permis" and any("salle de bain" in c or "mecanique" in _simple(c) for c in compris):
        conseils.append("Il veut une salle de bain ou une salle mécanique : le Plan complet (plomberie incluse) peut lui convenir mieux.")
    type_simple = _simple(calc.get("type") or devis.get("project_type") or "")
    complexe = [c for c in compris if any(m in _simple(c) for m in ("salle de bain", "mecanique", "habitable"))]
    if "garage" in type_simple and "habitable" not in type_simple and complexe:
        conseils.append("Projet plus complexe qu'un garage simple (" + ", ".join(complexe) + ") : vérifiez le prix "
                        "(type « Garage avec étage habitable » conseillé).")
    if calc.get("type") == "Autre" or (calc.get("type") and not forfait):
        conseils.append("Type de construction ou forfait pas dans la grille : vérifiez bien le prix.")
    if not (devis.get("notes") or "").strip():
        conseils.append("Aucune description du projet : posez-lui quelques questions.")
    return compris, conseils, guides


def forfait_du_devis(devis: dict) -> str:
    """Le forfait choisi : celui que Noémie a mis dans la fiche (« Forfait accepté »), sinon celui du calculateur,
    sinon celui coché dans la liste du formulaire."""
    if devis.get("forfait") in NOMS_FORFAITS:
        return devis["forfait"]
    calc = devis.get("calculateur") or {}
    if calc.get("forfait") in NOMS_FORFAITS:
        return calc["forfait"]
    noms = _simple(" ".join(str(n) for n in devis.get("plans_noms") or []))
    for cle, nom in (("sur_mesure", "sur mesure"), ("complet", "plan complet"), ("permis", "plan pour permis")):
        if nom in noms:
            return cle
    return ""


async def estimer_prix(db, devis: dict):
    """Prix estimé avec la grille (type × forfait, étages, minimum). None si impossible."""
    calc = devis.get("calculateur") or {}
    doc = await db.site_settings.find_one({"key": "grille_prix"})
    grille = (doc or {}).get("grille")
    surface = calc.get("surface")
    forfait = forfait_du_devis(devis)
    if grille and surface and calc.get("type") and forfait:
        ligne = next((t for t in grille.get("types", []) if t.get("type") == calc["type"]), None)
        if ligne:
            rate = float(ligne["tarifs"].get(forfait) or 0)
            if float(ligne.get("surface_max") or 0) > 0:
                surface = min(float(surface), float(ligne["surface_max"]))  # le prix ne dépasse pas la surface permise
            etages = float(calc.get("etages") or 1)
            cle = f"{etages:g}" if etages < 2 else str(int(min(etages, 3)))
            supp = float(grille.get("etages", {}).get(cle, 0)) if etages > 1 else 0
            if calc.get("sous_sol"):
                supp += float(grille.get("etages", {}).get("sous_sol", 0) or 0)  # supplément pour le sous-sol
            minimum = float(grille.get("minimums", {}).get(forfait, 0))
            base = 0.0  # plus de « prix de base » : le minimum du forfait le remplace
            prix = max(minimum, round(base + float(surface) * rate * (1 + supp / 100)))
            maximum = float(grille.get("maximums", {}).get(forfait, 0) or 0)  # 0 = pas de maximum
            return min(prix, round(maximum)) if maximum > 0 else prix
    if calc.get("estimation"):
        return int(calc["estimation"])
    return None


def temperature(devis: dict) -> str:
    """Client chaud / tiède / froid, selon ce qu'il a déjà donné."""
    points = 0
    calc = devis.get("calculateur") or {}
    points += 2 if calc.get("surface") else 0
    points += 1 if devis.get("telephone") else 0
    points += 1 if devis.get("fichiers") else 0
    points += 1 if (devis.get("notes") or "").strip() else 0
    points += 1 if devis.get("questionnaire") else 0
    return "chaud" if points >= 4 else "tiède" if points >= 2 else "froid"


ORDRE_FORFAITS = ["permis", "complet", "sur_mesure"]


async def contenu_forfait(db, forfait: str) -> list:
    """Ce que comprend le forfait, d'après la page « Prix du devis » de l'admin.
    Un forfait plus complet comprend aussi ce qu'il y a dans les précédents (« En plus : … »)."""
    if forfait not in ORDRE_FORFAITS:
        return []
    lignes = []
    for f in ORDRE_FORFAITS[:ORDRE_FORFAITS.index(forfait) + 1]:
        nom = NOMS_FORFAITS[f]
        opt = await db.plan_options.find_one({"name": {"$regex": nom, "$options": "i"}})
        desc = (opt or {}).get("description", "").strip()
        if desc.lower().startswith("en plus"):
            desc = desc.split(":", 1)[-1].strip()
        for morceau in [m.strip() for m in desc.replace(";", ".").split(".") if m.strip()]:
            if not morceau.lower().startswith("environ"):  # les délais ne vont pas dans la liste
                lignes.append(morceau[0].upper() + morceau[1:])
    return lignes


async def contenu_forfait_groupes(db, forfait: str) -> list:
    """Le même contenu, par niveau : [{"titre": "Plan pour permis (la base)", "items": [...]}, {"titre": "Plan complet ajoute", ...}]"""
    if forfait not in ORDRE_FORFAITS:
        return []
    groupes = []
    niveaux = ORDRE_FORFAITS[:ORDRE_FORFAITS.index(forfait) + 1]
    for n, f in enumerate(niveaux):
        nom = NOMS_FORFAITS[f]
        opt = await db.plan_options.find_one({"name": {"$regex": nom, "$options": "i"}})
        desc = (opt or {}).get("description", "").strip()
        if desc.lower().startswith("en plus"):
            desc = desc.split(":", 1)[-1].strip()
        items = []
        for morceau in [m.strip() for m in desc.replace(";", ".").split(".") if m.strip()]:
            if morceau.lower().startswith("environ"):
                continue
            # « Plan du terrain, vues en plan, élévations » : une ligne par élément
            items += [x.strip()[0].upper() + x.strip()[1:] for x in morceau.split(",") if x.strip()]
        if items:
            titre = nom if len(niveaux) == 1 else (f"{nom} (la base)" if n == 0 else f"{nom} ajoute")
            groupes.append({"titre": titre, "items": items})
    return groupes


def _simple(texte: str) -> str:
    import unicodedata
    t = unicodedata.normalize("NFD", str(texte).lower())
    return "".join(c for c in t if unicodedata.category(c) != "Mn")


MOTS_VIDES = {"plan", "plans", "indicatif", "indicative", "pour", "votre", "avec", "inclut", "complet", "detaille", "detailles"}


def deja_inclus(option: str, inclus: list) -> bool:
    """L'option est-elle déjà dans le forfait ? (« Plan indicatif de plomberie » et « Plomberie, … »)"""
    import re
    texte = _simple(" ".join(inclus))
    nom = _simple(re.sub(r"\([^)]*\)\s*$", "", option))
    mots = [m for m in re.findall(r"[a-z]+", nom) if len(m) >= 5 and m not in MOTS_VIDES]
    # « electricite » / « electrique » : on compare le début du mot
    return any(m[:7] in texte for m in mots)


def prix_option(nom: str) -> int:
    """« Plan de fondation (300 $) » -> 300 ; « Calculs de matériaux (Sur devis) » -> 0."""
    import re
    m = re.search(r"\(([\d\s]+)\s*\$\)\s*$", str(nom))
    return int(m.group(1).replace(" ", "")) if m else 0


def _montant(n) -> str:
    return f"{int(n):,} $".replace(",", " ")


async def _preparer(db, devis: dict, type_: str, objet: str, texte: str, guides: list, note: str, modele: str = None):
    objet, texte = _nettoyer(objet), _nettoyer(texte)
    await db.robot_actions.insert_one({
        "robot": ROBOT_DEVIS, "type": type_, "devis_id": str(devis["_id"]), "modele": modele,
        "client": f"{devis.get('prenom', '')} {devis.get('nom', '')}".strip() or devis.get("email", ""),
        "email": devis.get("email", ""), "objet": objet, "texte": texte, "guides": guides,
        "note": note, "statut": "a_approuver", "created_at": datetime.utcnow(),
    })
    await ecrire_journal(db, ROBOT_DEVIS, f"{LIBELLES.get(type_, type_)} pour "
                         f"{devis.get('prenom', '')} {devis.get('nom', '')} → À approuver. {note}", devis["_id"])
    # Réponses automatiques activées : le premier contact, les relances et le courriel du contrat partent tout seuls
    # (aux heures correctes). Les soumissions avec prix suivent leur propre réglage.
    # Une réponse à un message « Nous joindre » attend toujours votre approbation (elle doit répondre à sa question)
    if type_ in TYPES_AUTOMATIQUES and devis.get("source") != "contact" and (await reglages_robots(db)).get("reponses_auto"):
        action = await db.robot_actions.find_one({"devis_id": str(devis["_id"]), "type": type_, "statut": "a_approuver"},
                                                 sort=[("created_at", -1)])
        if action:
            try:
                await approuver(str(action["_id"]), {}, {"name": ROBOT_DEVIS, "role": "admin"})
            except Exception as e:
                logger.warning(f"Réponse automatique non envoyée, elle attend votre approbation : {e}")


TYPES_AUTOMATIQUES = ("premier_contact", "relance", "contrat", "remerciement")


async def preparer_pour_nouvelle_demande(db, devis: dict, comme_confirmation: bool = False):
    """Nouvelle demande : le premier contact d'abord (résumé de sa demande, guide 1, guide de croquis),
    puis le devis (courriel 2) se prépare tout de suite avec le prix calculé. Les deux attendent
    l'approbation de Noémie dans « À approuver »."""
    if await db.robot_actions.find_one({"devis_id": str(devis["_id"]), "type": {"$in": ["soumission", "premier_contact"]}}):
        return
    v = _valeurs(devis)
    v["resume"] = _resume_complet(devis)  # toutes les informations de sa demande de devis
    if devis.get("estimation_affichee"):
        # La même fourchette que celle affichée au client dans le formulaire
        v["resume"] += (f"\n\nPrix estimé : {devis['estimation_affichee']}. "
                        "Votre devis final suit dans les 24 heures ouvrables.")
    compris, conseils, _ = analyser_demande(devis)
    prix = await estimer_prix(db, devis)
    note = (f"Client {temperature(devis)}. Premier contact : le résumé de sa demande ; son devis est prêt lui aussi dans « À approuver » (promis dans les 24 h ouvrables). "
            + (f"Estimation avec votre grille : {_montant(prix)}. " if prix else "")
            + (" · ".join(conseils) if conseils else ""))
    texte = email_texts.fill(email_texts.get("modele_contact"), **v)
    objet = email_texts.fill(email_texts.get("modele_contact_objet"), **v)
    if comme_confirmation:
        # Il remplace la confirmation de demande : il commence comme elle (bien reçue, ce qu'on a reçu, comment on vous joint)
        objet = "Nous avons bien reçu votre demande de devis – Abrisia Plan"
        # Fichiers reçus et moyen de contact : déjà dans le résumé complet
        texte += ("\n\nCeci est une confirmation automatique. Vous pouvez quand même répondre directement à ce courriel : "
                  "nous lisons chaque réponse.")
    # Le client a demandé qu'on l'appelle : on le lui confirme
    if re.search(r"t[ée]l[ée]phone|appel", _simple(devis.get("contact_preference") or "")):
        texte = texte.replace("Faites-nous savoir si vous souhaitez être contacté par téléphone. Sinon, les échanges se poursuivront par courriel.",
                              "Vous nous avez demandé de vous appeler : nous vous appellerons pour en discuter.", 1)
    if devis.get("source") == "contact":
        # Prospect venu du formulaire « Nous joindre » : il a écrit un message, pas une demande de devis.
        # Réponse à son message (sans résumé de devis ni boutons Oui / Non), avec deux boutons :
        # « Prendre rendez-vous ». Elle attend toujours votre approbation.
        sujet = str(devis.get("project_type") or "").strip()
        objet = f"Re : {sujet}" if sujet else "Votre message à Abrisia Plan"
        texte = (f"Bonjour {v.get('prenom') or ''},\n\n"
                 + (f"Merci pour votre message au sujet de votre projet : {sujet.lower()}. " if sujet else "Merci pour votre message. ")
                 + "Nous l'avons bien reçu.\n\n"
                 "Le plus simple pour en discuter : choisissez le moment qui vous convient avec le bouton ci-dessous, "
                 "pour un appel ou une rencontre chez vous.\n\n"
                 "Au plaisir !")
        message = str(devis.get("notes") or "").strip()
        note = ("Réponse au message du formulaire « Nous joindre ». Ajoutez au besoin une réponse à sa question avant d'approuver. "
                + (f"Son message : « {message[:600]} »" if message else ""))
        await _preparer(db, devis, "premier_contact", objet, texte, ["guide_1", "croquis"], note.strip(), modele="message")
        return
    await _preparer(db, devis, "premier_contact", objet, texte, ["guide_1", "croquis"], note.strip())
    # Le devis (courriel 2) se prépare tout de suite, avec le prix calculé ; il attend votre approbation
    from routes.devis import preparer_devis_promis
    await preparer_devis_promis(db, devis)


async def preparer_soumission(db, devis: dict):
    """Le client veut sa soumission : prix avec la grille (forfait ou à la carte), sinon un courriel à compléter."""
    if await db.robot_actions.find_one({"devis_id": str(devis["_id"]), "type": "soumission", "statut": "a_approuver"}):
        return
    v = _valeurs(devis)
    temp = temperature(devis)
    prix = await estimer_prix(db, devis)
    calc = devis.get("calculateur") or {}
    if prix:
        cle_forfait = forfait_du_devis(devis)
        forfait = NOMS_FORFAITS.get(cle_forfait, "")
        paragraphes = email_texts.fill(email_texts.get("modele_soumission"), **v).split("\n\n")
        texte = "\n\n".join(paragraphes[:2])  # « Bonjour… » et « Voici notre proposition… »
        compris, conseils, guides_en_plus = analyser_demande(devis)
        # Ce que nous avons compris : le même résumé que le premier contact, avec la description du client
        texte += "\n\nCe que nous avons compris de votre projet :\n" + _resume_avec_description(devis)
        inclus = await contenu_forfait(db, cle_forfait)
        from routes.devis import _groupes_du_forfait
        liste_contrat = [i for g in await _groupes_du_forfait(db, cle_forfait) for i in g["items"]]
        if liste_contrat or inclus:
            # La même liste que dans le contrat
            texte += f"\n\nCe qui est inclus dans votre forfait {forfait} :\n" + "\n".join(f"• {l}" for l in (liste_contrat or inclus))
            texte += ("\n\nÀ noter : le chauffage et la ventilation ne sont pas calculés. Nous n'en choisissons ni le modèle "
                      "ni la puissance : vous les choisirez au moment de vos choix d'appareils.")
        choisies = [str(o) for o in (devis.get("plans_noms") or []) if o and not str(o).lower().startswith("forfait")]
        # Catégorie de chaque option (page Prix du devis) : un service est toujours à part, jamais « inclus »
        categories = {_simple(o.get("name", "")): o.get("category") async for o in db.plan_options.find({}, {"name": 1, "category": 1})}
        def est_service(nom):
            return categories.get(_simple(re.sub(r"\s*\([^)]*\)\s*$", "", nom))) in ("services", "projets")
        # Si le forfait contient déjà l'option, elle n'est pas payée une deuxième fois
        options = [o for o in choisies if est_service(o) or not deja_inclus(o, inclus)]
        incluses = [o for o in choisies if not est_service(o) and deja_inclus(o, inclus)]
        prix_options = sum(prix_option(o) for o in options)
        total = prix + prix_options
        if total and not devis.get("estimated_budget"):
            # Prix proposé gardé dans la fiche (« Prix convenu ») : il sert au contrat et à la facture du dépôt
            await db.devis.update_one({"_id": devis["_id"]}, {"$set": {"estimated_budget": round(total)}})
        if incluses:
            sans_prix = [re.sub(r"\s*\([^)]*\)\s*$", "", o) for o in incluses]
            texte += "\n\nCompris dans votre forfait, à votre demande (sans frais) :\n" + "\n".join(f"• {o}" for o in sans_prix)
        if options:
            texte += "\n\nOptions que vous avez choisies :\n" + "\n".join(f"• {o}" for o in options)
        if prix_options:
            texte += (f"\n\nForfait{(' ' + forfait) if forfait else ''} : {_montant(prix)}"
                      f"\nOptions : {_montant(prix_options)}\nTotal : {_montant(total)}")
        else:
            texte += f"\n\nPrix proposé : {_montant(total)}" + (f" — forfait {forfait}" if forfait else "") + "."
        texte += f"\nDépôt de 50 % pour commencer : {_montant(total / 2)}."
        if len(paragraphes) > 2:
            texte += "\n\n" + "\n\n".join(paragraphes[2:])
        note = (f"Client {temp}. Prix calculé avec votre grille : {_montant(prix)}"
                f" ({calc.get('surface')} pi², {etages_lisible(calc.get('etages'))})"
                + (f" + options {_montant(prix_options)} = {_montant(total)}" if prix_options else "")
                + ". Vérifiez avant d'approuver.")
        if conseils:
            note += " · " + " · ".join(conseils)
        # Guides du devis (courriel 2) : le Guide 2 ; Guide 3 au besoin. Le Guide de croquis part seulement avec le courriel 1.
        guides = ["guide_2"] + guides_en_plus
        await _preparer(db, devis, "soumission", email_texts.fill(email_texts.get("modele_soumission_objet"), **v),
                        texte, guides, note)
        # Projet simple et réglage activé : le robot envoie la soumission tout seul (sinon elle attend l'approbation)
        reglages = await reglages_robots(db)
        simple = (forfait_du_devis(devis) in ("permis", "complet") and not conseils and calc.get("surface")
                  and str(calc.get("type") or "").lower() not in ("", "autre"))
        if reglages.get("envoi_auto_simple") and simple:
            action = await db.robot_actions.find_one({"devis_id": str(devis["_id"]), "type": "soumission", "statut": "a_approuver"},
                                                     sort=[("created_at", -1)])
            if action:
                try:
                    await approuver(str(action["_id"]), {}, {"name": ROBOT_DEVIS, "role": "admin"})
                    await ecrire_journal(db, ROBOT_DEVIS, f"Projet simple : devis envoyé tout seul à {v['prenom']} ({_montant(total)}).", devis["_id"])
                except Exception as e:
                    logger.warning(f"Envoi automatique non fait, la soumission attend votre approbation : {e}")
    elif not forfait_du_devis(devis) and any(prix_option(o) for o in (devis.get("plans_noms") or [])):
        # À la carte : seulement des plans techniques, sans forfait
        plans = [str(o) for o in devis.get("plans_noms") or [] if o]
        total = sum(prix_option(o) for o in plans)
        if total and not devis.get("estimated_budget"):
            await db.devis.update_one({"_id": devis["_id"]}, {"$set": {"estimated_budget": round(total)}})
        paragraphes = email_texts.fill(email_texts.get("modele_soumission"), **v).split("\n\n")
        texte = "\n\n".join(paragraphes[:2])
        compris, conseils, guides_en_plus = analyser_demande(devis)
        if compris:
            texte += "\n\nCe que nous avons compris de votre projet :\n" + "\n".join(f"• {c[0].upper() + c[1:]}" for c in compris)
        texte += "\n\nLes plans que vous avez demandés :\n" + "\n".join(f"• {o}" for o in plans)
        texte += f"\n\nTotal : {_montant(total)}\nDépôt de 50 % pour commencer : {_montant(total / 2)}."
        if len(paragraphes) > 2:
            texte += "\n\n" + "\n\n".join(paragraphes[2:])
        sur_devis = [o for o in plans if not prix_option(o)]
        note = (f"Client {temp}. Demande à la carte (sans forfait) : {_montant(total)}."
                + (f" À préciser : {', '.join(sur_devis)}." if sur_devis else "") + " Vérifiez avant d'approuver.")
        if conseils:
            note += " · " + " · ".join(conseils)
        guides = ["guide_2"] + guides_en_plus
        await _preparer(db, devis, "soumission", email_texts.fill(email_texts.get("modele_soumission_objet"), **v),
                        texte, guides, note)
    else:
        compris, conseils, _ = analyser_demande(devis)
        note = (f"Client {temp}. Je n'ai pas pu calculer le prix (dimensions ou forfait manquants) : écrivez le prix dans le texte "
                "et dans « Prix convenu » de sa fiche avant d'approuver." + (" · " + " · ".join(conseils) if conseils else ""))
        await _preparer(db, devis, "soumission", email_texts.fill(email_texts.get("modele_soumission_objet"), **v),
                        email_texts.fill(email_texts.get("modele_soumission"), **v), ["guide_2"], note)


async def preparer_remerciement(db, devis: dict, commentaire: str = ""):
    """Le client a dit non (trouvé ailleurs, plus le bon moment…) : courriel de remerciement, porte ouverte.
    Il attend l'approbation (ou part tout seul avec les réponses automatiques)."""
    if await db.robot_actions.find_one({"devis_id": str(devis["_id"]), "type": "remerciement", "statut": {"$in": ["a_approuver", "programme"]}}):
        return
    v = _valeurs(devis)
    objet = email_texts.fill(email_texts.get("modele_remerciement_non_objet"), **v)
    texte = email_texts.fill(email_texts.get("modele_remerciement_non"), **v)
    note = "Le client a répondu non" + (f" : « {commentaire} »" if commentaire else "") + ". Remerciement prêt (porte ouverte)."
    if commentaire:
        contexte = await _contexte_client(db, devis)
        reponse = await demander_a_l_ia(CONSIGNES_ROBOT, f"Le dossier du client :\n{contexte}\n\nLe client a répondu non. Son commentaire : "
                                        f"{commentaire}\n\nCourriel de remerciement de base :\nObjet : {objet}\n\n{texte}\n\n"
                                        "Écris un court courriel de remerciement, à partir du courriel de base, qui tient compte "
                                        "gentiment de son commentaire. Pas de nouveau prix, pas d'insistance, la porte reste ouverte.")
        if reponse:
            objet, texte = _objet_et_texte(reponse, objet)
    await _preparer(db, devis, "remerciement", objet, texte, [], note)


async def preparer_contrat(db, devis: dict):
    """Le client a accepté : courriel du contrat (avec le Guide 2) à approuver, et rappel à l'agenda."""
    if await db.robot_actions.find_one({"devis_id": str(devis["_id"]), "type": "contrat"}):
        return
    v = _valeurs(devis)
    await _preparer(db, devis, "contrat", email_texts.fill(email_texts.get("modele_contrat_objet"), **v),
                    email_texts.fill(email_texts.get("modele_contrat"), **v), ["guide_2"],
                    "Le client a accepté le devis ! Le courriel contient le bouton « Lire et signer mon contrat » "
                    "(contrat, facture du dépôt et paiement en ligne). Vérifiez le « Prix convenu » dans sa fiche avant d'approuver. Guide 2 ajouté.")
    try:
        from routes.agenda import ajouter_rappel
        await ajouter_rappel(db, f"Envoyer le contrat et la facture du dépôt à {v['prenom'] or devis.get('email', '')}",
                             datetime.utcnow().date().isoformat(), ROBOT_DEVIS, devis["_id"])
    except Exception as e:
        logger.warning(f"Rappel non ajouté : {e}")


async def faire_tour_robot_devis(db, force: bool = False):
    """Le tour du Robot Vendeur : nouvelles demandes sans brouillon, et relances à préparer."""
    maintenant = datetime.utcnow()
    if not force and _dernier_tour["quand"] and maintenant - _dernier_tour["quand"] < timedelta(minutes=10):
        return
    _dernier_tour["quand"] = maintenant
    try:
        # Le premier contact part 30 minutes après la demande (le client vient de recevoir la confirmation)
        async for devis in db.devis.find({"status": statuts.NOUVELLE, "historique": {"$exists": False},
                                          "created_at": {"$lte": maintenant - DELAI_PREMIER_CONTACT}}).limit(50):
            await preparer_pour_nouvelle_demande(db, devis)
        limite = maintenant - DELAI_RELANCE
        async for devis in db.devis.find({"status": {"$in": [statuts.NOUVELLE, statuts.ENVOYE]}}).limit(100):
            courriels = [h for h in devis.get("historique", []) if h.get("type") == "courriel"]
            if not courriels or courriels[-1].get("date", maintenant) > limite:
                continue
            did = str(devis["_id"])
            if await db.robot_actions.find_one({"devis_id": did, "statut": "a_approuver"}):
                continue
            if await db.robot_actions.count_documents({"devis_id": did, "type": "relance"}) >= RELANCES_MAX:
                continue
            # Une relance déjà préparée (envoyée ou refusée) depuis le dernier courriel : on n'insiste pas
            if await db.robot_actions.find_one({"devis_id": did, "type": "relance",
                                                "created_at": {"$gt": courriels[-1]["date"]}}):
                continue
            v = _valeurs(devis)
            jours = (maintenant - courriels[-1]["date"]).days
            objet = email_texts.fill(email_texts.get("modele_relance_objet"), **v)
            texte = email_texts.fill(email_texts.get("modele_relance"), **v)
            note = f"Pas de nouvelles depuis {jours} jours (statut : {devis.get('status')})."
            # Le vendeur prend les devants : relance personnalisée avec une proposition utile
            try:
                contexte = await _contexte_client(db, devis)
                reponse = await demander_a_l_ia(CONSIGNES_ROBOT + " " + CONSIGNES_VENDEUR,
                                                f"Le dossier du client {v['prenom']} :\n{contexte}\n\nDernier courriel envoyé il y a {jours} jours "
                                                f"(« {courriels[-1].get('objet', '')} »), sans réponse. Courriel de relance de base de Noémie :\n"
                                                f"Objet : {objet}\n\n{texte}\n\nÉcris une relance courte et personnalisée, à partir de la relance de base.")
                if reponse:
                    objet, texte = _objet_et_texte(reponse, objet)
                    note += " Relance écrite par le vendeur, personnalisée."
            except Exception as e:
                logger.warning(f"Relance personnalisée non faite : {e}")
            # Les boutons de la relance : « Voir ma soumission » si elle est partie, sinon Oui / Non du premier contact
            await _preparer(db, devis, "relance", objet, texte, [], note,
                            modele="soumission" if devis.get("status") == statuts.ENVOYE else "contact")
    except Exception as e:
        logger.error(f"Robot Vendeur : tour interrompu : {e}")


CONSIGNES_ROBOT = (
    "Tu es le Robot Vendeur d'Abrisia Plan, une petite entreprise de plans résidentiels au Saguenay–Lac-Saint-Jean "
    "Tu écris en français québécois simple, chaleureux et courtois, en vouvoyant le client. "
    "Tu parles toujours au nom de l'entreprise, avec « nous » (nous sommes, nous avons, notre équipe) : "
    "tu ne nommes jamais Noémie, Claudia ni aucune personne de l'équipe dans le courriel, et tu n'écris jamais « je ». "
    "Tu ne promets jamais un prix, un rabais ou un délai qui ne sont pas dans le texte ou la demande de Noémie. "
    "Pour les prix, tu utilises seulement le prix convenu ou le prix calculé avec la grille de prix d'Abrisia : tu ne proposes "
    "jamais un prix plus élevé, sauf si Noémie te le demande clairement. Abrisia ne veut pas charger trop cher. "
    "Les notes de l'équipe dans le dossier sont l'information la plus à jour : si une note dit que le client a choisi "
    "un autre forfait ou d'autres plans, tu suis la note plutôt que le formulaire. "
    "Tu gardes les montants exacts du texte, sauf si Noémie demande de les changer. Pas de signature à la fin (elle est ajoutée). "
    "Réponds seulement avec le nouveau courriel : la première ligne est l'objet, précédée de « Objet : », puis une ligne vide, puis le texte.")


CONSIGNES_VENDEUR = (
    "Tu es aussi un bon vendeur, honnête : tu sais où le client est rendu et tu le fais avancer vers l'étape suivante "
    "avec une action claire (répondre d'un clic, accepter le devis, signer, payer le dépôt). "
    "Au premier contact, tu ne parles jamais de prix ni de montant : le prix vient avec le devis. "
    "Au premier contact, tu fais seulement ceci : tu montres que nous avons bien compris ses besoins (le résumé de sa demande), "
    "et tu lui fournis les guides. Tu ne lui demandes pas s'il est prêt à recevoir son devis : le devis suit tout seul. "
    "Tu ne fais aucune proposition (pas d'autre forfait, pas de plan en plus, pas d'appel), "
    "SAUF si le dossier montre que le client a répondu non : là seulement, tu peux proposer une ou deux options utiles "
    "pour son projet, sans jamais écrire de nouveau prix (c'est Noémie qui choisit le prix). "
    "Jamais de pression, jamais de fausse urgence, jamais de rabais inventé.")


async def demander_a_l_ia(consigne: str, demande: str) -> str:
    """Le texte écrit par l'IA (Claude, sinon Gemini), ou "" si aucune n'est disponible."""
    import asyncio
    try:
        from routes import chatbot as c
    except Exception:
        return ""
    if c.ANTHROPIC_API_KEY:
        try:
            return await asyncio.wait_for(c._ask_claude([], demande, consigne, 40), timeout=45)
        except Exception as e:
            logger.warning(f"Robot : Claude indisponible : {e}")
    if c._gemini:
        # Le modèle principal, puis les modèles de secours : quand Google est surchargé (503), un autre répond souvent
        modeles = [c.GEMINI_MODEL] + [m for m in getattr(c, "GEMINI_BACKUP_MODELS", []) if m != c.GEMINI_MODEL]
        for modele in modeles:
            try:
                rep = await asyncio.wait_for(c._gemini.aio.models.generate_content(
                    model=modele, contents=demande, config=c._gemini_config(modele, consigne)), timeout=30)
                texte = (rep.text or "").strip()
                if texte:
                    return texte
            except Exception as e:
                logger.warning(f"Robot : Gemini {modele} indisponible : {str(e)[:200]}")
    return ""


def _objet_et_texte(reponse: str, objet_defaut: str):
    lignes = reponse.strip().split("\n")
    if lignes and lignes[0].lower().startswith("objet"):
        return lignes[0].split(":", 1)[-1].strip() or objet_defaut, "\n".join(lignes[1:]).strip()
    return objet_defaut, reponse.strip()


async def _contexte_client(db, devis: dict) -> str:
    from routes.devis import _recap_demande
    lignes = [f"{a} : {b}" for a, b in _recap_demande(devis)]
    lignes += [f"{q.get('question')} : {q.get('reponse')}" for q in devis.get("questionnaire") or []][:30]
    refus = devis.get("soumission_refusee") or {}
    if refus:
        lignes.append(f"Le client a répondu non ({refus.get('etape', '')}). Son commentaire : {refus.get('commentaire') or '(aucun)'}")
    # Les prix d'Abrisia : le prix calculé avec la grille de Noémie, et le prix convenu s'il y en a un
    try:
        prix_grille = await estimer_prix(db, devis)
    except Exception:
        prix_grille = None
    if prix_grille:
        lignes.append(f"Prix calculé avec la grille de prix d'Abrisia : {_montant(prix_grille)}")
    if devis.get("estimated_budget"):
        lignes.append(f"Prix convenu : {_montant(devis['estimated_budget'])}")
    try:
        offre = [f"{o.get('name')} ({o.get('price')})" async for o in db.plan_options.find({"category": "plans"})
                 if o.get("name") and not str(o.get("name")).lower().startswith("forfait") and o.get("price")]
        if offre:
            lignes.append("Plans à la carte qu'Abrisia offre (avec leurs vrais prix) : " + ", ".join(offre[:15]))
    except Exception:
        pass
    try:
        apprises = await lecons_texte(db, "vendeur")
        if apprises:
            lignes.append(apprises)
    except Exception:
        pass
    notes = [n.get("texte", "") for n in (devis.get("notes_crm") or [])[-8:]]
    if notes:
        lignes.append("Notes de l'équipe : " + " / ".join(notes))
    # Les messages du client par le formulaire de contact (même courriel) : le robot les lit aussi
    if devis.get("email"):
        try:
            async for m in db.contacts.find({"email": {"$regex": f"^{re.escape(devis['email'])}$", "$options": "i"}}).sort("created_at", -1).limit(3):
                date = m["created_at"].strftime("%d/%m/%Y") if m.get("created_at") else ""
                lignes.append(f"Message du client (formulaire de contact, {date}) : {str(m.get('message', ''))[:800]}")
        except Exception as e:
            logger.warning(f"Messages de contact non lus : {e}")
    return "\n".join(lignes)


def _parle_de_retard(instruction: str) -> bool:
    t = _simple(instruction)
    return any(m in t for m in ("excuse", "retard", "delai", "desole"))


def phrases_sans_ia(texte: str, instruction: str) -> str:
    """Sans IA, le robot sait quand même ajouter les phrases les plus demandées (ex. s'excuser du délai)."""
    if _parle_de_retard(instruction) and "excuser" not in _simple(texte):
        excuse = ("Veuillez nous excuser pour le délai de notre réponse : nous terminons la mise en place de notre nouveau site. "
                  "Merci de votre patience !")
        morceaux = texte.split("\n\n", 1)
        texte = morceaux[0] + "\n\n" + excuse + ("\n\n" + morceaux[1] if len(morceaux) > 1 else "")
    return texte


def _etape_suivante(devis: dict):
    """Le prochain courriel selon l'étape du client : (clé du modèle, guides)."""
    statut = devis.get("status", "")
    if devis.get("solde_paye"):
        return "plans_finaux", ["guide_3"]
    if devis.get("plan_approuve"):
        return "pre_final", []
    if devis.get("depot_recu"):
        return "preliminaires", []  # le premier contact de dessin part tout seul au paiement
    if devis.get("contrat_signe"):
        return "paiement", []
    if statut == statuts.NOUVELLE:
        # Déjà contacté (un courriel est parti) : la prochaine étape est le devis
        deja = any(h.get("type") == "courriel" for h in devis.get("historique", []))
        return ("soumission", ["guide_2"]) if deja else ("contact", ["guide_1"])
    return {statuts.ENVOYE: ("relance", []), statuts.A_REVISER: ("prix", []),
            statuts.SIGNE: ("contrat", ["guide_2"])}.get(statut, ("relance", []))


async def ajouter_note(db, devis_id, texte: str, par: str):
    """Une note de plus dans le dossier du client (les notes s'accumulent, rien n'est effacé)"""
    if not texte.strip() or not ObjectId.is_valid(str(devis_id)):
        return
    await db.devis.update_one({"_id": ObjectId(str(devis_id))}, {"$push": {"notes_crm": {
        "date": datetime.utcnow(), "par": par, "texte": texte.strip()[:3000]}}})


async def retenir_lecon(db, instruction: str, objet: str = "", robot: str = "vendeur"):
    """Ce que Noémie demande de corriger avant d'approuver : le robot s'en souvient pour ses prochains courriels."""
    instruction = str(instruction or "").strip()
    if len(instruction) < 4:
        return
    if await db.robot_lecons.find_one({"texte": instruction, "robot": robot}):
        return
    await db.robot_lecons.insert_one({"texte": instruction[:500], "objet": str(objet)[:120], "robot": robot, "date": datetime.utcnow()})
    # On garde les 30 plus récentes
    vieilles = [l["_id"] async for l in db.robot_lecons.find(_filtre_robot(robot), {"_id": 1}).sort("date", -1).skip(30)]
    if vieilles:
        await db.robot_lecons.delete_many({"_id": {"$in": vieilles}})


# Les guides qu'on peut demander au robot, et les mots pour les reconnaître
GUIDES_DEMANDABLES = [
    ("guide_1", r"guide\s*(1|un)\b|avant la soumission|avant votre devis"),
    ("guide_2", r"guide\s*(2|deux)\b|demarrage du contrat"),
    ("guide_3", r"guide\s*(3|trois)\b|municipalite"),
    ("croquis", r"guide (de|des|du) croquis|croquis"),
    ("appareils", r"guide des appareils|appareils"),
    ("fiche_choix", r"fiche de choix"),
]


# « Prends le courriel de base de la relance » : le modèle nommé par Noémie, et ses guides habituels
MODELES_NOMMES = [
    ("remerciement_non", r"remerciement|remercie"),
    ("contact", r"premier contact"),
    ("soumission", r"soumission"),
    ("relance", r"relance"),
    ("prix", r"discuter du prix|baisser le prix|prix"),
    ("contrat", r"contrat"),
]
GUIDES_PAR_MODELE = {"contact": ["guide_1", "croquis"], "soumission": ["guide_2"], "contrat": ["guide_2"]}


async def modele_boutons(db, action: dict):
    """Les boutons du courriel : ceux du modèle, et pour une relance, ceux de l'étape où le client est rendu."""
    modele = {"soumission": "soumission", "relance": action.get("modele") or "relance", "premier_contact": action.get("modele") or "contact",
              "contrat": "contrat", "demande": action.get("modele")}.get(action.get("type"))
    devis = (await db.devis.find_one({"_id": ObjectId(action["devis_id"])}, {"status": 1, "estimated_budget": 1, "soumission_envoyee_le": 1, "source": 1})
             if ObjectId.is_valid(action.get("devis_id", "")) else None) or {}
    soumission_prete = bool(devis.get("estimated_budget")) or devis.get("status") == statuts.ENVOYE or bool(devis.get("soumission_envoyee_le"))
    if modele == "relance":
        modele = "soumission" if devis.get("status") == statuts.ENVOYE else "contact"
    # « Voir ma soumission » seulement quand il y a vraiment une soumission (un prix) ; sinon les boutons Oui / Non
    if modele in ("soumission", "contrat") and action.get("type") != "soumission" and not soumission_prete:
        modele = "contact"
    # Venu du formulaire « Nous joindre » : pas de boutons Oui / Non de devis, mais « Demande de devis » et « Rendez-vous »
    if modele == "contact" and devis.get("source") == "contact":
        modele = "message"
    return modele


def modele_nomme(instruction: str):
    t = _simple(instruction)
    if not re.search(r"(courriel|modele|base)", t):
        return None
    for cle, motif in MODELES_NOMMES:
        if re.search(motif, t):
            return cle
    return None


def guides_demandes(instruction: str, guides: list) -> list:
    """« Ajoute le guide 3 » / « enlève le guide de croquis » : les guides joints suivent la demande de Noémie."""
    t = _simple(instruction)
    if "guide" not in t and "fiche de choix" not in t:
        return list(guides or [])
    resultat = list(guides or [])
    for cle, motif in GUIDES_DEMANDABLES:
        m = re.search(motif, t)
        if not m:
            continue
        avant = t[max(0, m.start() - 25):m.start()]
        if re.search(r"(enleve|retire|sans|pas de|supprime|ote)", avant):
            resultat = [g for g in resultat if g != cle]
        elif cle not in resultat:
            resultat.append(cle)
    return resultat


def _filtre_robot(robot: str) -> dict:
    # Les premières leçons n'avaient pas de robot : ce sont celles du Robot Vendeur
    return {"robot": "marketing"} if robot == "marketing" else {"robot": {"$ne": "marketing"}}


async def lecons_texte(db, robot: str = "vendeur") -> str:
    lecons = [l.get("texte", "") async for l in db.robot_lecons.find(_filtre_robot(robot)).sort("date", -1).limit(30)]
    if not lecons:
        return ""
    return ("Ce que Noémie t'a appris en corrigeant tes courriels (applique-le à tous tes courriels, sauf si c'était "
            "clairement pour un seul client) : " + " / ".join(lecons))


async def reviser_action(db, action: dict, instruction: str, par: str) -> dict:
    """Le robot réécrit son courriel selon la demande de Noémie. Retourne la nouvelle version (à approuver).
    La correction est retenue pour les prochains courriels."""
    marketing = action.get("type") == "marketing"
    await retenir_lecon(db, instruction, action.get("objet", ""), "marketing" if marketing else "vendeur")
    devis = await db.devis.find_one({"_id": ObjectId(action["devis_id"])}) if ObjectId.is_valid(action.get("devis_id", "")) else None
    contexte = await _contexte_client(db, devis) if devis else ""
    demande = (f"Le dossier du client :\n{contexte}\n\nTon courriel actuel :\nObjet : {action.get('objet')}\n\n{action.get('texte')}"
               f"\n\nCe que Noémie demande de changer : {instruction}\n\nÉcris la nouvelle version du courriel.")
    if marketing:
        # Une publication Facebook, pas un courriel : on garde les consignes et les leçons du Robot Marketing
        demande = (f"{await lecons_texte(db, 'marketing')}\n\nTa publication actuelle :\n{action.get('texte')}"
                   f"\n\nCe que Noémie demande de changer : {instruction}\n\nÉcris la nouvelle version de la publication.")
        reponse = await demander_a_l_ia(CONSIGNES_MARKETING, demande)
        if reponse:
            reponse = "Objet : " + str(action.get("objet", "")) + "\n\n" + reponse
    else:
        reponse = await demander_a_l_ia(CONSIGNES_ROBOT, demande)
    if reponse:
        objet, texte = _objet_et_texte(reponse, action.get("objet", ""))
        note = f"Nouvelle version selon votre demande : « {instruction} ». Relisez avant d'approuver."
    else:
        # Sans IA : on repart du courriel prérédigé de l'étape si le texte est presque vide, et on ajoute les phrases connues
        objet, texte = action.get("objet", ""), action.get("texte", "")
        if devis and len(texte.strip()) < 60:
            cle_modele, _g = _etape_suivante(devis)
            _l, cle_objet, cle_texte = email_texts.MODELES.get(action.get("modele") or cle_modele, email_texts.MODELES[cle_modele])
            objet = email_texts.fill(email_texts.get(cle_objet), **_valeurs(devis))
            texte = email_texts.fill(email_texts.get(cle_texte), **_valeurs(devis))
        texte = phrases_sans_ia(texte, instruction)
        note = (f"L'IA n'est pas branchée : je suis reparti de votre courriel prérédigé"
                f"{' et j’ai ajouté une phrase d’excuse' if _parle_de_retard(instruction) else ''}. Votre demande : « {instruction} ». "
                "Relisez et complétez à l'écran avant d'approuver.")
    versions = (action.get("versions") or []) + [{"date": datetime.utcnow(), "instruction": instruction,
                                                  "objet": action.get("objet"), "texte": action.get("texte")}]
    guides = guides_demandes(instruction, action.get("guides") or []) if not marketing else action.get("guides") or []
    if guides != (action.get("guides") or []):
        note += " Guides joints : " + (", ".join(guides) or "aucun") + "."
    await db.robot_actions.update_one({"_id": action["_id"]}, {"$set": {
        "objet": objet, "texte": texte, "note": note, "versions": versions, "statut": "a_approuver", "guides": guides}})
    await ajouter_note(db, action.get("devis_id"), f"Demande au Robot Vendeur ({action.get('objet')}) : {instruction}", par)
    await ecrire_journal(db, ROBOT_DEVIS, f"{action.get('client')} : nouvelle version préparée ({instruction}).", action.get("devis_id"))
    return _format(await db.robot_actions.find_one({"_id": action["_id"]}))


def _format(a: dict) -> dict:
    return {"id": str(a["_id"]), "robot": (a.get("robot") or "").replace("Robot Devis", ROBOT_DEVIS), "type": a.get("type"), "devisId": a.get("devis_id"),
            "client": a.get("client"), "email": a.get("email"), "objet": a.get("objet"), "texte": a.get("texte"),
            "guides": a.get("guides", []), "note": a.get("note", ""), "statut": a.get("statut"),
            "date": a["created_at"].isoformat() if a.get("created_at") else None}


@router.get("/admin/robots/a-approuver")
async def a_approuver(current_user: dict = Depends(require_equipe)):
    """Ce que les robots ont préparé, et le journal récent. Lance aussi le tour du Robot Vendeur."""
    db = get_database()
    await reveil_robots(db)
    filtre = {"statut": "a_approuver"}
    if current_user.get("role") != "admin":
        filtre["type"] = {"$ne": "soumission"}  # les prix : seulement la propriétaire
    actions = [_format(a) async for a in db.robot_actions.find(filtre).sort("created_at", -1).limit(50)]
    # Le vrai prix de la fiche (« Prix convenu ») à côté de chaque courriel : approuver, c'est accepter ce qui est écrit
    if current_user.get("role") == "admin":
        for a in actions:
            if ObjectId.is_valid(a.get("devisId") or ""):
                fiche = await db.devis.find_one({"_id": ObjectId(a["devisId"])}, {"estimated_budget": 1, "depot_recu": 1, "solde_paye": 1})
                a["prixConvenu"] = (fiche or {}).get("estimated_budget")
                if a.get("type") == "soumission":
                    ech = (await db.devis.find_one({"_id": ObjectId(a["devisId"])}, {"soumission_echeance": 1}) or {}).get("soumission_echeance")
                    if ech:
                        a["echeance"] = _quand_lisible(ech)
                        a["enRetard"] = ech < datetime.utcnow()
                a["paye"] = "tout" if (fiche or {}).get("solde_paye") else "depot" if (fiche or {}).get("depot_recu") else ""
    journal = [{"id": str(j["_id"]), "robot": (j.get("robot") or "").replace("Robot Devis", ROBOT_DEVIS), "message": j.get("message"),
                "devisId": j.get("devis_id"), "date": j["date"].isoformat()} async for j in db.journal_robots.find().sort("date", -1).limit(30)]
    programmes = [{"id": str(p["_id"]), "client": p.get("client"), "objet": p.get("objet"), "quand": _quand_lisible(p["envoyer_a"])}
                  async for p in db.robot_actions.find({"statut": "programme"}).sort("envoyer_a", 1).limit(30)]
    sauvegardes = ([{"id": str(p["_id"]), "objet": p.get("objet", ""), "texte": p.get("texte", "")}
                    async for p in db.robot_actions.find({"type": "marketing", "statut": "sauvegarde"}).sort("decided_at", -1).limit(50)]
                   if current_user.get("role") == "admin" else [])
    return {"success": True, "data": {"actions": actions, "journal": journal, "programmes": programmes, "sauvegardes": sauvegardes}}


@router.post("/admin/robots/actions/{action_id}/approuver")
async def approuver(action_id: str, data: dict, current_user: dict = Depends(require_equipe)):
    """Approuver (avec les modifications faites à l'écran) : le courriel part au client."""
    from routes.devis import _envoyer_courriel
    db = get_database()
    if not ObjectId.is_valid(action_id):
        raise HTTPException(status_code=400, detail="Identifiant invalide")
    action = await db.robot_actions.find_one({"_id": ObjectId(action_id), "statut": "a_approuver"})
    if not action:
        raise HTTPException(status_code=404, detail="Déjà traité ou introuvable")
    if action.get("type") == "marketing":
        # Une publication ne part pas par courriel : Noémie la copie sur Facebook
        texte_final = data.get("texte") or action["texte"]
        await db.robot_actions.update_one({"_id": action["_id"]}, {"$set": {
            "statut": "publie", "texte": texte_final, "decided_at": datetime.utcnow(),
            "modifie_par_noemie": texte_final != action["texte"] or bool(action.get("modifie_par_noemie")),
            "decided_by": current_user.get("name", "")}})
        await ecrire_journal(db, ROBOT_MARKETING, f"Publication marquée publiée par {current_user.get('name', '')}.")
        return {"success": True, "message": "Publication marquée comme publiée"}
    if action.get("type") == "soumission" and current_user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Les devis avec prix sont approuvés par Noémie.")
    if not heure_correcte():
        # La nuit : approuvé maintenant, envoyé au client le matin (8 h, heure du Québec)
        quand = prochain_envoi()
        pris = await db.robot_actions.find_one_and_update({"_id": action["_id"], "statut": "a_approuver"}, {"$set": {
            "statut": "programme", "envoyer_a": quand, "objet": data.get("objet") or action["objet"],
            "texte": data.get("texte") or action["texte"], "decided_at": datetime.utcnow(),
            "decided_by": current_user.get("name", "")}})
        if not pris:
            raise HTTPException(status_code=409, detail="Déjà traité")
        await ecrire_journal(db, ROBOT_DEVIS, f"{action['client']} : {action['objet']} — approuvé par "
                             f"{current_user.get('name', '')}, partira {_quand_lisible(quand)}.", action["devis_id"])
        return {"success": True, "programme": True, "message": f"Approuvé. Il partira {_quand_lisible(quand)} (pas de courriel la nuit)."}
    # Verrou : une seule approbation, même avec deux clics
    pris = await db.robot_actions.find_one_and_update({"_id": action["_id"], "statut": "a_approuver"},
                                                      {"$set": {"statut": "envoi_en_cours"}})
    if not pris:
        raise HTTPException(status_code=409, detail="Déjà en cours d'envoi")
    await _envoyer_action(db, action, data, current_user)
    return {"success": True, "message": "Approuvé et envoyé au client"}


async def _envoyer_action(db, action: dict, data: dict, current_user: dict, remettre: str = "a_approuver"):
    """Envoi réel du courriel approuvé (tout de suite, ou le matin pour un courriel programmé)."""
    from routes.devis import _envoyer_courriel
    if action.get("type") == "manuel":
        # Courriel écrit dans la fiche du client pendant la nuit : il part tel quel, avec son modèle et sa signature
        try:
            await _envoyer_courriel(action["devis_id"], {
                "objet": data.get("objet") or action["objet"], "texte": data.get("texte") or action["texte"],
                "guides": action.get("guides", []), "modele": action.get("modele"), "de": action.get("de") or "contact",
                "envoi": "maintenant"}, current_user)
        except Exception:
            await db.robot_actions.update_one({"_id": action["_id"]}, {"$set": {"statut": remettre}})
            raise
        await db.robot_actions.update_one({"_id": action["_id"]}, {"$set": {"statut": "envoye", "envoye_le": datetime.utcnow()}})
        await ecrire_journal(db, ROBOT_DEVIS, f"{action['client']} : {action['objet']} — envoyé.", action["devis_id"])
        return
    modele = await modele_boutons(db, action)
    try:
        await _envoyer_courriel(action["devis_id"], {
            "objet": data.get("objet") or action["objet"], "texte": data.get("texte") or action["texte"],
            "guides": action.get("guides", []), "modele": modele, "de": "devis", "envoi": "maintenant"}, current_user)
    except Exception:
        await db.robot_actions.update_one({"_id": action["_id"]}, {"$set": {"statut": remettre}})
        raise
    await db.robot_actions.update_one({"_id": action["_id"]}, {"$set": {
        "statut": "envoye", "decided_at": datetime.utcnow(), "decided_by": current_user.get("name", "")}})
    # Rappel à l'agenda : vérifier la réponse du client dans 3 jours
    try:
        from routes.agenda import ajouter_rappel
        jour = (datetime.utcnow() + DELAI_RELANCE).date().isoformat()
        await ajouter_rappel(db, f"Vérifier la réponse de {action['client']} ({action['objet']})", jour,
                             ROBOT_DEVIS, action["devis_id"])
    except Exception as e:
        logger.warning(f"Rappel non ajouté à l'agenda : {e}")
    await ecrire_journal(db, ROBOT_DEVIS, f"{action['client']} : {action['objet']} — approuvé par "
                         f"{current_user.get('name', '')} et envoyé.", action["devis_id"])


async def envoyer_programmes(db) -> int:
    """Le matin : envoie les courriels approuvés pendant la nuit. Retourne le nombre envoyé."""
    if not heure_correcte():
        return 0
    envoyes = 0
    async for action in db.robot_actions.find({"statut": "programme", "envoyer_a": {"$lte": datetime.utcnow()}}).limit(20):
        pris = await db.robot_actions.find_one_and_update({"_id": action["_id"], "statut": "programme"},
                                                          {"$set": {"statut": "envoi_en_cours"}})
        if not pris:
            continue
        try:
            await _envoyer_action(db, action, {}, {"name": action.get("decided_by") or ROBOT_DEVIS, "role": "admin"},
                                  remettre="programme")
            envoyes += 1
        except Exception as e:
            logger.error(f"Courriel programmé non envoyé ({action.get('client')}) : {e}")
    return envoyes


def _avertir_noemie(sujet: str, html_corps: str):
    from email_service import email_service
    import os
    email_service._send_email(os.getenv("ADMIN_EMAIL", "abrisia0plan@gmail.com"), sujet, email_service._wrap_email(html_corps))


async def verifier_promesses_48h(db):
    """Le filet de sécurité des délais promis. Une fois par dossier, Noémie reçoit un courriel quand :
    1) une demande (devis ou contact) attend depuis 24 h sans aucun courriel envoyé au client ;
    2) une soumission promise dans les 24 h ouvrables n'est pas encore partie, 12 h avant l'échéance."""
    maintenant = datetime.utcnow()
    # 1) Nouvelles demandes sans réponse
    async for d in db.devis.find({"status": statuts.NOUVELLE, "historique": {"$exists": False},
                                  "created_at": {"$lte": maintenant - timedelta(hours=24)},
                                  "rappel_reponse_envoye": {"$exists": False}}).limit(20):
        client = f"{d.get('prenom', '')} {d.get('nom', '')}".strip() or d.get("email", "")
        sorte = "message de contact" if d.get("source") == "contact" else "demande de devis"
        try:
            _avertir_noemie(f"⏰ Pas encore de réponse : {client}",
                            f"<p><strong>{client}</strong> nous a envoyé un {sorte} il y a plus de 24 heures, "
                            "et aucun courriel ne lui est encore parti.</p><p>Son premier courriel est prêt dans « Mes robots » : "
                            "relisez-le et approuvez-le, ou appelez-le.</p>")
        except Exception as e:
            logger.warning(f"Rappel de réponse non envoyé : {e}")
        await db.devis.update_one({"_id": d["_id"]}, {"$set": {"rappel_reponse_envoye": maintenant}})
        await ecrire_journal(db, ROBOT_DEVIS, f"⏰ {client} : {sorte} sans réponse depuis 24 h. Rappel envoyé à Noémie.", d["_id"])
    # 2) Soumissions promises
    async for d in db.devis.find({"soumission_echeance": {"$lte": maintenant + timedelta(hours=12)},
                                  "soumission_envoyee_le": {"$exists": False}, "rappel_48h_envoye": {"$exists": False},
                                  "status": {"$ne": "Dossier fermé"}}).limit(20):
        client = f"{d.get('prenom', '')} {d.get('nom', '')}".strip() or d.get("email", "")
        echeance = _quand_lisible(d["soumission_echeance"])
        try:
            _avertir_noemie(f"⏰ Devis promis : {client}",
                            f"<p><strong>{client}</strong> attend son devis : nous lui avons promis une réponse dans les "
                            f"24 heures ouvrables (échéance : {echeance}).</p><p>Elle est prête dans « Mes robots » : relisez-la et approuvez-la.</p>")
        except Exception as e:
            logger.warning(f"Rappel 48 h non envoyé : {e}")
        await db.devis.update_one({"_id": d["_id"]}, {"$set": {"rappel_48h_envoye": maintenant}})
        await ecrire_journal(db, ROBOT_DEVIS, f"⏰ {client} : devis promis pas encore envoyé (échéance {echeance}). Rappel envoyé.", d["_id"])


async def reveil_robots(db):
    """Le tour régulier : courriels programmés du matin, filet de sécurité des 48 h, puis le tour du Robot Vendeur."""
    try:
        await envoyer_programmes(db)
    except Exception as e:
        logger.error(f"Envoi des courriels programmés : {e}")
    try:
        await verifier_promesses_48h(db)
    except Exception as e:
        logger.error(f"Vérification des 48 h : {e}")
    await faire_tour_robot_devis(db)


@router.get("/robots/reveil")
async def reveil():
    """Appelé régulièrement (réveil du serveur) : envoie les courriels programmés qui sont dus. Ne montre rien de privé."""
    db = get_database()
    await reveil_robots(db)
    return {"success": True}


@router.post("/admin/robots/actions/{action_id}/annuler")
async def annuler_envoi(action_id: str, current_user: dict = Depends(require_equipe)):
    """Approuvé par erreur : le courriel programmé (pas encore parti) revient dans « à approuver »."""
    db = get_database()
    if not ObjectId.is_valid(action_id):
        raise HTTPException(status_code=400, detail="Identifiant invalide")
    action = await db.robot_actions.find_one_and_update(
        {"_id": ObjectId(action_id), "statut": "programme"},
        {"$set": {"statut": "a_approuver"}, "$unset": {"envoyer_a": "", "decided_at": "", "decided_by": ""}})
    if not action:
        raise HTTPException(status_code=409, detail="Trop tard : ce courriel est déjà parti (ou n'était pas programmé).")
    await ecrire_journal(db, ROBOT_DEVIS, f"{action.get('client')} : {action.get('objet')} — envoi annulé par "
                         f"{current_user.get('name', '')}. Il attend de nouveau votre approbation.", action.get("devis_id"))
    return {"success": True, "message": "Envoi annulé : le courriel n'est pas parti. Il attend de nouveau votre approbation."}


@router.post("/admin/robots/actions/{action_id}/envoyer-maintenant")
async def envoyer_maintenant(action_id: str, current_user: dict = Depends(require_admin)):
    """Un courriel programmé pour 8 h part tout de suite (ex. un test envoyé à soi-même)."""
    db = get_database()
    if not ObjectId.is_valid(action_id):
        raise HTTPException(status_code=400, detail="Identifiant invalide")
    action = await db.robot_actions.find_one_and_update({"_id": ObjectId(action_id), "statut": "programme"},
                                                        {"$set": {"statut": "envoi_en_cours"}})
    if not action:
        raise HTTPException(status_code=409, detail="Ce courriel est déjà parti (ou n'était pas programmé).")
    await _envoyer_action(db, action, {}, current_user, remettre="programme")
    return {"success": True, "message": f"Courriel envoyé à {action.get('client')}."}


async def _publication(db, action_id: str, statuts: list):
    if not ObjectId.is_valid(action_id):
        raise HTTPException(status_code=400, detail="Identifiant invalide")
    action = await db.robot_actions.find_one({"_id": ObjectId(action_id), "type": "marketing", "statut": {"$in": statuts}})
    if not action:
        raise HTTPException(status_code=404, detail="Publication introuvable")
    return action


@router.post("/admin/robots/publications/{action_id}/sauvegarder")
async def sauvegarder_publication(action_id: str, data: dict = None, current_user: dict = Depends(require_admin)):
    """Garder une publication intéressante pour plus tard (pas publiée maintenant)."""
    db = get_database()
    action = await _publication(db, action_id, ["a_approuver"])
    texte = (data or {}).get("texte") or action["texte"]
    await db.robot_actions.update_one({"_id": action["_id"]}, {"$set": {
        "statut": "sauvegarde", "texte": texte, "decided_at": datetime.utcnow(),
        "modifie_par_noemie": texte != action["texte"] or bool(action.get("modifie_par_noemie"))}})
    return {"success": True, "message": "Publication sauvegardée pour plus tard."}


@router.post("/admin/robots/publications/{action_id}/enregistrer")
async def enregistrer_publication(action_id: str, data: dict, current_user: dict = Depends(require_admin)):
    """Garder les changements écrits par Noémie dans la publication (sans la publier). Le robot s'en inspire ensuite."""
    db = get_database()
    action = await _publication(db, action_id, ["a_approuver", "sauvegarde"])
    texte = str((data or {}).get("texte") or "").strip()
    if not texte:
        raise HTTPException(status_code=400, detail="La publication est vide.")
    await db.robot_actions.update_one({"_id": action["_id"]}, {"$set": {"texte": texte[:5000], "modifie_par_noemie": texte != action.get("texte")
                                                                        or bool(action.get("modifie_par_noemie"))}})
    return {"success": True, "message": "Changements enregistrés."}


@router.post("/admin/robots/publications/{action_id}/publiee")
async def publication_publiee(action_id: str, current_user: dict = Depends(require_admin)):
    db = get_database()
    action = await _publication(db, action_id, ["sauvegarde"])
    await db.robot_actions.update_one({"_id": action["_id"]}, {"$set": {"statut": "publie", "decided_at": datetime.utcnow()}})
    await ecrire_journal(db, ROBOT_MARKETING, f"Publication marquée publiée : {action.get('objet', '')[:80]}")
    return {"success": True, "message": "Marquée comme publiée."}


@router.post("/admin/robots/publications/{action_id}/retirer")
async def retirer_publication(action_id: str, current_user: dict = Depends(require_admin)):
    db = get_database()
    action = await _publication(db, action_id, ["sauvegarde"])
    await db.robot_actions.update_one({"_id": action["_id"]}, {"$set": {"statut": "retire"}})
    return {"success": True}


@router.get("/admin/robots/lecons")
async def lire_lecons(current_user: dict = Depends(require_admin)):
    db = get_database()
    return {"success": True, "data": [{"id": str(l["_id"]), "texte": l.get("texte", ""), "robot": l.get("robot") or "vendeur",
                                       "date": l["date"].isoformat() if l.get("date") else None}
                                      async for l in db.robot_lecons.find().sort("date", -1).limit(30)]}


@router.delete("/admin/robots/lecons/{lecon_id}")
async def oublier_lecon(lecon_id: str, current_user: dict = Depends(require_admin)):
    if not ObjectId.is_valid(lecon_id):
        raise HTTPException(status_code=400, detail="Identifiant invalide")
    await get_database().robot_lecons.delete_one({"_id": ObjectId(lecon_id)})
    return {"success": True}


@router.post("/admin/robots/actions/{action_id}/apercu")
async def apercu(action_id: str, data: dict = None, current_user: dict = Depends(require_equipe)):
    """Le courriel exactement comme le client le recevra (avec ce qui est écrit à l'écran), sans l'envoyer."""
    from email_service import email_service
    db = get_database()
    if not ObjectId.is_valid(action_id):
        raise HTTPException(status_code=400, detail="Identifiant invalide")
    action = await db.robot_actions.find_one({"_id": ObjectId(action_id)})
    if not action:
        raise HTTPException(status_code=404, detail="Introuvable")
    devis = await db.devis.find_one({"_id": ObjectId(action["devis_id"])}) if ObjectId.is_valid(action.get("devis_id", "")) else {}
    modele = await modele_boutons(db, action)
    data = data or {}
    html_page = email_service.apercu_courriel_manuel(devis or {}, data.get("objet") or action.get("objet", ""),
                                                     data.get("texte") or action.get("texte", ""), action.get("guides", []),
                                                     "devis", modele)
    return {"success": True, "objet": data.get("objet") or action.get("objet", ""), "a": action.get("email", ""), "html": html_page}


@router.post("/admin/robots/actions/{action_id}/reviser")
async def reviser(action_id: str, data: dict, current_user: dict = Depends(require_equipe)):
    """« Demander au robot » : il réécrit son courriel selon la consigne (rien n'est envoyé)."""
    db = get_database()
    instruction = str(data.get("instruction") or "").strip()[:1500]
    if not instruction or not ObjectId.is_valid(action_id):
        raise HTTPException(status_code=400, detail="Écrivez ce que le robot doit changer.")
    action = await db.robot_actions.find_one({"_id": ObjectId(action_id), "statut": "a_approuver"})
    if not action:
        raise HTTPException(status_code=404, detail="Déjà traité ou introuvable")
    return {"success": True, "data": await reviser_action(db, action, instruction, current_user.get("name", ""))}


@router.post("/admin/robots/demander")
async def demander(data: dict, current_user: dict = Depends(require_equipe)):
    """Demander au Robot Vendeur d'écrire au client (relance, réponse, nouvelle offre…). Le courriel va dans « Mes robots »."""
    db = get_database()
    devis_id = str(data.get("devis_id") or "")
    instruction = str(data.get("instruction") or "").strip()[:1500]
    if not ObjectId.is_valid(devis_id):
        raise HTTPException(status_code=400, detail="Choisissez le client.")
    devis = await db.devis.find_one({"_id": ObjectId(devis_id)})
    if not devis:
        raise HTTPException(status_code=404, detail="Client introuvable")
    # « Mets à jour le dossier : il a choisi le Plan complet, le plan électrique, 5 000 $ » : le robot met la fiche à jour
    mise_a_jour = ""
    if instruction and current_user.get("role") == "admin" and _demande_mise_a_jour(instruction):
        mise_a_jour = await mettre_a_jour_dossier(db, devis, instruction, current_user.get("name", ""))
        devis = await db.devis.find_one({"_id": devis["_id"]})
        if mise_a_jour and not re.search(r"\b(courriel|[ée]cri|r[ée]pond|envoi|envoie|message)", _simple(instruction)):
            return {"success": True, "message": f"Dossier mis à jour : {mise_a_jour}."}
    v = _valeurs(devis)
    # L'étape où le client est rendu : le robot part toujours du courriel prérédigé de cette étape,
    # sauf si Noémie nomme un autre courriel de base (« prends le courriel de relance »)
    cle_modele, guides = _etape_suivante(devis)
    nomme = modele_nomme(instruction)
    if nomme:
        cle_modele, guides = nomme, GUIDES_PAR_MODELE.get(nomme, [])
    _label, cle_objet, cle_texte = email_texts.MODELES[cle_modele]
    objet_base = email_texts.fill(email_texts.get(cle_objet), **v)
    texte_base = email_texts.fill(email_texts.get(cle_texte), **v)
    if not instruction:
        # Pas de précision : le vendeur prend les devants. Il sait où le client est rendu et fait ses propositions.
        contexte = await _contexte_client(db, devis)
        reponse = await demander_a_l_ia(CONSIGNES_ROBOT + " " + CONSIGNES_VENDEUR,
                                        f"Le dossier du client {v['prenom']} :\n{contexte}\n\n"
                                        f"Étape du client : {_label}. Courriel de base de Noémie pour cette étape :\n"
                                        f"Objet : {objet_base}\n\n{texte_base}\n\n"
                                        "Noémie ne t'a rien précisé : prends les devants. Pars du courriel de base, personnalise-le avec "
                                        "le dossier du client (ses mots, son projet, ses messages) et ajoute tes propositions de vendeur.")
        if reponse:
            objet, texte = _objet_et_texte(reponse, objet_base)
            note = f"Étape : {_label}. Le vendeur a pris les devants (courriel personnalisé et propositions). Relisez avant d'approuver."
        else:
            objet, texte = objet_base, texte_base
            note = f"Étape : {_label}. L'IA n'a pas répondu : voici votre courriel de base, rempli avec le profil du client."
        await _preparer(db, devis, "demande", objet, texte, guides, note, modele=cle_modele)
        return {"success": True, "message": "Le vendeur a préparé son courriel dans « Mes robots »."}
    contexte = await _contexte_client(db, devis)
    reponse = await demander_a_l_ia(CONSIGNES_ROBOT + " " + CONSIGNES_VENDEUR, f"Le dossier du client {v['prenom']} :\n{contexte}\n\n"
                                    f"Étape du client : {_label}. Courriel prérédigé de Noémie pour cette étape :\n"
                                    f"Objet : {objet_base}\n\n{texte_base}\n\n"
                                    f"Ce que Noémie te demande (écrit vite, à reformuler de façon professionnelle) : {instruction}\n\n"
                                    "Écris le courriel final en partant du courriel prérédigé et en ajoutant ce que Noémie demande.")
    if reponse:
        objet, texte = _objet_et_texte(reponse, objet_base)
        note = f"Étape : {_label}. Préparé à votre demande : « {instruction} ». Relisez avant d'approuver."
    else:
        objet, texte = objet_base, phrases_sans_ia(texte_base, instruction)
        note = (f"Étape : {_label}. L'IA n'a pas répondu : voici votre courriel prérédigé. Ajoutez vous-même votre demande "
                f"« {instruction} » dans le texte, ou cliquez « Réécris selon ma demande ».")
    await _preparer(db, devis, "demande", objet, texte, guides_demandes(instruction, guides), note, modele=cle_modele)
    await ajouter_note(db, devis_id, f"Demande au Robot Vendeur : {instruction}", current_user.get("name", ""))
    return {"success": True, "message": (f"Dossier mis à jour : {mise_a_jour}. " if mise_a_jour else "")
            + "Le robot a préparé le courriel dans « Mes robots »."}


def _demande_mise_a_jour(instruction: str) -> bool:
    t = _simple(instruction)
    return bool(re.search(r"(mets?|mettre|met) a jour|mise a jour|dossier|fiche|a choisi|a pris|il prend|elle prend|"
                          r"prix convenu|change (le|son) forfait|ajoute .*plan", t))


async def mettre_a_jour_dossier(db, devis: dict, instruction: str, par: str) -> str:
    """Lit la demande de Noémie et met la fiche à jour : forfait accepté, plans à la carte, prix convenu.
    Retourne ce qui a changé (vide si rien de clair)."""
    t = _simple(instruction)
    changements, champs = [], {}
    for cle, mots in (("sur_mesure", "sur mesure"), ("complet", "plan complet"), ("permis", "permis")):
        if mots in t:
            champs["forfait"] = cle
            changements.append(f"forfait {NOMS_FORFAITS[cle]}")
            break
    offerts = [o.get("name") async for o in db.plan_options.find({"category": {"$in": ["plans", "services"]}})
               if o.get("name") and not str(o.get("name")).lower().startswith("forfait")]
    choisis = []
    for nom in offerts:
        coeur = re.sub(r"^plan (de |d'|du |des )?", "", _simple(nom).split(" (")[0]).strip()
        if coeur and len(coeur) > 3 and coeur in t:
            choisis.append(nom)
    if choisis:
        actuels = devis.get("plans_contrat")
        if actuels is None:
            actuels = [str(n).split(" (")[0] for n in devis.get("plans_noms") or [] if not str(n).lower().startswith("forfait")]
        champs["plans_contrat"] = list(dict.fromkeys([*actuels, *choisis]))
        changements.append("plans à la carte : " + ", ".join(choisis))
    m = re.search(r"(\d[\d\s.,]*)\s*\$", instruction) or re.search(r"prix[^\d]{0,20}(\d[\d\s.,]*)", t)
    if m:
        try:
            prix = float(m.group(1).replace(" ", "").replace("\u202f", "").replace(",", "."))
            if prix >= 50:
                champs["estimated_budget"] = round(prix, 2)
                changements.append(f"prix convenu {_montant(prix)}")
        except ValueError:
            pass
    if not champs:
        return ""
    champs["updated_at"] = datetime.utcnow()
    await db.devis.update_one({"_id": devis["_id"]}, {"$set": champs})
    texte = "Dossier mis à jour par le robot : " + " ; ".join(changements) + "."
    await ajouter_note(db, devis["_id"], texte, par)
    await ecrire_journal(db, ROBOT_DEVIS, f"{devis.get('prenom', '')} : {texte}", devis["_id"])
    return " ; ".join(changements)


@router.get("/admin/robots/clients")
async def clients_pour_robot(current_user: dict = Depends(require_equipe)):
    """Les clients récents (sans les dossiers fermés), pour choisir à qui le Robot Vendeur écrit."""
    db = get_database()
    clients = []
    fermes = [statuts.FERME, "Terminé", "Rejeté"]  # les dossiers fermés ne sont pas offerts au robot
    async for d in db.devis.find({"status": {"$nin": fermes}}, {"prenom": 1, "nom": 1, "project_type": 1, "status": 1, "created_at": 1}).sort("created_at", -1).limit(100):
        nom = f"{d.get('prenom', '')} {d.get('nom', '')}".strip() or "(sans nom)"
        date = d["created_at"].strftime("%d/%m") if d.get("created_at") else ""
        clients.append({"id": str(d["_id"]), "nom": f"{nom} — {d.get('project_type') or 'projet'} ({date}, {d.get('status', '')})"})
    return {"success": True, "data": clients}


ROBOT_MARKETING = "Robot Marketing"
CONSIGNES_MARKETING = (
    "Tu es le Robot Marketing d'Abrisia Plan, et tu penses comme une entrepreneure qui veut faire croître son entreprise : "
    "tu parles au nom de l'entreprise avec « nous » (nous sommes, nous dessinons) et tu ne nommes jamais personne de l'équipe ; "
    "chaque publication doit attirer de vrais clients et mener à une demande de devis. "
    "Abrisia Plan : plans résidentiels (maisons, chalets, mini-maisons, mini-maisons dans la cour (UHA), garages), trois forfaits (Plan pour permis, Plan complet, Sur mesure), des plans à la carte, "
    "et la Collection de plans prêts à acheter. Service à distance partout au Québec et au Canada, en français, "
    "basé au Saguenay–Lac-Saint-Jean. Clients : familles qui construisent, gens qui "
    "veulent un chalet, un garage ou une mini-maison, autoconstructeurs. "
    "Tes règles d'entrepreneure : parle d'UN problème ou d'UN rêve du client à la fois (ex. : le permis refusé faute de "
    "plans, la peur de dépasser son budget, ne pas savoir par où commencer) ; une accroche forte dans la première ligne ; "
    "montre la valeur et la preuve (simple, rapide, à distance, plans conformes pour le permis) ; tiens compte de la saison "
    "(on planifie l'hiver pour construire au printemps) ; un seul appel à l'action clair vers abrisia-plan.ca/devis "
    "(ou la Collection) ; varie les formats (conseil utile, question qui fait réagir, avant/après, mythe à défaire, "
    "étapes d'un projet). Français québécois chaleureux et simple, 3 à 5 mots-clics locaux. Jamais de prix, de rabais, "
    "de délai ou de témoignage inventés. Réponds seulement avec la publication.")


@router.post("/admin/robots/marketing")
async def demander_marketing(data: dict, current_user: dict = Depends(require_admin)):
    """Le Robot Marketing écrit une publication Facebook ; elle va dans « Mes robots » pour être copiée."""
    await preparer_publication(get_database(), str(data.get("sujet") or "").strip()[:800])
    return {"success": True, "message": "Le Robot Marketing a préparé la publication dans « Mes robots »."}


async def tour_marketing(db):
    """Le Robot Marketing travaille tout seul : une publication prête chaque semaine (s'il n'y en a pas déjà une à approuver)."""
    if await db.robot_actions.find_one({"type": "marketing", "statut": "a_approuver"}):
        return
    derniere = await db.robot_actions.find_one({"type": "marketing"}, sort=[("created_at", -1)])
    if derniere and datetime.utcnow() - derniere["created_at"] < timedelta(days=7):
        return
    await preparer_publication(db, "", tout_seul=True)


async def preparer_publication(db, sujet: str, tout_seul: bool = False):
    mois = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"][datetime.utcnow().month - 1]
    # Les dernières publications : pour ne pas se répéter
    anciennes = [a.get("objet", "") async for a in db.robot_actions.find({"type": "marketing"}).sort("created_at", -1).limit(8)]
    demande = (f"Nous sommes en {mois}. "
               + (f"Sujet demandé par Noémie : {sujet}." if sujet else
                  "Noémie ne t'a pas donné de sujet : choisis toi-même le meilleur sujet pour attirer des clients en ce moment, "
                  "en entrepreneure (saison, type de client, problème à régler).")
               + (" Tes dernières publications (ne les répète pas) : " + " / ".join(anciennes) if anciennes else ""))
    # Le robot s'améliore : les consignes que Noémie lui a données, et ses publications gardées (ses versions finales)
    apprises = await lecons_texte(db, "marketing")
    exemples = [a.get("texte", "") async for a in db.robot_actions.find({"type": "marketing", "statut": {"$in": ["publie", "sauvegarde"]},
                                                                        "modifie_par_noemie": True}).sort("decided_at", -1).limit(3)]
    if apprises:
        demande += "\n\n" + apprises
    if exemples:
        demande += "\n\nDes publications que Noémie a retouchées elle-même (inspire-toi de son style, sans les copier) :\n---\n" + "\n---\n".join(exemples)
    texte = await demander_a_l_ia(CONSIGNES_MARKETING, demande)
    # Sans sujet donné : le titre est la première ligne de la publication (son accroche)
    sujet = sujet or (texte.strip().split("\n")[0][:80] if texte else f"idée du robot ({mois})")
    note = f"Publication Facebook sur : « {sujet} ». Copiez-la sur votre page, puis cliquez « C'est publié »."
    if not texte and tout_seul:
        return  # l'IA ne répond pas : il réessaiera au prochain tour plutôt que de proposer une publication fade
    if not texte:
        texte = (f"🏡 {sujet}\n\nChez Abrisia Plan, on dessine des plans pensés pour votre réalité, partout au Québec.\n\n"
                 "Parlez-nous de votre projet : abrisia-plan.ca/devis\n\n#AbrisiaPlan #PlanDeMaison #Saguenay #LacSaintJean")
        note = "L'IA n'a pas répondu : voici une publication de base à adapter. " + note
    await db.robot_actions.insert_one({"robot": ROBOT_MARKETING, "type": "marketing", "devis_id": "", "client": "Page Facebook",
                                       "email": "", "objet": f"Publication : {sujet[:80]}", "texte": texte, "guides": [],
                                       "note": note, "statut": "a_approuver", "created_at": datetime.utcnow()})
    await ecrire_journal(db, ROBOT_MARKETING, ("Publication de la semaine préparée tout seul : " if tout_seul
                                               else "Publication Facebook préparée : ") + sujet[:80])


async def reglages_robots(db) -> dict:
    doc = await db.site_settings.find_one({"key": "robots_reglages"}) or {}
    return {"envoi_auto_simple": bool(doc.get("envoi_auto_simple", False)), "reponses_auto": bool(doc.get("reponses_auto", False))}


@router.delete("/admin/robots/journal/{ligne_id}")
async def enlever_ligne_journal(ligne_id: str, current_user: dict = Depends(require_admin)):
    """Enlève une ligne du Journal des robots (sert seulement à l'affichage)."""
    if not ObjectId.is_valid(ligne_id):
        raise HTTPException(status_code=400, detail="Identifiant invalide")
    await get_database().journal_robots.delete_one({"_id": ObjectId(ligne_id)})
    return {"success": True}


@router.delete("/admin/robots/journal")
async def effacer_journal(current_user: dict = Depends(require_admin)):
    """Efface tout le Journal des robots (sert seulement à l'affichage ; rien d'autre n'est touché)."""
    res = await get_database().journal_robots.delete_many({})
    return {"success": True, "message": f"{res.deleted_count} ligne(s) effacée(s)"}


@router.get("/admin/robots/reglages")
async def lire_reglages(current_user: dict = Depends(require_admin)):
    return {"success": True, "data": await reglages_robots(get_database())}


@router.put("/admin/robots/reglages")
async def changer_reglages(data: dict, current_user: dict = Depends(require_admin)):
    """Envoi automatique de la soumission pour un projet simple (forfait permis ou complet, prix de la grille, rien de compliqué)."""
    await get_database().site_settings.update_one({"key": "robots_reglages"},
                                                  {"$set": {"envoi_auto_simple": bool(data.get("envoi_auto_simple")),
                                                            "reponses_auto": bool(data.get("reponses_auto"))}}, upsert=True)
    return {"success": True}


@router.post("/admin/devis/{devis_id}/notes")
async def nouvelle_note(devis_id: str, data: dict, current_user: dict = Depends(require_equipe)):
    """Ajouter une note au dossier du client (elles s'accumulent)"""
    texte = str(data.get("texte") or "").strip()
    if not texte:
        raise HTTPException(status_code=400, detail="La note est vide.")
    await ajouter_note(get_database(), devis_id, texte, current_user.get("name", ""))
    return {"success": True}


@router.post("/admin/robots/actions/{action_id}/refuser")
async def refuser(action_id: str, data: dict = None, current_user: dict = Depends(require_equipe)):
    """Refuser. Avec une raison, le robot prépare tout de suite une nouvelle version qui en tient compte."""
    raison = str((data or {}).get("raison") or "").strip()[:1500]
    db = get_database()
    if not ObjectId.is_valid(action_id):
        raise HTTPException(status_code=400, detail="Identifiant invalide")
    res = await db.robot_actions.update_one({"_id": ObjectId(action_id), "statut": "a_approuver"}, {"$set": {
        "statut": "refuse", "decided_at": datetime.utcnow(), "decided_by": current_user.get("name", "")}})
    if not res.modified_count:
        raise HTTPException(status_code=404, detail="Déjà traité ou introuvable")
    action = await db.robot_actions.find_one({"_id": ObjectId(action_id)})
    await ecrire_journal(db, ROBOT_DEVIS, f"{action.get('client')} : {action.get('objet')} — refusé par "
                         f"{current_user.get('name', '')} (rien n'a été envoyé)." + (f" Raison : {raison}" if raison else ""),
                         action.get("devis_id"))
    if raison:
        # Nouvelle proposition : une copie de l'action, réécrite selon la raison du refus
        copie = {k: v for k, v in action.items() if k not in ("_id", "decided_at", "decided_by")}
        copie.update({"statut": "a_approuver", "created_at": datetime.utcnow(), "versions": []})
        res = await db.robot_actions.insert_one(copie)
        copie["_id"] = res.inserted_id
        nouvelle = await reviser_action(db, copie, raison, current_user.get("name", ""))
        return {"success": True, "message": "Refusé. Le robot a préparé une nouvelle version.", "data": nouvelle}
    return {"success": True}


# ---------------------------------------------------------------------------
# « Préparer l'appel » : le plan d'appel du client, fait tout seul à partir de son dossier
# ---------------------------------------------------------------------------

QUESTIONS_APPEL = [
    # (clé, question, mots qui montrent qu'on a déjà la réponse dans le dossier)
    ("projet", "Racontez-moi votre projet en quelques mots.", ()),
    ("grandeur", "Environ quelle grandeur aimeriez-vous ? (largeur × profondeur)", ("dimensions",)),
    ("etages", "Combien d'étages ? Avec un sous-sol ?", ("dimensions",)),
    ("pieces", "Quelles pièces aimeriez-vous, et environ de quelle grandeur ?", ("piece", "chambre")),
    ("ouverture", "Où serait l'ouverture avec la maison existante ?", ()),
    ("certificat", "Avez-vous votre certificat de localisation ? (Sinon : votre notaire, ou un arpenteur-géomètre.)", ("certificat",)),
    ("plans", "Avez-vous des plans de la maison, des photos ou un croquis ?", ("fichiers",)),
    ("services", "Égout de la ville, ou fosse septique et puits ?", ("services", "egout", "septique")),
    ("zonage", "Avez-vous vérifié auprès de l'urbanisme de votre municipalité ce qui est permis ?", ("zonage",)),
    ("debut", "Quand aimeriez-vous commencer les travaux ?", ("commencer", "travaux")),
    ("budget", "Avez-vous un budget de construction en tête ?", ("budget",)),
]


@router.get("/admin/devis/{devis_id}/appel")
async def preparer_appel(devis_id: str, current_user: dict = Depends(require_equipe)):
    """Le plan d'appel : présentation, questions qui manquent dans le dossier, démarches, prix, fin d'appel."""
    from routes.devis import _recap_demande
    db = get_database()
    if not ObjectId.is_valid(devis_id):
        raise HTTPException(status_code=400, detail="Identifiant invalide")
    d = await db.devis.find_one({"_id": ObjectId(devis_id)})
    if not d:
        raise HTTPException(status_code=404, detail="Client introuvable")
    prenom = d.get("prenom") or ""
    nom_complet = f"{prenom} {d.get('nom', '')}".strip()
    projet = (d.get("project_type") or "projet").lower()
    deja = _simple(" ".join([f"{a} {b}" for a, b in _recap_demande(d)]
                            + [f"{q.get('question')} {q.get('reponse')}" for q in d.get("questionnaire") or []]
                            + (["fichiers"] if d.get("fichiers") else [])))
    agrandissement = "agrandissement" in _simple(projet) or "agrandissement" in _simple(d.get("notes") or "")
    questions = []
    for cle, question, indices in QUESTIONS_APPEL:
        if cle == "ouverture" and not agrandissement:
            continue
        if indices and any(i in deja for i in indices):
            continue
        questions.append(question)
    sorte = "votre message" if d.get("source") == "contact" else "votre demande de devis"
    return {"success": True, "data": {
        "client": nom_complet, "telephone": d.get("telephone", ""), "email": d.get("email", ""),
        "ville": d.get("adresse_projet") or "", "projet": d.get("project_type") or "",
        "dejaRecu": [f"{a} : {b}" for a, b in _recap_demande(d)],
        "presentation": [f"« Bonjour, est-ce que je parle à {nom_complet or 'la personne'} ? »",
                         f"« C'est Noémie, d'Abrisia Plan. Je vous appelle à propos de {sorte} pour votre {projet}. Merci de nous avoir écrit. »",
                         "« Est-ce un bon moment pour en parler quelques minutes ? »"],
        "questions": questions,
        "demarches": ["Appeler l'urbanisme de sa municipalité : est-ce permis, et quels documents faut-il ?",
                      "« Je vous envoie un guide par courriel. »"],
        "prix": "« Le prix dépend de la grandeur et du forfait. Je vous envoie votre devis dans les 24 heures ouvrables, avec tout ce qui est compris. »",
        "fin": "« Je vous envoie le guide par courriel tout de suite, et votre devis dans les 24 heures ouvrables. Avez-vous d'autres questions ? »",
    }}


@router.post("/admin/devis/{devis_id}/appel")
async def enregistrer_appel(devis_id: str, data: dict, current_user: dict = Depends(require_equipe)):
    """Les réponses notées pendant l'appel vont dans le dossier : une note, et le questionnaire (section « Appel »)."""
    db = get_database()
    if not ObjectId.is_valid(devis_id):
        raise HTTPException(status_code=400, detail="Identifiant invalide")
    reponses = [{"question": str(r.get("question", ""))[:200], "reponse": str(r.get("reponse", "")).strip()[:1000]}
                for r in (data.get("reponses") or []) if str(r.get("reponse", "")).strip()]
    autres = str(data.get("notes") or "").strip()[:2000]
    if not reponses and not autres:
        raise HTTPException(status_code=400, detail="Aucune réponse à enregistrer.")
    texte = "Appel : " + " / ".join(f"{r['question']} → {r['reponse']}" for r in reponses) + (f" / Autres notes : {autres}" if autres else "")
    await db.devis.update_one({"_id": ObjectId(devis_id)}, {"$push": {"questionnaire": {"$each": [
        {"section": "Appel", "question": r["question"], "reponse": r["reponse"]} for r in reponses]}}})
    await ajouter_note(db, devis_id, texte, current_user.get("name", ""))
    await ecrire_journal(db, ROBOT_DEVIS, f"Appel noté dans le dossier ({len(reponses)} réponses).", devis_id)
    return {"success": True, "message": "Réponses enregistrées dans le dossier. Le Robot Vendeur s'en servira pour le devis."}
