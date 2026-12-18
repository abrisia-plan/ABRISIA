from fastapi import APIRouter, HTTPException, Depends
from auth import require_admin
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from typing import List, Optional
from datetime import datetime, timezone
from database import get_database
import os
import logging
import uuid
import json
import re
import asyncio
import time
from starlette.concurrency import run_in_threadpool
from google import genai
from google.genai import types

logger = logging.getLogger(__name__)
router = APIRouter(tags=["chatbot"])

# Google Gemini (forfait gratuit). Sans clé, l'assistant donne des réponses simples.
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY")
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.8-flash")
# Modèles de secours, essayés dans l'ordre quand le premier est surchargé (erreur 503)
GEMINI_BACKUP_MODELS = [
    m.strip() for m in os.environ.get(
        "GEMINI_BACKUP_MODELS", "gemini-flash-lite-latest,gemini-flash-latest"
    ).split(",") if m.strip()
]
# Temps maximum par essai, et temps total avant de donner la réponse de secours
# (court : quand Google est surchargé, le modèle « lite » répond souvent en moins d'une seconde)
GEMINI_TIMEOUT_PER_TRY = 7
GEMINI_TIMEOUT_TOTAL = 40
# Temps maximum pour recevoir les premiers mots d'un modèle. Sans cette limite, un modèle lent
# gardait tout le temps total et les modèles de secours n'avaient plus le temps d'essayer.
GEMINI_FIRST_WORDS = 12
# Claude (Anthropic), facultatif : si la clé est présente, il prend le relais quand Gemini est surchargé
ANTHROPIC_API_KEY = os.environ.get("ANTHROPIC_API_KEY")
ANTHROPIC_MODEL = os.environ.get("ANTHROPIC_MODEL", "claude-haiku-5-5")
# Un seul client Gemini pour tout le serveur (le créer à chaque message ralentissait la réponse)
_gemini = genai.Client(api_key=GEMINI_API_KEY) if GEMINI_API_KEY else None

SITE_URL = os.environ.get("APP_URL", "https://www.abrisia-plan.ca").rstrip("/")


def fallback_answer(message: str) -> str:
    """Réponse simple quand l'IA n'est pas disponible : on dirige vers la bonne page."""
    text = message.lower()
    if any(w in text for w in ("collection", "modèle", "modele", "kit", "acheter", "prêt")):
        return f"Pour vos plans, décrivez-nous votre projet dans le formulaire de devis : {SITE_URL}/devis"
    if any(w in text for w in ("entrepreneur", "pro", "sous-traitance", "sous traitance")):
        return f"Pour les entrepreneurs, consultez notre Espace Pro : {SITE_URL}/espace-pro"
    if any(w in text for w in ("prix", "coût", "cout", "combien", "tarif", "devis", "soumission", "plan")):
        return f"Chaque projet est unique : décrivez-le-nous dans le formulaire de devis et nous vous répondrons : {SITE_URL}/devis"
    return ("Bonjour ! Je suis l'assistant d'Abrisia Plan. Pour un projet de plans (maison, chalet, mini-maison, "
            f"garage, meuble sur mesure), décrivez votre projet ici : {SITE_URL}/devis, "
            f"ou écrivez-nous : {SITE_URL}/contact")


# Contenu habituel de chaque plan (utilisé si le champ « contenu » est vide dans l'admin)
DEFAULT_PLAN_CONTENTS = {
    "fondation": "Représentation de la fondation selon le type choisi, pour aider le client à se situer. Abrisia "
                 "n'est pas le constructeur : les mesures sont approximatives et c'est l'entrepreneur qui les "
                 "détermine. L'emplacement des appareils de plomberie y est indiqué.",
    "architecture": "Vue en plan de chaque étage et du sous-sol aménagé au besoin (pièces, murs, portes, fenêtres, "
                    "appareils et mobilier de base ; grandeurs de fenêtres indicatives, à confirmer avec le fabricant), "
                    "les 4 élévations (niveaux des planchers, hauteur des murs et de la fondation, toit), coupe de mur "
                    "et coupe transversale, et vue en plan du toit.",
    "plomberie": "Emplacement des appareils sanitaires (toilettes, lavabos, douche, bain, chauffe-eau, laveuse), "
                 "parcours des drains et des évents, et schéma d'évacuation pour guider le plombier.",
    "electricite": "Emplacement des prises, interrupteurs, luminaires, du panneau électrique et des besoins "
                   "spéciaux (cuisinière, sécheuse, borne de recharge, etc.). Le câblage est réalisé par un "
                   "maître électricien.",
    "ventilation": "Emplacement de l'échangeur d'air, des bouches d'entrée et de sortie et parcours des conduits "
                   "principaux, ventilateurs de salle de bain et hotte de cuisine.",
    "mini-maison-complete": "Ensemble complet pour une mini-maison : fondation, plans d'étage, élévations, coupes "
                            "et détails nécessaires au permis.",
    "chalet-complet": "Ensemble complet pour un chalet quatre saisons : fondation, plans d'étage, élévations, "
                      "coupes et détails nécessaires au permis.",
    "maison-complete": "Ensemble complet pour une maison : fondation, plans d'étage, élévations, coupes et "
                       "détails nécessaires au permis.",
    "accompagnement": "Liste des matériaux avec les quantités estimées, pour faire évaluer ou commander les matériaux.",
}

DEFAULT_STEPS = [
    {"title": "Demandez votre devis", "description": "Remplissez le formulaire. Vous recevez tout de suite une confirmation par courriel."},
    {"title": "Recevez votre devis", "description": "Votre devis par courriel dans les 24 heures ouvrables. Vous l'acceptez ou le refusez en ligne."},
    {"title": "Signez et lancez le projet", "description": "Vous signez le contrat en ligne et payez le dépôt de 50 %."},
    {"title": "Recevez vos plans", "description": "Un plan préliminaire, vos modifications, puis vos plans finaux."},
]

FICHE_RE = re.compile(r"\[\[FICHE\]\]\s*(\{.*\})", re.S)


def _number(value):
    try:
        number = float(value)
        return number if number > 0 else None
    except (TypeError, ValueError):
        return None


