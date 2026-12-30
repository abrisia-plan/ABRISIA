"""Abrisia Atelier (l'application de dessin de plans) dans l'admin.

Réservé à l'administratrice et à l'équipe ; chaque personne a ses propres plans.
- L'application : backend/atelier/*.bin, compressée et chiffrée parce que ce dépôt est public.
  La clé est dans la base (settings, « atelier_cle »). Mise à jour : backend/atelier/emballer.py.
- Les plans : collection `atelier_plans`. Les images de terrain et les plans officiels (PDF) : voir file_storage.
"""
import hashlib
import logging
import re
import time
import zlib
from pathlib import Path
from typing import Optional
from zoneinfo import ZoneInfo

from cryptography.fernet import Fernet, InvalidToken
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

import file_storage
from auth import MOT_DE_PASSE_DEPART, require_equipe
from database import get_database
from password_utils import verify_password

logger = logging.getLogger(__name__)

MAX_PLAN = 8 * 1024 * 1024
MAX_IMAGE = 8 * 1024 * 1024
PLACE_OFFICIELS = 150 * 1024 * 1024  # la base gratuite est petite : on garde de la place pour le reste du site
ID_PLAN = re.compile(r"^[A-Za-z0-9_-]{1,100}$")
DOSSIER = Path(__file__).resolve().parent.parent / "atelier"
FICHIERS = {"page": "text/html; charset=utf-8", "hors-ligne": "text/javascript; charset=utf-8"}

# Change à chaque mise à jour de l'application : une page déjà ouverte sait alors qu'elle est dépassée
VERSION = hashlib.sha256(b"".join((DOSSIER / f"{nom}.bin").read_bytes() for nom in FICHIERS)).hexdigest()[:12]

_verifies = set()  # mots de passe (hachés) déjà vérifiés comme changés
_fichiers = {}


async def acces(current_user: dict = Depends(require_equipe)):
    """L'atelier reste fermé tant que le compte admin garde le mot de passe de départ du site."""
    if current_user["role"] == "admin":
        user = await get_database().users.find_one({"email": current_user["email"]}, {"password": 1})
        if user["password"] not in _verifies:
            if await run_in_threadpool(verify_password, MOT_DE_PASSE_DEPART, user["password"]):
                raise HTTPException(status_code=428, detail="Change d'abord ton mot de passe.")
            _verifies.add(user["password"])
    return current_user


router = APIRouter(prefix="/admin/atelier", tags=["atelier"])


class Plan(BaseModel):
    name: str = Field("", max_length=300)
    updated: float
    json_: Optional[str] = Field(None, alias="json")
    deleted: bool = False


async def _corps(request: Request, maximum: int) -> bytes:
    """Lit le fichier envoyé, sans jamais garder plus que le maximum en mémoire"""
    data = bytearray()
    async for morceau in request.stream():
        data += morceau
        if len(data) > maximum:
            raise HTTPException(status_code=413, detail=f"Fichier trop gros (maximum {maximum // 1024 // 1024} Mo).")
    if not data:
        raise HTTPException(status_code=400, detail="Fichier vide.")
    return bytes(data)


# ---------- L'application ----------

@router.get("/application/{nom}")
async def lire_application(nom: str, current_user: dict = Depends(acces)):
    if nom not in FICHIERS:
        raise HTTPException(status_code=404, detail="Fichier introuvable.")
    if nom not in _fichiers:
        fiche = await get_database().settings.find_one({"_id": "atelier_cle"})
        try:
            _fichiers[nom] = Fernet(fiche["cle"]).decrypt((DOSSIER / f"{nom}.bin").read_bytes())
        except (TypeError, OSError, InvalidToken) as e:
            logger.error(f"Abrisia Atelier illisible ({nom}) : {type(e).__name__}")
            raise HTTPException(status_code=503, detail="L'application n'est pas encore installée.")
    return Response(content=_fichiers[nom], media_type=FICHIERS[nom],
                    headers={"Content-Encoding": "gzip", "Cache-Control": "no-store"})


# ---------- Les plans ----------

@router.get("/plans")
async def lire_plans(depuis: int = 0, current_user: dict = Depends(acces)):
    """Tous les plans de la personne, ou seulement ceux reçus depuis la dernière lecture"""
    maintenant = int(time.time() * 1000)
    filtre = {"user": current_user["id"]}
    if depuis:
        filtre["recu"] = {"$gte": depuis - 10000}
    return {"lu": maintenant, "version": VERSION, "plans": [
        {"id": p["plan"], "name": p["name"], "updated": p["updated"], "deleted": p["deleted"],
         "json": None if p["json"] is None else zlib.decompress(p["json"]).decode("utf-8")}
        async for p in get_database().atelier_plans.find(filtre)]}


@router.put("/plans/{plan_id}")
async def garder_plan(plan_id: str, plan: Plan, current_user: dict = Depends(acces)):
    if not ID_PLAN.match(plan_id):
        raise HTTPException(status_code=400, detail="Plan invalide.")
    contenu = None if plan.json_ is None else plan.json_.encode("utf-8")
    if contenu and len(contenu) > MAX_PLAN:
        raise HTTPException(status_code=413, detail="Plan trop gros.")
    plans = get_database().atelier_plans
    cle = f"{current_user['id']}:{plan_id}"
    # Un vieil appareil ne remplace jamais une version plus récente
    actuel = await plans.find_one({"_id": cle}, {"updated": 1})
    if actuel and actuel["updated"] > plan.updated:
        return {"success": True, "garde": False, "version": VERSION}
    await plans.replace_one({"_id": cle}, {
        "user": current_user["id"], "plan": plan_id, "name": plan.name, "updated": plan.updated,
        "json": None if contenu is None else zlib.compress(contenu), "deleted": plan.deleted,
        "recu": int(time.time() * 1000)}, upsert=True)
    return {"success": True, "garde": True, "version": VERSION}


