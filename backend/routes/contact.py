from fastapi import APIRouter, HTTPException, Depends, BackgroundTasks
from pydantic import BaseModel, EmailStr
from typing import Optional
from datetime import datetime
from bson import ObjectId
from database import get_database
import statuts
from auth import require_admin, require_equipe
from email_service import email_service
from routes.zoho import save_lead, split_name
import logging

logger = logging.getLogger(__name__)
router = APIRouter(tags=["contact"])


class ContactRequest(BaseModel):
    nom: str
    email: EmailStr
    telephone: Optional[str] = ""
    sujet: Optional[str] = ""
    message: str


async def _contact_to_zoho(doc: dict):
    first_name, last_name = split_name(doc["nom"])
    await save_lead("chatbot" if doc.get("source") == "chatbot" else "contact", {
        "first_name": first_name, "last_name": last_name,
        "email": doc["email"], "phone": doc["telephone"], "message": doc["message"],
    }, {
        "First_Name": first_name,
        "Last_Name": last_name,
        "Email": doc["email"],
        "Phone": doc["telephone"],
        "Company": "Visiteur site web",
        "Lead_Source": doc.get("sujet") if doc.get("source") == "chatbot" else "Formulaire de contact",
        "Description": f"Sujet: {doc['sujet'] or 'Aucun'}\n{doc['message']}",
    })


async def creer_prospect(db, doc: dict) -> str:
    """Un message du formulaire de contact devient un prospect dans « Demandes de devis » : le Robot Vendeur
    s'en occupe comme d'une demande. Si la personne a déjà un dossier (même courriel), le message y est ajouté en note."""
    import re, secrets
    email = str(doc.get("email") or "").strip()
    if not email:
        return ""
    existant = await db.devis.find_one({"email": {"$regex": f"^{re.escape(email)}$", "$options": "i"}}, sort=[("created_at", -1)])
    maintenant = datetime.utcnow()
    if existant:
        await db.devis.update_one({"_id": existant["_id"]}, {"$push": {"notes_crm": {
            "date": maintenant, "par": doc.get("nom") or email,
            "texte": f"Message reçu par le formulaire de contact : {doc.get('message', '')}"}}})
        return str(existant["_id"])
    morceaux = str(doc.get("nom") or "").strip().split(" ", 1)
    prenom, nom = morceaux[0], (morceaux[1].strip() if len(morceaux) > 1 else "")
    res = await db.devis.insert_one({
        "prenom": prenom, "nom": nom, "email": email, "telephone": doc.get("telephone") or "",
        "project_type": (doc.get("sujet") or "")[:80], "plans_choisis": [], "plans_noms": [],
        "notes": doc.get("message") or "", "questionnaire": [], "fichiers": [],
        "client_token": secrets.token_urlsafe(24), "source": "contact", "status": statuts.NOUVELLE,
        "assigned_to": None, "created_at": doc.get("created_at") or maintenant, "updated_at": maintenant,
    })
    return str(res.inserted_id)


@router.post("/admin/contacts/{contact_id}/prospect")
async def contact_en_prospect(contact_id: str, current_user: dict = Depends(require_equipe)):
    """Bouton « Créer le prospect » pour un message déjà reçu."""
    if not ObjectId.is_valid(contact_id):
        raise HTTPException(status_code=400, detail="ID invalide")
    db = get_database()
    doc = await db.contacts.find_one({"_id": ObjectId(contact_id)})
    if not doc:
        raise HTTPException(status_code=404, detail="Message introuvable")
    devis_id = await creer_prospect(db, doc)
    await db.contacts.update_one({"_id": doc["_id"]}, {"$set": {"prospect_id": devis_id}})
    return {"success": True, "message": "Prospect créé dans « Demandes de devis ». Le Robot Vendeur s'en occupe.", "devisId": devis_id}


@router.post("/contact")
async def submit_contact(data: ContactRequest, background_tasks: BackgroundTasks):
    """Formulaire de contact public : enregistré en base, courriel et Zoho"""
    doc = {
        "nom": data.nom,
        "email": data.email,
        "telephone": data.telephone or "",
        "sujet": data.sujet or "",
        "message": data.message,
        "status": "Nouveau",
        "created_at": datetime.utcnow(),
    }
    try:
        await get_database().contacts.insert_one(doc)
    except Exception as e:
        logger.error(f"❌ Erreur enregistrement contact: {e}")
        raise HTTPException(status_code=500, detail="Erreur lors de l'envoi du message")
    try:
        # Chaque message devient un prospect (ou s'ajoute au dossier existant)
        devis_id = await creer_prospect(get_database(), doc)
        if devis_id:
            await get_database().contacts.update_one({"_id": doc["_id"]}, {"$set": {"prospect_id": devis_id}})
    except Exception as e:
        logger.error(f"Prospect non créé : {e}")
    background_tasks.add_task(email_service.send_contact_notification, doc)
    # Remerciement à la personne (pas la confirmation de devis)
    if doc.get("source") != "chatbot":
        background_tasks.add_task(email_service.send_contact_confirmation_to_client, doc)
    background_tasks.add_task(_contact_to_zoho, doc)
    return {"success": True, "message": "Message envoyé. Nous vous répondons dans les 24 heures ouvrables."}


@router.get("/admin/contacts")
async def list_contacts(current_user: dict = Depends(require_equipe)):
    contacts = await get_database().contacts.find().sort("created_at", -1).to_list(length=500)
    return {"success": True, "data": [
        {
            "id": str(c["_id"]), "nom": c.get("nom", ""), "email": c.get("email", ""),
            "telephone": c.get("telephone", ""), "sujet": c.get("sujet", ""),
            "message": c.get("message", ""), "status": c.get("status", "Nouveau"),
            "created_at": c["created_at"].isoformat() if c.get("created_at") else "",
            "prospect": bool(c.get("prospect_id")),
        } for c in contacts
    ]}


@router.delete("/admin/contacts/{contact_id}")
async def delete_contact(contact_id: str, current_user: dict = Depends(require_admin)):
    if not ObjectId.is_valid(contact_id):
        raise HTTPException(status_code=400, detail="ID invalide")
    await get_database().contacts.delete_one({"_id": ObjectId(contact_id)})
    return {"success": True}