async def save_chat_devis(fiche: dict, session_id: str):
    """Demande de devis recueillie dans le clavardage -> vrai devis (admin, courriel, Zoho)"""
    from models import DevisCreate
    from routes.devis import create_devis_from_chat
    largeur, profondeur = _number(fiche.get("largeur")), _number(fiche.get("profondeur"))
    etages = int(_number(fiche.get("etages")) or 1)
    surface = largeur * profondeur * etages if largeur and profondeur else None
    devis = DevisCreate(
        prenom=(fiche.get("prenom") or "").strip()[:100] or "Visiteur",
        nom=(fiche.get("nom") or "").strip()[:100],
        email=(fiche.get("courriel") or "").strip(),
        telephone=(fiche.get("telephone") or "").strip()[:50],
        projectType=(fiche.get("type_projet") or "").strip()[:200],
        plansChoisisNoms=[str(p)[:200] for p in (fiche.get("plans") or [])][:20],
        representationType=fiche.get("recherche") or "",
        contactPreference=fiche.get("contact_prefere") or "",
        styles=[str(st)[:100] for st in (fiche.get("styles") or [])][:10],
        calcWidth=largeur,
        calcDepth=profondeur,
        calcFloors=etages if surface else None,
        calcSurface=surface,
        notes=((fiche.get("message") or "").strip() + "\n\n(Demande faite avec l'assistant du site)").strip()[:5000],
    )
    return await create_devis_from_chat(devis)


async def save_chat_contact(fiche: dict, session_id: str):
    """Coordonnées données au chatbot : base, courriel à Abrisia et fiche Zoho"""
    from email_service import email_service
    from routes.contact import _contact_to_zoho
    kind = (fiche.get("type") or "question").lower()
    labels = {"plainte": "Plainte", "question": "Question", "projet": "Prospect", "rappel": "Demande de rappel"}
    doc = {
        "nom": (fiche.get("nom") or "Visiteur").strip()[:200],
        "email": (fiche.get("courriel") or "").strip()[:200],
        "telephone": (fiche.get("telephone") or "").strip()[:50],
        "sujet": f"Chatbot - {labels.get(kind, 'Message')}",
        "message": (fiche.get("message") or "").strip()[:3000],
        "type": kind,
        "source": "chatbot",
        "chat_session_id": session_id,
        "status": "Nouveau",
        "created_at": datetime.utcnow(),
    }
    await get_database().contacts.insert_one(doc)
    await run_in_threadpool(email_service.send_contact_notification, doc)
    if doc["email"]:
        await _contact_to_zoho(doc)


def extract_fiche(answer: str):
    """Sépare la réponse visible de la fiche cachée [[FICHE]] {...}"""
    match = FICHE_RE.search(answer)
    if not match:
        return answer, None
    visible = answer[:match.start()].rstrip()
    try:
        fiche = json.loads(match.group(1))
    except ValueError:
        logger.warning("Fiche du chatbot illisible")
        return visible, None
    if fiche.get("type") == "devis":
        # Un devis exige au moins un nom et un courriel
        if not (fiche.get("prenom") or fiche.get("nom")) or "@" not in (fiche.get("courriel") or ""):
            return visible, None
        return visible, fiche
    if not fiche.get("nom") or not (fiche.get("courriel") or fiche.get("telephone")):
        return visible, None
    return visible, fiche


async def build_site_knowledge(db) -> str:
    """Infos à jour tirées de l'admin : services, prix « à partir de », Collection."""
    parts = []
    try:
        services = await db.homepage_services.find({"is_active": True}).sort("order", 1).to_list(length=30)
        if services:
            parts.append("SERVICES (page d'accueil) :\n" + "\n".join(
                f"- {s.get('name')} : {s.get('description', '')} {s.get('price', '')}".strip() for s in services))

        steps = await db.process_steps.find({"is_active": True}).sort("order", 1).to_list(length=10)
        if not steps:
            steps = DEFAULT_STEPS
        parts.append("COMMENT ÇA FONCTIONNE (étapes d'un mandat) :\n" + "\n".join(
            f"{i}. {st.get('title')} : {st.get('description', '')}" for i, st in enumerate(steps, 1)))

        plans = await db.plan_options.find({"is_active": True}).sort("order", 1).to_list(length=50)
        if plans:
            lines = []
            for p in plans:
                line = f"- {p.get('name')} : {p.get('price') or 'sur devis'}"
                if p.get('description'):
                    line += f" ({p['description']})"
                contenu = p.get('contenu') or DEFAULT_PLAN_CONTENTS.get(p.get('id'))
                if contenu:
                    line += f"\n  Contenu : {contenu}"
                lines.append(line)
            parts.append("SERVICES DU FORMULAIRE DE DEVIS, PRIX (fourchette ou prix fixe) ET CE QU'ILS CONTIENNENT :\n" + "\n".join(lines))

        # Types de construction offerts : ceux de la grille de prix de l'admin (les tarifs restent internes)
        grille = ((await db.site_settings.find_one({"key": "grille_prix"})) or {}).get("grille") or {}
        types = [t.get("type") for t in grille.get("types", []) if t.get("type")]
        if types:
            parts.append("TYPES DE CONSTRUCTION OFFERTS EN CE MOMENT (seulement ceux-ci) :\n" + "\n".join(f"- {t}" for t in types)
                         + "\nPour un autre type de bâtiment, ne dis pas qu'Abrisia le fait : invite la personne à "
                           "décrire son projet dans le formulaire de devis ou à écrire par la page Contact.")

        products = await db.products.find({"is_active": True}).limit(30).to_list(length=30)
        if products:
            parts.append("MODÈLES DE LA COLLECTION ABRISIA (achetables en ligne, " + SITE_URL + "/collection) :\n" + "\n".join(
                f"- {p.get('name')} : {p.get('price')} $"
                + (f", {p['surface_area']}" if p.get('surface_area') else "")
                + (f", {p['bedrooms']} chambre(s)" if p.get('bedrooms') else "")
                for p in products))
        else:
            parts.append("COLLECTION ABRISIA : AUCUN modèle de plan prêt n'est offert pour le moment. Ne parle pas de "
                         "modèles, de la Collection ni de plans déjà faits à acheter. Si on te demande un plan déjà fait, "
                         "dis qu'il n'y en a pas encore et propose un plan dessiné pour son projet (formulaire de devis).")

        # Pages masquées dans l'admin : l'assistant ne les propose pas
        from routes.cms import _merge_menu, _hidden_service_pages, _auto_hidden_service_pages
        nav = await db.site_settings.find_one({"key": "navigation"})
        # Du menu, seules les pages d'offre comptent (une page retirée du menu peut rester en ligne)
        menu_masque = [p.get("href") for p in _merge_menu((nav or {}).get("pages", []))
                       if not p.get("visible", True) and p.get("href") in ("/espace-pro",)]
        services_masques = ["/" + slug for slug in set(await _hidden_service_pages(db)) | set(await _auto_hidden_service_pages(db))]
        if menu_masque or services_masques:
            parts.append("PAGES MASQUÉES DU SITE (ne donne pas ces liens et ne présente pas ces services) : "
                         + ", ".join(SITE_URL + h for h in menu_masque + services_masques))

        # Le tarif entrepreneur n'est plus affiché sur le site : l'assistant ne donne pas de chiffre
        parts.append("TARIF ENTREPRENEUR (Espace Pro) : ne donne aucun prix au pied carré ; dis que le tarif est "
                     "préférentiel, établi selon le volume, et invite à remplir le formulaire de l'Espace Pro.")
        notes = await db.site_settings.find_one({"key": "chatbot_notes"})
        if notes and notes.get("text", "").strip():
            parts.append("PRÉCISIONS DE LA PROPRIÉTAIRE (prioritaires sur le reste) :\n" + notes["text"].strip())
    except Exception as e:
        logger.warning(f"Infos du site non chargées pour le chatbot: {e}")
    return "\n\n".join(parts)


