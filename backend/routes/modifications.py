"""Collection : vendre un plan avec des modifications.

1. Le client écrit ses changements (« Personnaliser », gratuit) : fiche crm_leads, kind « customize ».
2. Noémie donne le prix des modifications (admin, Commandes Collection) : le client reçoit un lien personnel.
3. Il paie le plan et les modifications d'un seul coup : commande kit_orders avec un champ « modification ».
4. Le dessin commence seulement une fois payé : « Préliminaire », puis « Plan final » quand le client approuve.

Même parcours pour « Demander mes meubles » (demande_type « meubles ») : le client paie seulement les plans
de ses meubles. La maison est notée, jamais facturée ni dite « payée ».
"""
from datetime import datetime
from typing import Optional
import logging
import os
import secrets

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool
import stripe

from auth import require_admin
from database import get_database
from email_service import email_service
from sales_tax import compute_taxes

logger = logging.getLogger(__name__)
router = APIRouter(tags=["modifications"])

PAYEES = ["paid", "completed"]


async def _demande(lead_id: str) -> dict:
    lead = await get_database().crm_leads.find_one({"_id": ObjectId(lead_id), "kind": "customize"}) if ObjectId.is_valid(lead_id) else None
    if not lead:
        raise HTTPException(status_code=404, detail="Demande introuvable")
    return lead


async def _plan_choisi(db, data: dict) -> Optional[dict]:
    """Le modèle, la variante et les options de la demande, avec le prix d'aujourd'hui (calculé par le serveur)."""
    pid = data.get("product_id")
    if pid and ObjectId.is_valid(str(pid)):
        produit = await db.products.find_one({"_id": ObjectId(str(pid))})
    else:  # demandes reçues avant ce changement : seulement le nom du modèle
        produit = await db.products.find_one({"name": data.get("model_name")}) if data.get("model_name") else None
    if not produit:
        return None
    variante = None
    if data.get("variant_id") and ObjectId.is_valid(str(data["variant_id"])):
        variante = await db.variants.find_one({"_id": ObjectId(str(data["variant_id"])), "product_id": str(produit["_id"])})
    options = []
    for oid in data.get("selected_option_ids") or []:
        opt = await db.product_options.find_one({"_id": ObjectId(str(oid))}) if ObjectId.is_valid(str(oid)) else None
        if opt:
            options.append({"id": str(opt["_id"]), "name": opt["name"], "price": opt.get("price", 0) or 0})
    base = (variante or {}).get("price", produit.get("price", 0)) or 0
    total_options = sum(o["price"] for o in options)
    return {"product_id": str(produit["_id"]), "product_name": produit.get("name", ""),
            "variant_id": str(variante["_id"]) if variante else None, "variant_name": (variante or {}).get("name"),
            "selected_options": options, "unit_price": base, "options_total": total_options,
            "quantity": 1, "item_total": round(base + total_options, 2)}


def _nom_plan(plan: dict) -> str:
    return " – ".join(x for x in (plan["product_name"], plan.get("variant_name")) if x)


def _meubles(lead: dict) -> bool:
    return (lead.get("data") or {}).get("demande_type") == "meubles"


def _panier(offre: dict) -> dict:
    """Ce que le client paie : le plan (sauf s'il l'a déjà acheté) et les modifications, au prix annoncé dans son courriel."""
    items = [] if offre["plan_deja_paye"] or offre.get("meubles") else [offre["plan"]]
    if offre["prix"] > 0:
        items.append({"product_id": None, "product_name": "Plans de meubles" if offre.get("meubles") else "Modifications demandées", "variant_name": None, "selected_options": [],
                      "unit_price": offre["prix"], "options_total": 0, "quantity": 1, "item_total": offre["prix"]})
    sous_total = round(sum(i["item_total"] for i in items), 2)
    return {"items": items, "subtotal": sous_total, **compute_taxes(sous_total)}


def _lien(lead: dict) -> str:
    return f"{email_service.app_url.rstrip('/')}/modifications/{lead['_id']}?t={lead['client_token']}" if lead.get("client_token") else ""


async def _commandes(db, lead_id) -> list:
    return await db.kit_orders.find({"modification.lead_id": str(lead_id)}).sort("created_at", -1).to_list(length=50)


async def _regler_sessions(db, commandes: list) -> Optional[dict]:
    """Avant un nouveau paiement ou un nouveau prix : ferme les pages de paiement encore ouvertes.
    Retourne la commande payée s'il y en a une (le client ne paie jamais deux fois)."""
    from routes.payments import _mark_order_paid
    for o in commandes:
        if o["status"] in PAYEES:
            return o
    for o in commandes:
        if o["status"] != "pending" or not o.get("stripe_session_id"):
            continue
        session = await run_in_threadpool(stripe.checkout.Session.retrieve, o["stripe_session_id"])
        if session.payment_status == "paid":
            await _mark_order_paid(db, o)
            return o
        if session.status == "open":
            await run_in_threadpool(stripe.checkout.Session.expire, o["stripe_session_id"])
        await db.kit_orders.update_one({"_id": o["_id"], "status": "pending"},
                                       {"$set": {"status": "cancelled", "updated_at": datetime.utcnow()}})
    return None