# ---------- Les acheteurs, pour remplir le cartouche ----------

@router.get("/acheteurs")
async def lire_acheteurs(current_user: dict = Depends(acces)):
    """Commandes payées : achat tel quel (plan final), ou avec modifications (préliminaire, puis final une fois approuvé).
    Une demande de modifications pas encore payée n'est pas là : le dessin commence après le paiement.
    Lecture seule, réservée à l'administratrice, sans courriel ni téléphone."""
    if current_user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Accès réservé à l'administratrice.")
    db = get_database()
    liste = [(o.get("payment_confirmed_at") or o["created_at"], {
        "no": o.get("order_number") or "", "nom": o.get("customer_name") or "",
        "adresse": o.get("project_address") or "", "plan": o.get("kit_name") or "",
        "statut": (o.get("modification") or {}).get("statut") or "final",
        "modifications": (o.get("modification") or {}).get("liste") or ""})
        async for o in db.kit_orders.find(
            {"status": "paid"}, {"order_number": 1, "customer_name": 1, "project_address": 1, "kit_name": 1,
                                 "payment_confirmed_at": 1, "created_at": 1, "modification": 1}).sort("created_at", -1).limit(100)]
    liste.sort(key=lambda x: x[0], reverse=True)
    return [{**fiche, "date": quand.replace(tzinfo=ZoneInfo("UTC")).astimezone(ZoneInfo("America/Toronto")).strftime("%Y-%m-%d")}
            for quand, fiche in liste]


# ---------- Les images de terrain ----------

@router.post("/images")
async def garder_image(request: Request, current_user: dict = Depends(acces)):
    data = await _corps(request, MAX_IMAGE)
    if not data.startswith(b"\xff\xd8\xff"):
        raise HTTPException(status_code=400, detail="Image JPEG attendue.")
    info = await file_storage.save_file(data, "terrain.jpg", "image/jpeg", "atelier-images", user=current_user["id"])
    return {"id": info["id"]}


@router.get("/images/{image_id}")
async def lire_image(image_id: str, current_user: dict = Depends(acces)):
    doc = await file_storage.get_file_doc(image_id)
    if not doc or doc.get("folder") != "atelier-images" or doc.get("user") != current_user["id"]:
        raise HTTPException(status_code=404, detail="Image introuvable.")
    return Response(content=await file_storage.read_bytes(doc), media_type="image/jpeg")


# ---------- Les plans officiels : les PDF terminés, gardés en privé ----------

def _fiche_officielle(doc: dict) -> dict:
    return {"id": str(doc["_id"]), "nom": doc["nom"], "plan": doc["plan"], "statut": doc["statut"], "client": doc["client"],
            "date": doc["created_at"].strftime("%Y-%m-%dT%H:%M:%SZ"), "taille": doc["size"]}


async def _officiel(fichier_id: str, current_user: dict) -> dict:
    doc = await file_storage.get_file_doc(fichier_id)
    if not doc or doc.get("folder") != "atelier-officiels" or doc.get("user") != current_user["id"]:
        raise HTTPException(status_code=404, detail="Plan officiel introuvable.")
    return doc


@router.post("/officiels")
async def garder_officiel(request: Request, nom: str = "", plan: str = "", statut: str = "", client: str = "",
                          current_user: dict = Depends(acces)):
    """Garde une copie du PDF. Chaque envoi crée une nouvelle copie : rien n'est jamais remplacé."""
    data = await _corps(request, file_storage.MAX_FILE_SIZE)
    if not data.startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail="Le plan officiel doit être un PDF.")
    pris = [x async for x in get_database().stored_files.aggregate([
        {"$match": {"folder": "atelier-officiels"}}, {"$group": {"_id": None, "total": {"$sum": "$size"}}}])]
    if pris and pris[0]["total"] + len(data) > PLACE_OFFICIELS:
        raise HTTPException(status_code=413, detail="Il n'y a plus de place pour les plans officiels. Efface une vieille copie.")
    nom = nom.strip()[:200] or "Plan"
    fichier = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', " ", nom).strip()[:120] or "Plan"
    info = await file_storage.save_file(data, f"{fichier}.pdf", "application/pdf", "atelier-officiels", user=current_user["id"],
                                        nom=nom, plan=plan[:100], statut=statut.strip()[:80], client=client.strip()[:200])
    return _fiche_officielle(await file_storage.get_file_doc(info["id"]))


@router.get("/officiels")
async def lire_officiels(current_user: dict = Depends(acces)):
    return [_fiche_officielle(d) async for d in get_database().stored_files.find(
        {"folder": "atelier-officiels", "user": current_user["id"]}).sort("_id", -1)]


@router.get("/officiels/{fichier_id}")
async def ouvrir_officiel(fichier_id: str, current_user: dict = Depends(acces)):
    doc = await _officiel(fichier_id, current_user)
    return Response(content=await file_storage.read_bytes(doc), media_type="application/pdf", headers={"Cache-Control": "no-store"})


@router.delete("/officiels/{fichier_id}")
async def effacer_officiel(fichier_id: str, current_user: dict = Depends(acces)):
    await _officiel(fichier_id, current_user)
    await file_storage.delete_file(fichier_id)
    return {"success": True}