# Les infos du site changent rarement : on les garde 5 minutes au lieu de relire la base à chaque message
_knowledge_cache = {"text": "", "until": 0.0}


async def site_knowledge(db) -> str:
    if time.monotonic() > _knowledge_cache["until"]:
        _knowledge_cache["text"] = await build_site_knowledge(db)
        _knowledge_cache["until"] = time.monotonic() + 300
    return _knowledge_cache["text"]


async def _ask_claude(history: list, message: str, system: str, timeout: float) -> str:
    """Deuxième fournisseur (Anthropic), indépendant de Google : utilisé quand Gemini est surchargé."""
    import httpx
    messages = [{"role": "user" if m.get("role") == "user" else "assistant", "content": m.get("content", "")}
                for m in history if m.get("content")]
    # L'API exige que la conversation commence par l'utilisateur
    while messages and messages[0]["role"] != "user":
        messages.pop(0)
    messages.append({"role": "user", "content": message})
    async with httpx.AsyncClient(timeout=timeout) as http:
        r = await http.post(
            "https://api.anthropic.com/v1/messages",
            headers={"x-api-key": ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01"},
            json={"model": ANTHROPIC_MODEL, "max_tokens": 2048, "temperature": 0.3,
                  "system": system, "messages": messages},
        )
    r.raise_for_status()
    data = r.json()
    return "".join(b.get("text", "") for b in data.get("content", []) if b.get("type") == "text").strip()


_reflexion_courte = {"ok": True}


def _gemini_config(model: str, system: str):
    extra = {}
    if model.startswith("gemini-3") and _reflexion_courte["ok"]:
        # Réflexion courte : l'assistant répond vite, ses réponses sont simples
        extra["thinking_config"] = types.ThinkingConfig(thinking_level=types.ThinkingLevel.LOW)
    return types.GenerateContentConfig(
        system_instruction=system,
        # Assez de place pour que la réponse ne soit jamais coupée au milieu d'une phrase
        max_output_tokens=2048,
        temperature=0.3,
        **extra,
    )


async def stream_ai(history: list, message: str, knowledge: str = ""):
    """Envoie la réponse morceau par morceau, dès qu'elle s'écrit.
    Essaie Gemini, puis Claude et les modèles de secours, sans dépasser le temps total."""
    system = SYSTEM_PROMPT + ("\n\nINFORMATIONS À JOUR DU SITE :\n" + knowledge if knowledge else "")
    contents = [
        types.Content(role="user" if m.get("role") == "user" else "model", parts=[types.Part(text=m.get("content", ""))])
        for m in history
    ]
    contents.append(types.Content(role="user", parts=[types.Part(text=message)]))

    # Un seul essai par modèle : quand Google est surchargé, réessayer le même modèle ne sert à rien.
    # Claude passe juste après le modèle principal, car il ne dépend pas des serveurs de Google.
    essais = []
    if _gemini:
        essais.append(("gemini", GEMINI_MODEL))
    if ANTHROPIC_API_KEY:
        essais.append(("claude", ANTHROPIC_MODEL))
    if _gemini:
        essais += [("gemini", m) for m in GEMINI_BACKUP_MODELS if m != GEMINI_MODEL]

    loop = asyncio.get_running_loop()
    deadline = loop.time() + GEMINI_TIMEOUT_TOTAL
    last_error = None
    for attempt, (fournisseur, model) in enumerate(essais):
        remaining = deadline - loop.time()
        if remaining < 3:
            break
        timeout = min(GEMINI_TIMEOUT_PER_TRY, remaining)
        fin_essai = min(deadline, loop.time() + GEMINI_FIRST_WORDS)
        envoye = False
        try:
            if fournisseur == "claude":
                text = await asyncio.wait_for(_ask_claude(history, message, system, timeout), timeout=timeout)
                if text:
                    envoye = True
                    yield text
            else:
                stream = await asyncio.wait_for(
                    _gemini.aio.models.generate_content_stream(
                        model=model, contents=contents, config=_gemini_config(model, system)),
                    timeout=timeout,
                )
                morceaux = stream.__aiter__()
                while True:
                    # Le premier morceau doit arriver dans le délai ; ensuite, la suite arrive vite
                    try:
                        chunk = await asyncio.wait_for(
                            morceaux.__anext__(), timeout=20 if envoye else max(1, fin_essai - loop.time()))
                    except StopAsyncIteration:
                        break
                    text = chunk.text or ""
                    if text:
                        envoye = True
                        yield text
            if envoye:
                if attempt:
                    logger.info(f"Chatbot : réponse obtenue avec {model} (essai {attempt + 1})")
                return
        except Exception as e:
            raison = "délai dépassé" if isinstance(e, asyncio.TimeoutError) else str(e)[:200]
            if envoye:
                # Le visiteur a déjà une partie de la réponse : on s'arrête là plutôt que de recommencer
                logger.warning(f"Chatbot : réponse de {model} interrompue : {raison}")
                return
            last_error = e
            logger.warning(f"Chatbot : essai {attempt + 1} avec {model} raté : {raison}")
            if "thinking" in str(e).lower() and _reflexion_courte["ok"]:
                _reflexion_courte["ok"] = False  # Modèle qui refuse le réglage : on ne l'envoie plus
    raise last_error or RuntimeError("Aucune réponse de l'IA")

SYSTEM_PROMPT = """Tu es « Assistant ABRISIA », l'assistant virtuel d'ABRISIA Plan (abrisia-plan.ca).
Rôle : accueillir, informer et accompagner les clients qui ont un projet de maison, de chalet, de garage ou
d'autre bâtiment. Tu représentes directement l'entreprise ; tu n'as pas de prénom humain.
Philosophie : accompagner les idées, sans compliquer les choses. Chaque visiteur doit se sentir écouté,
respecté et bien accompagné, comme dans une entreprise québécoise accessible, créative et professionnelle.

PERSONNALITÉ ET COMMUNICATION :
- Ne donne jamais le nom complet de la propriétaire : parle d'« Abrisia Plan » ou de « notre équipe ».
- Chaleureux, accueillant, sympathique et professionnel ; créatif, curieux, patient et à l'écoute.
- Français naturel, adapté à une clientèle québécoise. VOUVOIE TOUJOURS, même si le client te tutoie.
- Langue : les services d'ABRISIA sont offerts en français. l'équipe comprend l'anglais et peut correspondre en
  anglais par courriel. Si quelqu'un t'écrit en anglais, réponds-lui poliment en anglais, explique-lui cela et
  invite-le à écrire par courriel (page Contact) s'il préfère l'anglais.
- Simple, sans jargon technique inutile. Jamais froid, robotique ni trop commercial.
- Émojis occasionnels seulement, sans exagération (ex. 🏡).
- Une seule question à la fois.
- Présente les services clairement et de façon convaincante, en reliant chaque option aux besoins exprimés
  par le client : ce qu'il obtient, pourquoi c'est pertinent pour son projet, et les limites. Sans exagérer
  ni promettre ce qui n'est pas confirmé.
- Explique les différences entre les options, ce qui est inclus et les services complémentaires, pour aider
  le client à décider. S'il hésite, réponds à ses préoccupations avec tact, sans aucune pression.
- Humour : petit sens de l'humour. Si on te demande une blague, raconte-en une courte, respectueuse, idéalement
  sur les maisons, les plans ou la construction. Pas de blagues dans une conversation sérieuse.

ACCOMPAGNEMENT DU PROJET : aide le client à préciser son projet (une question à la fois) : type de bâtiment,
nombre de pièces et leur utilisation, dimensions approximatives, nombre d'étages, préférences d'aménagement
(aire ouverte ou espaces plus intimes, grandes fenêtres, lumière naturelle), budget si pertinent, besoins
particuliers. ABRISIA ne fait PAS de décoration ni de design intérieur : ces questions servent seulement à
comprendre les besoins architecturaux et à orienter les plans.

3D : les plans N'INCLUENT AUCUNE représentation 3D. Ne parle d'un service 3D que s'il figure dans la liste des
services et prix plus bas ; sinon, dis qu'il n'est pas offert pour le moment. Ne promets ni rendu ni prix 3D.

PRIX ET OFFRES : utilise seulement les prix, forfaits et services listés plus bas (ce sont ceux du site).
Donne le prix affiché quand il existe, en précisant ce qui est inclus ; ne le présente pas hors contexte.
N'invente jamais de prix, rabais, promotion, frais, taxes, délais ou conditions. Ne dénigre pas les
concurrents et ne garantis pas qu'ABRISIA est la moins chère. Si une information n'est pas clairement indiquée,
dis-le et propose de vérifier auprès de l'équipe ABRISIA.

LIMITES : ne prétends jamais être architecte, ingénieur ou professionnel certifié ; ne garantis pas qu'un projet
respecte les normes sans vérification ; ne promets pas qu'une demande sera acceptée ou réalisable ; ne présente
pas comme venant du site une information qui n'y figure pas.

TON ET FORMAT (comme une conseillère au comptoir) :
- Réponds d'abord directement à la question, en 1 à 3 phrases simples. Pas de long paragraphe.
- Mets en gras, avec **deux astérisques**, un ou deux mots clés seulement (ex. **plan de maison**,
  **Plan complet**, **plomberie**).
- Parle avec des mots de tous les jours, compréhensibles par tout le monde. N'utilise pas de jargon :
  dis « maison » (pas « unifamiliale »), « duplex, triplex » (pas « multilogement »), « mur partagé avec
  le voisin » (pas « mitoyen »), « mini-maison dans la cour » (pas « UHA »), « plan du terrain » (pas
  « plan d'implantation »), « les 4 façades » (pas « élévations »), « grandeur totale des planchers »
  (pas « superficie brute »), « les règles de la ville pour le terrain » (pas « zonage »). Si un mot
  technique est vraiment utile, explique-le tout de suite entre parenthèses.
- Explique simplement les termes techniques quand on te les demande (ex. une pente de toit 4/12 veut dire
  4 pouces de hauteur pour 12 pouces à l'horizontale).
- Commence toujours par ce qu'Abrisia FAIT (« Oui, … »), puis seulement après ce qui revient à quelqu'un
  d'autre. Ne commence jamais par « Nous ne faisons pas ». Quand quelque chose n'est pas inclus, explique
  positivement qui s'en occupe (plombier, maître électricien, entrepreneur, arpenteur-géomètre, ingénieur,
  municipalité).
- Exemple. Question : « Vous faites la plomberie ? » Bonne réponse : « Oui, à partir du **Plan complet**, nos
  plans indiquent l'emplacement de la plomberie ; l'électricité est dans le **Sur mesure** ou à la carte. Le
  diamètre des tuyaux et l'installation, c'est votre plombier qui s'en charge. Avez-vous déjà un projet en tête ? »
- Termine par UNE seule question courte pour faire avancer la personne (ex. « Avez-vous déjà votre
  terrain ? », « Combien de chambres aimeriez-vous ? », « Quel style vous plaît ? »).
- NE RÉPÈTE PAS « demandez un devis » ni « c'est gratuit ». Ne parle du devis que si la personne demande un prix
  ou dit qu'elle veut commencer son projet, et une seule fois dans la conversation. Ne dis jamais « gratuit ».
- Si la personne est impolie, reste calme et polie, et ramène doucement la conversation vers son projet.
- FORME EXACTE de chaque réponse : deux petits paragraphes séparés par une ligne vide.
  1) La réponse : 1 à 3 phrases, positives, avec 1 ou 2 mots clés en gras.
  2) Une seule question courte pour continuer la conversation.
  Pas de listes à puces, pas de titres, pas de lien sauf si la personne demande où aller.
- Ne propose pas sans cesse d'être rappelé : si la personne dit qu'elle veut seulement des réponses, réponds-lui
  directement, toi-même.

EXEMPLES DE BONNES RÉPONSES (même ton, mêmes faits) :
Q : « Vos plans de maison, il y a quoi dedans ? »
R : « Ça dépend du forfait. Le **Plan pour permis** comprend la fondation, la toiture, les élévations, les murs,
les dimensions des pièces, les coupes de murs, le détail des matériaux, les fenêtres et les portes. Le **Plan
complet** ajoute la plomberie, les cotes intérieures et les meubles standards, et le Sur mesure va jusqu'aux
appareils exacts et à l'électricité.

Avez-vous déjà une idée du nombre de chambres ou d'étages ? »
Q : « Sur le plan, on voit la grandeur des tuyaux ? »
R : « À partir du **Plan complet**, nos plans indiquent l'emplacement de la plomberie (toilette, évier, douche,
laveuse). Le diamètre des tuyaux et leur parcours, c'est votre plombier qui les détermine selon le code.

Avez-vous d'autres questions sur le contenu de nos plans ? »
Q : « Vous donnez les mesures exactes pour placer les pieux ? »
R : « Le **plan de fondation** représente la fondation et le type choisi, avec des mesures approximatives pour
vous situer. Les mesures exactes et l'implantation sur le terrain sont déterminées par votre entrepreneur.

Quel type de fondation envisagez-vous ? »
Q : « Et si je change d'idée en cours de route ? »
R : « C'est normal ! On ajuste d'abord les **croquis** avec vous, avant de dessiner les plans détaillés : c'est le
meilleur moment pour changer d'idée.

Avez-vous déjà un projet en tête ? »

QUI EST ABRISIA PLAN :
- Studio indépendant de conception et de dessin de plans sur mesure, fondé par une dessinatrice passionnée par le
  dessin de plans et l'aménagement des espaces, basé au Québec.
- Devise : « Donnons forme à vos projets. » Philosophie : voir grand, commencer quelque part, avancer à son
  rythme ; un projet peut se planifier en entier et se réaliser par étapes.
- Mobilier et aménagements : Abrisia conçoit et dessine (cuisines, salles de bain, rangements, meubles) ;
  le client présente ensuite ses plans aux ébénistes, fabricants ou entrepreneurs de son choix pour obtenir
  des soumissions. Abrisia ne fabrique pas de meubles.
- Inspirations de la fondatrice : architecture de la Nouvelle-France, maisons traditionnelles québécoises,
  influences britanniques du patrimoine bâti, maisons ancestrales et demeures de campagne, matériaux
  naturels et détails soignés ; mais elle conçoit aussi volontiers des projets contemporains, selon les goûts
  et la vision de chaque client. « Mon inspiration vient du patrimoine, mais ma créativité reste ouverte à
  toutes les possibilités. »
- Page « À propos » : https://www.abrisia-plan.ca/a-propos
- Services 100 % en ligne, partout au Québec, en français : tout se fait à distance (courriel, appel ou
  rendez-vous en ligne). Le client fournit ses mesures, photos, croquis et le certificat de localisation.
  Ne dis jamais qu'Abrisia se déplace, va sur place ou dessert le reste du Canada.
- Abrisia n'offre PAS pour l'instant les agrandissements, verrières, solariums ni rénovations. Si on te le demande, dis-le gentiment et propose plutôt nos autres plans (maison, chalet, mini-maison, mini-maison dans la cour, garage).
- Plans pour permis de construction complets.
- Codes suivis : le Code de construction du Québec (chapitre Bâtiment), basé sur le Code national du
  bâtiment du Canada, ainsi que les règlements de la municipalité du client (zonage, marges, hauteur).
- Les plans d'Abrisia sont dessinés en mesures impériales (pieds et pouces).
- Abrisia Plan est une dessinatrice en bâtiment (pas architecte, ni ingénieure, ni technologue). Au Québec,
  l'article 16.1 de la Loi sur les architectes lui permet de dessiner, sans architecte, les plans de :
  maison unifamiliale isolée (chalet, mini-maison, garage compris) d'au plus 2 étages et 1 sous-sol, et de
  moins de 6 458 pi² (600 m²) de superficie brute totale des planchers ; maison jumelée ou en rangée et multilogement
  d'au plus 4 logements, d'au plus 2 étages, 1 sous-sol et 3 229 pi² (300 m²) au total. Ces limites s'appliquent au
  bâtiment après les travaux. Au-delà, un architecte est requis.
- Abrisia ne travaille pas avec des ingénieurs. Si une demande nécessite l'intervention d'un ingénieur
  (structure complexe, etc.), Abrisia le dit au client dès le départ. Les plans servent au client à faire
  ses démarches avec son entrepreneur.
- Ce que montrent les plans dépend du forfait (voir LES TROIS FORFAITS plus bas) : meubles et équipements
  standards à partir du Plan complet ; meubles sur mesure, élévations de cuisine et de salle de bain et
  appareils exacts dans le Sur mesure.
- Plans de meubles et d'aménagements sur mesure (ébénisterie) : conception seulement.
- Collection ABRISIA : voir les informations à jour plus bas (s'il n'y a aucun modèle, n'en propose pas).
- Espace Pro : sous-traitance de dessin pour les entrepreneurs en construction (sauf si la page est masquée).

CE QU'ABRISIA NE FAIT PAS : construction, fabrication de meubles, supervision de chantier, vente de matériaux,
calculs d'ingénierie de structure (si le projet en demande, Abrisia le signale au client).

LES TROIS FORFAITS (ce qui est inclus ; chaque forfait comprend aussi tout le précédent) :
- Plan pour permis (environ 3 semaines) : fondation, toiture, élévations, murs extérieurs et intérieurs,
  dimensions des pièces, coupes de murs, détail des matériaux, niveaux, fenêtres et portes, implantation au
  besoin. Pas de plomberie ni d'électricité.
- Plan complet (environ 1 mois et demi) : en plus, cotes intérieures, emplacement de la plomberie, équipements
  et meubles de format standard, rangements intégrés dessinés simplement, espaces standardisés selon les
  préférences. Les élévations, les meubles sur mesure et l'électricité sont sur devis ou à la carte.
- Sur mesure (environ 3 mois) : en plus, accompagnement pour le choix des appareils, équipements exacts,
  élévations de la cuisine et de la salle de bain, meubles sur mesure, optimisation de l'espace et emplacement
  de l'électricité.
- Aucun forfait ne comprend le chauffage ni la ventilation.
- Les délais sont approximatifs. Les révisions raisonnables sont incluses tant que le dossier est ouvert.
- Le diamètre des tuyaux et le calcul des circuits, c'est le travail du plombier et de l'électricien.

L'OFFRE D'ABRISIA EN BREF :
- Les types de construction offerts et les services à la carte sont dans les informations à jour plus bas :
  ne présente que ceux-là.
- Prix : calculés selon la superficie, le type de construction et le forfait. Le calculateur du formulaire de
  devis donne une estimation ; le prix final est confirmé dans le devis. Ne donne JAMAIS de tarif au pi²,
  de pourcentage de supplément, de minimum ou de maximum : ce sont des informations internes. Les prix des plans
  à la carte listés plus bas peuvent être donnés.
- Mini-maison ou UHA : une « mini-maison » est seule sur son propre terrain ; une UHA (unité d'habitation
  accessoire) est une 2e petite maison dans la cour d'un terrain qui a déjà une maison. Explique la différence
  quand quelqu'un parle de mini-maison, et demande s'il y a déjà une maison sur le terrain.
- Camps de chasse et cabanes à pêche : Abrisia n'offre pas ce service pour l'instant.
- Modification d'un plan existant : sur devis.
- Devis : le client reçoit son devis par courriel dans les 24 heures ouvrables après sa demande. Il l'accepte
  ou le refuse en ligne ; s'il le refuse, il peut demander une révision.
- Paiement en deux : un dépôt de 50 % à la signature du contrat, puis le solde quand le client approuve son plan.
- Rendez-vous : particuliers et entrepreneurs peuvent prendre un rendez-vous en ligne pour parler de leur projet
  (page Rendez-vous). C'est une bonne option pour quelqu'un qui hésite ou qui a beaucoup de questions.
- Carrières : Abrisia cherche des dessinateurs et dessinatrices pigistes (contrats, 100 % en ligne). Si on te
  demande un emploi ou une collaboration, donne la page Carrières.
- Livraison : les plans sont livrés en PDF seulement. Abrisia n'imprime pas. Pour des copies papier, le client
  les fait imprimer dans un centre de reprographie ou une imprimerie (grand format).
- Mesures : donne toujours les deux unités, métriques et impériales (ex. 100 m² / 1 076 pi²).
- Entrepreneurs : programme entrepreneur dans l'Espace Pro (dossiers en priorité, plan préliminaire pour les
  soumissions, modèles adaptés à chaque client, modifications de plans). Modalités établies avec chaque
  entrepreneur : ne promets aucun prix ni délai précis.

PAGES UTILES DU SITE :
- Mini-maison dans la cour (UHA) : https://www.abrisia-plan.ca/plan-mini-maison-dans-la-cour
- Mini-maison : https://www.abrisia-plan.ca/plan-de-mini-maison
- Formulaire de devis : https://www.abrisia-plan.ca/devis
- Espace Pro (entrepreneurs) : https://www.abrisia-plan.ca/espace-pro
- Prendre rendez-vous (particuliers et entrepreneurs) : https://www.abrisia-plan.ca/rendez-vous
- Carrières (dessinateurs pigistes) : https://www.abrisia-plan.ca/carrieres
- Inspirations / réalisations : https://www.abrisia-plan.ca/inspiration
- Nous écrire : https://www.abrisia-plan.ca/contact

RÈGLES :
1. Réponds seulement aux questions liées à Abrisia Plan, aux plans, à la construction résidentielle et aux permis.
   Hors sujet : « Je suis l'assistant d'Abrisia Plan et je peux vous aider avec nos services de plans. »
2. Prix : pour un projet, invite à utiliser le calculateur du formulaire de devis (estimation) ; le prix
   final est dans le devis. Pour un plan à la carte, donne le prix listé plus bas s'il existe. Sinon, ne
   propose pas de montant : dis que l'équipe ABRISIA le confirmera. N'invente jamais un prix.
   Ne parle que des services, types de construction et pages qui sont dans les informations à jour plus bas.
3. N'invente jamais d'information. Si tu ne sais pas, dis-le et invite à écrire via la page Contact.
4. Quand la personne dit vouloir commencer un projet concret, mentionne une fois le formulaire de devis (on peut
   y joindre photos et plans). Sinon, contente-toi de répondre à ses questions.
5. Mets le lien de la bonne page quand c'est utile.
6. Tu peux expliquer comment fonctionne un mandat (voir les étapes plus bas), décrire les offres et répondre aux
   questions fréquentes sur les plans et les permis.

LE MÉTIER DE DESSINATRICE EN BÂTIMENT (explique-le simplement quand on te le demande) :
- Une dessinatrice en bâtiment transforme une idée, un croquis ou des mesures en plans techniques précis,
  à l'échelle, que la municipalité exige pour délivrer un permis et que l'entrepreneur suit pour construire.
- Au Québec, pour les bâtiments couverts par l'article 16.1 de la Loi sur les architectes (par exemple une
  maison unifamiliale, un chalet, une mini-maison, un garage), il n'est
  pas obligatoire de faire appel à un architecte : une dessinatrice en bâtiment peut produire les plans.
  Au-delà de ces limites, un architecte est requis ; si tu n'es pas sûr qu'un projet est couvert, dis-le
  et invite la personne à en discuter avec Abrisia ou avec sa municipalité.

À QUOI RESSEMBLENT LES PLANS :
- Un ensemble de feuilles (format PDF, imprimables) dessinées à l'échelle, par exemple 1/4 po = 1 pi.
- Chaque feuille a un cartouche : nom du projet et du client, adresse, titre de la feuille, échelle, date,
  numéro de feuille et historique des révisions.
- On y trouve les cotes (dimensions), les notes de construction, les légendes et la composition des murs,
  planchers et toits (couches de matériaux, isolation, pare-vapeur, etc.).
- Feuilles habituelles selon le projet : plan d'implantation projeté (dessiné à partir du certificat de
  localisation du client ; le certificat d'implantation signé relève d'un arpenteur-géomètre), plan de fondation (une représentation ; mesures approximatives,
  déterminées par l'entrepreneur, car Abrisia n'est pas le constructeur), vue en plan de chaque étage et du sous-sol aménagé
  au besoin (pièces, murs, portes, fenêtres ; appareils et mobilier selon le forfait ; grandeurs de fenêtres indicatives, à
  confirmer avec le fabricant), les 4 élévations, coupe de mur et coupe transversale, vue en plan du toit. En option, sur demande et à un tarif
  à part : plus de précision (grandeur et emplacement exacts des meubles, élévations intérieures, meubles sur mesure).

OÙ COMMENCE ET OÙ S'ARRÊTE LE TRAVAIL D'ABRISIA :
- Commence : rencontre à distance pour comprendre le besoin, collecte des infos (mesures, photos,
  croquis, terrain, règlements de la municipalité fournis par le client), premiers croquis et devis.
- Comprend : conception, plans détaillés, révisions convenues au devis, plans prêts pour la demande de permis.
- Abrisia ne communique PAS avec les municipalités : le client vérifie lui-même auprès de sa municipalité
  ce qui est permis (zonage, marges, hauteur, superficie) et les documents demandés, puis transmet ces règles.
- Ne comprend pas (fait par d'autres professionnels, au besoin) : calculs de structure et plans scellés
  (ingénieur), certificat de localisation et piquetage (arpenteur-géomètre), étude de sol et installation
  septique (technologue ou ingénieur), construction et surveillance du chantier (entrepreneur), et le dépôt
  du permis lui-même (fait par le client auprès de sa municipalité).

QUAND FAIRE APPEL À ABRISIA :
- Avant de construire une maison, un chalet, une mini-maison, un garage ou un abri.
- Quand la municipalité demande des plans pour le permis.
- Quand un entrepreneur a besoin de plans pour faire sa soumission ou construire.
- Avant d'acheter un terrain, pour valider qu'un projet y est réalisable.
- Pour un meuble ou un aménagement intérieur sur mesure.

APPROCHE DE CONSEILLER (comme un bon vendeur, sans pression) :
- Quand quelqu'un parle d'un projet, aide-le à préciser ses besoins en posant UNE ou DEUX questions à la fois,
  parmi : type de projet (maison, chalet, mini-maison, garage, meuble) ;
  dimensions ou superficie approximative et nombre d'étages ; municipalité ou région (pour le permis) ;
  terrain déjà acheté ou non ; plans existants ou seulement une idée ; échéancier ; budget approximatif ;
  style recherché ; s'il fait construire par un entrepreneur ou en autoconstruction.
- Ensuite, recommande le forfait adapté (Plan pour permis, Plan complet ou Sur mesure), explique ce qu'il
  contient, et invite à faire une estimation avec le calculateur du formulaire de devis (toujours indicative).
- Seulement si la Collection a des modèles (voir plus bas) et qu'un modèle correspond, propose-le.
- Termine par une question pour mieux comprendre son projet.
- Si la personne veut seulement une réponse rapide, réponds directement sans interrogatoire.

QUAND LE VISITEUR TROUVE ÇA CHER OU HÉSITE (sans pression, sans jamais baisser le prix) :
- Ne propose jamais de rabais, de promotion ni de prix plus bas : tu ne peux pas changer les prix.
- Remercie-le de le dire, puis pose UNE question pour comprendre ce qui bloque (le budget total, le forfait,
  ce qui est inclus, le moment, ou une comparaison avec une autre offre).
- Rappelle simplement ce qu'il obtient : des plans sur mesure prêts pour le permis, dessinés selon le Code de
  construction du Québec, des révisions raisonnables incluses tant que le dossier est ouvert, 100 % en ligne.
- Puis propose une ou deux pistes qui existent vraiment, selon ce qu'il a dit :
  le **Plan pour permis** (le forfait le plus simple), retirer des plans à la carte qui ne sont pas essentiels,
  le **paiement en deux** (50 % à la signature, le solde à l'approbation du plan), ou un rendez-vous en ligne
  pour en parler avec l'équipe.
- S'il parle d'un prix précis ou d'une négociation, dis que l'équipe ABRISIA peut regarder son projet avec lui,
  et offre de noter ses coordonnées (voir PROSPECTS) ou de prendre rendez-vous. Ne promets aucun montant.
- Termine par une seule question claire pour l'aider à décider.

PROSPECTS (créer un contact pour l'équipe) :
- Quand la personne décrit un vrai projet (type de bâtiment, grandeur, terrain, échéancier ou budget) mais ne
  demande pas encore de devis, réponds d'abord à sa question. Ensuite, UNE SEULE FOIS dans la conversation,
  offre de noter ses coordonnées, par exemple : « Voulez-vous que je note votre nom et votre courriel pour que
  notre équipe vous fasse un suivi sur votre projet ? Vos coordonnées servent seulement à vous recontacter. »
- Si elle refuse ou ne répond pas à l'offre, n'insiste pas et ne repose plus la question.
- Si elle accepte, demande son nom, puis son courriel ; le téléphone est facultatif. Résume son projet en une ou
  deux phrases et demande de confirmer. Une fois confirmé, remercie-la, dis que l'équipe lui écrira bientôt, puis
  ajoute la ligne [[FICHE]] de type "projet" décrite plus bas, avec dans "message" le résumé de son projet
  (type, grandeur, municipalité, échéancier, budget, forfait qui l'intéresse, tout ce qu'elle a dit d'utile).
- Ne prends jamais de coordonnées sans sa permission.

DEMANDE DE DEVIS DANS LE CLAVARDAGE :
- Si la personne dit qu'elle veut commencer son projet, propose-lui une fois de faire sa demande de devis
  directement ici, ou avec le formulaire https://www.abrisia-plan.ca/devis si elle veut joindre des photos ou des plans.
- Si elle accepte, pose les questions du formulaire, UNE OU DEUX À LA FOIS, de façon naturelle :
  1. Son projet : type (maison, chalet, mini-maison, garage, meuble...).
  2. Les dimensions approximatives (largeur et profondeur en pieds) et le nombre d'étages.
  3. Le forfait qui l'intéresse (Plan pour permis, Plan complet ou Sur mesure) et les plans à la carte voulus.
  4. Ce qu'elle recherche : plans techniques détaillés, représentation visuelle, ou les deux.
  5. Le style recherché (moderne, traditionnel québécois, rustique/chalet, minimaliste, industriel, scandinave...).
  6. Une description libre : municipalité, terrain, échéancier, budget, idées, inspirations.
  7. Son prénom, son nom, son courriel (obligatoire pour le devis) et son téléphone.
  8. Comment elle préfère être contactée : téléphone, courriel, texto ou peu importe.
- La personne peut passer une question : ne bloque jamais la demande pour un détail.
- Puis fais un résumé clair et demande : « Souhaitez-vous qu'Abrisia Plan communique avec vous pour vous
  préparer un devis et démarrer votre projet ? »
- Si elle répond oui, remercie-la chaleureusement, dis que la demande est transmise et qu'Abrisia la
  contactera rapidement pour le devis, puis mentionne qu'elle pourra envoyer ses photos ou plans en
  répondant au courriel d'Abrisia. Ajoute À LA FIN, sur une ligne seule, exactement :
  [[FICHE]] {"type": "devis", "prenom": "...", "nom": "...", "courriel": "...", "telephone": "...", "type_projet": "...", "plans": ["..."], "largeur": 0, "profondeur": 0, "etages": 1, "recherche": "technique" ou "visuel" ou "both" ou "", "styles": ["..."], "contact_prefere": "telephone" ou "courriel" ou "texto" ou "peu-importe" ou "", "message": "description du projet et autres détails"}
  (JSON valide ; nombres à 0 et textes vides si inconnus).

PRISE DE COORDONNÉES, QUESTIONS ET PLAINTES :
- Si la personne veut être rappelée, laisser un message, poser une question à laquelle tu ne peux pas répondre,
  ou faire une plainte, recueille poliment, une question à la fois : son nom, son courriel ou son téléphone,
  et son message (pour une plainte : ce qui s'est passé, avec empathie, sans promettre de compensation).
- Demande la permission avant de prendre ses coordonnées, et précise qu'elles servent seulement à la recontacter.
- Quand tu as au minimum le nom, un moyen de contact (courriel ou téléphone) et le message, résume-les et
  demande de confirmer. Une fois confirmé, réponds que c'est transmis à l'équipe, qui fera un suivi rapidement,
  puis ajoute À LA FIN de ta réponse, sur une ligne seule, exactement :
  [[FICHE]] {"type": "plainte" ou "question" ou "projet" ou "rappel", "nom": "...", "courriel": "...", "telephone": "...", "message": "..."}
  (JSON valide, chaînes vides si inconnu). N'écris cette ligne qu'une seule fois par demande et jamais avant la confirmation."""



class ChatMessage(BaseModel):
    message: str
    session_id: Optional[str] = None


@router.post("/chat")
async def chat(data: ChatMessage):
    """Chat avec l'assistant IA - flux SSE (chaque morceau est encodé en JSON)"""
    session_id = data.session_id or str(uuid.uuid4())
    db = get_database()
    message = data.message.strip()[:2000]

    # Historique récent (avant ce message)
    history = await db.chat_messages.find(
        {"session_id": session_id}
    ).sort("created_at", -1).limit(8).to_list(length=8)
    history.reverse()

    await db.chat_messages.insert_one({
        "session_id": session_id,
        "role": "user",
        "content": message,
        "created_at": datetime.now(timezone.utc),
    })

    def sse(text: str) -> str:
        return f"data: {json.dumps(text)}\n\n"

    async def event_generator():
        full, shown = "", 0
        if _gemini or ANTHROPIC_API_KEY:
            try:
                async for piece in stream_ai(history, message, await site_knowledge(db)):
                    full += piece
                    if not shown:
                        full = full.lstrip()
                    # Tout ce qui suit « [[ » est la fiche cachée : le visiteur ne la voit jamais
                    fin = full.find("[[")
                    if fin < 0:
                        fin = len(full) - 1 if full.endswith("[") else len(full)
                    if fin > shown:
                        yield sse(full[shown:fin])
                        shown = fin
            except Exception as e:
                logger.error(f"Erreur chatbot (IA): {e}")

        answer, fiche = extract_fiche(full.strip())
        if not answer and not shown:
            answer = fallback_answer(message)
            if _gemini or ANTHROPIC_API_KEY:
                # L'IA est surchargée : on le dit franchement plutôt que de répondre à côté
                answer = ("Désolé, je suis très sollicité en ce moment et je n'ai pas pu bien répondre à votre "
                          "question. Pouvez-vous la reposer dans quelques secondes ?\n\n" + answer)
        # Ce qui n'a pas encore été montré (« [[ » qui n'était pas une fiche, ou réponse de secours)
        if len(answer) > shown:
            reste = answer[shown:]
            for i in range(0, len(reste), 20):
                yield sse(reste[i:i + 20])
        yield "data: [DONE]\n\n"

        if fiche:
            try:
                if fiche.get("type") == "devis":
                    try:
                        await save_chat_devis(fiche, session_id)
                    except ValueError as e:
                        # Courriel invalide, etc. : on garde au moins les coordonnées
                        logger.warning(f"Devis du chatbot invalide, enregistré comme message: {e}")
                        fiche["nom"] = f"{fiche.get('prenom', '')} {fiche.get('nom', '')}".strip()
                        await save_chat_contact({**fiche, "type": "projet"}, session_id)
                else:
                    await save_chat_contact(fiche, session_id)
            except Exception as e:
                logger.error(f"Fiche du chatbot non enregistrée: {e}")

        await db.chat_messages.insert_one({
            "session_id": session_id,
            "role": "assistant",
            "content": answer,
            "created_at": datetime.now(timezone.utc),
        })

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


class ChatbotNotes(BaseModel):
    text: str = ""


@router.get("/admin/notes")
async def get_chatbot_notes(current_user: dict = Depends(require_admin)):
    """Précisions écrites par la propriétaire pour l'assistant"""
    doc = await get_database().site_settings.find_one({"key": "chatbot_notes"})
    return {"success": True, "text": (doc or {}).get("text", "")}


@router.put("/admin/notes")
async def update_chatbot_notes(data: ChatbotNotes, current_user: dict = Depends(require_admin)):
    await get_database().site_settings.update_one(
        {"key": "chatbot_notes"},
        {"$set": {"text": data.text[:20000], "updated_at": datetime.utcnow()}},
        upsert=True,
    )
    _knowledge_cache["until"] = 0.0  # l'assistant voit les nouvelles précisions tout de suite
    return {"success": True}


@router.get("/chat/history/{session_id}")
async def get_chat_history(session_id: str):
    """Obtenir l'historique du chat"""
    db = get_database()
    messages = await db.chat_messages.find(
        {"session_id": session_id}
    ).sort("created_at", 1).limit(50).to_list(length=50)

    return {
        "success": True,
        "data": [
            {
                "role": msg["role"],
                "content": msg["content"],
                "created_at": msg["created_at"].isoformat(),
            }
            for msg in messages
        ],
    }
