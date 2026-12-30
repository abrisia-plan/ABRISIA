from fastapi import APIRouter, HTTPException, Depends, Query, Request
from starlette.concurrency import run_in_threadpool
from typing import Optional, List
from datetime import datetime, timezone
import uuid
from database import get_database
from auth import require_admin, require_equipe
from bson import ObjectId
from sales_tax import compute_taxes
import logging

logger = logging.getLogger(__name__)
router = APIRouter(tags=["collection"])


def serialize(doc):
    if doc is None:
        return None
    doc = dict(doc)
    doc["id"] = str(doc.pop("_id"))
    return doc


# ==================== VARIANTES ====================
# Une variante = une version d'un modèle de base (ex. « Avec garage », « Sur sous-sol ») avec son prix,
# son plan PDF et ses photos. Mêmes règles que les modèles : « Créé par », et une variante ajoutée
# par l'équipe reste cachée (« en attente ») jusqu'à ce que Noémie la publie.

PRIVES_VARIANTE = ("plan_file_url", "plan_file_name", "createur_id", "propose_par", "propose_par_id", "en_attente")
CHAMPS_VARIANTE = ("name", "price", "surface_area", "bedrooms", "bathrooms", "description", "main_image",
                   "gallery_images", "plan_file_url", "plan_file_name", "createur_id", "order")


def _variante_publique(doc):
    v = serialize(doc)
    for k in PRIVES_VARIANTE:
        v.pop(k, None)
    return v


def _champs_variante(data: dict) -> dict:
    champs = {k: data[k] for k in CHAMPS_VARIANTE if k in data}
    if "price" in champs:
        try:
            champs["price"] = round(float(champs["price"] or 0), 2)
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="Prix invalide")
    if "name" in champs:
        champs["name"] = str(champs["name"] or "").strip()[:120]
    return champs


@router.get("/models/{product_id}/variants")
async def get_variants(product_id: str):
    """Variantes publiées d'un modèle (public : sans le plan ni les infos internes)"""
    db = get_database()
    variants = await db.variants.find(
        {"product_id": product_id, "is_active": True}
    ).sort("order", 1).to_list(length=50)
    return {"success": True, "data": [_variante_publique(v) for v in variants]}


@router.get("/admin/models/{product_id}/variants")
async def admin_variants(product_id: str, current_user: dict = Depends(require_equipe)):
    """Toutes les variantes d'un modèle (publiées, cachées et en attente)"""
    db = get_database()
    variants = await db.variants.find({"product_id": product_id}).sort([("order", 1), ("created_at", 1)]).to_list(length=100)
    return {"success": True, "data": [serialize(v) for v in variants]}


@router.post("/admin/models/{product_id}/variants")
async def create_variant(product_id: str, variant: dict, current_user: dict = Depends(require_equipe)):
    """Créer une variante. Ajoutée par l'équipe : cachée jusqu'à ce que Noémie la publie."""
    db = get_database()
    if not ObjectId.is_valid(product_id):
        raise HTTPException(status_code=400, detail="ID invalide")
    product = await db.products.find_one({"_id": ObjectId(product_id)})
    if not product:
        raise HTTPException(status_code=404, detail="Modèle non trouvé")
    champs = _champs_variante(variant)
    if not champs.get("name"):
        raise HTTPException(status_code=400, detail="Donnez un nom à la variante (ex. Avec garage).")
    equipe = current_user.get("role") != "admin"
    variant_doc = {
        "product_id": product_id, "name": "", "sku": "", "price": product.get("price", 0), "surface_area": "",
        "bedrooms": None, "bathrooms": None, "description": "", "main_image": "", "gallery_images": [],
        "characteristics": {}, "files": [], "plan_file_url": "", "plan_file_name": "", "order": 0,
        **champs,
        "is_active": not equipe,
        "en_attente": equipe,
        "propose_par": current_user.get("name", ""), "propose_par_id": current_user.get("id", ""),
        "created_at": datetime.now(timezone.utc), "updated_at": datetime.now(timezone.utc),
    }
    if not variant_doc.get("createur_id"):
        variant_doc["createur_id"] = current_user.get("id", "")
    result = await db.variants.insert_one(variant_doc)
    variant_doc["id"] = str(result.inserted_id)
    variant_doc.pop("_id", None)
    if equipe:
        try:
            from email_service import email_service
            email_service.send_modele_propose_notification(f"{product.get('name', '')} – {champs['name']} (variante)",
                                                           current_user.get("name", ""))
        except Exception as e:
            logger.error(f"Avis variante proposée non envoyé: {e}")
    return {"success": True, "data": variant_doc}


