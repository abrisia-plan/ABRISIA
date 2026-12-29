from fastapi import APIRouter, HTTPException, Depends, status, BackgroundTasks, File, Form, UploadFile, Request
from pydantic import ValidationError
from typing import List
import json
import re
import os
import secrets
from starlette.concurrency import run_in_threadpool
from datetime import datetime, timedelta
from models import (
    Devis, DevisCreate, DevisUpdate, DevisResponse, 
    SuccessResponse, ListResponse, SimpleStats
)
from database import get_database
from auth import require_admin, require_equipe
from email_service import email_service
import email_service as email_service_module
import email_texts
from sms_service import send_sms
from file_storage import file_size
import file_storage
import mimetypes
from bson import ObjectId
import statuts
import logging

logger = logging.getLogger(__name__)
router = APIRouter(tags=["devis"])


# Codes utilisés par l'assistant du site -> libellés lisibles
CONTACT_PREF_LABELS = {
    "telephone": "Par téléphone", "courriel": "Par courriel",
    "texto": "Par texto", "peu-importe": "Peu importe",
}


def contact_preference_label(value: str) -> str:
    value = (value or "").strip()
    return CONTACT_PREF_LABELS.get(value, value)


async def _create_zoho_lead_from_devis(devis_doc: dict):
    """Créer un lead Zoho en arrière-plan pour chaque devis"""
    try:
        from routes.zoho import save_lead
        first_name = devis_doc.get("prenom", "") or devis_doc.get("nom", "").split(" ", 1)[0] or "Visiteur"
        last_name = devis_doc.get("nom", "") or first_name

        contact_pref = contact_preference_label(devis_doc.get("contact_preference"))
        zoho_record = {
            "First_Name": first_name,
            "Last_Name": last_name,
            "Email": devis_doc.get("email", ""),
            "Phone": devis_doc.get("telephone", ""),
            "Company": "Visiteur site web",
            "Lead_Source": "Devis par l'assistant du site" if devis_doc.get("source") == "chatbot" else "Demande de devis",
            "Description": f"MODE DE COMMUNICATION PRÉFÉRÉ : {contact_pref or 'non précisé'}\n\n"
                           f"Type: {devis_doc.get('project_type') or 'N/A'}\n"
                           f"Plans: {', '.join(devis_doc.get('plans_noms') or devis_doc.get('plans_choisis', []))}\n"
                           f"Style: {', '.join(devis_doc.get('styles') or []) or 'N/A'}\n"
                           + (f"Calculateur: {devis_doc['calculateur']['surface']} pi² ~ {devis_doc['calculateur']['estimation']} $\n" if devis_doc.get('calculateur') else "")
                           + 
                           f"Notes: {devis_doc.get('notes', '')}"
                           + (f"\n\nQUESTIONNAIRE DU PROJET\n{questionnaire_text(devis_doc['questionnaire'])}" if devis_doc.get('questionnaire') else "")
                           + "".join(f"\nFichier reçu par courriel : {f['filename']}" for f in devis_doc.get('fichiers', [])),
        }
        # Champ dédié dans Zoho (à créer dans Zoho, puis indiquer son nom d'API
        # dans la variable ZOHO_CONTACT_PREF_FIELD sur Render, ex. Mode_de_communication)
        pref_field = os.getenv("ZOHO_CONTACT_PREF_FIELD", "").strip()
        if pref_field and contact_pref:
            zoho_record[pref_field] = contact_pref
        data = {
            "first_name": first_name,
            "last_name": last_name,
            "email": devis_doc.get("email", ""),
            "phone": devis_doc.get("telephone", ""),
            "contact_preference": contact_pref,
        }
        await save_lead("devis", data, zoho_record)
    except Exception as e:
        logger.warning(f"Zoho lead creation échouée pour devis: {e}")

# Les fichiers des clients ne sont PAS gardés sur le site : ils partent en
# pièces jointes du courriel. Gmail refuse les courriels de plus de 25 Mo et
# l'encodage des pièces jointes ajoute environ un tiers : 18 Mo au total.
MAX_FILES = 10
MAX_TOTAL_MB = 18
MAX_TOTAL_SIZE = MAX_TOTAL_MB * 1024 * 1024
ALLOWED_EXTENSIONS = {
    ".jpg", ".jpeg", ".png", ".gif", ".webp", ".heic", ".heif", ".bmp", ".tif", ".tiff",
    ".pdf", ".dwg", ".dxf", ".skp", ".rvt", ".ifc",
    ".doc", ".docx", ".xls", ".xlsx", ".odt", ".ods", ".txt", ".rtf", ".zip",
}


MAX_QUESTIONS = 40


def clean_questionnaire(items) -> list:
    """Garde seulement les réponses remplies, avec des longueurs raisonnables."""
    cleaned = []
    for item in (items or [])[:MAX_QUESTIONS]:
        question = str(item.get("question") or "").strip()[:200]
        reponse = str(item.get("reponse") or "").strip()[:1000]
        if question and reponse:
            cleaned.append({"section": str(item.get("section") or "").strip()[:100],
                            "question": question, "reponse": reponse})
    return cleaned


def questionnaire_text(items) -> str:
    """Le questionnaire en texte simple, regroupé par section (Zoho, assistant IA)."""
    lines, section = [], None
    for item in items or []:
        if item.get("section") and item["section"] != section:
            section = item["section"]
            lines.append(f"\n{section.upper()}")
        lines.append(f"- {item['question']} : {item['reponse']}")
    return "\n".join(lines).strip()


def _build_devis_doc(devis_data: DevisCreate, fichiers: list, source: str = "formulaire") -> dict:
    has_calc = devis_data.calcEstimate or devis_data.calcSurface
    return {
        "prenom": devis_data.prenom,
        "nom": devis_data.nom,
        "email": devis_data.email,
        "telephone": devis_data.telephone or "",
        "adresse_projet": (devis_data.adresseProjet or "")[:300],
        "project_type": devis_data.projectType or "",
        "plans_choisis": devis_data.plansChoisis,
        "plans_noms": devis_data.plansChoisisNoms,
        "representation_type": devis_data.representationType or "",
        "contact_preference": devis_data.contactPreference or "",
        "styles": devis_data.styles,
        "calculateur": {
            "largeur": devis_data.calcWidth,
            "profondeur": devis_data.calcDepth,
            "etages": devis_data.calcFloors,
            "sous_sol": bool(devis_data.calcSousSol),
            "surface": devis_data.calcSurface,
            "estimation": int(devis_data.calcEstimate) if devis_data.calcEstimate else None,
            "type": (devis_data.calcType or "")[:80] or None,
            "forfait": (devis_data.calcForfait or "")[:40] or None,
        } if has_calc else None,
        "estimation_affichee": (devis_data.estimationAffichee or "")[:60] or None,
        "notes": devis_data.notes,
        "questionnaire": clean_questionnaire(devis_data.questionnaire),
        "fichiers": fichiers,
        # Jeton du lien personnel envoyé au client (questionnaire, vérification)
        "client_token": secrets.token_urlsafe(24),
        "source": source,
        "status": statuts.NOUVELLE,
        "assigned_to": None,
        "created_at": datetime.utcnow(),
        "updated_at": datetime.utcnow()
    }


