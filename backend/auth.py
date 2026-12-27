from password_utils import verify_password, get_password_hash, pwd_context
from jose import JWTError, jwt
from datetime import datetime, timedelta
from fastapi import HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
import os
import secrets
import logging

logger = logging.getLogger(__name__)

# Configuration
SECRET_KEY = os.environ.get("JWT_SECRET_KEY", "")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30 * 24 * 60  # 30 jours

# Mot de passe des comptes à leur création : il est écrit dans le code, donc à changer
MOT_DE_PASSE_DEPART = "admin123"

# Security scheme
security = HTTPBearer()


async def charger_cle():
    """Sans JWT_SECRET_KEY sur le serveur, on garde une clé au hasard dans la base (jamais dans le code)."""
    global SECRET_KEY
    if SECRET_KEY:
        return
    from database import get_database
    reglages = get_database().settings
    await reglages.update_one({"_id": "cle_connexion"}, {"$setOnInsert": {"cle": secrets.token_urlsafe(48)}}, upsert=True)
    SECRET_KEY = (await reglages.find_one({"_id": "cle_connexion"}))["cle"]
    logger.info("Clé de connexion lue dans la base (JWT_SECRET_KEY absente)")


def create_access_token(data: dict, expires_delta: timedelta = None):
    """Créer un token JWT"""
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

def verify_token(token: str):
    """Vérifier un token JWT"""
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        if user_id is None:
            raise HTTPException(status_code=401, detail="Token invalide")
        return payload
    except JWTError as e:
        logger.error(f"Erreur JWT: {e}")
        raise HTTPException(status_code=401, detail="Token invalide")

async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)):
    """Middleware pour obtenir l'utilisateur courant"""
    from database import get_database
    
    try:
        token = credentials.credentials
        payload = verify_token(token)
        user_email = payload.get("email")
        
        if not user_email:
            raise HTTPException(status_code=401, detail="Token invalide")
        
        # Récupérer l'utilisateur depuis la DB
        db = get_database()
        user = await db.users.find_one({"email": user_email})
        
        if not user:
            raise HTTPException(status_code=401, detail="Utilisateur non trouvé")
        if not user.get("is_active", True):
            raise HTTPException(status_code=401, detail="Compte désactivé")
        
        return {
            "id": str(user["_id"]),
            "email": user["email"],
            "name": user["name"],
            "role": user["role"]
        }
        
    except Exception as e:
        logger.error(f"Erreur authentification: {e}")
        raise HTTPException(status_code=401, detail="Non autorisé")

async def require_editor(current_user: dict = Depends(get_current_user)):
    """Admin ou collaboratrice (rôle « editor ») : gestion des inspirations seulement"""
    if current_user.get("role") not in ("admin", "editor"):
        raise HTTPException(status_code=403, detail="Accès refusé")
    return current_user

async def require_equipe(current_user: dict = Depends(get_current_user)):
    """Admin ou membre de l'équipe (rôle « editor ») : le travail de tous les jours
    (demandes de devis, courriels aux clients, messages, À approuver, agenda).
    Jamais les prix, la comptabilité, les réglages du site ni les suppressions."""
    if current_user.get("role") not in ("admin", "editor"):
        raise HTTPException(status_code=403, detail="Accès refusé")
    return current_user

async def require_admin(current_user: dict = Depends(get_current_user)):
    """Middleware pour les routes admin seulement"""
    if current_user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Accès admin requis")
    return current_user