@router.put("/admin/models/variants/{variant_id}")
async def update_variant(variant_id: str, variant: dict, current_user: dict = Depends(require_equipe)):
    """Modifier une variante. L'équipe ne change que ses variantes en attente ; Noémie publie ou cache."""
    db = get_database()
    if not ObjectId.is_valid(variant_id):
        raise HTTPException(status_code=400, detail="ID invalide")
    existante = await db.variants.find_one({"_id": ObjectId(variant_id)})
    if not existante:
        raise HTTPException(status_code=404, detail="Variante introuvable")
    champs = _champs_variante(variant)
    if current_user.get("role") != "admin":
        if not existante.get("en_attente"):
            raise HTTPException(status_code=403, detail="Cette variante est déjà publiée : seule Noémie peut la changer.")
    elif "is_active" in variant:
        champs["is_active"] = bool(variant["is_active"])
        if champs["is_active"]:
            champs["en_attente"] = False
    champs["updated_at"] = datetime.now(timezone.utc)
    await db.variants.update_one({"_id": ObjectId(variant_id)}, {"$set": champs})
    return {"success": True, "message": "Variante mise à jour"}


@router.delete("/admin/models/variants/{variant_id}")
async def delete_variant(variant_id: str, current_user: dict = Depends(require_admin)):
    """Supprimer une variante (Noémie seulement)"""
    db = get_database()
    if not ObjectId.is_valid(variant_id):
        raise HTTPException(status_code=400, detail="ID invalide")
    await db.variants.delete_one({"_id": ObjectId(variant_id)})
    return {"success": True, "message": "Variante supprimée"}


# ==================== OPTIONS CONFIGURABLES ====================

# Une option appartient à un modèle : le plan d'un bâtiment à côté de la maison (garage, abri, galerie…).
# À 0 $, elle est comprise dans le prix, et le client la coche s'il veut ce plan aussi.
# Son PDF reste privé, et elle paraît sur le site seulement quand ce PDF existe.

CHAMPS_OPTION = ("name", "description", "price", "is_global", "product_ids", "is_active", "order",
                 "plan_file_url", "plan_file_name")


def _offerte(option: dict) -> bool:
    return option.get("is_active", True) and bool(option.get("plan_file_url") or (option.get("price") or 0) > 0)


async def options_choisies(db, ids, product_id: str) -> list:
    """Les options cochées qui vont vraiment avec ce modèle, au prix d'aujourd'hui.
    Sans cette vérification, on pourrait demander gratuitement un plan offert avec un autre modèle."""
    choisies = []
    for oid in dict.fromkeys(str(i) for i in ids or []):
        option = await db.product_options.find_one({"_id": ObjectId(oid)}) if ObjectId.is_valid(oid) else None
        if option and _offerte(option) and (option.get("is_global") or str(product_id) in (option.get("product_ids") or [])):
            choisies.append({"id": oid, "name": option.get("name", ""), "price": option.get("price") or 0})
    return choisies


def _champs_option(data: dict) -> dict:
    champs = {k: data[k] for k in CHAMPS_OPTION if k in data}
    if "price" in champs:
        try:
            champs["price"] = round(float(champs["price"] or 0), 2)
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="Prix invalide")
        if not 0 <= champs["price"] < 1_000_000:
            raise HTTPException(status_code=400, detail="Prix invalide")
    if "name" in champs:
        champs["name"] = str(champs["name"] or "").strip()[:120]
        if not champs["name"]:
            raise HTTPException(status_code=400, detail="Donnez un nom")
    if "product_ids" in champs:
        champs["product_ids"] = [str(p) for p in champs["product_ids"] or []]
    return champs


@router.get("/options")
async def get_options():
    """Options offertes (public : sans le plan PDF)"""
    db = get_database()
    options = await db.product_options.find({"is_active": True}).sort("order", 1).to_list(length=300)
    return {"success": True, "data": [
        {k: v for k, v in serialize(o).items() if k not in ("plan_file_url", "plan_file_name")} for o in options if _offerte(o)]}


@router.get("/admin/options")
async def get_admin_options(product_id: Optional[str] = None, current_user: dict = Depends(require_admin)):
    """Toutes les options, ou celles d'un seul modèle (admin)"""
    db = get_database()
    options = await db.product_options.find({"product_ids": product_id} if product_id else {}).sort("order", 1).to_list(length=300)
    return {"success": True, "data": [serialize(o) for o in options]}