# ---------- Côté Noémie ----------

@router.get("/admin/modifications")
async def lire_demandes(admin=Depends(require_admin)):
    db = get_database()
    fiches = []
    async for lead in db.crm_leads.find({"kind": "customize"}).sort("created_at", -1).limit(100):
        d, offre = lead.get("data") or {}, lead.get("offre")
        plan = await _plan_choisi(db, d)
        commandes = await _commandes(db, lead["_id"])
        payee = next((o for o in commandes if o["status"] in PAYEES), None)
        # Il a peut-être déjà acheté ce plan tel quel : on ne le lui fait pas payer deux fois
        achat = await db.kit_orders.find_one({"customer_email": d.get("email"), "kit_id": plan["product_id"], "status": {"$in": PAYEES},
                                              "modification": {"$exists": False}}) if plan and d.get("email") else None
        etat = ("final" if payee["modification"].get("statut") == "final" else "a_dessiner") if payee \
            else "prix_envoye" if offre and offre.get("envoyee_le") else "nouvelle"
        fiches.append({
            "id": str(lead["_id"]), "meubles": _meubles(lead), "etat": etat, "date": lead["created_at"].isoformat(),
            "nom": f"{d.get('first_name') or ''} {d.get('last_name') or ''}".strip(), "courriel": d.get("email") or "",
            "telephone": d.get("phone") or "", "adresse": (payee or {}).get("project_address") or d.get("project_address") or "",
            "modele": _nom_plan(plan) if plan else d.get("model_name") or "", "demande": d.get("message") or "",
            "plan_trouve": bool(plan), "prix_plan": plan["item_total"] if plan else None,
            "options": [o["name"] for o in plan["selected_options"]] if plan else [],
            "deja_achete": achat["order_number"] if achat else "",
            "offre": {"prix": offre["prix"], "liste": offre["liste"], "message": offre.get("message", ""),
                      "plan_deja_paye": offre["plan_deja_paye"], "total": _panier(offre)["total"],
                      "envoyee_le": offre["envoyee_le"].isoformat() if offre.get("envoyee_le") else None} if offre else None,
            "lien": _lien(lead) if offre else "", "commande": payee["order_number"] if payee else "",
        })
    return {"success": True, "data": fiches}


class Prix(BaseModel):
    prix: float = Field(ge=0, le=100000, allow_inf_nan=False)
    liste: str = Field(max_length=3000)  # les modifications comprises dans ce prix
    message: str = Field("", max_length=2000)
    plan_deja_paye: bool = False


@router.put("/admin/modifications/{lead_id}/prix")
async def donner_prix(lead_id: str, data: Prix, admin=Depends(require_admin)):
    """Garde le prix des modifications et envoie au client son lien pour payer."""
    db = get_database()
    lead = await _demande(lead_id)
    if not data.liste.strip():
        raise HTTPException(status_code=400, detail="Écris les meubles compris dans ce prix." if _meubles(lead) else "Écris les modifications comprises dans ce prix.")
    plan = await _plan_choisi(db, lead.get("data") or {})
    if not plan:
        raise HTTPException(status_code=400, detail="Ce modèle n'est plus dans ta Collection.")
    offre = {"prix": round(data.prix, 2), "liste": data.liste.strip(), "message": data.message.strip(),
             "plan_deja_paye": data.plan_deja_paye and not _meubles(lead), "meubles": _meubles(lead), "plan": plan, "envoyee_le": None}
    if _panier(offre)["total"] < 0.5:
        raise HTTPException(status_code=400, detail="Le total à payer doit être d'au moins 0,50 $.")
    try:
        if await _regler_sessions(db, await _commandes(db, lead["_id"])):
            raise HTTPException(status_code=400, detail="Le client a déjà payé : le prix ne peut plus changer.")
    except stripe.error.StripeError as e:
        logger.error(f"Prix des modifications, Stripe : {e}")
        raise HTTPException(status_code=502, detail="Stripe ne répond pas. Réessaie dans une minute.")
    lead["client_token"] = lead.get("client_token") or secrets.token_urlsafe(24)
    await db.crm_leads.update_one({"_id": lead["_id"]}, {"$set": {"offre": offre, "client_token": lead["client_token"]}})
    lead["offre"] = offre
    envoye = await run_in_threadpool(email_service.send_prix_modifications, lead["data"], offre, _panier(offre), _nom_plan(plan), _lien(lead))
    if envoye:
        await db.crm_leads.update_one({"_id": lead["_id"]}, {"$set": {"offre.envoyee_le": datetime.utcnow()}})
    return {"success": True, "envoye": bool(envoye), "lien": _lien(lead)}


class Statut(BaseModel):
    final: bool


