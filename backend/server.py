from fastapi import FastAPI, APIRouter
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import os
import logging
from pathlib import Path
from dotenv import load_dotenv

# Charger les variables d'environnement
load_dotenv()

# Configuration du logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# Imports des modules
from database import connect_to_mongo, close_mongo_connection, get_database
from routes import auth, devis, designers, projects, cms, ecommerce, employees, reviews, content, payments, collection, chatbot, zoho, pro_contact, fichiers, contact, stats, robots, agenda, branchements, comptable, partenaires, atelier, modifications

# Lifespan manager pour la DB
@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    await connect_to_mongo()
    from auth import charger_cle
    await charger_cle()
    import email_texts
    await email_texts.load()
    import file_storage
    logger.info(f"Stockage des fichiers : {'Cloudflare R2' if file_storage.USE_R2 else 'MongoDB'} ({file_storage.MAX_FILE_MB} Mo max par fichier)")
    logger.info("Application demarree")
    # Les robots font leur tour toutes les 5 minutes (courriels programmés du matin, nouvelles demandes)
    import asyncio

    async def boucle_robots():
        while True:
            await asyncio.sleep(300)
            try:
                await robots.reveil_robots(get_database())
            except Exception as e:
                logger.error(f"Tour des robots : {e}")
    tache_robots = asyncio.create_task(boucle_robots())
    yield
    tache_robots.cancel()
    # Shutdown
    await close_mongo_connection()
    logger.info("🛑 Application arrêtée")

# Créer l'application FastAPI
app = FastAPI(
    title="Abrisia Plan API",
    description="API pour le site web Abrisia Plan - Services de dessin architectural",
    version="1.0.0",
    lifespan=lifespan
)

# Configuration CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # En production, spécifier les domaines autorisés
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Créer le router principal avec préfixe /api
api_router = APIRouter(prefix="/api")

# Routes d'authentification
api_router.include_router(auth.router)

# Routes des devis
api_router.include_router(devis.router)

# Routes des dessinateurs
api_router.include_router(designers.router)

# Routes des projets
api_router.include_router(projects.router)

# Routes CMS (Content Management System)
api_router.include_router(cms.router)

# Routes navigation publique
api_router.include_router(cms.public_router)
api_router.include_router(cms.site_public_router)

# Routes e-commerce
api_router.include_router(ecommerce.router)

# Routes employés
api_router.include_router(employees.router)

# Routes avis/reviews
api_router.include_router(reviews.router)

# Routes contenu/CMS
api_router.include_router(content.router)

# Routes paiements Stripe
api_router.include_router(payments.router)
api_router.include_router(modifications.router)
api_router.include_router(collection.router, prefix="/collection")

# Routes chatbot IA
api_router.include_router(chatbot.router, prefix="/chatbot")

# Routes Zoho CRM
api_router.include_router(zoho.router, prefix="/zoho")
api_router.include_router(branchements.router)
api_router.include_router(comptable.router)

# Téléchargement des fichiers stockés (pièces jointes, etc.)
api_router.include_router(fichiers.router)

# Formulaire de contact
api_router.include_router(contact.router)

# Routes contact entrepreneur (Espace Pro)
api_router.include_router(pro_contact.router)

# Tableau de bord, visiteurs et rapports annuels
api_router.include_router(stats.router)

# Robots (Robot Vendeur, journal, À approuver)
api_router.include_router(robots.router)

# Agenda et rappels de l'équipe
api_router.include_router(agenda.router)

# Espace Pro dans l'admin : suivi des partenaires entrepreneurs
api_router.include_router(partenaires.router)

# Abrisia Atelier : l'application de dessin, dans l'admin
api_router.include_router(atelier.router)

# Inclure le router principal dans l'app
app.include_router(api_router)

# Servir les fichiers statiques (images uploadées - rétrocompatibilité)
uploads_dir = Path("/tmp/uploads")
uploads_dir.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(uploads_dir)), name="uploads")

# Endpoint pour servir les fichiers depuis Emergent Object Storage
from fastapi.responses import Response as FastAPIResponse
from object_storage import get_object as storage_get_object