@router.post("/admin/options")
async def create_option(option: dict, current_user: dict = Depends(require_admin)):
    """Créer une option pour un modèle"""
    db = get_database()
    maintenant = datetime.now(timezone.utc)
    option_doc = {
        "description": "", "price": 0, "is_global": False, "product_ids": [], "order": 0,
        "plan_file_url": "", "plan_file_name": "", "is_active": True,
        **_champs_option({"name": "", **option}), "created_at": maintenant, "updated_at": maintenant,
    }
    if not option_doc["is_global"] and not option_doc["product_ids"]:
        raise HTTPException(status_code=400, detail="Choisissez le modèle")
    result = await db.product_options.insert_one(option_doc)
    option_doc["id"] = str(result.inserted_id)
    option_doc.pop("_id", None)
    return {"success": True, "data": option_doc}


@router.put("/admin/options/{option_id}")
async def update_option(option_id: str, option: dict, current_user: dict = Depends(require_admin)):
    """Modifier une option"""
    if not ObjectId.is_valid(option_id):
        raise HTTPException(status_code=400, detail="ID invalide")
    await get_database().product_options.update_one(
        {"_id": ObjectId(option_id)}, {"$set": {**_champs_option(option), "updated_at": datetime.now(timezone.utc)}})
    return {"success": True, "message": "Option mise à jour"}


@router.delete("/admin/options/{option_id}")
async def delete_option(option_id: str, current_user: dict = Depends(require_admin)):
    """Supprimer une option"""
    if not ObjectId.is_valid(option_id):
        raise HTTPException(status_code=400, detail="ID invalide")
    await get_database().product_options.delete_one({"_id": ObjectId(option_id)})
    return {"success": True, "message": "Option supprimée"}


@router.post("/admin/feuilles")
async def feuilles_du_pdf(request: Request, current_user: dict = Depends(require_admin)):
    """« Ce que vous recevez » : les feuilles écrites dans un PDF de l'atelier. Rien n'est gardé."""
    import feuilles_pdf
    data = bytearray()
    async for morceau in request.stream():
        data += morceau
        if len(data) > 10 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Fichier trop gros (maximum 10 Mo).")
    try:
        return {"success": True, "data": await run_in_threadpool(feuilles_pdf.lire, bytes(data))}
    except Exception as e:
        logger.warning(f"Feuilles du PDF illisibles : {type(e).__name__}")
        raise HTTPException(status_code=400, detail="PDF illisible.")


# ==================== TAGS / FILTRES ====================

@router.get("/tags")
async def get_all_tags():
    """Obtenir tous les tags utilisés (pour les filtres publics)"""
    db = get_database()
    pipeline = [
        {"$match": {"is_active": True}},
        {"$unwind": "$tags"},
        {"$group": {"_id": "$tags", "count": {"$sum": 1}}},
        {"$sort": {"_id": 1}}
    ]
    tags = await db.products.aggregate(pipeline).to_list(length=200)
    return {
        "success": True,
        "data": [{"name": t["_id"], "count": t["count"]} for t in tags]
    }


@router.get("/filters")
async def get_filter_values():
    """Obtenir les valeurs possibles pour chaque filtre"""
    db = get_database()
    products = await db.products.find(
        {"is_active": True},
        {"tags": 1, "bedrooms": 1, "bathrooms": 1, "floors": 1,
         "foundation_type": 1, "has_garage": 1, "style": 1, "type_modele": 1}
    ).to_list(length=500)

    tags = set()
    styles = set()
    foundations = set()
    bedrooms = set()
    bathrooms = set()
    floors_set = set()
    categories = set()

    for p in products:
        if p.get("type_modele"):
            categories.add(p["type_modele"])
        for t in p.get("tags", []):
            tags.add(t)
        if p.get("style"):
            styles.add(p["style"])
        if p.get("foundation_type"):
            foundations.add(p["foundation_type"])
        if p.get("bedrooms") is not None:
            bedrooms.add(p["bedrooms"])
        if p.get("bathrooms") is not None:
            bathrooms.add(p["bathrooms"])
        if p.get("floors") is not None:
            floors_set.add(p["floors"])

    return {
        "success": True,
        "data": {
            "categories": sorted(categories),
            "tags": sorted(tags),
            "styles": sorted(styles),
            "foundations": sorted(foundations),
            "bedrooms": sorted(bedrooms),
            "bathrooms": sorted(bathrooms),
            "floors": sorted(floors_set),
        }
    }


# ==================== PANIER ====================

