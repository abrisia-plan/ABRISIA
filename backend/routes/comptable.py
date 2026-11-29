"""Assistant comptable : Noémie lui écrit une question (« combien j'ai gagné ce mois-ci ? »,
« combien mettre de côté pour l'impôt ? »). Il répond avec les vrais chiffres du site (paiements reçus,
montants à recevoir, demandes), puis l'IA les explique simplement. Sans IA, il donne les chiffres."""
from datetime import datetime
import logging
from fastapi import APIRouter, Depends, HTTPException
from auth import require_admin
from database import get_database

logger = logging.getLogger(__name__)
router = APIRouter()

CONSIGNES_COMPTABLE = (
    "Tu es l'assistant comptable d'Abrisia Plan, une petite entreprise individuelle de plans résidentiels au Québec, "
    "non inscrite à la TPS/TVQ (moins de 30 000 $ de ventes par année). Tu réponds en français simple, en quelques phrases "
    "ou une petite liste, avec les chiffres fournis seulement (n'invente aucun montant). Tu peux donner des repères généraux "
    "(ex. mettre de côté environ 20 à 30 % du profit pour l'impôt et le RRQ d'une travailleuse autonome), en précisant que "
    "c'est une estimation et qu'un comptable confirme. Pas de signature.")


def _argent(n: float) -> str:
    return f"{n:,.2f} $".replace(",", " ").replace(".", ",")


async def chiffres(db, annee: int) -> dict:
    """Les vrais chiffres de l'année : paiements reçus (devis et Collection), à recevoir, demandes."""
    debut, fin = datetime(annee, 1, 1), datetime(annee + 1, 1, 1)
    recu, a_recevoir, par_mois = 0.0, 0.0, {m: 0.0 for m in range(1, 13)}
    signes, demandes = 0, 0
    async for d in db.devis.find({"created_at": {"$gte": debut, "$lt": fin}}):
        demandes += 1
        prix = float(d.get("estimated_budget") or 0)
        payes = [p for p in (d.get("depot_recu"), d.get("solde_paye")) if p]
        # un paiement complet est noté deux fois (dépôt et solde) avec la même référence : compté une fois
        refs, paye_ici = set(), 0.0
        for p in payes:
            if p.get("reference") and p.get("reference") in refs:
                continue
            refs.add(p.get("reference"))
            montant = float(p.get("montant") or 0)
            paye_ici += montant
            date = p.get("date")
            if isinstance(date, datetime) and date.year == annee:
                par_mois[date.month] += montant
        recu += paye_ici
        if d.get("contrat_signe"):
            signes += 1
            a_recevoir += max(0.0, prix - paye_ici)
    collection = 0.0
    async for o in db.kit_orders.find({"created_at": {"$gte": debut, "$lt": fin}, "status": {"$in": ["paid", "completed"]}}):
        collection += float(o.get("total_amount") or 0)
    return {"annee": annee, "demandes": demandes, "contrats_signes": signes, "recu_plans": round(recu, 2),
            "recu_collection": round(collection, 2), "total_recu": round(recu + collection, 2),
            "a_recevoir": round(a_recevoir, 2), "par_mois": {m: round(v, 2) for m, v in par_mois.items() if v}}


@router.post("/admin/comptable/demander")
async def demander_au_comptable(data: dict, current_user: dict = Depends(require_admin)):
    question = str(data.get("question") or "").strip()[:1000]
    if not question:
        raise HTTPException(status_code=400, detail="Écrivez votre question.")
    db = get_database()
    annee = int(data.get("annee") or datetime.utcnow().year)
    c = await chiffres(db, annee)
    mois = ", ".join(f"{m}/{annee} : {_argent(v)}" for m, v in c["par_mois"].items()) or "aucun paiement"
    resume = (f"Année {annee} : {c['demandes']} demandes de devis, {c['contrats_signes']} contrats signés. "
              f"Reçu pour les plans : {_argent(c['recu_plans'])}. Reçu de la Collection : {_argent(c['recu_collection'])}. "
              f"Total reçu : {_argent(c['total_recu'])}. À recevoir (contrats signés pas encore payés en entier) : "
              f"{_argent(c['a_recevoir'])}. Paiements par mois : {mois}. Dépenses : non suivies dans le site "
              "(elles sont dans votre tableau de dépenses).")
    reponse = ""
    try:
        from routes.robots import demander_a_l_ia
        reponse = await demander_a_l_ia(CONSIGNES_COMPTABLE, f"Les chiffres :\n{resume}\n\nLa question de Noémie : {question}")
    except Exception as e:
        logger.warning(f"Assistant comptable : IA indisponible : {e}")
    return {"success": True, "reponse": reponse or resume, "chiffres": c, "avec_ia": bool(reponse)}