@router.put("/admin/modifications/{lead_id}/statut")
async def changer_statut(lead_id: str, data: Statut, admin=Depends(require_admin)):
    """« Préliminaire » jusqu'à ce que le client approuve, puis « Plan final » (repris par le cartouche de l'atelier)."""
    db = get_database()
    lead = await _demande(lead_id)
    r = await db.kit_orders.update_one(
        {"modification.lead_id": str(lead["_id"]), "status": {"$in": PAYEES}},
        {"$set": {"modification.statut": "final" if data.final else "preliminaire", "updated_at": datetime.utcnow()}})
    if not r.matched_count:
        raise HTTPException(status_code=400, detail="Le client n'a pas encore payé.")
    return {"success": True}


# ---------- Côté client : son lien personnel ----------

async def _pour_client(lead_id: str, t: str) -> dict:
    lead = await get_database().crm_leads.find_one({"_id": ObjectId(lead_id), "kind": "customize"}) if ObjectId.is_valid(lead_id) else None
    if not lead or not lead.get("offre") or not lead.get("client_token") \
            or not secrets.compare_digest(t.encode(), lead["client_token"].encode()):
        raise HTTPException(status_code=404, detail="Lien invalide ou expiré.")
    return lead


@router.get("/modifications/{lead_id}")
async def lire_offre(lead_id: str, t: str = ""):
    db = get_database()
    lead = await _pour_client(lead_id, t)
    commandes = await _commandes(db, lead["_id"])
    payee = next((o for o in commandes if o["status"] in PAYEES), None)
    if not payee and stripe.api_key:
        # Retour de Stripe : on lui demande si c'est payé, on ne croit jamais l'adresse seule
        from routes.payments import _mark_order_paid
        for o in commandes:
            if o["status"] == "pending" and o.get("stripe_session_id"):
                try:
                    session = await run_in_threadpool(stripe.checkout.Session.retrieve, o["stripe_session_id"])
                except stripe.error.StripeError as e:
                    logger.error(f"Vérification du paiement des modifications : {e}")
                    continue
                if session.payment_status == "paid":
                    await _mark_order_paid(db, o)
                    payee = o
                    break
    d, offre = lead.get("data") or {}, lead["offre"]
    panier = _panier(offre)
    from routes.payments import _maison_achetee
    return {"meubles_pour": await _maison_achetee(db, payee) if payee else None, "meubles": bool(offre.get("meubles")), "prenom": d.get("first_name") or "", "modele": _nom_plan(offre["plan"]),
            "options": [o["name"] for o in offre["plan"]["selected_options"]],
            "prix_plan": offre["plan"]["item_total"], "plan_deja_paye": offre["plan_deja_paye"], "prix_modifications": offre["prix"],
            "liste": offre["liste"], "message": offre.get("message", ""), "taxes": panier["tax_amount"], "total": panier["total"],
            "adresse": (payee or {}).get("project_address") or d.get("project_address") or "",
            "paye": bool(payee), "commande": payee["order_number"] if payee else "", "en_ligne": bool(stripe.api_key)}


class Paiement(BaseModel):
    t: str
    total: float  # le total affiché au client : s'il a changé, on lui montre le nouveau avant de payer
    conditions: bool = False
    project_address: str = Field("", max_length=200)


@router.post("/modifications/{lead_id}/payer")
async def payer(lead_id: str, data: Paiement):
    from routes.payments import creer_commande_stripe
    db = get_database()
    lead = await _pour_client(lead_id, data.t)
    if not data.conditions:
        raise HTTPException(status_code=400, detail="Cochez « J'accepte les conditions de vente » pour continuer.")
    if not stripe.api_key:
        raise HTTPException(status_code=503, detail="Le paiement par carte n'est pas disponible. Répondez à notre courriel et nous vous aiderons.")
    d, offre = lead.get("data") or {}, lead["offre"]
    panier = _panier(offre)
    if abs(panier["total"] - data.total) > 0.005:
        raise HTTPException(status_code=409, detail="Le prix a changé. Rechargez la page pour voir le nouveau prix.")
    retour = _lien(lead)
    try:
        if await _regler_sessions(db, await _commandes(db, lead["_id"])):
            return {"paye": True}
        r = await creer_commande_stripe(
            db, panier, kit_id=offre["plan"]["product_id"], kit_name=f"{_nom_plan(offre['plan'])} ({'plans de meubles' if offre.get('meubles') else 'avec modifications'})",
            client={"name": f"{d.get('first_name') or ''} {d.get('last_name') or ''}".strip(), "email": d["email"], "phone": d.get("phone")},
            project_address=data.project_address, notes=d.get("message"),
            success_url=retour + "&paiement=ok", cancel_url=retour,
            extra={"base_price": 0.0 if offre["plan_deja_paye"] or offre.get("meubles") else offre["plan"]["item_total"],
                   "modification": {"lead_id": str(lead["_id"]), "liste": offre["liste"], "prix": offre["prix"],
                                    "plan_deja_paye": offre["plan_deja_paye"], "meubles": bool(offre.get("meubles")), "statut": "preliminaire"}})
    except stripe.error.StripeError as e:
        logger.error(f"Paiement des modifications : {e}")
        raise HTTPException(status_code=502, detail="Le paiement n'a pas pu démarrer. Réessayez dans une minute.")
    return {"url": r["url"]}