def _plus_24h_ouvrables(depart: datetime) -> datetime:
    """Départ + 24 heures, sans compter le samedi ni le dimanche (heure du Québec, approximative)."""
    fin = depart
    reste = timedelta(hours=24)
    while reste > timedelta(0):
        local = fin - timedelta(hours=5)
        if local.weekday() >= 5:  # samedi ou dimanche : on saute au lundi 0 h (heure du Québec)
            lundi = (local + timedelta(days=7 - local.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
            fin = lundi + timedelta(hours=5)
            continue
        minuit = (local + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
        pas = min(reste, minuit - local)
        fin += pas
        reste -= pas
    return fin


async def preparer_devis_promis(db, devis: dict):
    """Le devis (courriel 2) se prépare tout seul, avec le prix calculé, dans « À approuver ».
    Promesse de 24 heures ouvrables (la fin de semaine ne compte pas) : l'échéance est notée,
    avec un rappel à l'agenda le jour limite. Rien ne part au client sans l'accord de Noémie."""
    from routes.robots import preparer_soumission
    if devis.get("soumission_envoyee_le"):
        return
    client = f"{devis.get('prenom', '')} {devis.get('nom', '')}".strip() or devis.get("email", "")
    if not devis.get("soumission_echeance"):
        echeance = _plus_24h_ouvrables(datetime.utcnow())
        await db.devis.update_one({"_id": devis["_id"]}, {"$set": {"soumission_demandee_le": datetime.utcnow(),
                                                                  "soumission_echeance": echeance},
                                                         "$unset": {"rappel_48h_envoye": ""}})
        from routes.agenda import ajouter_rappel
        await ajouter_rappel(db, f"⏰ Envoyer le devis de {client} (promis dans les 24 h ouvrables)",
                             echeance.date().isoformat(), "Robot Vendeur", devis["_id"])
    await preparer_soumission(db, await db.devis.find_one({"_id": devis["_id"]}))

def _wants_sms(devis_doc: dict) -> bool:
    pref = (devis_doc.get("contact_preference") or "").lower()
    return "texto" in pref or "sms" in pref


async def zoho_note(devis_doc: dict, title: str, content: str):
    from routes.zoho import add_zoho_note
    await add_zoho_note(devis_doc.get("email", ""), title, content)


def confirm_to_client(devis_doc: dict):
    """Accusé de réception au client : par courriel, et par texto s'il l'a choisi
    (seulement quand l'envoi de textos est configuré). Retourne le texte du courriel envoyé."""
    sent_text = email_service.send_devis_confirmation_to_client(devis_doc)
    if _wants_sms(devis_doc) and devis_doc.get("telephone"):
        prenom = devis_doc.get("prenom") or ""
        send_sms(devis_doc["telephone"],
                 f"Abrisia Plan : bonjour {prenom}, nous avons bien reçu votre demande de devis. "
                 "Nous vous recontactons rapidement par texto. Merci !")
    return sent_text


async def _after_new_devis(devis_doc: dict):
    """Fiche Zoho d'abord. Réponses automatiques activées : pas de confirmation, le premier contact du Robot Vendeur
    part tout de suite (aux heures correctes) et sert de confirmation. Sinon : confirmation au client, et le premier
    contact est préparé 30 minutes plus tard, à approuver."""
    await _create_zoho_lead_from_devis(devis_doc)
    try:
        from routes.robots import reglages_robots, preparer_pour_nouvelle_demande
        db = get_database()
        if (await reglages_robots(db)).get("reponses_auto"):
            doc = await db.devis.find_one({"email": devis_doc.get("email"), "created_at": devis_doc.get("created_at")}) or devis_doc
            if doc.get("_id"):
                await preparer_pour_nouvelle_demande(db, doc, comme_confirmation=True)
                return
    except Exception as e:
        logger.warning(f"Premier contact immédiat non fait, confirmation envoyée : {e}")
    sent_text = await run_in_threadpool(confirm_to_client, devis_doc)
    if sent_text:
        await zoho_note(devis_doc, "Courriel envoyé : confirmation de la demande de devis", sent_text)


async def create_devis_from_chat(devis_data: DevisCreate) -> str:
    """Devis recueilli par l'assistant du site : base, courriel et Zoho (sans fichiers)"""
    devis_doc = _build_devis_doc(devis_data, [], source="chatbot")
    result = await get_database().devis.insert_one(devis_doc)
    await run_in_threadpool(email_service.send_devis_notification, devis_doc, None)
    await _after_new_devis(devis_doc)
    logger.info(f"✅ Devis recueilli par l'assistant pour {devis_data.prenom} {devis_data.nom} ({devis_data.email})")
    return str(result.inserted_id)


async def _create_devis(devis_data: DevisCreate, fichiers: list, background_tasks: BackgroundTasks, attachments=None):
    db = get_database()
    devis_doc = _build_devis_doc(devis_data, fichiers)

    # Le devis est d'abord enregistré en base : il n'est jamais perdu,
    # même si le courriel ou Zoho échoue ensuite.
    result = await db.devis.insert_one(devis_doc)

    background_tasks.add_task(email_service.send_devis_notification, devis_doc, attachments)
    background_tasks.add_task(_after_new_devis, devis_doc)

    logger.info(f"✅ Nouveau devis soumis par {devis_data.prenom} {devis_data.nom} ({devis_data.email}), {len(fichiers)} fichier(s)")

    return DevisResponse(
        success=True,
        message="Devis soumis avec succès. Une confirmation vous a été envoyée.",
        devis={
            "id": str(result.inserted_id),
            "status": statuts.NOUVELLE,
            "createdAt": devis_doc["created_at"].isoformat()
        }
    )


@router.get("/devis/limites")
async def get_upload_limits():
    """Limites des pièces jointes, affichées par le formulaire"""
    return {
        "max_file_mb": MAX_TOTAL_MB,
        "max_total_mb": MAX_TOTAL_MB,
        "max_files": MAX_FILES,
        "extensions": sorted(ALLOWED_EXTENSIONS),
    }


@router.post("/devis", response_model=DevisResponse)
async def submit_devis(devis_data: DevisCreate, background_tasks: BackgroundTasks):
    """Soumettre une demande de devis sans fichiers (public)"""
    try:
        return await _create_devis(devis_data, [], background_tasks)
    except Exception as e:
        logger.error(f"❌ Erreur soumission devis: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Erreur lors de la soumission du devis"
        )


@router.post("/devis/avec-fichiers", response_model=DevisResponse)
async def submit_devis_with_files(
    background_tasks: BackgroundTasks,
    data: str = Form(...),
    files: List[UploadFile] = File(default=[]),
):
    """Soumettre une demande de devis avec pièces jointes (public).

    `data` contient les champs du formulaire en JSON, `files` les fichiers.
    """
    try:
        devis_data = DevisCreate(**json.loads(data))
    except (ValueError, ValidationError):
        raise HTTPException(status_code=422, detail="Informations du formulaire invalides. Vérifiez votre courriel.")

    if len(files) > MAX_FILES:
        raise HTTPException(status_code=400, detail=f"Maximum {MAX_FILES} fichiers par demande.")

    total = 0
    for upload in files:
        name = os.path.basename(upload.filename or "fichier")
        ext = os.path.splitext(name)[1].lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(status_code=400, detail=f"Le type de fichier « {name} » n'est pas accepté.")
        total += file_size(upload.file)
    if total > MAX_TOTAL_SIZE:
        raise HTTPException(
            status_code=413,
            detail=f"Vos fichiers dépassent {MAX_TOTAL_MB} Mo au total. Retirez-en quelques-uns : vous pourrez nous les envoyer par courriel après votre demande.",
        )

    try:
        attachments = []
        fichiers = []  # nom, taille et lien privé pour l'ouvrir dans l'admin
        for upload in files:
            name = os.path.basename(upload.filename or "fichier")
            content = await upload.read()
            attachments.append((name, content))
            fichiers.append(await _fiche_fichier(name, content))
        return await _create_devis(devis_data, fichiers, background_tasks, attachments)
    except Exception as e:
        logger.error(f"❌ Erreur soumission devis avec fichiers: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Erreur lors de la soumission du devis"
        )

# Étapes du suivi par lien personnel : champ en base et nom affiché
SUIVI_ETAPES = {
    "questionnaire": ("questionnaire", "Questionnaire du projet"),
    "verification": ("verification", "Vérification avant le début des dessins"),
}
# Après le dépôt, le dessin commence : « Plan en cours » (le paiement est une case à part, pas un statut)
STATUT_DEPOT = statuts.EN_COURS
FORFAITS = {"permis", "complet", "sur_mesure"}


async def _devis_for_client(devis_id: str, token: str) -> dict:
    """Le devis d'un lien personnel, seulement si le jeton du lien est bon."""
    if not ObjectId.is_valid(devis_id) or not token:
        raise HTTPException(status_code=404, detail="Lien invalide ou expiré.")
    devis = await get_database().devis.find_one({"_id": ObjectId(devis_id)})
    if not devis or not devis.get("client_token") or not secrets.compare_digest(str(token), devis["client_token"]):
        raise HTTPException(status_code=404, detail="Lien invalide ou expiré.")
    return devis


STATUT_ACCEPTEE = statuts.SIGNE
STATUT_REFUSEE = statuts.FERME  # un seul statut pour un dossier fermé (refusé, terminé ou test)
REPONSES_CLIENT = {
    "envoyer_soumission": "souhaite recevoir son devis",
    "preliminaire_ok": "approuve le plan préliminaire",
    "preliminaire_changements": "a des changements au plan préliminaire",
    "pret_approbation": "est prêt à passer en mode approbation",
    "approbation_oui": "approuve son plan (le solde est facturé)",
    "approbation_non": "dit qu'il manque quelque chose au plan d'approbation",
    "pas_interesse": "n'est plus intéressé pour l'instant",
    "accepte": "a accepté le devis",
    "refuse": "a refusé le devis",
    "question": "a une question sur le devis",
    "satisfait": "est satisfait de son expérience",
    "insatisfait": "n'est pas tout à fait satisfait",
}


@router.post("/devis/reponse/{devis_id}", response_model=SuccessResponse)
async def reponse_client(devis_id: str, data: dict):
    """Réponse du client en un clic, depuis son courriel (lien personnel avec jeton).
    Le CRM se met à jour : statut, historique, journal des robots ; Noémie est avertie.
    Accepte : le Robot Vendeur prépare le contrat (avec le Guide 2) dans « À approuver »."""
    choix = data.get("choix")
    if choix not in REPONSES_CLIENT:
        raise HTTPException(status_code=400, detail="Réponse inconnue.")
    devis = await _devis_for_client(devis_id, data.get("t", ""))
    message = str(data.get("message") or "").strip()[:2000]
    db = get_database()
    client = f"{devis.get('prenom', '')} {devis.get('nom', '')}".strip() or devis.get("email", "")
    if choix == "pas_interesse":
        return await _reponse_non(db, devis, client, message, data.get("suite", "fermer"), "premier contact")
    deja = devis.get("reponse_client", {}).get("choix")
    if choix in ("accepte", "refuse") and deja in ("accepte", "refuse"):
        return SuccessResponse(success=True, message="Votre réponse a déjà été reçue. Merci !")

    maj = {"updated_at": datetime.utcnow()}
    if choix == "envoyer_soumission":
        maj["status"] = statuts.NOUVELLE
    elif choix in ("preliminaire_ok", "preliminaire_changements", "pret_approbation", "approbation_non"):
        maj["status"] = statuts.EN_COURS
        maj["reponse_dessin"] = {"choix": choix, "date": datetime.utcnow(), "message": message}
    elif choix == "approbation_oui":
        if devis.get("plan_approuve"):
            return SuccessResponse(success=True, message="Votre plan est déjà approuvé. Merci !")
        maj["status"] = statuts.EN_COURS
        maj["plan_approuve"] = {"date": datetime.utcnow(), "message": message}
    elif choix == "pas_interesse":
        maj["status"] = STATUT_REFUSEE  # le client reste dans le CRM, rien n'est supprimé
    if choix == "accepte":
        maj["status"] = STATUT_ACCEPTEE
    elif choix == "refuse":
        maj["status"] = STATUT_REFUSEE  # le client reste dans le CRM, rien n'est supprimé
    if choix in ("accepte", "refuse"):
        maj["reponse_client"] = {"choix": choix, "date": datetime.utcnow(), "message": message}
    if choix in ("satisfait", "insatisfait"):
        maj["satisfaction"] = {"choix": choix, "date": datetime.utcnow(), "message": message}
    texte = f"{client} {REPONSES_CLIENT[choix]}." + (f"\nSon message : {message}" if message else "")
    await db.devis.update_one({"_id": devis["_id"]}, {"$set": maj, "$push": {"historique": {
        "date": datetime.utcnow(), "type": "reponse_client", "par": client, "objet": f"Réponse du client : {REPONSES_CLIENT[choix]}",
        "texte": texte}}})

    try:
        from routes.robots import ecrire_journal, ROBOT_DEVIS, preparer_contrat
        await ecrire_journal(db, ROBOT_DEVIS, texte.replace("\n", " "), devis["_id"])
        if choix == "accepte":
            await preparer_contrat(db, devis)
        if choix == "refuse":
            await envoyer_courriel_refus(db, await db.devis.find_one({"_id": devis["_id"]}) or devis)
        if choix in ("preliminaire_ok", "preliminaire_changements", "pret_approbation", "approbation_non", "approbation_oui"):
            from routes.robots import ajouter_note
            await ajouter_note(db, devis["_id"], texte, client)
            from routes.agenda import ajouter_rappel
            suite = {"preliminaire_ok": "préparer la suite du plan", "preliminaire_changements": "faire les changements demandés",
                     "pret_approbation": "envoyer le plan d'approbation (Dessin 6)", "approbation_non": "compléter le plan",
                     "approbation_oui": "attendre le solde, puis envoyer les plans finaux"}[choix]
            await ajouter_rappel(db, f"{client} : {suite}", datetime.utcnow().date().isoformat(), "Robot Vendeur", devis["_id"])
        if choix == "approbation_oui" and devis.get("depot_recu") and not devis.get("solde_paye"):
            await envoyer_facture(db, await db.devis.find_one({"_id": devis["_id"]}), "solde")
        if choix == "envoyer_soumission":
            from routes.robots import ajouter_note
            if message:
                await ajouter_note(db, devis["_id"], f"Commentaire du client (premier contact) : {message}", client)
            await preparer_devis_promis(db, devis)
    except Exception as e:
        logger.error(f"Robot Vendeur : réponse du client non traitée : {e}")
    background = run_in_threadpool(email_service.send_reponse_client_notification, devis, choix, REPONSES_CLIENT[choix], message)
    try:
        await background
    except Exception as e:
        logger.warning(f"Avis de réponse du client non envoyé : {e}")
    merci = {
        "preliminaire_ok": "Merci ! Nous continuons votre plan et vous revenons très bientôt.",
        "preliminaire_changements": "Merci ! Nous faisons vos changements et vous envoyons une mise à jour.",
        "pret_approbation": "Merci ! Nous préparons votre plan d'approbation.",
        "approbation_oui": "Merci ! Votre plan est approuvé. La facture du solde vient de vous être envoyée par courriel.",
        "approbation_non": "Merci ! Nous complétons votre plan et vous envoyons une mise à jour.",
        "envoyer_soumission": "Merci ! Nous préparons votre soumission et vous l'envoyons très bientôt par courriel.",
        "pas_interesse": "Merci de nous avoir répondu. Au plaisir de vous aider pour un prochain projet !",
        "accepte": "Merci ! Nous préparons votre contrat et la facture du dépôt. Vous les recevrez très bientôt par courriel.",
        "refuse": "Merci de nous avoir répondu. Au plaisir de vous aider pour un prochain projet !",
        "question": "Merci ! Nous vous répondons très bientôt.",
        "satisfait": "Merci beaucoup ! Un avis Google nous aiderait énormément.",
        "insatisfait": "Merci de votre franchise. Nous allons vous contacter pour en parler.",
    }[choix]
    return SuccessResponse(success=True, message=merci)


STATUT_CONTRAT_SIGNE = statuts.SIGNE
STATUT_A_REVISER = statuts.A_REVISER
STATUT_SOLDE = statuts.EN_COURS


def _taxes_contrat(montant: float) -> dict:
    """Taxes sur la facture : seulement si Abrisia est inscrite à la TPS/TVQ (CONTRAT_TAXES=oui sur Render)."""
    if os.getenv("CONTRAT_TAXES", "non").strip().lower() not in ("oui", "true", "1"):
        return {"tps": 0, "tvq": 0, "total": round(montant, 2), "inscrite": False}
    tps, tvq = round(montant * 0.05, 2), round(montant * 0.09975, 2)
    return {"tps": tps, "tvq": tvq, "total": round(montant + tps + tvq, 2), "inscrite": True}


async def _numero_facture(db, devis: dict, champ: str = "facture_depot") -> str:
    """Numéro de facture (dépôt ou solde), donné une seule fois (ex. 2026-1051)"""
    if (devis.get(champ) or {}).get("numero"):
        return devis[champ]["numero"]
    annee = datetime.utcnow().year
    # Un seul compteur pour toujours : il ne recommence pas en janvier (2026-1051, 2026-1052… puis 2027-1053…)
    compteur = await db.counters.find_one_and_update({"_id": "facture"}, {"$inc": {"n": 1}},
                                                     upsert=True, return_document=True)
    # Les numéros se suivent sans trou et commencent à 1051 (ex. 2026-1051) : un premier client ne voit pas « 0001 »
    numero = f"{annee}-{1050 + int((compteur or {}).get('n', 1))}"
    await db.devis.update_one({"_id": devis["_id"]}, {"$set": {champ: {"numero": numero, "date": datetime.utcnow()}}})
    devis[champ] = {"numero": numero, "date": datetime.utcnow()}
    return numero


def _conditions_contrat() -> str:
    """Les articles du contrat (texte de l'admin ou par défaut). Le délai est toujours présenté comme un maximum,
    même dans un texte modifié avant cet ajout."""
    texte = email_texts.get("contrat_conditions")
    if "délai maximal" not in texte.lower():
        texte = re.sub(r"Délai estimé\s*:\s*\{delai\}\.",
                       "Délai maximal estimé : {delai}. C'est un délai maximal : dans la plupart des cas, "
                       "les plans sont prêts plus rapidement.", texte, count=1)
    return texte


async def _delai_forfait(db, cle: str) -> str:
    """« environ 1 mois et demi » : le délai écrit dans la description du forfait (page Prix du devis)"""
    from routes.robots import NOMS_FORFAITS
    nom = NOMS_FORFAITS.get(cle)
    if nom:
        opt = await db.plan_options.find_one({"name": {"$regex": nom, "$options": "i"}})
        m = re.search(r"(environ[^.;]*)", str((opt or {}).get("description", "")), re.I)
        if m:
            return m.group(1).strip().lower()
    return "à confirmer avec vous selon le projet"


# Ce que comprend le Plan pour permis, en détail (la même liste que la page « Plans pour le permis » du site)
DETAIL_PLAN_PERMIS = [
    "Plan de fondation",
    "Vue en plan de chaque étage",
    "Les 4 élévations des façades",
    "Coupe de mur",
    "Vue en plan du toit",
    "Plan d'implantation projeté, à partir du certificat de localisation (au besoin)",
]
# Les mots de Noémie dans le contrat
RENOMMER_CONTRAT = {"equipements et meubles standards": "Aménagement, meubles et espaces standardisés"}


async def _groupes_du_forfait(db, cle: str) -> list:
    """Le contenu complet du forfait, par niveau : le Plan pour permis en détail, puis ce que chaque forfait ajoute.
    La plomberie est écrite « (au besoin) »."""
    from routes.robots import contenu_forfait_groupes, ORDRE_FORFAITS, NOMS_FORFAITS
    if cle not in ORDRE_FORFAITS:
        return []
    groupes = await contenu_forfait_groupes(db, cle)
    niveaux = ORDRE_FORFAITS[:ORDRE_FORFAITS.index(cle) + 1]
    resultat = []
    for n, f in enumerate(niveaux):
        nom = NOMS_FORFAITS[f]
        if n == 0:
            items = list(DETAIL_PLAN_PERMIS)
            titre = nom
        else:
            g = next((x for x in groupes if x["titre"].startswith(nom)), None)
            items = list(g["items"]) if g else []
            titre = f"En plus, avec le {nom}"
        if f == "sur_mesure" and not any(re.match(r"^(plan )?[ée]lectri", i, re.I) for i in items):
            items.append("Électricité")  # le Sur mesure comprend tout, électricité au besoin
        items = [(i + " (au besoin)") if re.match(r"^(plomberie|(plan )?[ée]lectri)", i, re.I) and "besoin" not in i.lower() else i for i in items]
        from routes.robots import _simple
        items = [RENOMMER_CONTRAT.get(_simple(i).strip(), i) for i in items]
        # Élévations « de cuisine et salle de bain » : elles peuvent être dans un garage ou une autre pièce
        items = ["Élévations intérieures des meubles et aménagements" if re.search(r"elevation", _simple(i)) and
                 re.search(r"cuisine|salle de bain|sdb", _simple(i)) else i for i in items]
        if items:
            resultat.append({"titre": titre, "items": items})
    return resultat


async def _contenu_du_forfait(db, devis: dict):
    """Seulement le forfait choisi : son nom et tout ce qu'il comprend (une seule liste), les plans à la carte en plus."""
    from routes.robots import forfait_du_devis, contenu_forfait, deja_inclus, NOMS_FORFAITS
    cle = forfait_du_devis(devis)
    inclus = await contenu_forfait(db, cle) if cle else []
    items = []
    for ligne in inclus:
        ligne = re.sub(r"^en plus\s*:\s*", "", ligne, flags=re.I)
        items += [x.strip()[0].upper() + x.strip()[1:] for x in ligne.split(",") if x.strip()]
    categories = {str(o.get("name", "")).strip().lower(): o.get("category") async for o in db.plan_options.find({}, {"name": 1, "category": 1})}
    # Les plans à la carte choisis par Noémie dans la fiche remplacent ceux du formulaire
    source = devis["plans_contrat"] if devis.get("plans_contrat") is not None else (devis.get("plans_noms") or [])
    noms = [str(o).split(" (")[0] for o in source if o and not str(o).lower().startswith("forfait")]
    compris = [n for n in noms if categories.get(n.strip().lower()) not in ("services", "projets") and deja_inclus(n, inclus)]
    options = [n for n in noms if n not in compris]
    return cle, NOMS_FORFAITS.get(cle, ""), items, options, compris


async def _donnees_client(db, devis: dict) -> dict:
    """Ce que voient la page « Ma soumission » et la facture."""
    cle, forfait, items, options, compris = await _contenu_du_forfait(db, devis)
    calc = devis.get("calculateur") or {}
    prix = float(devis.get("estimated_budget") or 0)
    signe = devis.get("contrat_signe") or {}
    return {
        "client": {"prenom": devis.get("prenom", ""), "nom": devis.get("nom", ""), "email": devis.get("email", ""),
                   "telephone": devis.get("telephone", ""), "adresse": devis.get("adresse_projet") or devis.get("address", "")},
        "recap": [r for r in _recap_demande(devis, compris) if r[0] != "Votre description"],
        "forfait": forfait, "inclus": items, "options": options, "groupes": await _groupes_du_forfait(db, cle),
        "superficie": calc.get("surface"),
        "prix": prix, "depot": round(prix / 2, 2), "taxes_depot": _taxes_contrat(round(prix / 2, 2)),
        "taxes_total": _taxes_contrat(prix), "taxes_solde": _taxes_contrat(prix - round(prix / 2, 2)),
        "signe": {"nom": signe.get("nom"), "date": signe.get("date")} if signe else None,
        "depot_recu": bool(devis.get("depot_recu")), "tout_paye": bool(devis.get("solde_paye")),
        "approuve": bool(devis.get("plan_approuve")),
        # Le bouton carte s'affiche seulement avec une vraie clé secrète Stripe (sk_…)
        "carte": os.getenv("STRIPE_SECRET_KEY", "").strip().startswith("sk_"),
        "paiement": email_texts.get("contrat_paiement"),
        "date": (devis.get("soumission_envoyee_le") or devis.get("created_at") or datetime.utcnow()),
    }


@router.get("/devis/contrat/{devis_id}")
async def get_contrat(devis_id: str, t: str = ""):
    """« Voir mon devis » : son devis (forfait, ce qu'il comprend, prix), ses boutons accepter/refuser, puis le contrat s'il accepte."""
    devis = await _devis_for_client(devis_id, t)
    db = get_database()
    data = await _donnees_client(db, devis)
    from routes.robots import forfait_du_devis
    data["conditions"] = _conditions_contrat().replace("{delai}", await _delai_forfait(db, forfait_du_devis(devis)))
    data["refus"] = devis.get("soumission_refusee")
    data["ferme"] = bool(devis.get("dossier_ferme"))
    return data


@router.post("/devis/contrat/{devis_id}", response_model=SuccessResponse)
async def signer_contrat(devis_id: str, data: dict, request: Request):
    """Réponse du client sur la page de sa soumission : « Oui, j'accepte » (case cochée + signature) ou « Non »,
    avec un commentaire facultatif. Oui : contrat signé, la facture part par courriel. Non : la soumission est à réviser."""
    devis = await _devis_for_client(devis_id, data.get("t", ""))
    db = get_database()
    choix = data.get("choix", "accepte")
    commentaire = str(data.get("commentaire") or "").strip()[:2000]
    client = f"{devis.get('prenom', '')} {devis.get('nom', '')}".strip() or devis.get("email", "")
    maintenant = datetime.utcnow()
    from routes.robots import ecrire_journal, ROBOT_DEVIS, ajouter_note
    if devis.get("contrat_signe"):
        return SuccessResponse(success=True, message="Votre contrat est déjà signé. Merci !")

    if choix == "refuse":
        return await _reponse_non(db, devis, client, commentaire, data.get("suite", "reviser"), "soumission")

    nom = " ".join(str(data.get("nom") or "").split())[:120]
    if len(nom) < 3 or not data.get("accepte"):
        raise HTTPException(status_code=400, detail="Cochez « J'ai lu le contrat et je l'accepte » et écrivez votre nom complet pour signer.")
    if not devis.get("estimated_budget"):
        raise HTTPException(status_code=400, detail="Le prix de cette soumission n'est pas encore confirmé. Écrivez-nous à contact@abrisia-plan.ca.")
    # Article 12 : deux cases facultatives (photos de la construction finie ; prénom et ville avec les photos)
    photos = bool(data.get("photos"))
    signature = {"nom": nom, "date": maintenant, "ip": request.client.host if request.client else "",
                 "prix": devis.get("estimated_budget"), "conditions": _conditions_contrat(),
                 "commentaire": commentaire, "photos": photos, "prenom_ville": photos and bool(data.get("prenom_ville"))}
    await db.devis.update_one({"_id": devis["_id"]}, {"$set": {
        "contrat_signe": signature, "status": STATUT_CONTRAT_SIGNE, "updated_at": maintenant,
        "reponse_client": {"choix": "accepte", "date": maintenant, "message": commentaire}},
        "$push": {"historique": {"date": maintenant, "type": "reponse_client", "par": client,
                                 "objet": "Devis accepté et contrat signé en ligne",
                                 "texte": f"{client} a accepté le devis et signé le contrat (signature : {nom})."
                                 + (f"\nSon commentaire : {commentaire}" if commentaire else "")}}})
    if commentaire:
        await ajouter_note(db, devis["_id"], f"Commentaire du client à la signature : {commentaire}", client)
    await ecrire_journal(db, ROBOT_DEVIS, f"{client} a accepté le devis et signé son contrat. Facture envoyée.", devis["_id"])
    try:
        from routes.agenda import ajouter_rappel
        await ajouter_rappel(db, f"Vérifier le paiement de {client} (le premier contact de dessin part tout seul au paiement)",
                             maintenant.date().isoformat(), ROBOT_DEVIS, devis["_id"])
    except Exception as e:
        logger.warning(f"Rappel non ajouté : {e}")
    devis = await db.devis.find_one({"_id": devis["_id"]})
    await envoyer_facture(db, devis, "depot")
    try:
        await run_in_threadpool(email_service.send_reponse_client_notification, devis, "contrat_signe", "a accepté le devis et signé son contrat", commentaire)
    except Exception as e:
        logger.warning(f"Avis de contrat signé non envoyé : {e}")
    return SuccessResponse(success=True, message="Merci ! Votre contrat est signé. Votre facture vient de vous être envoyée par courriel.")


SUITE_NON = statuts.ENVOYE  # le client a dit non : Noémie lit sa réponse (rappel à l'agenda)


async def _reponse_non(db, devis: dict, client: str, commentaire: str, suite: str, etape: str):
    """Le client répond « Non » (premier contact ou soumission), avec un commentaire facultatif
    (fermer son dossier, le relancer plus tard, revoir la soumission…). Noémie lit et décide ; rien n'est supprimé."""
    from routes.robots import ecrire_journal, ROBOT_DEVIS, ajouter_note
    maintenant = datetime.utcnow()
    texte = f"{client} a répondu non ({etape})." + (f" Son commentaire : {commentaire}" if commentaire else " Sans commentaire.")
    await db.devis.update_one({"_id": devis["_id"]}, {"$set": {
        "status": SUITE_NON if etape == "soumission" else statuts.NOUVELLE, "updated_at": maintenant,
        "soumission_refusee": {"date": maintenant, "commentaire": commentaire, "etape": etape}},
        "$push": {"historique": {"date": maintenant, "type": "reponse_client", "par": client,
                                 "objet": f"Réponse : non ({etape})", "texte": texte}}})
    await ajouter_note(db, devis["_id"], texte, client)
    await ecrire_journal(db, ROBOT_DEVIS, texte, devis["_id"])
    try:
        from routes.agenda import ajouter_rappel
        await ajouter_rappel(db, f"Lire la réponse de {client} et décider : fermer, relancer ou revoir le devis",
                             maintenant.date().isoformat(), ROBOT_DEVIS, devis["_id"])
    except Exception as e:
        logger.warning(f"Rappel non ajouté : {e}")
    try:
        if etape == "soumission":
            # Devis refusé : courriel automatique « Votre devis Abrisia » (autre devis ou fermer le dossier)
            await envoyer_courriel_refus(db, await db.devis.find_one({"_id": devis["_id"]}) or devis)
        else:
            # Le Robot Vendeur prépare un remerciement (porte ouverte)
            from routes.robots import preparer_remerciement
            await preparer_remerciement(db, await db.devis.find_one({"_id": devis["_id"]}) or devis, commentaire)
    except Exception as e:
        logger.warning(f"Courriel après la réponse non non préparé : {e}")
    try:
        await run_in_threadpool(email_service.send_reponse_client_notification, devis, "refuse", f"a répondu non ({etape})", commentaire)
    except Exception as e:
        logger.warning(f"Avis de réponse non envoyé : {e}")
    return SuccessResponse(success=True, message="Merci de votre réponse ! Nous en tenons compte et, au besoin, nous vous revenons très bientôt.")


async def _numero_devis(db, devis: dict) -> str:
    """Numéro du devis, donné une seule fois (ex. D-2026-1051). Compteur à part : les numéros de facture restent sans trou."""
    if devis.get("numero_devis"):
        return devis["numero_devis"]
    compteur = await db.counters.find_one_and_update({"_id": "devis"}, {"$inc": {"n": 1}}, upsert=True, return_document=True)
    numero = f"D-{datetime.utcnow().year}-{1050 + int((compteur or {}).get('n', 1))}"
    await db.devis.update_one({"_id": devis["_id"]}, {"$set": {"numero_devis": numero}})
    devis["numero_devis"] = numero
    return numero


async def envoyer_courriel_refus(db, devis: dict):
    """Le client a refusé son devis : courriel automatique « Votre devis Abrisia », avec le numéro du devis
    et deux boutons : « Recevoir un autre devis » et « Fermer mon dossier »."""
    numero = await _numero_devis(db, devis)
    valeurs = {"prenom": devis.get("prenom", ""), "nom": devis.get("nom", "")}
    objet = email_texts.fill(email_texts.get("refus_devis_objet"), **valeurs)
    texte = email_texts.fill(email_texts.get("refus_devis_texte"), **valeurs)
    envoye = await run_in_threadpool(email_service.send_refus_devis, devis, objet, texte, numero)
    if envoye:
        await db.devis.update_one({"_id": devis["_id"]}, {"$push": {"historique": {
            "date": datetime.utcnow(), "type": "courriel", "par": "Robot Vendeur", "objet": objet, "texte": envoye}}})
    return envoye


@router.get("/devis/autre-devis/{devis_id}")
async def get_autre_devis(devis_id: str, t: str = ""):
    """Page des boutons du courriel « Votre devis Abrisia » : le prénom, le numéro du devis et l'état du dossier."""
    devis = await _devis_for_client(devis_id, t)
    return {"prenom": devis.get("prenom", ""), "numero": devis.get("numero_devis", ""),
            "ferme": bool(devis.get("dossier_ferme")), "signe": bool(devis.get("contrat_signe"))}


@router.post("/devis/autre-devis/{devis_id}", response_model=SuccessResponse)
async def repondre_autre_devis(devis_id: str, data: dict):
    """« Recevoir un autre devis » (avec ce que le client aimerait changer) ou « Fermer mon dossier ».
    Tout va dans le même dossier, avec le même numéro ; Noémie est avertie. Aucun courriel au client."""
    devis = await _devis_for_client(devis_id, data.get("t", ""))
    if devis.get("contrat_signe"):
        return SuccessResponse(success=True, message="Votre contrat est déjà signé. Merci !")
    db = get_database()
    from routes.robots import ecrire_journal, ROBOT_DEVIS, ajouter_note
    client = f"{devis.get('prenom', '')} {devis.get('nom', '')}".strip() or devis.get("email", "")
    numero = devis.get("numero_devis") or await _numero_devis(db, devis)
    maintenant = datetime.utcnow()
    if data.get("choix") == "fermer":
        if devis.get("dossier_ferme"):
            return SuccessResponse(success=True, message="Votre dossier est déjà fermé. Merci !")
        texte = f"{client} a fermé son dossier (devis no {numero})."
        await db.devis.update_one({"_id": devis["_id"]}, {"$set": {
            "status": STATUT_REFUSEE, "dossier_ferme": {"date": maintenant}, "updated_at": maintenant},
            "$push": {"historique": {"date": maintenant, "type": "reponse_client", "par": client,
                                     "objet": "Dossier fermé par le client", "texte": texte}}})
        await ajouter_note(db, devis["_id"], texte, client)
        await ecrire_journal(db, ROBOT_DEVIS, texte, devis["_id"])
        try:
            await run_in_threadpool(email_service.send_reponse_client_notification, devis, "dossier_ferme",
                                    f"a fermé son dossier (devis no {numero})", "")
        except Exception as e:
            logger.warning(f"Avis de dossier fermé non envoyé : {e}")
        return SuccessResponse(success=True, message="Votre dossier est fermé. Merci d'avoir pensé à Abrisia !")

    commentaire = str(data.get("commentaire") or "").strip()[:2000]
    if not commentaire:
        raise HTTPException(status_code=400, detail="Dites-nous ce que vous aimeriez changer.")
    texte = f"{client} souhaite un autre devis (devis no {numero}). Ce que le client aimerait changer : {commentaire}"
    await db.devis.update_one({"_id": devis["_id"]}, {"$set": {
        "status": STATUT_A_REVISER, "dossier_ferme": None, "updated_at": maintenant,
        "autre_devis_demande": {"date": maintenant, "commentaire": commentaire}},
        "$push": {"historique": {"date": maintenant, "type": "reponse_client", "par": client,
                                 "objet": "Demande d'un autre devis", "texte": texte}}})
    await ajouter_note(db, devis["_id"], texte, client)
    await ecrire_journal(db, ROBOT_DEVIS, texte, devis["_id"])
    try:
        from routes.agenda import ajouter_rappel
        await ajouter_rappel(db, f"Envoyer un nouveau devis à {client} (devis no {numero})",
                             _plus_24h_ouvrables(maintenant).date().isoformat(), ROBOT_DEVIS, devis["_id"])
    except Exception as e:
        logger.warning(f"Rappel non ajouté : {e}")
    try:
        await run_in_threadpool(email_service.send_reponse_client_notification, devis, "autre_devis",
                                f"souhaite un autre devis (devis no {numero})", commentaire)
    except Exception as e:
        logger.warning(f"Avis d'autre devis non envoyé : {e}")
    return SuccessResponse(success=True, message="Merci! Vous recevrez votre nouveau devis dans les 24 heures ouvrables.")


async def envoyer_facture(db, devis: dict, sorte: str = "depot"):
    """Courriel de la facture (dépôt après la signature, solde après l'approbation du plan), avec le bouton de paiement."""
    champ = "facture_solde" if sorte == "solde" else "facture_depot"
    numero = await _numero_facture(db, devis, champ)
    prix = float(devis.get("estimated_budget") or 0)
    depot = _taxes_contrat(round(prix / 2, 2))["total"]
    montants = ({"solde": _taxes_contrat(prix - round(prix / 2, 2))["total"]} if sorte == "solde"
                else {"depot": depot, "complet": _taxes_contrat(prix)["total"]})
    texte = email_texts.fill(email_texts.get("facture_solde_texte" if sorte == "solde" else "facture_texte"), prenom=devis.get("prenom", ""))
    objet = email_texts.get("facture_objet") + f" no {numero}"
    try:
        envoye = await run_in_threadpool(email_service.send_facture, devis, objet, texte, numero, montants,
                                         email_texts.get("contrat_paiement"), sorte)
    except Exception as e:
        logger.error(f"Facture non envoyée : {e}")
        envoye = None
    if envoye:
        await db.devis.update_one({"_id": devis["_id"]}, {"$push": {"historique": {
            "date": datetime.utcnow(), "type": "courriel", "par": "Robot Comptable", "objet": objet, "texte": envoye}}})
    return envoye


@router.get("/devis/facture/{devis_id}")
async def get_facture(devis_id: str, t: str = ""):
    """La facture du client : le dépôt (ou le prix complet) après la signature, puis le solde après l'approbation."""
    devis = await _devis_for_client(devis_id, t)
    if not devis.get("contrat_signe"):
        raise HTTPException(status_code=404, detail="Votre facture sera prête après la signature de votre contrat.")
    db = get_database()
    data = await _donnees_client(db, devis)
    # Le solde se facture seulement quand le client a approuvé son plan d'approbation
    solde = bool(devis.get("depot_recu")) and bool(devis.get("plan_approuve")) and not devis.get("solde_paye")
    data["sorte"] = "solde" if solde else "depot"
    champ = "facture_solde" if solde else "facture_depot"
    data["numero"] = await _numero_facture(db, devis, champ)
    data["date_facture"] = (devis.get(champ) or {}).get("date")
    return data


@router.post("/devis/facture/{devis_id}/interac-envoye", response_model=SuccessResponse)
async def interac_envoye(devis_id: str, data: dict):
    """Le client a cliqué « J'ai envoyé mon virement Interac » : Noémie est avertie, et un rappel lui dit de vérifier
    son compte puis d'indiquer le paiement reçu dans la fiche."""
    devis = await _devis_for_client(devis_id, data.get("t", ""))
    if not devis.get("contrat_signe"):
        raise HTTPException(status_code=404, detail="Votre facture sera prête après la signature de votre contrat.")
    db = get_database()
    from routes.robots import ecrire_journal, ROBOT_DEVIS, ajouter_note
    client = f"{devis.get('prenom', '')} {devis.get('nom', '')}".strip() or devis.get("email", "")
    choix = "complet" if data.get("choix") == "complet" else ("solde" if data.get("choix") == "solde" else "depot")
    texte = f"{client} dit avoir envoyé son virement Interac ({ {'complet': 'prix complet', 'solde': 'solde', 'depot': 'dépôt'}[choix] })."
    await ajouter_note(db, devis["_id"], texte + " Vérifiez votre compte, puis indiquez le paiement reçu.", client)
    await ecrire_journal(db, ROBOT_DEVIS, texte, devis["_id"])
    try:
        from routes.agenda import ajouter_rappel
        await ajouter_rappel(db, f"Vérifier le virement Interac de {client} et indiquer le paiement reçu",
                             datetime.utcnow().date().isoformat(), ROBOT_DEVIS, devis["_id"])
    except Exception as e:
        logger.warning(f"Rappel non ajouté : {e}")
    try:
        await run_in_threadpool(email_service.send_reponse_client_notification, devis, "interac", "a envoyé son virement Interac", texte)
    except Exception as e:
        logger.warning(f"Avis Interac non envoyé : {e}")
    return SuccessResponse(success=True, message="Merci ! Nous vérifions la réception de votre virement et vous confirmons le tout par courriel.")


async def marquer_depot_recu(db, devis: dict, mode: str, montant: float, reference: str = "", choix: str = ""):
    """Paiement reçu (carte, ou noté à la main) : dépôt, prix complet ou solde. Statut, historique, journal,
    avis à Noémie ; au dépôt, courriel au client avec ce qu'il faut vérifier avant les dessins (une seule fois)."""
    # Le même paiement n'est jamais compté deux fois (retour de Stripe + avis automatique de Stripe)
    devis = await db.devis.find_one({"_id": devis["_id"]}) or devis
    if reference and reference in (str((devis.get("depot_recu") or {}).get("reference")),
                                   str((devis.get("solde_paye") or {}).get("reference"))):
        return
    maintenant = datetime.utcnow()
    prix = float(devis.get("estimated_budget") or 0)
    client = f"{devis.get('prenom', '')} {devis.get('nom', '')}".strip() or devis.get("email", "")
    paiement = {"mode": mode, "montant": montant, "date": maintenant, "reference": reference}
    # Ce que le client a choisi de payer (dépôt, complet ou solde) vient du paiement lui-même, jamais d'une supposition
    paiement["choix"] = choix
    if devis.get("depot_recu"):
        if devis.get("solde_paye"):
            return
        maj, quoi = {"solde_paye": paiement, "status": STATUT_SOLDE}, "Solde"
    elif choix == "complet" or (not choix and prix and montant >= prix - 0.01):
        maj, quoi = {"depot_recu": paiement, "solde_paye": paiement, "status": STATUT_DEPOT}, "Paiement complet"
    else:
        maj, quoi = {"depot_recu": paiement, "status": STATUT_DEPOT}, "Dépôt de 50 %"
    maj["updated_at"] = maintenant
    await db.devis.update_one({"_id": devis["_id"]}, {"$set": maj, "$push": {"historique": {
        "date": maintenant, "type": "paiement", "par": client, "objet": f"{quoi} payé",
        "texte": f"{quoi} de {montant:.2f} $ payé par {mode}."}}})
    try:
        from routes.robots import ecrire_journal, ROBOT_DEVIS
        suite = ("Envoyez les plans finaux (dans un jour ouvrable)." if quoi == "Solde"
                 else "Le courriel « Dessin 1 · Premier contact » est parti tout seul. Commencez le plan préliminaire.")
        await ecrire_journal(db, ROBOT_DEVIS, f"{quoi} de {montant:.2f} $ reçu de {client} ({mode}). {suite}", devis["_id"])
        deja = float((devis.get("depot_recu") or {}).get("montant") or 0) if quoi == "Solde" else 0
        reste = max(0.0, round(prix - montant - deja, 2)) if prix else 0
        detail = (f"{quoi} : {montant:.2f} $ payé par {mode}. Prix total : {prix:.2f} $. "
                  + ("Tout est payé." if reste <= 0.01 else f"Reste à payer : {reste:.2f} $ (à l'approbation du plan)."))
        await run_in_threadpool(email_service.send_reponse_client_notification, devis, "contrat_signe",
                                f"a payé : {quoi.lower()} ({montant:.2f} $)", detail)
    except Exception as e:
        logger.warning(f"Paiement : journal ou avis non envoyé : {e}")
    if quoi != "Solde":
        frais = await db.devis.find_one_and_update({"_id": devis["_id"], "verification_envoyee_le": None},
                                                   {"$set": {"verification_envoyee_le": maintenant}})
        if frais:
            sent = await run_in_threadpool(email_service.send_verification_request, frais)
            if not sent:
                await db.devis.update_one({"_id": devis["_id"]}, {"$set": {"verification_envoyee_le": None}})


@router.post("/admin/devis/{devis_id}/paiement-recu")
async def paiement_recu_admin(devis_id: str, data: dict, current_user: dict = Depends(require_admin)):
    """Noémie note un virement Interac reçu : dépôt de 50 %, 100 % (prix complet) ou solde. Le montant vient du prix convenu."""
    if not ObjectId.is_valid(devis_id):
        raise HTTPException(status_code=400, detail="ID invalide")
    db = get_database()
    devis = await db.devis.find_one({"_id": ObjectId(devis_id)})
    if not devis:
        raise HTTPException(status_code=404, detail="Client introuvable")
    prix = float(devis.get("estimated_budget") or 0)
    if not prix:
        raise HTTPException(status_code=400, detail="Écrivez d'abord le « Prix convenu » dans la fiche.")
    choix = data.get("choix")
    if choix == "complet" and not devis.get("depot_recu"):
        montant = _taxes_contrat(prix)["total"]
    elif choix == "depot" and not devis.get("depot_recu"):
        montant = _taxes_contrat(round(prix / 2, 2))["total"]
    elif choix == "solde" and devis.get("depot_recu") and not devis.get("solde_paye"):
        montant = _taxes_contrat(prix - round(prix / 2, 2))["total"]
    else:
        raise HTTPException(status_code=400, detail="Ce paiement est déjà noté.")
    await marquer_depot_recu(db, devis, f"virement Interac (noté par {current_user.get('name', '')})", montant,
                             f"interac-{choix}-{datetime.utcnow().isoformat()}", choix)
    return {"success": True, "message": f"Paiement noté : {montant:.2f} $"}


@router.post("/devis/contrat/{devis_id}/payer")
async def payer_depot_carte(devis_id: str, data: dict):
    """Paiement par carte : page de paiement sécurisée de Stripe (la carte ne passe jamais par notre site).
    choix : depot (50 %), complet (100 %) ou solde."""
    import stripe
    stripe.api_key = os.getenv("STRIPE_SECRET_KEY")
    if not stripe.api_key:
        raise HTTPException(status_code=503, detail="Le paiement par carte n'est pas encore activé. Utilisez le virement Interac.")
    devis = await _devis_for_client(devis_id, data.get("t", ""))
    if not devis.get("contrat_signe"):
        raise HTTPException(status_code=400, detail="Signez d'abord votre contrat.")
    if devis.get("solde_paye"):
        raise HTTPException(status_code=400, detail="Tout est déjà payé. Merci !")
    prix = float(devis.get("estimated_budget") or 0)
    if devis.get("depot_recu") and not devis.get("plan_approuve"):
        raise HTTPException(status_code=400, detail="Votre dépôt est payé. Le solde vous sera facturé quand vous approuverez votre plan.")
    if devis.get("depot_recu"):
        choix, montant, champ = "solde", _taxes_contrat(prix - round(prix / 2, 2))["total"], "facture_solde"
    else:
        choix = "complet" if data.get("choix") == "complet" else "depot"
        montant, champ = _taxes_contrat(prix if choix == "complet" else round(prix / 2, 2))["total"], "facture_depot"
    if montant <= 0:
        raise HTTPException(status_code=400, detail="Le montant n'est pas encore confirmé.")
    numero = await _numero_facture(get_database(), devis, champ)
    libelle = {"depot": "Dépôt de 50 %", "complet": "Paiement complet", "solde": "Solde"}[choix]
    retour = f"{os.getenv('APP_URL', 'https://www.abrisia-plan.ca').rstrip('/')}/facture/{devis_id}?t={devis['client_token']}"
    session = await run_in_threadpool(lambda: stripe.checkout.Session.create(
        mode="payment", customer_email=devis.get("email") or None, locale="fr-CA",
        line_items=[{"quantity": 1, "price_data": {"currency": "cad", "unit_amount": int(round(montant * 100)),
                                                    "product_data": {"name": f"{libelle} – Abrisia Plan (facture {numero})"}}}],
        metadata={"type": "depot", "devis_id": devis_id, "choix": choix},
        success_url=retour + "&paiement={CHECKOUT_SESSION_ID}", cancel_url=retour))
    return {"url": session.url}


@router.get("/devis/contrat/{devis_id}/paiement")
async def verifier_paiement_depot(devis_id: str, t: str = "", session_id: str = ""):
    """Au retour de Stripe : on demande à Stripe si le paiement est fait (on ne croit jamais l'adresse seule)."""
    import stripe
    stripe.api_key = os.getenv("STRIPE_SECRET_KEY")
    devis = await _devis_for_client(devis_id, t)
    if not stripe.api_key or not session_id:
        return {"paye": bool(devis.get("depot_recu"))}
    session = await run_in_threadpool(stripe.checkout.Session.retrieve, session_id)
    if session.get("payment_status") == "paid" and (session.get("metadata") or {}).get("devis_id") == devis_id:
        if session_id not in (str((devis.get("depot_recu") or {}).get("reference")), str((devis.get("solde_paye") or {}).get("reference"))):
            await marquer_depot_recu(get_database(), devis, "carte (Stripe)", (session.get("amount_total") or 0) / 100, session_id,
                                     (session.get("metadata") or {}).get("choix", ""))
        return {"paye": True}
    return {"paye": bool(devis.get("depot_recu"))}


async def _fiche_fichier(name: str, content: bytes) -> dict:
    """Garde une copie privée du fichier du client, pour l'ouvrir d'un clic dans l'admin.
    Si l'enregistrement échoue, on garde seulement le nom (le fichier reste dans le courriel reçu)."""
    fiche = {"filename": name, "size": len(content)}
    try:
        info = await file_storage.save_file(content, name, mimetypes.guess_type(name)[0] or "",
                                            folder="devis-clients", public=False)
        fiche.update({"id": info["id"], "url": info["url"]})
    except Exception as e:
        logger.warning(f"Fichier du client non gardé ({name}) : {e}")
    return fiche


async def _read_uploads(files: List[UploadFile]):
    """Vérifie et lit les fichiers envoyés : (pièces jointes, fiches nom + taille)."""
    if len(files) > MAX_FILES:
        raise HTTPException(status_code=400, detail=f"Maximum {MAX_FILES} fichiers par envoi.")
    total = 0
    for upload in files:
        name = os.path.basename(upload.filename or "fichier")
        if os.path.splitext(name)[1].lower() not in ALLOWED_EXTENSIONS:
            raise HTTPException(status_code=400, detail=f"Le type de fichier « {name} » n'est pas accepté.")
        total += file_size(upload.file)
    if total > MAX_TOTAL_SIZE:
        raise HTTPException(
            status_code=413,
            detail=f"Vos fichiers dépassent {MAX_TOTAL_MB} Mo au total. Retirez-en quelques-uns : vous pourrez nous les envoyer par courriel.",
        )
    attachments, fichiers = [], []
    for upload in files:
        name = os.path.basename(upload.filename or "fichier")
        content = await upload.read()
        attachments.append((name, content))
        fichiers.append(await _fiche_fichier(name, content))
    return attachments, fichiers


@router.get("/devis/suivi/{devis_id}")
async def get_suivi(devis_id: str, t: str = "", etape: str = "questionnaire"):
    """Page du lien personnel : prénom du client et réponses déjà données (public, avec jeton)"""
    if etape not in SUIVI_ETAPES:
        raise HTTPException(status_code=404, detail="Étape inconnue.")
    devis = await _devis_for_client(devis_id, t)
    return {
        "prenom": devis.get("prenom", ""),
        "projectType": devis.get("project_type", ""),
        "forfait": devis.get("forfait"),
        # Type de projet (calculateur, sinon formulaire) : questions propres au projet dans le questionnaire
        "typeProjet": (devis.get("calculateur") or {}).get("type") or devis.get("project_type", ""),
        "reponses": devis.get(SUIVI_ETAPES[etape][0], []),
        # Ce que le client nous a déjà donné dans sa demande : affiché en haut, pour ne rien lui redemander
        "recap": _recap_demande(devis),
    }


def _recap_demande(devis: dict, exclure: list = None) -> list:
    calc = devis.get("calculateur") or {}
    lignes = []
    type_projet = calc.get("type") or devis.get("project_type")
    if type_projet:
        lignes.append(["Type de projet", str(type_projet)])
    if (calc.get("largeur") and calc.get("profondeur")) or calc.get("surface"):
        from routes.robots import etages_lisible
        etages = etages_lisible(calc.get("etages")) if calc.get("etages") else ""
        if calc.get("sous_sol"):
            etages = (etages + ", avec sous-sol") if etages else "avec sous-sol"
        if calc.get("largeur") and calc.get("profondeur"):
            dims = f"{calc['largeur']:g} × {calc['profondeur']:g} pi" if isinstance(calc["largeur"], (int, float)) and isinstance(calc["profondeur"], (int, float)) else f"{calc['largeur']} × {calc['profondeur']} pi"
            lignes.append(["Dimensions", " · ".join(x for x in [dims, etages] if x)])
        else:
            # Le client a écrit sa superficie totale au lieu de largeur × profondeur
            lignes.append(["Superficie", " · ".join(x for x in [f"{float(calc['surface']):,.0f} pi²".replace(",", " "), etages] if x)])
    noms = [str(n).split(" (")[0] for n in devis.get("plans_noms") or [] if n]
    forfaits = [re.sub(r"^forfait\s*:\s*", "", n, flags=re.I) for n in noms if n.lower().startswith("forfait")]
    if forfaits:
        lignes.append(["Forfait", ", ".join(forfaits)])
    a_la_carte = [n for n in noms if not n.lower().startswith("forfait") and n not in (exclure or [])]
    if a_la_carte:
        lignes.append(["Plans à la carte (en plus)" if forfaits else "Plans à la carte", ", ".join(a_la_carte)])
    if devis.get("notes"):
        lignes.append(["Votre description", str(devis["notes"])])
    return lignes


@router.post("/devis/suivi/{devis_id}", response_model=SuccessResponse)
async def submit_suivi(
    devis_id: str,
    background_tasks: BackgroundTasks,
    t: str = Form(...),
    etape: str = Form("questionnaire"),
    data: str = Form("[]"),
    files: List[UploadFile] = File(default=[]),
):
    """Réponses du client par son lien personnel : ajoutées à sa demande (public, avec jeton)"""
    if etape not in SUIVI_ETAPES:
        raise HTTPException(status_code=404, detail="Étape inconnue.")
    devis = await _devis_for_client(devis_id, t)
    try:
        reponses = clean_questionnaire(json.loads(data))
    except (ValueError, AttributeError, TypeError):
        raise HTTPException(status_code=422, detail="Réponses invalides.")
    attachments, fichiers = await _read_uploads(files)
    if not reponses and not fichiers:
        raise HTTPException(status_code=400, detail="Répondez à au moins une question ou joignez un fichier.")

    field, titre = SUIVI_ETAPES[etape]
    update = {"updated_at": datetime.utcnow(), f"{field}_recu_le": datetime.utcnow()}
    if reponses:
        update[field] = reponses
    await get_database().devis.update_one(
        {"_id": devis["_id"]},
        {"$set": update, "$push": {"fichiers": {"$each": fichiers}}},
    )
    devis.update(update)
    background_tasks.add_task(email_service.send_suivi_notification, devis, titre, reponses, fichiers, attachments)
    note = questionnaire_text(reponses)
    if fichiers:
        note += ("\n\n" if note else "") + "Fichiers reçus par courriel :\n" + "\n".join(f"- {f['filename']}" for f in fichiers)
    background_tasks.add_task(zoho_note, devis, f"Réponse du client : {titre}", note)
    logger.info(f"✅ {titre} reçu pour le devis {devis_id} ({len(reponses)} réponse(s), {len(fichiers)} fichier(s))")
    return SuccessResponse(success=True, message="Merci ! Vos réponses ont bien été ajoutées à votre dossier.")


@router.get("/site-textes")
async def textes_du_site():
    """Textes du site public (bandes dorées, phrases de la page devis, offre, parrainage), modifiables dans l'admin.
    Places de l'offre : le nombre choisi, moins les contrats signés pendant l'offre."""
    textes = email_texts.site_texts()
    try:
        debut = datetime.fromisoformat(textes["site_offre_debut"].strip())
        fin = datetime.fromisoformat(textes["site_offre_fin"].strip()) + timedelta(days=1)
        places = int(textes["site_offre_places"].strip() or 0)
        signes = await get_database().devis.count_documents({"contrat_signe.date": {"$gte": debut, "$lt": fin}})
        textes["offre_places_restantes"] = max(places - signes, 0)
    except (ValueError, KeyError):
        textes["offre_places_restantes"] = None
    return {"success": True, "data": textes}


@router.post("/admin/devis/{devis_id}/avis-photo")
async def envoyer_avis_photo(devis_id: str, data: dict, current_user: dict = Depends(require_admin)):
    """Avis de visite photo (facultatif) : seulement si le client a coché la case photo au contrat."""
    db = get_database()
    if not ObjectId.is_valid(devis_id):
        raise HTTPException(status_code=400, detail="Identifiant invalide")
    devis = await db.devis.find_one({"_id": ObjectId(devis_id)})
    if not devis:
        raise HTTPException(status_code=404, detail="Demande introuvable")
    if not (devis.get("contrat_signe") or {}).get("photos"):
        raise HTTPException(status_code=400, detail="Ce client n'a pas coché la case photo dans son contrat.")
    date = " ".join(str((data or {}).get("date") or "").split())[:60]
    if not date:
        raise HTTPException(status_code=400, detail="Écrivez la date de la visite.")
    valeurs = {"prenom": devis.get("prenom", ""), "date": date}
    objet = email_texts.fill(email_texts.get("modele_avis_photo_objet"), **valeurs)
    texte = email_texts.fill(email_texts.get("modele_avis_photo"), **valeurs)
    envoye = await run_in_threadpool(email_service.send_manual_email, devis, objet, texte, [], "noemie")
    if not envoye:
        raise HTTPException(status_code=500, detail="Le courriel n'a pas pu partir. Réessayez dans un moment.")
    maintenant = datetime.utcnow()
    await db.devis.update_one({"_id": devis["_id"]}, {"$push": {
        "visites_photo": {"date": date, "avis_envoye_le": maintenant, "par": current_user.get("name", "")},
        "historique": {"date": maintenant, "type": "courriel", "par": current_user.get("name", ""),
                       "objet": objet, "texte": envoye}}})
    return {"success": True, "message": f"Avis de visite photo envoyé pour le {date}."}


@router.get("/admin/email-texts")
async def get_email_texts(current_user: dict = Depends(require_admin)):
    """Textes des courriels automatiques (page « Courriels » de l'admin)"""
    return {"success": True, "data": email_texts.all_texts()}


@router.put("/admin/email-texts")
async def update_email_texts(values: dict, current_user: dict = Depends(require_admin)):
    """Enregistre les textes des courriels ; un texte vide revient au texte par défaut"""
    data = await email_texts.save(values)
    logger.info(f"✅ Textes des courriels modifiés par {current_user['name']}")
    return {"success": True, "data": data}


@router.get("/admin/devis", response_model=ListResponse)
async def get_all_devis(
    status: str = None,
    status_filter: str = None,
    limit: int = 50,
    skip: int = 0,
    per_page: int = None,
    current_user: dict = Depends(require_equipe)
):
    """Obtenir tous les devis (admin seulement)"""
    try:
        db = get_database()
        
        # Support both 'status' and 'status_filter' params
        effective_status = status or status_filter
        
        # Use per_page if provided, otherwise use limit
        effective_limit = per_page if per_page is not None else limit
        
        # Construire le filtre
        filter_query = {}
        if effective_status:
            filter_query["status"] = effective_status
        
        # Récupérer les devis avec pagination
        cursor = db.devis.find(filter_query).sort("created_at", -1).skip(skip).limit(effective_limit)
        devis_list = await cursor.to_list(length=effective_limit)
        
        # Compter le total
        total = await db.devis.count_documents(filter_query)
        
        # Formater les résultats
        formatted_devis = []
        for devis in devis_list:
            formatted_devis.append({
                "id": str(devis["_id"]),
                "prenom": devis.get("prenom", ""),
                "nom": devis.get("nom", ""),
                "email": devis["email"],
                "telephone": devis.get("telephone", ""),
                "projectType": devis.get("project_type", ""),
                "plansChoisis": devis.get("plans_noms") or devis.get("plans_choisis", []),
                "contactPreference": devis.get("contact_preference", ""),
                "representationType": devis.get("representation_type", ""),
                "adresseProjet": devis.get("adresse_projet", ""),
                "styles": devis.get("styles", []),
                "calculateur": devis.get("calculateur"),
                "source": devis.get("source", "formulaire"),
                "notes": devis.get("notes", ""),
                "questionnaire": devis.get("questionnaire", []),
                "verification": devis.get("verification", []),
                "forfait": devis.get("forfait"),
                "verificationEnvoyeeLe": devis["verification_envoyee_le"].isoformat() if devis.get("verification_envoyee_le") else None,
                "fichiers": devis.get("fichiers", []),
                "status": devis["status"],
                "assignedTo": devis.get("assigned_to"),
                "assignedDesigner": devis.get("assigned_to"),
                "priority": devis.get("priority", "normal"),
                "estimatedBudget": devis.get("estimated_budget"),
                "plansContrat": devis.get("plans_contrat"),
                "contratSigne": ({"nom": devis["contrat_signe"].get("nom"), "date": devis["contrat_signe"]["date"].isoformat()
                                  if hasattr(devis["contrat_signe"].get("date"), "isoformat") else devis["contrat_signe"].get("date"),
                                  "commentaire": devis["contrat_signe"].get("commentaire", ""),
                                  "photos": bool(devis["contrat_signe"].get("photos")),
                                  "prenomVille": bool(devis["contrat_signe"].get("prenom_ville"))} if devis.get("contrat_signe") else None),
                "visitesPhoto": [v.get("date") for v in devis.get("visites_photo") or []],
                "reponseNon": ({"date": devis["soumission_refusee"]["date"].isoformat() if hasattr(devis["soumission_refusee"].get("date"), "isoformat") else None,
                                "suite": devis["soumission_refusee"].get("suite"), "commentaire": devis["soumission_refusee"].get("commentaire", "")}
                               if devis.get("soumission_refusee") else None),
                "factures": [{"quoi": q, "numero": devis[c]["numero"],
                              "date": devis[c]["date"].isoformat() if hasattr(devis[c].get("date"), "isoformat") else devis[c].get("date")}
                             for q, c in (("Dépôt", "facture_depot"), ("Solde", "facture_solde")) if (devis.get(c) or {}).get("numero")],
                "paiements": [{"quoi": q, "montant": (devis.get(c) or {}).get("montant"), "mode": (devis.get(c) or {}).get("mode")}
                              for q, c in (("Dépôt", "depot_recu"), ("Solde", "solde_paye")) if devis.get(c)],
                "notesCrm": [{"date": n["date"].isoformat() if hasattr(n.get("date"), "isoformat") else n.get("date"), "par": n.get("par", ""), "texte": n.get("texte", "")} for n in devis.get("notes_crm") or []],
                "adminNotes": devis.get("admin_notes", ""),
                "paiement": statuts.paiement(devis),
                "issue": devis.get("issue"),
                "delaiDessin": devis.get("delai_dessin", ""),
                "historique": [
                    {**h, "date": h["date"].isoformat() if isinstance(h.get("date"), datetime) else h.get("date")}
                    for h in devis.get("historique", [])
                ],
                "createdAt": devis["created_at"].isoformat(),
                "updatedAt": devis["updated_at"].isoformat()
            })
        
        # L'équipe ne voit pas les montants (budget, estimation du calculateur)
        if current_user.get("role") != "admin":
            for item in formatted_devis:
                item["estimatedBudget"] = None
                item["calculateur"] = None

        return ListResponse(
            success=True,
            data=formatted_devis,
            total=total
        )
        
    except Exception as e:
        logger.error(f"❌ Erreur récupération devis: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Erreur lors de la récupération des devis"
        )

@router.put("/admin/devis/{devis_id}", response_model=SuccessResponse)
@router.put("/admin/devis/{devis_id}/status", response_model=SuccessResponse)
async def update_devis_status(
    devis_id: str,
    update_data: DevisUpdate,
    current_user: dict = Depends(require_equipe)
):
    """Mettre à jour le statut d'un devis"""
    try:
        db = get_database()
        
        if not ObjectId.is_valid(devis_id):
            raise HTTPException(status_code=400, detail="ID de devis invalide")
        
        # Préparer les données de mise à jour
        update_fields = {"updated_at": datetime.utcnow()}

        # L'équipe (rôle « editor ») ne touche pas aux prix ni au forfait : c'est la propriétaire qui les fixe
        if current_user.get("role") != "admin":
            update_data.estimated_budget = None
            update_data.forfait = None

        if update_data.status:
            update_fields["status"] = update_data.status
        
        if update_data.assigned_designer is not None:
            # « non-assigne » = choix « Non assigné » dans l'admin
            update_fields["assigned_to"] = None if update_data.assigned_designer in ("", "non-assigne") else update_data.assigned_designer

        if update_data.forfait is not None:
            if update_data.forfait not in FORFAITS:
                raise HTTPException(status_code=400, detail="Forfait inconnu.")
            update_fields["forfait"] = update_data.forfait

        if update_data.plans_contrat is not None and current_user.get("role") == "admin":
            update_fields["plans_contrat"] = [str(n).strip()[:120] for n in update_data.plans_contrat if str(n).strip()][:30]

        # Fin d'un dossier fermé (gagné ou perdu) et délai du dessin : des cases à part, pas des statuts
        if update_data.issue is not None:
            update_fields["issue"] = update_data.issue if update_data.issue in statuts.ISSUES else None
        if update_data.delai_dessin is not None:
            update_fields["delai_dessin"] = str(update_data.delai_dessin).strip()[:120]
        if update_data.status and update_data.status not in statuts.TOUS:
            raise HTTPException(status_code=400, detail="Statut inconnu.")

        for field in ("priority", "estimated_budget", "admin_notes"):
            value = getattr(update_data, field)
            if value is not None:
                update_fields[field] = value
            
        # Mettre à jour en base
        result = await db.devis.update_one(
            {"_id": ObjectId(devis_id)},
            {"$set": update_fields}
        )
        
        if result.matched_count == 0:
            raise HTTPException(status_code=404, detail="Devis non trouvé")

        # Le courriel de dépôt part quand Noémie coche le paiement (case Paiement), plus avec le statut

        # Mettre à jour le compteur de projets actifs du dessinateur
        if update_data.assigned_designer:
            await update_designer_active_projects()
            if update_data.assigned_designer not in ("", "non-assigne"):
                # La dessinatrice voit le projet dans l'agenda, et la note reste au dossier
                try:
                    from routes.agenda import ajouter_rappel
                    from routes.robots import ajouter_note
                    d = await db.devis.find_one({"_id": ObjectId(devis_id)}) or {}
                    client = f"{d.get('prenom', '')} {d.get('nom', '')}".strip()
                    await ajouter_rappel(db, f"{update_data.assigned_designer} : commencer le projet de {client}",
                                         datetime.utcnow().date().isoformat(), current_user.get("name", ""), d.get("_id"), pour=update_data.assigned_designer)
                    await ajouter_note(db, devis_id, f"Projet assigné à {update_data.assigned_designer}.", current_user.get("name", ""))
                except Exception as e:
                    logger.warning(f"Assignation : rappel non ajouté : {e}")
        
        logger.info(f"✅ Devis {devis_id} mis à jour par {current_user['name']}")
        
        return SuccessResponse(
            success=True,
            message="Statut du devis mis à jour avec succès"
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"❌ Erreur mise à jour devis: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Erreur lors de la mise à jour du devis"
        )

# ========== COURRIELS ENVOYÉS À LA MAIN DEPUIS LA FICHE DU CLIENT ==========

STATUT_CONTACTE = statuts.NOUVELLE
STATUT_SOUMISSION = statuts.ENVOYE


def _resume_besoins(devis: dict) -> str:
    """Résumé des besoins du client (sa demande + ses réponses), pour les courriels de la dessinatrice"""
    lignes = [f"• {label} : {valeur}" for label, valeur in _recap_demande(devis) if label != "Votre description"]
    for q in devis.get("questionnaire") or []:
        rep = str(q.get("reponse") or "").strip()
        if not rep or rep.lower() in ("non", "aucun", "à discuter"):
            continue
        lignes.append(f"• {q.get('question')} : {rep}")
    return "\n".join(lignes[:25]) or "• (à compléter ensemble)"


def _valeurs_client(devis: dict) -> dict:
    return {"prenom": devis.get("prenom") or "", "nom": devis.get("nom") or "", "projet": (devis.get("project_type") or "votre projet").lower(),
            "resume": _resume_besoins(devis)}


@router.get("/admin/devis/{devis_id}/courriel/modeles")
async def get_modeles_courriel(devis_id: str, current_user: dict = Depends(require_equipe)):
    """Modèles pré-rédigés, déjà remplis avec le prénom et le projet du client, et la liste des guides"""
    if not ObjectId.is_valid(devis_id):
        raise HTTPException(status_code=400, detail="ID de devis invalide")
    devis = await get_database().devis.find_one({"_id": ObjectId(devis_id)})
    if not devis:
        raise HTTPException(status_code=404, detail="Devis non trouvé")
    values = _valeurs_client(devis)
    modeles = [
        {"key": key, "label": label,
         "objet": email_texts.fill(email_texts.get(objet_key), **values),
         "texte": email_texts.fill(email_texts.get(texte_key), **values)}
        for key, (label, objet_key, texte_key) in email_texts.MODELES.items()
    ]
    guides = [{"key": key, "nom": nom} for key, (nom, _) in email_service_module.GUIDES_MANUELS.items()]
    # Adresses « De : » au choix ; chacune a sa signature (contact@ = la compagnie, noemie@ = Noémie)
    expediteurs = [{"key": k, "nom": nom, "adresse": adresse, "signature": signature}
                   for k, (nom, adresse, signature) in email_service_module.EXPEDITEURS.items()]
    return {"success": True, "data": {"modeles": modeles, "guides": guides, "expediteurs": expediteurs}}


@router.post("/admin/devis/{devis_id}/courriel", response_model=SuccessResponse)
async def envoyer_courriel(devis_id: str, data: dict, current_user: dict = Depends(require_equipe)):
    """Envoie au client un courriel écrit ou choisi parmi les modèles, et le garde dans son historique"""
    return await _envoyer_courriel(devis_id, data, current_user)


# Pièces jointes d'un courriel au client (plans, dessins) : elles partent avec le courriel et
# ne sont PAS gardées dans la base de données (seul leur nom va dans l'historique).
JOINTS_EXTENSIONS = {"pdf", "dwg", "dxf", "jpg", "jpeg", "png", "webp", "zip"}
JOINTS_MAX_FICHIERS = 10
JOINTS_MAX_MB = 35  # limite d'un courriel chez Resend : 40 Mo, encodage compris


@router.post("/admin/devis/{devis_id}/courriel-fichiers", response_model=SuccessResponse)
async def envoyer_courriel_avec_fichiers(
    devis_id: str,
    objet: str = Form(""),
    texte: str = Form(""),
    guides: str = Form("[]"),
    modele: str = Form(""),
    de: str = Form("contact"),
    envoi: str = Form(""),
    fichiers: List[UploadFile] = File(default=[]),
    current_user: dict = Depends(require_equipe),
):
    """Même envoi que /courriel, avec des plans en pièces jointes (PDF, DWG…)"""
    if len(fichiers) > JOINTS_MAX_FICHIERS:
        raise HTTPException(status_code=400, detail=f"{JOINTS_MAX_FICHIERS} fichiers au maximum par courriel.")
    attachments, total = [], 0
    for f in fichiers:
        nom = os.path.basename(f.filename or "fichier")[:120]
        ext = nom.rsplit(".", 1)[-1].lower() if "." in nom else ""
        if ext not in JOINTS_EXTENSIONS:
            raise HTTPException(status_code=400, detail=f"Type de fichier non accepté : {nom}. Acceptés : {', '.join(sorted(JOINTS_EXTENSIONS))}.")
        contenu = await f.read()
        total += len(contenu)
        if total > JOINTS_MAX_MB * 1024 * 1024:
            raise HTTPException(status_code=400, detail=f"Les fichiers dépassent {JOINTS_MAX_MB} Mo au total. Envoyez-les en deux courriels.")
        attachments.append((nom, contenu))
    try:
        guides_liste = json.loads(guides or "[]")
    except ValueError:
        guides_liste = []
    data = {"objet": objet, "texte": texte, "guides": guides_liste, "modele": modele or None, "de": de, "envoi": envoi}
    return await _envoyer_courriel(devis_id, data, current_user, attachments)


async def _envoyer_courriel(devis_id: str, data: dict, current_user: dict, attachments=None):
    if not ObjectId.is_valid(devis_id):
        raise HTTPException(status_code=400, detail="ID de devis invalide")
    objet = (data.get("objet") or "").strip()[:200]
    texte = (data.get("texte") or "").strip()[:email_texts.MAX_LENGTH]
    guides = [g for g in (data.get("guides") or []) if isinstance(g, str)]
    modele = data.get("modele") if data.get("modele") in email_texts.MODELES or data.get("modele") == "message" else None
    if not objet or not texte:
        raise HTTPException(status_code=400, detail="L'objet et le texte du courriel sont requis.")
    db = get_database()
    devis = await db.devis.find_one({"_id": ObjectId(devis_id)})
    if not devis:
        raise HTTPException(status_code=404, detail="Devis non trouvé")

    de = data.get("de") if data.get("de") in email_service_module.EXPEDITEURS else "contact"
    # La nuit (20 h à 8 h, heure du Québec), le courriel au client attend 8 h, sauf « Envoyer maintenant »
    from routes.robots import heure_correcte, prochain_envoi, _quand_lisible, ecrire_journal as journal_robot, ROBOT_DEVIS as ROBOT
    if data.get("envoi") != "maintenant" and not heure_correcte():
        if attachments:
            raise HTTPException(status_code=400, detail="La nuit, un courriel avec des fichiers joints ne peut pas attendre 8 h : "
                                                        "choisissez « Envoyer maintenant », ou revenez après 8 h.")
        quand = prochain_envoi()
        client = f"{devis.get('prenom', '')} {devis.get('nom', '')}".strip() or devis.get("email", "")
        await db.robot_actions.insert_one({
            "robot": ROBOT, "type": "manuel", "devis_id": str(devis["_id"]), "modele": modele, "de": de,
            "client": client, "email": devis.get("email", ""), "objet": objet, "texte": texte, "guides": guides,
            "note": "Écrit dans la fiche du client, la nuit.", "statut": "programme", "envoyer_a": quand,
            "created_at": datetime.utcnow(), "decided_at": datetime.utcnow(), "decided_by": current_user.get("name", "")})
        await journal_robot(db, ROBOT, f"{client} : {objet} — écrit par {current_user.get('name', '')}, partira {_quand_lisible(quand)}.", devis["_id"])
        return SuccessResponse(success=True, message=f"Programmé : il partira {_quand_lisible(quand)} (pas de courriel la nuit).")
    # Soumission et remerciement : le client répond en un clic avec son lien personnel
    if modele in email_service_module.EmailService.BOUTONS_REPONSE and not devis.get("client_token"):
        devis["client_token"] = secrets.token_urlsafe(24)
        await db.devis.update_one({"_id": devis["_id"]}, {"$set": {"client_token": devis["client_token"]}})
    if modele == "refus_devis":
        # Même courriel que celui qui part tout seul au refus : numéro du devis et les deux boutons
        if not devis.get("client_token"):
            devis["client_token"] = secrets.token_urlsafe(24)
            await db.devis.update_one({"_id": devis["_id"]}, {"$set": {"client_token": devis["client_token"]}})
        sent = await run_in_threadpool(email_service.send_refus_devis, devis, objet, texte, await _numero_devis(db, devis))
    else:
        sent = await run_in_threadpool(email_service.send_manual_email, devis, objet, texte, guides, de, attachments, modele)
    if not sent:
        raise HTTPException(status_code=502, detail="Le courriel n'a pas pu partir. Réessayez dans un instant.")

    update = {"$push": {"historique": {"date": datetime.utcnow(), "type": "courriel", "par": current_user.get("name", ""),
                                       "objet": objet, "texte": sent}},
              "$set": {"updated_at": datetime.utcnow()}}
    # Le statut avance tout seul : premier courriel -> Contacté ; soumission -> Soumission envoyée
    if modele == "soumission" and not devis.get("soumission_envoyee_le"):
        update["$set"]["soumission_envoyee_le"] = datetime.utcnow()  # pour savoir si les prix fonctionnent
    if modele == "soumission" and devis.get("status") in (statuts.NOUVELLE, statuts.A_REVISER):
        update["$set"]["status"] = STATUT_SOUMISSION
    await db.devis.update_one({"_id": devis["_id"]}, update)
    await zoho_note(devis, f"Courriel envoyé : {objet}", sent)
    logger.info(f"✅ Courriel « {objet} » envoyé au client du devis {devis_id} par {current_user.get('name')}")
    return SuccessResponse(success=True, message="Courriel envoyé au client")


@router.delete("/admin/devis/{devis_id}", response_model=SuccessResponse)
async def delete_devis(
    devis_id: str,
    current_user: dict = Depends(require_admin)
):
    """Supprimer un devis"""
    try:
        db = get_database()
        
        if not ObjectId.is_valid(devis_id):
            raise HTTPException(status_code=400, detail="ID de devis invalide")
        
        result = await db.devis.delete_one({"_id": ObjectId(devis_id)})
        # Les courriels que les robots avaient préparés pour ce dossier ne partiront jamais
        await db.robot_actions.delete_many({"devis_id": devis_id, "statut": {"$in": ["a_approuver", "programme"]}})
        
        if result.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Devis non trouvé")
        
        logger.info(f"✅ Devis {devis_id} supprimé par {current_user['name']}")
        
        return SuccessResponse(
            success=True,
            message="Devis supprimé avec succès"
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"❌ Erreur suppression devis: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Erreur lors de la suppression du devis"
        )

@router.get("/admin/stats", response_model=SimpleStats)
async def get_dashboard_stats(current_user: dict = Depends(require_admin)):
    """Obtenir les statistiques pour le dashboard"""
    try:
        db = get_database()
        
        # Compter les devis par statut
        total_devis = await db.devis.count_documents({})
        pending_devis = await db.devis.count_documents({"status": statuts.NOUVELLE})
        active_devis = await db.devis.count_documents({"status": statuts.EN_COURS})
        completed_devis = await db.devis.count_documents({"status": statuts.FERME, "issue": "gagne"})
        
        # Compter les autres entités
        total_designers = await db.designers.count_documents({})
        total_projects = await db.projects.count_documents({"is_visible": True})
        
        return SimpleStats(
            total_devis=total_devis,
            pending_devis=pending_devis,
            active_devis=active_devis,
            completed_devis=completed_devis,
            total_designers=total_designers,
            total_projects=total_projects
        )
        
    except Exception as e:
        logger.error(f"❌ Erreur récupération statistiques: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Erreur lors de la récupération des statistiques"
        )

async def update_designer_active_projects():
    """Mettre à jour le compteur de projets actifs des dessinateurs"""
    try:
        db = get_database()
        
        # Récupérer tous les dessinateurs
        designers = await db.designers.find({}).to_list(length=None)
        
        for designer in designers:
            # Compter les devis actifs assignés à ce dessinateur
            active_count = await db.devis.count_documents({
                "assigned_to": designer["name"],
                "status": statuts.EN_COURS
            })
            
            # Mettre à jour le compteur
            await db.designers.update_one(
                {"_id": designer["_id"]},
                {"$set": {"active_projects": active_count}}
            )
            
    except Exception as e:
        logger.error(f"❌ Erreur mise à jour compteurs: {e}")

# ---------- Calculs de matériaux gardés dans le dossier d'un client (admin) ----------

def _calcul_public(c: dict) -> dict:
    return {
        "id": str(c["_id"]), "devisId": c.get("devis_id"), "client": c.get("client", ""),
        "titre": c.get("titre", ""), "vals": c.get("vals", {}), "prix": c.get("prix", {}),
        "total": c.get("total", 0), "par": c.get("par", ""),
        "date": c["created_at"].isoformat() if hasattr(c.get("created_at"), "isoformat") else None,
    }


@router.get("/admin/calculs-materiaux")
async def lister_calculs(devis_id: str, current_user: dict = Depends(require_equipe)):
    """Calculs de matériaux enregistrés pour un client"""
    db = get_database()
    docs = await db.calculs_materiaux.find({"devis_id": devis_id}).sort("created_at", -1).to_list(length=100)
    return {"success": True, "data": [_calcul_public(c) for c in docs]}


@router.post("/admin/calculs-materiaux")
async def enregistrer_calcul(data: dict, current_user: dict = Depends(require_equipe)):
    """Garde un calcul (cotes, prix utilisés et total) dans le dossier du client"""
    devis_id = str(data.get("devisId") or "")
    if not ObjectId.is_valid(devis_id):
        raise HTTPException(status_code=400, detail="Choisissez un client.")
    db = get_database()
    devis = await db.devis.find_one({"_id": ObjectId(devis_id)}, {"prenom": 1, "nom": 1})
    if not devis:
        raise HTTPException(status_code=404, detail="Client introuvable")

    def _petit_dict(d, maxi):
        if not isinstance(d, dict) or len(d) > maxi:
            raise HTTPException(status_code=400, detail="Calcul invalide.")
        return {str(k)[:40]: str(v)[:20] for k, v in d.items()}

    try:
        total = round(float(data.get("total") or 0), 2)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Total invalide.")
    doc = {
        "devis_id": devis_id,
        "client": f"{devis.get('prenom', '')} {devis.get('nom', '')}".strip(),
        "titre": str(data.get("titre") or "Calcul de matériaux").strip()[:120],
        "vals": _petit_dict(data.get("vals") or {}, 100),
        "prix": _petit_dict(data.get("prix") or {}, 60),
        "total": total,
        "par": current_user.get("name", ""),
        "created_at": datetime.utcnow(),
    }
    res = await db.calculs_materiaux.insert_one(doc)
    doc["_id"] = res.inserted_id
    return {"success": True, "message": "Calcul enregistré dans le dossier", "data": _calcul_public(doc)}


@router.delete("/admin/calculs-materiaux/{calcul_id}")
async def supprimer_calcul(calcul_id: str, current_user: dict = Depends(require_admin)):
    if not ObjectId.is_valid(calcul_id):
        raise HTTPException(status_code=400, detail="ID invalide")
    res = await get_database().calculs_materiaux.delete_one({"_id": ObjectId(calcul_id)})
    if not res.deleted_count:
        raise HTTPException(status_code=404, detail="Calcul introuvable")
    return {"success": True, "message": "Calcul supprimé"}