async def compute_cart(db, session_id: str) -> dict:
    """Panier avec les prix calculés par le serveur (variantes, options, taxes).
    Utilisé pour l'affichage ET pour le paiement : le client ne peut pas changer les prix."""
    cart = await db.carts.find_one({"session_id": session_id}) or {}
    enriched_items = []
    subtotal = 0
    for item in cart.get("items", []):
        if not ObjectId.is_valid(str(item.get("product_id"))):
            continue
        product = await db.products.find_one({"_id": ObjectId(item["product_id"]), "is_active": {"$ne": False}})
        if not product:
            continue

        variant = None
        if item.get("variant_id") and ObjectId.is_valid(str(item["variant_id"])):
            variant_doc = await db.variants.find_one({"_id": ObjectId(item["variant_id"]), "is_active": {"$ne": False}})
            if variant_doc:
                variant = serialize(variant_doc)

        selected_options = await options_choisies(db, item.get("selected_option_ids"), item["product_id"])
        options_total = sum(o["price"] for o in selected_options)

        unit_price = (variant or {}).get("price", product.get("price", 0)) or 0
        quantity = max(1, int(item.get("quantity", 1) or 1))
        item_total = (unit_price + options_total) * quantity
        subtotal += item_total

        enriched_items.append({
            "cart_item_id": item.get("cart_item_id"),
            "product_id": item["product_id"],
            "product_name": product.get("name", ""),
            "product_image": product.get("main_image", ""),
            "variant_id": item.get("variant_id"),
            "variant_name": variant.get("name", "") if variant else None,
            "selected_options": selected_options,
            "unit_price": unit_price,
            "options_total": options_total,
            "quantity": quantity,
            "item_total": item_total,
        })

    taxes = compute_taxes(subtotal)
    return {
        "items": enriched_items,
        "subtotal": round(subtotal, 2),
        "tps": taxes["tps"],
        "tvq": taxes["tvq"],
        "tax_amount": taxes["tax_amount"],
        "total": taxes["total"],
    }


@router.get("/cart/{session_id}")
async def get_cart(session_id: str):
    """Obtenir le panier d'un client"""
    return {"success": True, "data": await compute_cart(get_database(), session_id)}


@router.post("/cart/{session_id}/add")
async def add_to_cart(session_id: str, item: dict):
    """Ajouter un article au panier"""
    db = get_database()
    cart_item = {
        "cart_item_id": str(uuid.uuid4()),
        "product_id": item.get("product_id"),
        "variant_id": item.get("variant_id"),
        "selected_option_ids": item.get("selected_option_ids", []),
        "quantity": item.get("quantity", 1),
    }

    existing = await db.carts.find_one({"session_id": session_id})
    if existing:
        await db.carts.update_one(
            {"session_id": session_id},
            {"$push": {"items": cart_item}, "$set": {"updated_at": datetime.now(timezone.utc)}}
        )
    else:
        await db.carts.insert_one({
            "session_id": session_id,
            "items": [cart_item],
            "created_at": datetime.now(timezone.utc),
            "updated_at": datetime.now(timezone.utc),
        })

    return {"success": True, "message": "Article ajouté au panier", "cart_item_id": cart_item["cart_item_id"]}


@router.put("/cart/{session_id}/item/{cart_item_id}")
async def update_cart_item(session_id: str, cart_item_id: str, update: dict):
    """Modifier un article du panier (quantité)"""
    db = get_database()
    quantity = update.get("quantity", 1)
    if quantity < 1:
        await db.carts.update_one(
            {"session_id": session_id},
            {"$pull": {"items": {"cart_item_id": cart_item_id}}}
        )
    else:
        await db.carts.update_one(
            {"session_id": session_id, "items.cart_item_id": cart_item_id},
            {"$set": {"items.$.quantity": quantity, "updated_at": datetime.now(timezone.utc)}}
        )
    return {"success": True, "message": "Panier mis à jour"}


@router.delete("/cart/{session_id}/item/{cart_item_id}")
async def remove_from_cart(session_id: str, cart_item_id: str):
    """Retirer un article du panier"""
    db = get_database()
    await db.carts.update_one(
        {"session_id": session_id},
        {"$pull": {"items": {"cart_item_id": cart_item_id}}}
    )
    return {"success": True, "message": "Article retiré du panier"}


@router.delete("/cart/{session_id}")
async def clear_cart(session_id: str):
    """Vider le panier"""
    db = get_database()
    await db.carts.delete_one({"session_id": session_id})
    return {"success": True, "message": "Panier vidé"}
