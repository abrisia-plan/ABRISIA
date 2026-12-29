from fastapi import APIRouter, HTTPException, Depends, status
from typing import Optional, List
from datetime import datetime
from pydantic import BaseModel
import uuid
from database import get_database
from auth import require_admin, require_editor, require_equipe
import logging

logger = logging.getLogger(__name__)
router = APIRouter(tags=["content"])


def serialize_doc(doc):
    """Convert MongoDB document to JSON-serializable dict, excluding _id"""
    if doc is None:
        return None
    doc = dict(doc)
    if "_id" in doc:
        del doc["_id"]
    return doc


def serialize_docs(docs):
    """Convert list of MongoDB documents to JSON-serializable list"""
    return [serialize_doc(d) for d in docs]

# ============ MODÈLES ============

class ServicePrice(BaseModel):
    name: str
    description: Optional[str] = None
    price: str  # "600$" ou "Sur devis"
    category: Optional[str] = None
    is_active: bool = True
    order: int = 0

class FormOption(BaseModel):
    id: Optional[str] = None
    label: str
    description: Optional[str] = None
    is_active: bool = True
    order: int = 0

class PageContent(BaseModel):
    page_id: str  # "home", "about", "devis", etc.
    section_id: str  # "hero", "services", "process", etc.
    content: dict  # Contenu flexible (titre, texte, image, etc.)

# ============ SERVICES / PRIX ============

@router.get("/content/services")
async def get_services():
    """Obtenir tous les services/prix"""
    try:
        db = get_database()
        services = await db.services.find({"is_active": True}).sort("order", 1).to_list(length=100)
        
        # Si pas de services en DB, retourner les services par défaut
        if not services:
            default_services = [
                {"id": "plan-archi", "name": "Plans architecturaux", "description": "Plans de construction détaillés", "price": "600$", "category": "plans", "is_active": True, "order": 1},
                {"id": "plan-elect", "name": "Plans électriques", "description": "Schémas électriques complets", "price": "400$", "category": "plans", "is_active": True, "order": 2},
                {"id": "plan-3d", "name": "Modélisation 3D", "description": "Visualisation 3D de votre projet", "price": "500$", "category": "visuel", "is_active": True, "order": 3},
                {"id": "croquis", "name": "Croquis préliminaires", "description": "Premiers dessins de concept", "price": "200$", "category": "croquis", "is_active": True, "order": 4},
                {"id": "accompagnement", "name": "Accompagnement projet", "description": "Conseils et suivi personnalisé", "price": "Sur devis", "category": "service", "is_active": True, "order": 5},
            ]
            return {"success": True, "data": default_services}
        
        return {"success": True, "data": serialize_docs(services)}
    except Exception as e:
        logger.error(f"❌ Erreur récupération services: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/admin/content/services")
async def get_all_services_admin(current_user: dict = Depends(require_admin)):
    """Obtenir tous les services (admin) - incluant inactifs"""
    try:
        db = get_database()
        services = await db.services.find().sort("order", 1).to_list(length=100)
        return {"success": True, "data": serialize_docs(services)}
    except Exception as e:
        logger.error(f"❌ Erreur récupération services admin: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/admin/content/services")
