"""Abrisia Atelier (l'application de dessin de plans) dans l'admin.

Réservé à l'administratrice. Le serveur garde :
- l'application elle-même (une page HTML, mise à jour par le bouton de l'admin,
  jamais dans ce dépôt, qui est public);
- les plans (collection `atelier_plans`);
- les images de terrain (voir file_storage).
"""
import gzip
import logging
import re
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

import file_storage
from auth import require_admin
from database import get_database

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/admin/atelier", tags=["atelier"])

MAX_APP = 8 * 1024 * 1024
MAX_PLAN = 8 * 1024 * 1024
MAX_IMAGE = 8 * 1024 * 1024
ID_PLAN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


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

@router.get("/application")
async def lire_application(current_user: dict = Depends(require_admin)):
    fiche = await get_database().settings.find_one({"_id": "atelier_application"})
    doc = await file_storage.get_file_doc(fiche["file_id"]) if fiche else None
    if not doc:
        raise HTTPException(status_code=404, detail="L'application n'est pas encore installée.")
    return Response(
        content=await file_storage.read_bytes(doc),
        media_type="text/html; charset=utf-8",
        headers={"Content-Encoding": "gzip", "Cache-Control": "no-store"},
    )


@router.put("/application")
async def installer_application(request: Request, current_user: dict = Depends(require_admin)):
    """Installe ou met à jour l'application (le fichier index.html). Les plans ne sont pas touchés."""
    data = await _corps(request, MAX_APP)
    try:
        debut = data.decode("utf-8")[:20000]
    except UnicodeDecodeError:
        debut = ""
    if "<title>Abrisia Atelier</title>" not in debut:
        raise HTTPException(status_code=400, detail="Ce fichier n'est pas Abrisia Atelier.")
    info = await file_storage.save_file(
        await run_in_threadpool(gzip.compress, data), "abrisia-atelier.html.gz", "application/gzip", "atelier")
    ancienne = await get_database().settings.find_one_and_update(
        {"_id": "atelier_application"},
        {"$set": {"file_id": info["id"], "updated_at": datetime.now(timezone.utc)}}, upsert=True)
    if ancienne:
        await file_storage.delete_file(ancienne["file_id"])
    logger.info("Abrisia Atelier mis à jour")
    return {"success": True}


# ---------- Les plans ----------

@router.get("/plans")
async def lire_plans(current_user: dict = Depends(require_admin)):
    curseur = get_database().atelier_plans.find({"user": current_user["id"]})
    return {"plans": [
        {"id": p["plan"], "name": p["name"], "updated": p["updated"], "json": p["json"], "deleted": p["deleted"]}
        async for p in curseur]}


@router.put("/plans/{plan_id}")
async def garder_plan(plan_id: str, plan: Plan, current_user: dict = Depends(require_admin)):
    if not ID_PLAN.match(plan_id):
        raise HTTPException(status_code=400, detail="Plan invalide.")
    if plan.json_ and len(plan.json_.encode("utf-8")) > MAX_PLAN:
        raise HTTPException(status_code=413, detail="Plan trop gros.")
    plans = get_database().atelier_plans
    cle = f"{current_user['id']}:{plan_id}"
    # Un vieil appareil ne remplace jamais une version plus récente
    actuel = await plans.find_one({"_id": cle}, {"updated": 1})
    if actuel and actuel["updated"] > plan.updated:
        return {"success": True, "garde": False}
    await plans.replace_one({"_id": cle}, {
        "user": current_user["id"], "plan": plan_id, "name": plan.name, "updated": plan.updated,
        "json": plan.json_, "deleted": plan.deleted, "recu": datetime.now(timezone.utc)}, upsert=True)
    return {"success": True, "garde": True}


# ---------- Les images de terrain ----------

@router.post("/images")
async def garder_image(request: Request, current_user: dict = Depends(require_admin)):
    data = await _corps(request, MAX_IMAGE)
    if not data.startswith(b"\xff\xd8\xff"):
        raise HTTPException(status_code=400, detail="Image JPEG attendue.")
    info = await file_storage.save_file(data, "terrain.jpg", "image/jpeg", "atelier-images", user=current_user["id"])
    return {"id": info["id"]}


@router.get("/images/{image_id}")
async def lire_image(image_id: str, current_user: dict = Depends(require_admin)):
    doc = await file_storage.get_file_doc(image_id)
    if not doc or doc.get("folder") != "atelier-images" or doc.get("user") != current_user["id"]:
        raise HTTPException(status_code=404, detail="Image introuvable.")
    return Response(content=await file_storage.read_bytes(doc), media_type="image/jpeg")
