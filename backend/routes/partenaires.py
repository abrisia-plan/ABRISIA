"""Espace Pro dans l'admin : suivre les partenaires entrepreneurs.

Un partenaire = les demandes reçues par le formulaire « Devenir partenaire » (collection pro_contacts),
regroupées par courriel. On y joint ses demandes de devis (même courriel) et ce qui arrive cette semaine
(échéances de devis, rappels de l'agenda). Rien n'est effacé : un partenaire qui n'est plus suivi
passe à « Dossier fermé ». Pas de contrat ni de dépôt pour les pros pour l'instant.
"""
from datetime import datetime, timedelta, date
import logging
import re

from fastapi import APIRouter, Depends, HTTPException

from auth import require_equipe
from database import get_database
import statuts

logger = logging.getLogger(__name__)
router = APIRouter(tags=["partenaires"])

# Suivi d'un partenaire (un seul statut pour la fin : « Dossier fermé », comme pour les clients)
SUIVIS = ["Nouveau", "Partenaire actif", "Dossier fermé"]


def _cle(email: str) -> str:
    return (email or "").strip().lower()


def _aujourdhui_qc() -> date:
    return (datetime.utcnow() - timedelta(hours=5)).date()


def _iso(v):
    return v.isoformat() if hasattr(v, "isoformat") else v


def _fichier(f: dict) -> dict:
    return {"filename": f.get("filename"), "url": f.get("url")}


async def _verifier_confie(cle: str, current_user: dict):
    """L'équipe ne touche qu'aux dossiers Pro que Noémie lui a confiés."""
    if current_user.get("role") == "admin":
        return
    if not await get_database().pro_contacts.find_one(
            {"email": re.compile(f"^{re.escape(cle)}$", re.IGNORECASE), "confie_equipe": True}):
        raise HTTPException(status_code=403, detail="Ce dossier Pro ne vous a pas été confié.")


@router.get("/admin/partenaires")
async def lister_partenaires(current_user: dict = Depends(require_equipe)):
    db = get_database()
    aujourdhui = _aujourdhui_qc()
    fin_semaine = aujourdhui + timedelta(days=6 - aujourdhui.weekday())  # dimanche
    debut_semaine = aujourdhui - timedelta(days=aujourdhui.weekday())  # lundi

    partenaires = {}
    async for c in db.pro_contacts.find().sort("created_at", 1):
        cle = _cle(c.get("email"))
        if not cle:
            continue
        p = partenaires.setdefault(cle, {
            "cle": cle, "entreprise": "", "contact": "", "email": c.get("email"), "telephone": "",
            "suivi": "Nouveau", "notes": "", "demandes": [], "fichiers": [], "devis": [], "semaine": [],
            "premiereDemande": _iso(c.get("created_at")), "confie": False,
        })
        if c.get("confie_equipe") is not None:
            p["confie"] = bool(c.get("confie_equipe"))
        # Les infos les plus récentes gagnent
        p["entreprise"] = c.get("company") or p["entreprise"]
        p["contact"] = c.get("contact_name") or p["contact"]
        p["telephone"] = c.get("phone") or p["telephone"]
        if c.get("suivi") in SUIVIS:
            p["suivi"] = c["suivi"]
        if c.get("notes_suivi") is not None:
            p["notes"] = c.get("notes_suivi") or ""
        p["derniereDemande"] = _iso(c.get("created_at"))
        p["demandes"].append({"date": _iso(c.get("created_at")), "message": c.get("message", ""),
                              "fichiers": [_fichier(f) for f in c.get("fichiers") or []]})
        p["fichiers"].extend(_fichier(f) for f in c.get("fichiers") or [])

    # L'équipe ne voit que les dossiers Pro que Noémie lui a confiés
    if current_user.get("role") != "admin":
        partenaires = {k: v for k, v in partenaires.items() if v["confie"]}

    if not partenaires:
        return {"success": True, "data": [], "semaine": [], "aujourdhui": aujourdhui.isoformat()}

    # Demandes de devis faites avec le même courriel
    courriels = [re.compile(f"^{re.escape(k)}$", re.IGNORECASE) for k in partenaires]
    devis_par_id = {}
    async for d in db.devis.find({"email": {"$in": courriels}}).sort("created_at", -1).limit(500):
        p = partenaires.get(_cle(d.get("email")))
        if not p:
            continue
        echeance = d.get("soumission_echeance")
        item = {
            "id": str(d["_id"]),
            "client": f"{d.get('prenom', '')} {d.get('nom', '')}".strip(),
            "projet": d.get("project_type") or ", ".join(d.get("plans_noms") or []) or "Demande de devis",
            "adresse": d.get("adresse_projet", ""),
            "statut": statuts.ANCIENS.get(d.get("status"), d.get("status")),
            "paiement": statuts.paiement(d),
            "date": _iso(d.get("created_at")),
            "devisPromisLe": _iso(echeance) if echeance and not d.get("soumission_envoyee_le") else None,
            "delaiDessin": d.get("delai_dessin", ""),
        }
        p["devis"].append(item)
        devis_par_id[item["id"]] = (p, item)
        # Devis promis cette semaine (ou en retard), pas encore envoyé
        if item["devisPromisLe"] and item["statut"] != statuts.FERME:
            jour = (echeance - timedelta(hours=5)).date()
            if jour <= fin_semaine:
                p["semaine"].append({"jour": jour.isoformat(), "heure": "", "type": "echeance",
                                     "titre": f"Envoyer le devis ({item['projet']})", "devisId": item["id"],
                                     "enRetard": jour < aujourdhui})

    # Agenda : rappels liés à un devis du partenaire ou au partenaire lui-même
    filtre = {"fait": {"$ne": True}, "jour": {"$lte": fin_semaine.isoformat()},
              **({} if current_user.get("role") == "admin" else {"pour": {"$ne": "Noémie seulement"}}),
              "$or": [{"devis_id": {"$in": list(devis_par_id)}}, {"partenaire": {"$in": list(partenaires)}}]}
    async for a in db.agenda.find(filtre).sort([("jour", 1), ("heure", 1)]).limit(300):
        p = partenaires.get(a.get("partenaire")) or (devis_par_id.get(a.get("devis_id")) or (None,))[0]
        if not p:
            continue
        # Les échéances de devis sont déjà comptées plus haut
        if a.get("devis_id") and "Envoyer le devis" in (a.get("titre") or ""):
            continue
        p["semaine"].append({"jour": a.get("jour"), "heure": a.get("heure", ""), "type": a.get("type", "rappel"),
                             "titre": a.get("titre"), "agendaId": str(a["_id"]),
                             "enRetard": a.get("jour", "") < aujourdhui.isoformat()})

    # Nouvelle demande reçue cette semaine, encore à « Nouveau »
    semaine = []
    for p in partenaires.values():
        if p["suivi"] == "Nouveau" and p.get("derniereDemande") and \
                (datetime.fromisoformat(p["derniereDemande"]) - timedelta(hours=5)).date() >= debut_semaine:
            p["semaine"].append({"jour": (datetime.fromisoformat(p["derniereDemande"]) - timedelta(hours=5)).date().isoformat(),
                                 "heure": "", "type": "demande", "titre": "Nouvelle demande à lire", "enRetard": False})
        p["semaine"].sort(key=lambda s: (s["jour"] or "", s.get("heure") or ""))
        p["fichiers"].reverse()
        p["demandes"].reverse()
        if p["suivi"] != "Dossier fermé":
            semaine.extend({**s, "entreprise": p["entreprise"], "cle": p["cle"]} for s in p["semaine"])
    semaine.sort(key=lambda s: (s["jour"] or "", s.get("heure") or ""))

    ordre = {s: i for i, s in enumerate(SUIVIS)}
    # Les plus récents d'abord, groupés par suivi (Nouveau, Partenaire actif, Dossier fermé)
    liste = list(partenaires.values())
    liste.sort(key=lambda p: p.get("derniereDemande") or "", reverse=True)
    liste.sort(key=lambda p: ordre.get(p["suivi"], 9))
    return {"success": True, "data": liste, "semaine": semaine, "aujourdhui": aujourdhui.isoformat(),
            "suivis": SUIVIS}