async def create_service(service: ServicePrice, current_user: dict = Depends(require_admin)):
    """Créer un nouveau service/prix"""
    try:
        db = get_database()
        
        service_data = {
            "id": str(uuid.uuid4()),
            "name": service.name,
            "description": service.description,
            "price": service.price,
            "category": service.category,
            "is_active": service.is_active,
            "order": service.order,
            "created_at": datetime.utcnow(),
            "updated_at": datetime.utcnow()
        }
        
        await db.services.insert_one(service_data)
        logger.info(f"✅ Service créé: {service.name}")
        
        return {"success": True, "data": serialize_doc(service_data), "message": "Service créé"}
    except Exception as e:
        logger.error(f"❌ Erreur création service: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.put("/admin/content/services/{service_id}")
async def update_service(service_id: str, service: ServicePrice, current_user: dict = Depends(require_admin)):
    """Modifier un service/prix"""
    try:
        db = get_database()
        
        update_data = {
            "name": service.name,
            "description": service.description,
            "price": service.price,
            "category": service.category,
            "is_active": service.is_active,
            "order": service.order,
            "updated_at": datetime.utcnow()
        }
        
        result = await db.services.update_one(
            {"id": service_id},
            {"$set": update_data}
        )
        
        if result.modified_count == 0:
            raise HTTPException(status_code=404, detail="Service non trouvé")
        
        logger.info(f"✅ Service modifié: {service.name}")
        return {"success": True, "message": "Service modifié"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"❌ Erreur modification service: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.delete("/admin/content/services/{service_id}")
async def delete_service(service_id: str, current_user: dict = Depends(require_admin)):
    """Supprimer un service/prix"""
    try:
        db = get_database()
        result = await db.services.delete_one({"id": service_id})
        
        if result.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Service non trouvé")
        
        logger.info(f"✅ Service supprimé: {service_id}")
        return {"success": True, "message": "Service supprimé"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"❌ Erreur suppression service: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ============ CONTENU DES PAGES ============

@router.get("/content/pages/{page_id}")
async def get_page_content(page_id: str):
    """Obtenir le contenu d'une page"""
    try:
        db = get_database()
        sections = await db.page_content.find({"page_id": page_id}).to_list(length=50)
        
        # Convertir en dictionnaire par section
        content = {}
        for section in sections:
            content[section["section_id"]] = section.get("content", {})
        
        return {"success": True, "page_id": page_id, "content": content}
    except Exception as e:
        logger.error(f"❌ Erreur récupération contenu page: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.put("/admin/content/pages/{page_id}/{section_id}")
async def update_page_section(
    page_id: str, 
    section_id: str, 
    content: dict,
    current_user: dict = Depends(require_admin)
):
    """Modifier une section d'une page"""
    try:
        db = get_database()
        
        await db.page_content.update_one(
            {"page_id": page_id, "section_id": section_id},
            {
                "$set": {
                    "content": content,
                    "updated_at": datetime.utcnow(),
                    "updated_by": current_user["name"]
                },
                "$setOnInsert": {
                    "page_id": page_id,
                    "section_id": section_id,
                    "created_at": datetime.utcnow()
                }
            },
            upsert=True
        )
        
        logger.info(f"✅ Contenu modifié: {page_id}/{section_id}")
        return {"success": True, "message": "Contenu mis à jour"}
    except Exception as e:
        logger.error(f"❌ Erreur modification contenu: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ============ ÉTAPES DU PROCESSUS ============

@router.get("/content/process-steps")
async def get_process_steps():
    """Obtenir les étapes du processus"""
    try:
        db = get_database()
        steps = await db.process_steps.find({"is_active": True}).sort("order", 1).to_list(length=10)
        
        if not steps:
            # Retourner les étapes par défaut
            default_steps = [
                {"id": "1", "order": 1, "title": "Demandez votre devis", "description": "Remplissez le formulaire. Vous recevez tout de suite une confirmation par courriel.", "is_active": True},
                {"id": "2", "order": 2, "title": "Recevez votre devis", "description": "Votre devis par courriel dans les 24 heures ouvrables. Vous l'acceptez ou le refusez en ligne.", "is_active": True},
                {"id": "3", "order": 3, "title": "Signez et lancez le projet", "description": "Vous signez le contrat en ligne et payez le dépôt de 50 %.", "is_active": True},
                {"id": "4", "order": 4, "title": "Recevez vos plans", "description": "Un plan préliminaire, vos modifications, puis vos plans finaux.", "is_active": True},
            ]
            return {"success": True, "data": default_steps}
        
        return {"success": True, "data": serialize_docs(steps)}
    except Exception as e:
        logger.error(f"❌ Erreur récupération étapes: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.put("/admin/content/process-steps")
async def update_process_steps(steps: List[dict], current_user: dict = Depends(require_admin)):
    """Mettre à jour toutes les étapes du processus"""
    try:
        db = get_database()
        
        # Supprimer les anciennes étapes
        await db.process_steps.delete_many({})
        
        # Insérer les nouvelles
        for i, step in enumerate(steps):
            step_data = {
                "id": str(i + 1),
                "order": i + 1,
                "title": step.get("title", ""),
                "description": step.get("description", ""),
                "is_active": step.get("is_active", True),
                "updated_at": datetime.utcnow()
            }
            await db.process_steps.insert_one(step_data)
        
        logger.info(f"✅ Étapes mises à jour par {current_user['name']}")
        return {"success": True, "message": "Étapes mises à jour"}
    except Exception as e:
        logger.error(f"❌ Erreur mise à jour étapes: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ============ OPTIONS DU FORMULAIRE DE DEVIS ============

# Valeurs par défaut
DEFAULT_FORM_OPTIONS = {
    "plan_types": [
        {"id": "1", "label": "Plans techniques détaillés", "description": "Dimensions précises, détails construction, matériaux spécifiés", "is_active": True, "order": 1},
        {"id": "2", "label": "Représentation visuelle/esthétique", "description": "Images 3D, croquis, visualisation de votre maison de rêve", "is_active": True, "order": 2},
        {"id": "3", "label": "Les deux (technique + visuel)", "description": "Plans de construction ET visualisations", "is_active": True, "order": 3},
    ],
    "contact_methods": [
        {"id": "1", "label": "Par téléphone", "description": "Un appel pour discuter de votre projet", "is_active": True, "order": 1},
        {"id": "2", "label": "Par courriel", "description": "Une réponse écrite avec les documents utiles", "is_active": True, "order": 2},
        {"id": "3", "label": "Par texto", "description": "Un message texte à votre numéro de téléphone", "is_active": True, "order": 3},
        {"id": "4", "label": "Peu importe", "description": "Nous choisirons le moyen le plus pratique", "is_active": True, "order": 4},
    ],
    # Choix du carré bleu du formulaire de devis (modifiables dans l'admin)
    "types_projet": [{"id": str(i + 1), "label": n, "description": "", "is_active": True, "order": i + 1} for i, n in enumerate(
        ["Maison", "Chalet", "Mini-maison", "Mini-maison dans la cour", "Duplex, triplex ou quadruplex",
         "Garage"])],
    "fondations": [{"id": str(i + 1), "label": n, "description": "", "is_active": True, "order": i + 1} for i, n in enumerate(
        ["Sous-sol", "Sous-sol aménagé", "Rez-de-jardin", "Dalle sur sol", "Vide sanitaire", "Pieux", "À discuter"])],
    "architectural_styles": [
        {"id": "1", "label": "Moderne/Contemporain", "description": "", "is_active": True, "order": 1},
        {"id": "2", "label": "Traditionnel québécois", "description": "", "is_active": True, "order": 2},
        {"id": "3", "label": "Rustique/Chalet", "description": "", "is_active": True, "order": 3},
        {"id": "4", "label": "Minimaliste", "description": "", "is_active": True, "order": 4},
        {"id": "5", "label": "Industriel", "description": "", "is_active": True, "order": 5},
        {"id": "6", "label": "Scandinave", "description": "", "is_active": True, "order": 6},
        {"id": "7", "label": "Autre (à préciser)", "description": "", "is_active": True, "order": 7},
    ]
}

@router.get("/content/form-options")
async def get_form_options():
    """Obtenir les options du formulaire de devis"""
    try:
        db = get_database()
        
        result = {}
        for option_type in ["plan_types", "contact_methods", "architectural_styles", "types_projet", "fondations"]:
            options = await db.form_options.find({
                "option_type": option_type, 
                "is_active": True
            }).sort("order", 1).to_list(length=50)
            
            if not options:
                result[option_type] = DEFAULT_FORM_OPTIONS[option_type]
            else:
                result[option_type] = serialize_docs(options)
        
        return {"success": True, "data": result}
    except Exception as e:
        logger.error(f"❌ Erreur récupération options formulaire: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/admin/content/form-options/{option_type}")
async def get_form_options_admin(option_type: str, current_user: dict = Depends(require_admin)):
    """Obtenir les options d'un type pour l'admin"""
    try:
        db = get_database()
        options = await db.form_options.find({"option_type": option_type}).sort("order", 1).to_list(length=50)
        
        if not options and option_type in DEFAULT_FORM_OPTIONS:
            return {"success": True, "data": DEFAULT_FORM_OPTIONS[option_type]}
        
        return {"success": True, "data": serialize_docs(options)}
    except Exception as e:
        logger.error(f"❌ Erreur récupération options admin: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.put("/admin/content/form-options/{option_type}")
async def update_form_options(
    option_type: str, 
    options: List[dict],
    current_user: dict = Depends(require_admin)
):
    """Mettre à jour les options d'un type de formulaire"""
    try:
        db = get_database()
        
        # Supprimer les anciennes options de ce type
        await db.form_options.delete_many({"option_type": option_type})
        
        # Insérer les nouvelles
        for i, opt in enumerate(options):
            option_data = {
                "id": opt.get("id") or str(uuid.uuid4()),
                "option_type": option_type,
                "label": opt.get("label", ""),
                "description": opt.get("description", ""),
                "is_active": opt.get("is_active", True),
                "order": i + 1,
                "updated_at": datetime.utcnow()
            }
            await db.form_options.insert_one(option_data)
        
        logger.info(f"✅ Options {option_type} mises à jour par {current_user['name']}")
        return {"success": True, "message": f"Options {option_type} mises à jour"}
    except Exception as e:
        logger.error(f"❌ Erreur mise à jour options: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ============ CATÉGORIES D'INSPIRATION ============

DEFAULT_CATEGORIES = [
    {"id": "1", "name": "Maison unifamiliale", "description": "Inspirations pour résidences familiales complètes", "icon": "🏠", "is_visible": True, "order": 1},
    {"id": "2", "name": "Chalet", "description": "Inspirations pour chalets et maisons de campagne", "icon": "🏔️", "is_visible": True, "order": 2},
    {"id": "3", "name": "Mini-maison", "description": "Inspirations pour petits espaces optimisés", "icon": "🏡", "is_visible": True, "order": 3},
    {"id": "4", "name": "Extensions verrières solarium", "description": "Inspirations d'agrandissements lumineux", "icon": "🪟", "is_visible": True, "order": 4},
    {"id": "5", "name": "Autres dessins (ébénisterie)", "description": "Inspirations pour projets d'ébénisterie", "icon": "🪑", "is_visible": False, "order": 5},
    {"id": "6", "name": "Dessins techniques", "description": "Inspirations pour dessins techniques détaillés", "icon": "📐", "is_visible": False, "order": 6},
    {"id": "7", "name": "Dessins architecturaux", "description": "Inspirations architecturales", "icon": "🏛️", "is_visible": False, "order": 7},
]

@router.get("/content/categories")
async def get_visible_categories():
    """Obtenir les catégories visibles pour le site"""
    try:
        db = get_database()
        categories = await db.inspiration_categories.find({"is_visible": True}).sort("order", 1).to_list(length=50)
        
        if not categories:
            # Retourner seulement les catégories visibles par défaut
            return {"success": True, "data": [c for c in DEFAULT_CATEGORIES if c["is_visible"]]}
        
        return {"success": True, "data": serialize_docs(categories)}
    except Exception as e:
        logger.error(f"❌ Erreur récupération catégories: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/admin/content/categories")
async def get_all_categories_admin(current_user: dict = Depends(require_editor)):
    """Obtenir toutes les catégories pour l'admin"""
    try:
        db = get_database()
        categories = await db.inspiration_categories.find().sort("order", 1).to_list(length=50)
        
        if not categories:
            return {"success": True, "data": DEFAULT_CATEGORIES}
        
        return {"success": True, "data": serialize_docs(categories)}
    except Exception as e:
        logger.error(f"❌ Erreur récupération catégories admin: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.put("/admin/content/categories")
async def update_categories(categories: List[dict], current_user: dict = Depends(require_admin)):
    """Mettre à jour les catégories d'inspiration"""
    try:
        db = get_database()
        
        # Noms avant modification, pour renommer aussi la catégorie des projets
        old_names = {c.get("id"): c.get("name") async for c in db.inspiration_categories.find({}, {"id": 1, "name": 1})}

        # Supprimer les anciennes
        await db.inspiration_categories.delete_many({})
        
        # Insérer les nouvelles
        for i, cat in enumerate(categories):
            old_name = old_names.get(cat.get("id"))
            new_name = (cat.get("name") or "").strip()
            if old_name and new_name and old_name != new_name:
                await db.projects.update_many({"category": old_name}, {"$set": {"category": new_name}})
            cat_data = {
                "id": cat.get("id") or str(uuid.uuid4()),
                "name": cat.get("name", ""),
                "description": cat.get("description", ""),
                "icon": cat.get("icon", "📁"),
                "image": cat.get("image", ""),
                "is_visible": cat.get("is_visible", True),
                "order": i + 1,
                "updated_at": datetime.utcnow()
            }
            await db.inspiration_categories.insert_one(cat_data)
        
        logger.info(f"✅ Catégories mises à jour par {current_user['name']}")
        return {"success": True, "message": "Catégories mises à jour"}
    except Exception as e:
        logger.error(f"❌ Erreur mise à jour catégories: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ============ TÉMOIGNAGES ============

# Pas de témoignages par défaut : on n'affiche que de vrais avis de clients.

@router.get("/content/testimonials")
async def get_visible_testimonials():
    """Obtenir les témoignages visibles pour le site"""
    try:
        db = get_database()
        testimonials = await db.testimonials.find({"is_visible": True}).to_list(length=20)

        return {"success": True, "data": serialize_docs(testimonials)}
    except Exception as e:
        logger.error(f"❌ Erreur récupération témoignages: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/admin/testimonials")
async def get_all_testimonials_admin(current_user: dict = Depends(require_admin)):
    """Obtenir tous les témoignages pour l'admin"""
    try:
        db = get_database()
        testimonials = await db.testimonials.find().sort("created_at", -1).to_list(length=100)

        return {"success": True, "data": serialize_docs(testimonials)}
    except Exception as e:
        logger.error(f"❌ Erreur récupération témoignages admin: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/admin/testimonials")
async def create_testimonial(testimonial: dict, current_user: dict = Depends(require_admin)):
    """Créer un nouveau témoignage"""
    try:
        db = get_database()
        
        testimonial_data = {
            "id": str(uuid.uuid4()),
            "client_name": testimonial.get("client_name", ""),
            "client_location": testimonial.get("client_location", ""),
            "project_type": testimonial.get("project_type", ""),
            "rating": testimonial.get("rating", 5),
            "comment": testimonial.get("comment", ""),
            "is_visible": testimonial.get("is_visible", True),
            "created_at": datetime.utcnow(),
            "updated_at": datetime.utcnow()
        }
        
        await db.testimonials.insert_one(testimonial_data)
        logger.info(f"✅ Témoignage créé par {current_user['name']}")
        
        return {"success": True, "data": serialize_doc(testimonial_data), "message": "Témoignage créé"}
    except Exception as e:
        logger.error(f"❌ Erreur création témoignage: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.put("/admin/testimonials/{testimonial_id}")
async def update_testimonial(testimonial_id: str, testimonial: dict, current_user: dict = Depends(require_admin)):
    """Modifier un témoignage"""
    try:
        db = get_database()
        
        # Seuls les champs envoyés sont modifiés (ex. masquer sans effacer le texte)
        fields = ("client_name", "client_location", "project_type", "rating", "comment", "is_visible")
        update_data = {k: testimonial[k] for k in fields if k in testimonial}
        update_data["updated_at"] = datetime.utcnow()

        result = await db.testimonials.update_one(
            {"id": testimonial_id},
            {"$set": update_data}
        )
        if result.matched_count == 0:
            raise HTTPException(status_code=404, detail="Témoignage introuvable")
        
        logger.info(f"✅ Témoignage modifié: {testimonial_id}")
        return {"success": True, "message": "Témoignage modifié"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"❌ Erreur modification témoignage: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.delete("/admin/testimonials/{testimonial_id}")
async def delete_testimonial(testimonial_id: str, current_user: dict = Depends(require_admin)):
    """Supprimer un témoignage"""
    try:
        db = get_database()
        await db.testimonials.delete_one({"id": testimonial_id})
        
        logger.info(f"✅ Témoignage supprimé: {testimonial_id}")
        return {"success": True, "message": "Témoignage supprimé"}
    except Exception as e:
        logger.error(f"❌ Erreur suppression témoignage: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ============ PAGES LÉGALES ============

# Mots remplacés à l'affichage par les Paramètres du site (admin) :
# {nom_legal}, {neq}, {adresse}, {telephone}, {courriel}
DEFAULT_LEGAL_PAGES = {
    "mentions-legales": {
        "title": "Mentions légales",
        "content": """
## Propriétaire du site
**Nom commercial :** Abrisia Plan
**Exploité par :** {nom_legal}
**NEQ :** {neq}
**Adresse postale :** {adresse}
**Téléphone :** {telephone}
**Courriel :** {courriel}
**Domaine :** abrisia-plan.ca
**Activité :** dessin en bâtiment et conception de plans résidentiels, Saguenay–Lac-Saint-Jean, Québec

## Propriété intellectuelle
L'ensemble du contenu de ce site (textes, images, plans, logos, design) est la propriété d'Abrisia Plan. Toute reproduction, totale ou partielle, est interdite sans autorisation écrite préalable.

## Nature des services
Abrisia Plan offre un service de dessin en bâtiment. Abrisia Plan n'est pas une firme d'architectes et n'utilise pas ce titre, et n'est pas une firme d'ingénieurs. Nos plans visent les bâtiments que la Loi sur les architectes permet de concevoir sans architecte ; lorsque la loi ou la municipalité l'exige, l'intervention d'un architecte, d'un ingénieur ou d'un technologue professionnel est requise.

## Vente et paiement
Les conditions de vente (prix, paiement, livraison, annulation, licence des plans) sont décrites à la page Conditions de vente.

## Loi applicable
Les présentes mentions légales sont régies par les lois du Québec et les lois fédérales du Canada qui s'y appliquent.
"""
    },
    "conditions-de-vente": {
        "title": "Conditions de vente",
        "content": """
## 1. Qui nous sommes
Le site abrisia-plan.ca est exploité par {nom_legal} (NEQ {neq}), {adresse}, {courriel}, {telephone}.

## 2. Ce que nous vendons
Abrisia Plan conçoit et vend des plans de construction résidentielle : plans de modèles existants (Collection) et plans adaptés à un projet (sur mesure). Le contenu de chaque forfait est décrit sur sa page avant l'achat, et dans le devis pour un plan fait pour votre projet.

Abrisia Plan n'est pas une firme d'architectes et n'utilise pas ce titre. Nos plans visent les bâtiments que la Loi sur les architectes permet de concevoir sans architecte. Si votre projet dépasse ces seuils, ou si votre municipalité exige des plans scellés (architecte, ingénieur ou technologue professionnel), ces services ne sont pas inclus.

## 3. Prix et paiement
Les prix sont en dollars canadiens, sans taxes.
Le paiement se fait par carte de crédit (page de paiement sécurisée ; Abrisia Plan ne voit et ne conserve jamais votre numéro de carte) ou par virement Interac. Pour la Collection, le paiement se fait au moment de la commande. Pour un plan fait pour votre projet (Plan pour permis, Plan complet ou Sur mesure), un dépôt de 50 % (ou le prix complet) est payé à la signature du contrat, et le solde à l'approbation du plan, avant la remise des plans finaux. Une confirmation écrite vous est envoyée par courriel.

## 4. Livraison
Les plans sont livrés en format numérique (PDF) à l'adresse courriel fournie. Pour un plan fait pour votre projet, les plans finaux sont envoyés dans un délai d'un jour ouvrable après la réception du paiement du solde. Pour un modèle de la Collection, les plans sont envoyés dans un délai d'un jour ouvrable après la réception du paiement. En cas de retard, nous vous avisons par courriel.

## 5. Annulation et remboursement
**Plan fait pour votre projet :** vous pouvez annuler sans frais avant le début de la conception. Après, nous remboursons le montant payé moins la valeur du travail déjà fait (Code civil du Québec, art. 2125 et 2129). Une fois les plans finaux livrés, aucun remboursement n'est possible.
**Modèles de la Collection :** les plans d'un modèle existant sont des fichiers numériques ; ils ne sont pas remboursables une fois envoyés, sauf erreur de notre part.
Dans tous les cas, vos droits prévus à la Loi sur la protection du consommateur demeurent.

## 6. Licence d'utilisation des plans
Abrisia Plan demeure propriétaire des droits d'auteur sur tous ses plans. L'achat vous donne le droit de construire **une seule** habitation, à une seule adresse. Vous pouvez faire des copies pour votre entrepreneur, votre municipalité et vos fournisseurs, pour ce projet seulement.
Il est interdit de revendre, partager, publier ou réutiliser les plans pour un autre bâtiment sans une nouvelle licence.

## 7. Votre responsabilité et la nôtre
Avant de construire, vous devez faire vérifier les plans par votre municipalité et obtenir le permis de construction. Vous êtes responsable de vérifier leur conformité avec le règlement municipal, les caractéristiques du terrain (sol, pente, marges) et les exigences de votre entrepreneur.
Les structures, fondations et calculs de charge peuvent exiger un ingénieur. Dans la mesure permise par la loi, Abrisia Plan n'est pas responsable des dommages causés par une modification des plans faite par un tiers ou par une construction non conforme aux plans. Les plans préliminaires ne peuvent pas être utilisés pour une construction.

## 8. Renseignements personnels
Nous traitons vos renseignements selon notre Politique de confidentialité.

## 9. Lois applicables
Ces conditions sont régies par les lois du Québec. Pour toute question ou plainte, écrivez à {courriel}.
"""
    },
    "politique-confidentialite": {
        "title": "Politique de confidentialité",
        "content": """
# Politique de confidentialité

Abrisia Plan respecte la Loi sur la protection des renseignements personnels dans le secteur privé du Québec (Loi 25).

## Responsable de la protection des renseignements personnels
La responsable de la protection de vos renseignements personnels est **la propriétaire d'Abrisia Plan**. Vous pouvez la joindre à {courriel} ou par le formulaire de contact du site.

## Renseignements recueillis
Nous recueillons seulement les renseignements que vous nous donnez dans nos formulaires (demande de devis, contact, Espace Pro, commande, candidature) ou à notre assistant virtuel :
- nom et prénom;
- adresse courriel et numéro de téléphone;
- adresse du projet et description de votre projet;
- fichiers que vous joignez (photos, croquis, plans, certificat de localisation);
- pour une candidature : votre CV.

## Utilisation
Vos renseignements servent uniquement à :
- répondre à votre demande et préparer votre devis;
- réaliser vos plans, vous contacter au sujet de votre projet ou de votre commande, et vous facturer;
- assurer le suivi de nos clients.

Nous ne vendons jamais vos renseignements. Nous ne voyons jamais votre numéro de carte : le paiement par carte est traité par Stripe.

## Fournisseurs de services
Pour faire fonctionner le site, vos renseignements sont traités par des fournisseurs de confiance, uniquement pour les besoins décrits ci-dessus :
- hébergement du site et de ses données (Vercel, Render, MongoDB);
- stockage des fichiers joints (Cloudflare R2);
- envoi des courriels (Resend);
- paiement par carte (Stripe);
- assistant virtuel du site (service d'intelligence artificielle) : les messages écrits à l'assistant, y compris les coordonnées que vous choisissez de lui donner, lui sont transmis. Ne lui confiez pas de renseignements sensibles.

Certains de ces fournisseurs conservent les données à l'extérieur du Québec, notamment aux États-Unis. Nous avons évalué qu'ils offrent une protection adéquate des renseignements.

## Fichiers joints aux demandes de devis
Les fichiers joints à une demande de devis sont conservés de façon sécurisée (Cloudflare R2 ou notre base de données MongoDB), avec votre dossier, le temps de réaliser votre projet. Seules les personnes qui travaillent sur votre dossier y ont accès.

## Conservation
Nous conservons vos renseignements le temps nécessaire pour réaliser votre projet et assurer son suivi. Les factures et documents de facturation sont conservés 6 ans, comme l'exigent les lois fiscales. Le reste est ensuite supprimé ou anonymisé.

## Témoins (cookies)
Ce site utilise des témoins pour son bon fonctionnement. Vous pouvez les désactiver dans les paramètres de votre navigateur.

## Statistiques de visite
Nous mesurons la fréquentation du site de façon anonyme (pages vues, provenance des visites, type d'appareil, pays), sans témoin et sans vous identifier. Ces statistiques servent uniquement à améliorer le site.

## Vos droits
Vous pouvez en tout temps demander d'accéder à vos renseignements, de les corriger ou de les supprimer, ou retirer votre consentement. Écrivez à {courriel} : nous vous répondrons dans un délai de 30 jours. Si notre réponse ne vous satisfait pas, vous pouvez vous adresser à la Commission d'accès à l'information du Québec.

## En cas d'incident
Si un incident de confidentialité présente un risque de préjudice sérieux, nous avisons les personnes touchées et la Commission d'accès à l'information.

## Contact
Pour toute question concernant cette politique, écrivez à {courriel} ou utilisez le formulaire de contact.
"""
    }
}


async def _remplir_legal(db, texte: str) -> str:
    """Remplace {nom_legal}, {neq}, {adresse}, {telephone} et {courriel} par les Paramètres du site."""
    try:
        from routes.cms import _load_site_settings
        reglages = await _load_site_settings(db) or {}
    except Exception:
        reglages = {}
    courriel = reglages.get("contact_email") or ""
    if not courriel or "gmail" in courriel:
        courriel = "contact@abrisia-plan.ca"  # un seul courriel public partout
    valeurs = {
        "nom_legal": reglages.get("legal_name") or "Abrisia Plan, entreprise individuelle",
        "neq": reglages.get("neq") or "immatriculation en cours",
        "adresse": reglages.get("postal_address") or "Saguenay–Lac-Saint-Jean, Québec",
        "telephone": reglages.get("contact_phone") or "par courriel",
        "courriel": courriel,
    }
    for cle, valeur in valeurs.items():
        texte = texte.replace("{" + cle + "}", str(valeur))
    return texte.replace("abrisia0plan@gmail.com", courriel)


@router.get("/content/legal/{page_id}")
async def get_legal_page(page_id: str):
    """Obtenir le contenu d'une page légale"""
    try:
        db = get_database()
        page = await db.legal_pages.find_one({"page_id": page_id})
        
        if not page and page_id in DEFAULT_LEGAL_PAGES:
            page = DEFAULT_LEGAL_PAGES[page_id]
        if not page:
            raise HTTPException(status_code=404, detail="Page non trouvée")
        return {"success": True, "data": {"title": page["title"], "content": await _remplir_legal(db, page["content"])}}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"❌ Erreur récupération page légale: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/admin/legal-pages")
async def get_all_legal_pages_admin(current_user: dict = Depends(require_admin)):
    """Obtenir toutes les pages légales pour l'admin"""
    try:
        db = get_database()
        pages = await db.legal_pages.find().to_list(length=10)
        
        # Fusionner avec les défauts
        result = {}
        for page_id, default_content in DEFAULT_LEGAL_PAGES.items():
            db_page = next((p for p in pages if p.get("page_id") == page_id), None)
            if db_page:
                result[page_id] = {"title": db_page["title"], "content": db_page["content"]}
            else:
                result[page_id] = default_content
        
        return {"success": True, "data": result}
    except Exception as e:
        logger.error(f"❌ Erreur récupération pages légales admin: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.put("/admin/legal-pages/{page_id}")
async def update_legal_page(page_id: str, content: dict, current_user: dict = Depends(require_admin)):
    """Mettre à jour une page légale"""
    try:
        db = get_database()
        
        await db.legal_pages.update_one(
            {"page_id": page_id},
            {
                "$set": {
                    "title": content.get("title", ""),
                    "content": content.get("content", ""),
                    "updated_at": datetime.utcnow(),
                    "updated_by": current_user["name"]
                },
                "$setOnInsert": {
                    "page_id": page_id,
                    "created_at": datetime.utcnow()
                }
            },
            upsert=True
        )
        
        logger.info(f"✅ Page légale {page_id} mise à jour par {current_user['name']}")
        return {"success": True, "message": "Page mise à jour"}
    except Exception as e:
        logger.error(f"❌ Erreur mise à jour page légale: {e}")
        raise HTTPException(status_code=500, detail=str(e))



# ============ PLAN OPTIONS (Prix du Devis) ============

DEFAULT_PLAN_OPTIONS = [
    {"id": "fondation", "name": "Plan de fondation", "price": "300$", "description": "", "category": "plans", "is_active": True, "order": 0},
    {"id": "architecture", "name": "Plan architectural complet", "price": "800$", "description": "", "category": "plans", "is_active": True, "order": 1},
    {"id": "plomberie", "name": "Plan de plomberie (inclut évacuation)", "price": "400$", "description": "", "category": "plans", "is_active": True, "order": 3},
    {"id": "electricite", "name": "Plan électrique", "price": "450$", "description": "", "category": "plans", "is_active": True, "order": 4},
    {"id": "ventilation", "name": "Plan de ventilation", "price": "350$", "description": "", "category": "plans", "is_active": True, "order": 5},
    {"id": "mini-maison-complete", "name": "Mini-maison complète (plans + détails)", "price": "800$", "description": "Plans architecturaux et techniques pour mini-maison", "category": "projets", "is_active": True, "order": 6},
    {"id": "chalet-complet", "name": "Chalet complet (plans + détails)", "price": "1200$", "description": "Plans architecturaux et techniques pour chalet quatre saisons", "category": "projets", "is_active": True, "order": 7},
    {"id": "maison-complete", "name": "Maison résidentielle complète", "price": "1500$", "description": "Plans architecturaux et techniques pour maison familiale", "category": "projets", "is_active": True, "order": 8},
    {"id": "abri-garage", "name": "Abris/garage/gazebo/galerie/coin cuisine extérieur", "price": "400$", "description": "Plans pour structures extérieures et espaces de vie outdoor", "category": "projets", "is_active": True, "order": 9},
    {"id": "accompagnement", "name": "Calculs de matériaux", "price": "Sur devis", "description": "Liste de matériaux et estimation des quantités pour votre projet", "category": "services", "is_active": True, "order": 10},
    {"id": "ebenisterie", "name": "Ébénisterie sur mesure", "price": "Sur devis", "description": "Conception et plans pour meubles et aménagements personnalisés", "category": "services", "is_active": True, "order": 11},
    {"id": "autre", "name": "Autre (à préciser dans les notes)", "price": "Sur devis", "description": "Projet spécialisé ou besoins particuliers - décrivez vos besoins", "category": "services", "is_active": True, "order": 12},
]


@router.get("/plan-options")
async def get_plan_options_public():
    """Obtenir les options de plans (public - pour le formulaire de devis)"""
    try:
        db = get_database()
        # Les options d'origine ne sont ajoutées qu'au tout premier lancement :
        # une option masquée dans l'admin ne revient jamais toute seule.
        if await db.plan_options.count_documents({}) == 0:
            await db.plan_options.insert_many([dict(o) for o in DEFAULT_PLAN_OPTIONS])
        options = await db.plan_options.find({"is_active": True}, {"_id": 0}).sort("order", 1).to_list(length=None)
        return {"success": True, "data": options}
    except Exception as e:
        logger.error(f"Erreur plan options: {e}")
        return {"success": False, "data": []}


@router.get("/admin/plan-options")
async def get_plan_options_admin(current_user: dict = Depends(require_admin)):
    """Obtenir toutes les options de plans (admin)"""
    try:
        db = get_database()
        options = await db.plan_options.find({}, {"_id": 0}).sort("order", 1).to_list(length=None)
        if not options:
            await db.plan_options.insert_many([dict(o) for o in DEFAULT_PLAN_OPTIONS])
            options = DEFAULT_PLAN_OPTIONS
        return {"success": True, "data": options}
    except Exception as e:
        logger.error(f"Erreur admin plan options: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/admin/plan-options/{option_id}")
async def update_plan_option(option_id: str, data: dict, current_user: dict = Depends(require_admin)):
    """Modifier une option de plan (admin)"""
    try:
        db = get_database()
        update_fields = {}
        for key in ["name", "price", "description", "contenu", "category", "is_active", "order"]:
            if key in data:
                update_fields[key] = data[key]
        
        result = await db.plan_options.update_one(
            {"id": option_id},
            {"$set": update_fields}
        )
        if result.matched_count == 0:
            raise HTTPException(status_code=404, detail="Option non trouvée")
        return {"success": True, "message": "Option mise à jour"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Erreur update plan option: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/admin/plan-options")
async def create_plan_option(data: dict, current_user: dict = Depends(require_admin)):
    """Créer une nouvelle option de plan (admin)"""
    try:
        db = get_database()
        option_id = data.get("id") or str(uuid.uuid4())[:8]
        new_option = {
            "id": option_id,
            "name": data.get("name", ""),
            "price": data.get("price", "Sur devis"),
            "description": data.get("description", ""),
            "contenu": data.get("contenu", ""),
            "category": data.get("category", "plans"),
            "is_active": data.get("is_active", True),
            "order": data.get("order", 99),
        }
        await db.plan_options.insert_one(new_option)
        return {"success": True, "message": "Option créée", "id": option_id}
    except Exception as e:
        logger.error(f"Erreur create plan option: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/admin/plan-options/{option_id}")
async def delete_plan_option(option_id: str, current_user: dict = Depends(require_admin)):
    """Supprimer une option de plan (admin)"""
    try:
        db = get_database()
        result = await db.plan_options.delete_one({"id": option_id})
        if result.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Option non trouvée")
        return {"success": True, "message": "Option supprimée"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Erreur delete plan option: {e}")
        raise HTTPException(status_code=500, detail=str(e))



# ============ SERVICES ACCUEIL (Homepage Service Cards) ============

# Prix laissés vides : les tarifs ne sont pas encore fixés (modifiables dans « Services accueil »).
DEFAULT_HOMEPAGE_SERVICES = [
    {"id": "mini-maisons", "name": "Mini-maisons", "description": "Habitations compactes sur fondations permanentes, optimisées pour le confort.", "price": "", "icon": "Home", "devis_category": "Mini-maison", "is_active": True, "order": 0},
    {"id": "chalets", "name": "Chalets", "description": "Refuges quatre saisons, confortables été comme hiver.", "price": "", "icon": "Mountain", "devis_category": "Chalet", "is_active": True, "order": 1},
    {"id": "maisons", "name": "Maisons résidentielles", "description": "Maisons familiales, de plain-pied ou à étages.", "price": "", "icon": "Building", "devis_category": "Maison residentielle", "is_active": True, "order": 2},
    {"id": "abris-garages", "name": "Abris et garages", "description": "Structures utilitaires pour le rangement et la protection.", "price": "", "icon": "Shield", "devis_category": "Abris/garage", "is_active": True, "order": 4},
    {"id": "ebenisterie", "name": "Ébénisterie sur mesure", "description": "Conception et plans de meubles et d'aménagements personnalisés.", "price": "", "icon": "Ruler", "devis_category": "Ebenisterie", "is_active": True, "order": 5},
]


@router.get("/homepage-services")
async def get_homepage_services_public():
    """Services affiches sur la page d'accueil (public)"""
    try:
        db = get_database()
        # Les services d'origine ne sont ajoutés qu'au tout premier lancement :
        # si tous les services sont masqués dans l'admin, l'accueil n'en montre aucun.
        if await db.homepage_services.count_documents({}) == 0:
            await db.homepage_services.insert_many([dict(s) for s in DEFAULT_HOMEPAGE_SERVICES])
        services = await db.homepage_services.find({"is_active": True}, {"_id": 0}).sort("order", 1).to_list(length=None)
        return {"success": True, "data": services}
    except Exception as e:
        logger.error(f"Erreur homepage services: {e}")
        return {"success": False, "data": []}


@router.get("/admin/homepage-services")
async def get_homepage_services_admin(current_user: dict = Depends(require_admin)):
    """Tous les services de la page d'accueil (admin)"""
    try:
        db = get_database()
        services = await db.homepage_services.find({}, {"_id": 0}).sort("order", 1).to_list(length=None)
        if not services:
            await db.homepage_services.insert_many([dict(s) for s in DEFAULT_HOMEPAGE_SERVICES])
            services = DEFAULT_HOMEPAGE_SERVICES
        return {"success": True, "data": services}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/admin/homepage-services/{service_id}")
async def update_homepage_service(service_id: str, data: dict, current_user: dict = Depends(require_admin)):
    """Modifier un service de l'accueil"""
    try:
        db = get_database()
        update_fields = {}
        for key in ["name", "description", "price", "icon", "devis_category", "is_active", "order"]:
            if key in data:
                update_fields[key] = data[key]
        result = await db.homepage_services.update_one({"id": service_id}, {"$set": update_fields})
        if result.matched_count == 0:
            raise HTTPException(status_code=404, detail="Service non trouve")
        return {"success": True, "message": "Service mis à jour"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/admin/homepage-services")
async def create_homepage_service(data: dict, current_user: dict = Depends(require_admin)):
    """Creer un service pour l'accueil"""
    try:
        db = get_database()
        service_id = data.get("id") or str(uuid.uuid4())[:8]
        new_service = {
            "id": service_id,
            "name": data.get("name", ""),
            "description": data.get("description", ""),
            "price": data.get("price", "Sur devis"),
            "icon": data.get("icon", "FileText"),
            "devis_category": data.get("devis_category", ""),
            "is_active": data.get("is_active", True),
            "order": data.get("order", 99),
        }
        await db.homepage_services.insert_one(new_service)
        return {"success": True, "message": "Service créé", "id": service_id}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/admin/homepage-services/{service_id}")
async def delete_homepage_service(service_id: str, current_user: dict = Depends(require_admin)):
    """Supprimer un service de l'accueil"""
    try:
        db = get_database()
        result = await db.homepage_services.delete_one({"id": service_id})
        if result.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Service non trouve")
        return {"success": True, "message": "Service supprime"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ============ TARIFS CALCULATEUR ============

DEFAULT_CALCULATOR_RATES = [
    {"project_type": "Maison unifamiliale", "rate": 3.50, "unit": "$/pi²"},
    {"project_type": "Mini-maison", "rate": 4.00, "unit": "$/pi²"},
    {"project_type": "Chalet", "rate": 3.75, "unit": "$/pi²"},
    {"project_type": "Agrandissement", "rate": 4.25, "unit": "$/pi²"},
    {"project_type": "Garage", "rate": 2.50, "unit": "$/pi²"},
    {"project_type": "Ébénisterie", "rate": 0, "unit": "Sur devis"},
]


@router.get("/calculator-rates")
async def get_calculator_rates():
    """Obtenir les tarifs du calculateur (public)"""
    db = get_database()
    doc = await db.site_settings.find_one({"key": "calculator_rates"})
    if doc and doc.get("rates"):
        return {"success": True, "data": doc["rates"]}
    return {"success": True, "data": DEFAULT_CALCULATOR_RATES}


class RateUpdate(BaseModel):
    project_type: str
    rate: float
    unit: str = "$/pi²"


@router.put("/calculator-rates", dependencies=[Depends(require_admin)])
async def update_calculator_rates(rates: List[RateUpdate]):
    """Mettre à jour les tarifs du calculateur (admin)"""
    db = get_database()
    rates_data = [r.dict() for r in rates]
    await db.site_settings.update_one(
        {"key": "calculator_rates"},
        {"$set": {"key": "calculator_rates", "rates": rates_data}},
        upsert=True,
    )
    return {"success": True, "message": "Tarifs mis à jour", "data": rates_data}


# ============ GRILLE DE PRIX : type de construction × forfait, ajustement selon les étages ============
# Tant que la grille n'est pas enregistrée dans l'admin, le calculateur du site garde son
# fonctionnement d'avant (tarif général) : rien ne change pour les clients.

FORFAITS_GRILLE = ("permis", "complet", "sur_mesure")
TYPES_GRILLE_DEFAUT = ["Maison unifamiliale", "Mini-maison", "Mini-maison dans la cour (UHA)",
                       "Chalet", "Agrandissement", "Garage"]


async def _grille_par_defaut(db) -> dict:
    doc = await db.site_settings.find_one({"key": "calculator_rates"})
    rates = (doc or {}).get("rates") or DEFAULT_CALCULATOR_RATES
    general = next((r.get("rate") for r in rates if (r.get("rate") or 0) > 0), 3.5)
    return {
        "configuree": False,
        "types": [{"type": t, "tarifs": {f: general for f in FORFAITS_GRILLE}} for t in TYPES_GRILLE_DEFAUT],
        "etages": {"1.25": 0, "1.5": 0, "2": 0, "3": 0, "sous_sol": 0},
        "minimums": {f: 1000 for f in FORFAITS_GRILLE},
        "bases": {f: 0 for f in FORFAITS_GRILLE},
        "maximums": {f: 0 for f in FORFAITS_GRILLE},
    }


@router.get("/grille-prix")
async def get_grille_prix():
    """Grille de prix du calculateur (public)"""
    db = get_database()
    doc = await db.site_settings.find_one({"key": "grille_prix"})
    if doc and doc.get("grille"):
        return {"success": True, "data": {**doc["grille"], "configuree": True}}
    return {"success": True, "data": await _grille_par_defaut(db)}


class TypeGrille(BaseModel):
    type: str
    tarifs: dict
    surface_max: Optional[float] = None  # ex. mini-maison dans la cour : surface permise


class GrillePrix(BaseModel):
    types: List[TypeGrille]
    etages: dict = {}
    minimums: dict = {}
    bases: dict = {}
    maximums: dict = {}


def _montant(value, maximum) -> float:
    try:
        v = float(value)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Un prix de la grille n'est pas un nombre.")
    if v < 0 or v > maximum:
        raise HTTPException(status_code=400, detail=f"Un prix de la grille est hors limites (0 à {maximum}).")
    return round(v, 2)


@router.put("/admin/grille-prix", dependencies=[Depends(require_admin)])
async def update_grille_prix(grille: GrillePrix):
    """Enregistre la grille de prix (admin)"""
    if not grille.types or len(grille.types) > 30:
        raise HTTPException(status_code=400, detail="La grille doit avoir entre 1 et 30 types de construction.")
    types = []
    for t in grille.types:
        nom = t.type.strip()[:80]
        if not nom:
            raise HTTPException(status_code=400, detail="Chaque type de construction doit avoir un nom.")
        ligne = {"type": nom, "tarifs": {f: _montant(t.tarifs.get(f, 0), 500) for f in FORFAITS_GRILLE}}
        if t.surface_max not in (None, "", 0):
            ligne["surface_max"] = _montant(t.surface_max, 100000)
        types.append(ligne)
    data = {
        "types": types,
        "etages": {e: _montant(grille.etages.get(e, 0), 200) for e in ("1.25", "1.5", "2", "3", "sous_sol")},
        "minimums": {f: _montant(grille.minimums.get(f, 0), 100000) for f in FORFAITS_GRILLE},
        # Prix de base du forfait, ajouté au prix au pied carré
        "bases": {f: _montant(grille.bases.get(f, 0), 100000) for f in FORFAITS_GRILLE},
        # Prix maximum du forfait (0 = pas de maximum)
        "maximums": {f: _montant(grille.maximums.get(f, 0), 100000) for f in FORFAITS_GRILLE},
    }
    await get_database().site_settings.update_one(
        {"key": "grille_prix"}, {"$set": {"key": "grille_prix", "grille": data}}, upsert=True)
    return {"success": True, "message": "Grille de prix enregistrée", "data": {**data, "configuree": True}}


# ---------- Prix des matériaux du calculateur (lecture : équipe ; modification : admin seulement) ----------

class PrixMateriaux(BaseModel):
    prix: dict


@router.get("/admin/prix-materiaux", dependencies=[Depends(require_equipe)])
async def get_prix_materiaux():
    """Prix des matériaux enregistrés dans l'admin (vide = prix du marché par défaut du site)"""
    doc = await get_database().site_settings.find_one({"key": "prix_materiaux"})
    return {"success": True, "data": (doc or {}).get("prix") or {}}


@router.put("/admin/prix-materiaux", dependencies=[Depends(require_admin)])
async def update_prix_materiaux(body: PrixMateriaux):
    """Enregistre les prix des matériaux (admin)"""
    if len(body.prix) > 60:
        raise HTTPException(status_code=400, detail="Trop de prix.")
    prix = {}
    for cle, valeur in body.prix.items():
        cle = str(cle).strip()[:40]
        if not cle.isalnum():
            raise HTTPException(status_code=400, detail="Nom de matériau invalide.")
        prix[cle] = _montant(str(valeur).replace(",", "."), 100000)
    await get_database().site_settings.update_one(
        {"key": "prix_materiaux"}, {"$set": {"key": "prix_materiaux", "prix": prix}}, upsert=True)
    return {"success": True, "message": "Prix enregistrés", "data": prix}
