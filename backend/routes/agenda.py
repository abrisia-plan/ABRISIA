"""Agenda et rappels de l'équipe, dans l'admin (Mode travail).

Rendez-vous, échéances de plans et rappels, partagés par toute l'équipe (pas besoin de Google).
Les robots peuvent aussi y ajouter des rappels (fonction ajouter_rappel).
"""
from datetime import datetime, date
import logging
import re

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException

from auth import require_equipe
from database import get_database

logger = logging.getLogger(__name__)
router = APIRouter(tags=["agenda"])

TYPES = ("rendez-vous", "echeance", "rappel")


def _jour(valeur) -> str:
    v = str(valeur or "").strip()[:10]
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
        raise HTTPException(status_code=400, detail="Date invalide (AAAA-MM-JJ).")
    try:
        date.fromisoformat(v)
    except ValueError:
        raise HTTPException(status_code=400, detail="Date invalide.")
    return v


def _heure(valeur) -> str:
    v = str(valeur or "").strip()[:5]
    if v and not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", v):
        raise HTTPException(status_code=400, detail="Heure invalide (HH:MM).")
    return v


def _format(e: dict) -> dict:
    return {"id": str(e["_id"]), "titre": e.get("titre"), "jour": e.get("jour"), "heure": e.get("heure", ""),
            "type": e.get("type", "rappel"), "pour": e.get("pour", "Toute l'équipe"), "notes": e.get("notes", ""),
            "fait": e.get("fait", False), "creePar": e.get("cree_par", ""), "devisId": e.get("devis_id")}


async def ajouter_rappel(db, titre: str, jour: str, cree_par: str, devis_id=None, pour="Toute l'équipe"):
    """Pour les robots : ajoute un rappel à l'agenda."""
    await db.agenda.insert_one({"titre": titre[:200], "jour": jour, "heure": "", "type": "rappel", "pour": pour,
                                "notes": "", "fait": False, "cree_par": cree_par,
                                "devis_id": str(devis_id) if devis_id else None, "created_at": datetime.utcnow()})


@router.get("/admin/agenda")
async def lister(current_user: dict = Depends(require_equipe)):
    db = get_database()
    items = [_format(e) async for e in db.agenda.find().sort([("jour", 1), ("heure", 1)]).limit(500)]
    return {"success": True, "data": items, "aujourdhui": date.today().isoformat()}


@router.post("/admin/agenda")
async def ajouter(data: dict, current_user: dict = Depends(require_equipe)):
    titre = str(data.get("titre") or "").strip()[:200]
    if not titre:
        raise HTTPException(status_code=400, detail="Écrivez un titre.")
    type_ = data.get("type") if data.get("type") in TYPES else "rappel"
    doc = {"titre": titre, "jour": _jour(data.get("jour")), "heure": _heure(data.get("heure")), "type": type_,
           "pour": str(data.get("pour") or "Toute l'équipe").strip()[:60], "notes": str(data.get("notes") or "")[:1000],
           "fait": False, "cree_par": current_user.get("name", ""), "created_at": datetime.utcnow()}
    res = await get_database().agenda.insert_one(doc)
    return {"success": True, "data": _format({**doc, "_id": res.inserted_id})}


@router.put("/admin/agenda/{item_id}")
async def modifier(item_id: str, data: dict, current_user: dict = Depends(require_equipe)):
    if not ObjectId.is_valid(item_id):
        raise HTTPException(status_code=400, detail="Identifiant invalide")
    champs = {}
    if "fait" in data:
        champs["fait"] = bool(data["fait"])
    if "titre" in data:
        titre = str(data["titre"] or "").strip()[:200]
        if not titre:
            raise HTTPException(status_code=400, detail="Écrivez un titre.")
        champs["titre"] = titre
    if "jour" in data:
        champs["jour"] = _jour(data["jour"])
    if "heure" in data:
        champs["heure"] = _heure(data["heure"])
    if not champs:
        raise HTTPException(status_code=400, detail="Rien à modifier.")
    res = await get_database().agenda.update_one({"_id": ObjectId(item_id)}, {"$set": champs})
    if not res.matched_count:
        raise HTTPException(status_code=404, detail="Introuvable")
    return {"success": True}


@router.delete("/admin/agenda/{item_id}")
async def supprimer(item_id: str, current_user: dict = Depends(require_equipe)):
    if not ObjectId.is_valid(item_id):
        raise HTTPException(status_code=400, detail="Identifiant invalide")
    db = get_database()
    item = await db.agenda.find_one({"_id": ObjectId(item_id)})
    if not item:
        raise HTTPException(status_code=404, detail="Introuvable")
    # Chacune peut effacer ce qu'elle a créé ; la propriétaire peut tout effacer
    if current_user.get("role") != "admin" and item.get("cree_par") != current_user.get("name"):
        raise HTTPException(status_code=403, detail="Seule la personne qui l'a créé (ou Noémie) peut l'effacer.")
    await db.agenda.delete_one({"_id": item["_id"]})
    return {"success": True}
