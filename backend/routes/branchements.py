"""État des branchements : chaque service du site, en vert ou en rouge, pour vérifier les clés sans aide.
Aucune clé n'est jamais renvoyée : seulement « branché ou non » et une phrase simple."""
import os
import asyncio
import logging
from fastapi import APIRouter, Depends
from starlette.concurrency import run_in_threadpool
from auth import require_admin
from database import get_database

logger = logging.getLogger(__name__)
router = APIRouter()


def _ligne(nom, ok, message, aide=""):
    return {"nom": nom, "ok": bool(ok), "message": message, "aide": aide}


async def _courriels():
    cle = os.getenv("RESEND_API_KEY")
    if not cle:
        if os.getenv("SENDER_PASSWORD"):
            return _ligne("Courriels", True, "Envoyés par Gmail (mot de passe d'application). Cliquez « Envoyer un courriel test » pour vérifier.",
                          "")
        return _ligne("Courriels", False, "Aucune façon d'envoyer configurée (ni Resend, ni Gmail) : les courriels ne partent pas.",
                      "Render → abrisia-plan.ca → Environment : ajouter RESEND_API_KEY (Resend, conseillé).")
    try:
        import httpx
        async with httpx.AsyncClient(timeout=8) as http:
            r = await http.get("https://api.resend.com/domains", headers={"Authorization": f"Bearer {cle}"})
        if r.status_code == 200:
            domaines = [d.get("name") for d in r.json().get("data", []) if d.get("status") == "verified"]
            return _ligne("Courriels (Resend)", True, "Branché. Domaines vérifiés : " + (", ".join(domaines) or "aucun"))
        if r.status_code in (401, 403):
            # Une clé « envoi seulement » ne peut pas lister les domaines : elle envoie quand même
            return _ligne("Courriels (Resend)", True, "Clé présente (clé d'envoi seulement).")
        return _ligne("Courriels (Resend)", False, f"Resend répond {r.status_code}.")
    except Exception as e:
        return _ligne("Courriels (Resend)", True, f"Clé présente, vérification impossible pour l'instant ({type(e).__name__}).")


async def _stripe():
    cle = os.getenv("STRIPE_SECRET_KEY")
    if not cle:
        return _ligne("Paiement par carte (Stripe)", False, "Clés Stripe absentes : le bouton « Payer par carte » est caché. Interac fonctionne.",
                      "Render → Environment : STRIPE_SECRET_KEY (sk_live_…) et STRIPE_PUBLISHABLE_KEY (pk_live_…).")
    mode = "réel" if cle.startswith("sk_live") else "TEST (aucun vrai argent)"
    try:
        import stripe
        stripe.api_key = cle
        compte = await run_in_threadpool(stripe.Account.retrieve)
        if compte.get("charges_enabled"):
            return _ligne("Paiement par carte (Stripe)", mode == "réel", f"Branché, mode {mode}. Paiements par carte activés.")
        return _ligne("Paiement par carte (Stripe)", False, f"Branché, mode {mode}, mais Stripe n'a pas encore activé les paiements (vérification en cours).",
                      "Dans Stripe, terminez les tâches demandées (identité, banque).")
    except Exception as e:
        return _ligne("Paiement par carte (Stripe)", False, f"Clé refusée par Stripe ({type(e).__name__}).", "Vérifiez la clé dans Render.")


def _webhook():
    ok = bool(os.getenv("STRIPE_WEBHOOK_SECRET"))
    return _ligne("Avis de paiement Stripe (webhook)", ok, "Branché." if ok else "Absent : le site vérifie quand même le paiement au retour du client.",
                  "" if ok else "Stripe → Développeurs → Webhooks, puis STRIPE_WEBHOOK_SECRET dans Render.")


async def _zoho():
    try:
        from routes.zoho import zoho_configured, get_zoho_token
        if not zoho_configured():
            return _ligne("Zoho CRM (facultatif)", True, "Pas utilisé. Votre CRM, c'est l'admin du site (Demandes de devis) : tout y est.")
        await get_zoho_token()
        return _ligne("Zoho CRM (copie facultative)", True, "Branché.")
    except Exception as e:
        return _ligne("Zoho CRM (copie facultative)", False, f"Zoho refuse la connexion ({type(e).__name__}).",
                      "Page Messages → Zoho, ou refaire les clés ZOHO_* dans Render.")


def _ia():
    claude, gemini = bool(os.getenv("ANTHROPIC_API_KEY")), bool(os.getenv("GEMINI_API_KEY"))
    if claude or gemini:
        return _ligne("Intelligence artificielle (robots et assistant)", True,
                      "Branchée : " + " et ".join(n for n, ok in (("Claude", claude), ("Gemini", gemini)) if ok) + ".")
    return _ligne("Intelligence artificielle (robots et assistant)", False, "Aucune clé d'IA : les robots ne peuvent pas réécrire les courriels.",
                  "Render → Environment : ANTHROPIC_API_KEY ou GEMINI_API_KEY.")


def _fichiers():
    try:
        import file_storage
        if file_storage.USE_R2:
            return _ligne("Fichiers des clients", True, f"Cloudflare R2 ({file_storage.MAX_FILE_MB} Mo par fichier).")
        return _ligne("Fichiers des clients", True, f"Gardés dans la base de données ({file_storage.MAX_FILE_MB} Mo par fichier). R2 non branché, c'est correct pour commencer.")
    except Exception as e:
        return _ligne("Fichiers des clients", False, f"Erreur : {type(e).__name__}")


async def _base():
    try:
        await asyncio.wait_for(get_database().command("ping"), timeout=5)
        return _ligne("Base de données", True, "Branchée.")
    except Exception as e:
        return _ligne("Base de données", False, f"Problème : {type(e).__name__}")


def _taxes():
    boutique = os.getenv("CHARGE_SALES_TAX", "false").lower() in ("true", "1", "oui")
    contrats = os.getenv("CONTRAT_TAXES", "non").lower() in ("oui", "true", "1")
    return _ligne("Taxes (TPS/TVQ)", not boutique and not contrats,
                  "Aucune taxe facturée (non inscrite)." if not boutique and not contrats
                  else f"Taxes ajoutées : boutique {'oui' if boutique else 'non'}, contrats {'oui' if contrats else 'non'}. Correct seulement si vous êtes inscrite.")


@router.get("/admin/branchements")
async def etat_des_branchements(current_user: dict = Depends(require_admin)):
    lignes = await asyncio.gather(_base(), _courriels(), _stripe(), _zoho())
    return {"success": True, "data": [lignes[0], lignes[1], lignes[2], _webhook(), _ia(), _fichiers(), lignes[3], _taxes()],
            "destinataire": os.getenv("ADMIN_EMAIL", "votre Gmail")}


@router.post("/admin/branchements/test-courriel")
async def courriel_test(current_user: dict = Depends(require_admin)):
    """Envoie un vrai courriel de test à la boîte de Noémie (ADMIN_EMAIL) : la seule vraie preuve que les courriels partent."""
    from email_service import email_service
    corps = email_service._wrap_email("<h2 style='color:#0d4f4f'>Test réussi ✅</h2><p>Si vous lisez ceci, les courriels du site arrivent bien dans votre boîte.</p>")
    destinataire = os.getenv("ADMIN_EMAIL", "")
    ok = await run_in_threadpool(email_service._send_email, destinataire or email_service.sender_email,
                                 "Test des courriels – Abrisia Plan", corps)
    return {"success": bool(ok), "message": "Courriel test envoyé : regardez votre boîte (et les indésirables)." if ok
            else "Le courriel n'est pas parti : la configuration des courriels ne fonctionne pas."}