@router.put("/admin/partenaires/{cle}")
async def modifier_partenaire(cle: str, data: dict, current_user: dict = Depends(require_equipe)):
    """Change le suivi ou les notes d'un partenaire (sur toutes ses demandes). Rien n'est effacé."""
    cle = _cle(cle)
    await _verifier_confie(cle, current_user)
    champs = {}
    if "confie" in data:
        # Confier un dossier Pro à l'équipe (ou le lui retirer) : seulement Noémie
        if current_user.get("role") != "admin":
            raise HTTPException(status_code=403, detail="Seule Noémie confie les dossiers Pro.")
        champs["confie_equipe"] = bool(data["confie"])
    if "suivi" in data:
        if data["suivi"] not in SUIVIS:
            raise HTTPException(status_code=400, detail="Suivi inconnu.")
        champs["suivi"] = data["suivi"]
    if "notes" in data:
        champs["notes_suivi"] = str(data.get("notes") or "")[:2000]
    if not champs:
        raise HTTPException(status_code=400, detail="Rien à modifier.")
    champs["suivi_modifie_le"] = datetime.utcnow()
    champs["suivi_modifie_par"] = current_user.get("name", "")
    res = await get_database().pro_contacts.update_many(
        {"email": re.compile(f"^{re.escape(cle)}$", re.IGNORECASE)}, {"$set": champs})
    if not res.matched_count:
        raise HTTPException(status_code=404, detail="Partenaire introuvable")
    return {"success": True}


@router.post("/admin/partenaires/{cle}/rappel")
async def ajouter_rappel_partenaire(cle: str, data: dict, current_user: dict = Depends(require_equipe)):
    """Ajoute un rappel à l'agenda de l'équipe, lié à ce partenaire."""
    from routes.agenda import _jour, _heure, _format
    cle = _cle(cle)
    await _verifier_confie(cle, current_user)
    db = get_database()
    contact = await db.pro_contacts.find_one({"email": re.compile(f"^{re.escape(cle)}$", re.IGNORECASE)},
                                             sort=[("created_at", -1)])
    if not contact:
        raise HTTPException(status_code=404, detail="Partenaire introuvable")
    titre = str(data.get("titre") or "").strip()[:180]
    if not titre:
        raise HTTPException(status_code=400, detail="Écrivez ce qu'il faut faire.")
    doc = {"titre": f"{titre} ({contact.get('company') or contact.get('contact_name')})", "jour": _jour(data.get("jour")),
           "heure": _heure(data.get("heure")), "type": "rappel", "pour": "Toute l'équipe", "notes": "", "fait": False,
           "cree_par": current_user.get("name", ""), "partenaire": cle, "created_at": datetime.utcnow()}
    res = await db.agenda.insert_one(doc)
    return {"success": True, "data": _format({**doc, "_id": res.inserted_id})}
