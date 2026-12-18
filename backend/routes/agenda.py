"""Agenda et rappels de l'équipe, dans l'admin (Mode travail).

Rendez-vous, échéances de plans et rappels, partagés par toute l'équipe (pas besoin de Google).
Les robots peuvent aussi y ajouter des rappels (fonction ajouter_rappel).
"""
from datetime import datetime, date
import logging
import re

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException

from auth import require_equipe, require_admin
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


# Un rappel « Noémie seulement » n'est visible que par Noémie (même si un membre de l'équipe l'a créé)
NOEMIE_SEULEMENT = "Noémie seulement"


def filtre_visible(current_user: dict) -> dict:
    return {} if current_user.get("role") == "admin" else {"pour": {"$ne": NOEMIE_SEULEMENT}}


@router.get("/admin/agenda")
async def lister(current_user: dict = Depends(require_equipe)):
    db = get_database()
    items = [_format(e) async for e in db.agenda.find(filtre_visible(current_user)).sort([("jour", 1), ("heure", 1)]).limit(500)]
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
    res = await get_database().agenda.update_one({"_id": ObjectId(item_id), **filtre_visible(current_user)}, {"$set": champs})
    if not res.matched_count:
        raise HTTPException(status_code=404, detail="Introuvable")
    return {"success": True}


@router.delete("/admin/agenda/{item_id}")
async def supprimer(item_id: str, current_user: dict = Depends(require_equipe)):
    if not ObjectId.is_valid(item_id):
        raise HTTPException(status_code=400, detail="Identifiant invalide")
    db = get_database()
    item = await db.agenda.find_one({"_id": ObjectId(item_id), **filtre_visible(current_user)})
    if not item:
        raise HTTPException(status_code=404, detail="Introuvable")
    # Chacune peut effacer ce qu'elle a créé ; la propriétaire peut tout effacer
    if current_user.get("role") != "admin" and item.get("cree_par") != current_user.get("name"):
        raise HTTPException(status_code=403, detail="Seule la personne qui l'a créé (ou Noémie) peut l'effacer.")
    await db.agenda.delete_one({"_id": item["_id"]})
    return {"success": True}


# ---------- Agenda Google « Abrisia » de l'équipe (affiché dans l'admin) ----------
# Noémie crée l'agenda dans Google Agenda et le partage elle-même ; ici on garde seulement son identifiant.

_ID_AGENDA = re.compile(r"^[A-Za-z0-9._%+-]{1,200}@(group\.calendar\.google\.com|gmail\.com|[A-Za-z0-9.-]+\.[A-Za-z]{2,})$")


def _id_depuis(texte: str) -> str:
    """Accepte l'identifiant de l'agenda, ou le lien « intégrer » de Google Agenda (on garde seulement src=…)."""
    from urllib.parse import urlparse, parse_qs, unquote
    texte = (texte or "").strip()
    if texte.startswith("http"):
        url = urlparse(texte)
        if url.hostname != "calendar.google.com":
            raise HTTPException(status_code=400, detail="Collez l'identifiant de l'agenda ou le lien de Google Agenda.")
        texte = (parse_qs(url.query).get("src") or parse_qs(url.query).get("cid") or [""])[0]
        texte = unquote(texte)
    if texte and not _ID_AGENDA.match(texte):
        raise HTTPException(status_code=400, detail="Identifiant d'agenda non reconnu (ex. ...@group.calendar.google.com).")
    return texte


@router.get("/admin/agenda-google")
async def lire_agenda_google(current_user: dict = Depends(require_equipe)):
    doc = await get_database().site_settings.find_one({"key": "agenda_google_equipe"})
    return {"success": True, "id": (doc or {}).get("id", "")}


@router.put("/admin/agenda-google")
async def changer_agenda_google(data: dict, current_user: dict = Depends(require_admin)):
    ident = _id_depuis(str(data.get("id") or ""))
    await get_database().site_settings.update_one({"key": "agenda_google_equipe"},
                                                  {"$set": {"key": "agenda_google_equipe", "id": ident}}, upsert=True)
    return {"success": True, "id": ident}


@router.get("/admin/agenda/personnes")
async def personnes_agenda(current_user: dict = Depends(require_equipe)):
    """Les choix de « Pour qui ? » : toute l'équipe, Noémie seulement (caché de l'équipe) et chaque membre actif."""
    noms = ["Toute l'équipe", NOEMIE_SEULEMENT]
    async for u in get_database().users.find({"role": "editor", "is_active": {"$ne": False}}, {"name": 1}):
        nom = (u.get("name") or "").strip()
        if nom and nom not in noms:
            noms.append(nom)
    moi = NOEMIE_SEULEMENT if current_user.get("role") == "admin" else current_user.get("name", "")
    return {"success": True, "data": noms, "moi": moi}


@router.get("/admin/equipe/membres")
async def membres_equipe(current_user: dict = Depends(require_equipe)):
    """Liste pour « Créé par » (modèles de la Collection) : Noémie et chaque membre actif de l'équipe."""
    membres = []
    async for u in get_database().users.find({"role": {"$in": ["admin", "editor"]}, "is_active": {"$ne": False}},
                                             {"name": 1, "role": 1}):
        membres.append({"id": str(u["_id"]), "nom": "Noémie" if u.get("role") == "admin" else (u.get("name") or "").strip()})
    membres.sort(key=lambda m: (m["nom"] != "Noémie", m["nom"].lower()))
    return {"success": True, "data": membres}