@app.get("/api/files/{filename}")
async def serve_file(filename: str):
    """Sert un fichier depuis le cloud storage, avec fallback local"""
    # D'abord essayer le cloud storage
    for prefix in ["abrisia-plan/images/", "abrisia-plan/media/"]:
        try:
            data, content_type = storage_get_object(f"{prefix}{filename}")
            return FastAPIResponse(content=data, media_type=content_type)
        except Exception:
            continue
    
    # Fallback: fichier local
    local_path = uploads_dir / filename
    if local_path.exists():
        import mimetypes
        mime = mimetypes.guess_type(str(local_path))[0] or "application/octet-stream"
        return FastAPIResponse(content=local_path.read_bytes(), media_type=mime)
    
    from fastapi import HTTPException as HTTPExc
    raise HTTPExc(status_code=404, detail="Fichier non trouvé")

# Route de santé
@app.get("/health")
async def health_check():
    """Vérification de l'état de l'API"""
    return {
        "status": "ok",
        "message": "Abrisia Plan API is running",
        "version": "1.0.0"
    }

# Sitemap dynamique
@app.get("/api/sitemap.xml")
async def dynamic_sitemap():
    """Générer un sitemap XML dynamique avec tous les kits actifs"""
    from datetime import datetime
    db = get_database()
    
    static_pages = [
        {"loc": "/", "changefreq": "weekly", "priority": "1.0"},
        {"loc": "/collection", "changefreq": "weekly", "priority": "0.9"},
        {"loc": "/espace-pro", "changefreq": "monthly", "priority": "0.7"},
        {"loc": "/devis", "changefreq": "monthly", "priority": "0.9"},
        {"loc": "/inspiration", "changefreq": "weekly", "priority": "0.8"},
        {"loc": "/about", "changefreq": "monthly", "priority": "0.7"},
        {"loc": "/contact", "changefreq": "monthly", "priority": "0.7"},
        {"loc": "/temoignage", "changefreq": "weekly", "priority": "0.6"},
        {"loc": "/feedback", "changefreq": "monthly", "priority": "0.5"},
        {"loc": "/mentions-legales", "changefreq": "yearly", "priority": "0.3"},
        {"loc": "/politique-confidentialite", "changefreq": "yearly", "priority": "0.3"},
    ]
    
    base_url = os.getenv('APP_URL', 'https://www.abrisia-plan.ca')
    today = datetime.now().strftime("%Y-%m-%d")
    
    xml = '<?xml version="1.0" encoding="UTF-8"?>\n'
    xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    
    for page in static_pages:
        xml += f'  <url>\n'
        xml += f'    <loc>{base_url}{page["loc"]}</loc>\n'
        xml += f'    <lastmod>{today}</lastmod>\n'
        xml += f'    <changefreq>{page["changefreq"]}</changefreq>\n'
        xml += f'    <priority>{page["priority"]}</priority>\n'
        xml += f'  </url>\n'
    
    # Ajouter les kits dynamiquement
    try:
        products = await db.products.find(
            {"is_active": True}, 
            {"slug": 1, "updated_at": 1}
        ).to_list(length=500)
        
        for product in products:
            slug = product.get("slug", "")
            if slug:
                updated = product.get("updated_at", today)
                if hasattr(updated, 'strftime'):
                    updated = updated.strftime("%Y-%m-%d")
                xml += f'  <url>\n'
                xml += f'    <loc>{base_url}/collection?product={slug}</loc>\n'
                xml += f'    <lastmod>{updated}</lastmod>\n'
                xml += f'    <changefreq>monthly</changefreq>\n'
                xml += f'    <priority>0.8</priority>\n'
                xml += f'  </url>\n'
    except Exception:
        pass
    
    xml += '</urlset>'
    
    return FastAPIResponse(content=xml, media_type="application/xml")

# Route racine de l'API
@app.get("/api")
@app.get("/api/")
async def api_root():
    """Route racine de l'API"""
    return {
        "message": "Bienvenue sur l'API Abrisia Plan",
        "version": "1.0.0",
        "documentation": "/docs"
    }

# Gestion des erreurs globales
@app.exception_handler(Exception)
async def global_exception_handler(request, exc):
    logger.error(f"Erreur non gérée: {exc}")
    return {
        "success": False,
        "message": "Une erreur interne s'est produite",
        "detail": str(exc) if os.getenv("DEBUG") else "Erreur interne"
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "server:app",
        host="0.0.0.0",
        port=8001,
        reload=True,
        log_level="info"
    )
