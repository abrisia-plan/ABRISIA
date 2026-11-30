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


MOTS_PRIX = ("prix", "cher", "budget", "coût", "cout", "moins", "dispendieux", "trop", "$")
STATUTS_APRES_SOUMISSION = ("Soumission envoyée", "Soumission acceptée", "Soumission à réviser", "Contrat signé",
                            "Dépôt reçu (50 %)", "Solde payé", "En cours", "Terminé")


async def analyse_prix(db, annee: int) -> dict:
    """Est-ce que mes prix fonctionnent ? Les soumissions envoyées : combien acceptées, refusées, sans réponse,
    les prix moyens, et ce que les clients disent du prix quand ils refusent."""
    debut, fin = datetime(annee, 1, 1), datetime(annee + 1, 1, 1)
    envoyees_robot = {a["devis_id"] async for a in db.robot_actions.find({"type": "soumission", "statut": "envoye"}, {"devis_id": 1})}
    acceptees, refusees, attente, commentaires_prix, refus_contact = [], [], [], [], 0
    async for d in db.devis.find({"created_at": {"$gte": debut, "$lt": fin}}):
        refus = d.get("soumission_refusee") or {}
        if refus.get("etape") == "premier contact":
            refus_contact += 1
        envoyee = (d.get("soumission_envoyee_le") or str(d["_id"]) in envoyees_robot or d.get("contrat_signe")
                   or d.get("status") in STATUTS_APRES_SOUMISSION or refus.get("etape") == "soumission")
        if not envoyee:
            continue
        prix = float(d.get("estimated_budget") or 0)
        surface = float((d.get("calculateur") or {}).get("surface") or 0)
        ligne = {"prix": prix, "pi2": prix / surface if prix and surface else 0}
        if d.get("contrat_signe"):
            acceptees.append(ligne)
        elif refus.get("etape") == "soumission":
            refusees.append(ligne)
            texte = str(refus.get("commentaire") or "")
            if texte and any(m in texte.lower() for m in MOTS_PRIX):
                commentaires_prix.append(texte[:200])
        else:
            attente.append(ligne)

    def moyenne(lignes, cle):
        v = [l[cle] for l in lignes if l[cle]]
        return round(sum(v) / len(v), 2) if v else 0

    reponses = len(acceptees) + len(refusees)
    taux = round(100 * len(acceptees) / reponses) if reponses else 0
    if reponses < 3:
        verdict = ("Pas encore assez de réponses pour juger (il en faut au moins 3). "
                   "Continuez d'envoyer vos soumissions : je vous le dirai dès que j'en saurai assez.")
    elif taux >= 70:
        verdict = (f"{taux} % des clients acceptent : vos prix sont probablement trop bas. Presque tout le monde dit oui, "
                   "vous pourriez monter un peu vos prix sans perdre de clients.")
    elif taux >= 30:
        verdict = f"{taux} % des clients acceptent : vos prix fonctionnent bien. Gardez-les comme ça."
    else:
        verdict = (f"Seulement {taux} % des clients acceptent. "
                   + ("Plusieurs disent que c'est trop cher : vos prix sont peut-être trop hauts pour eux."
                      if commentaires_prix else
                      "Les clients ne parlent pas du prix dans leurs refus : la raison est peut-être ailleurs (délai, contenu, suivi)."))
    return {"annee": annee, "soumissions": reponses + len(attente), "acceptees": len(acceptees), "refusees": len(refusees),
            "sans_reponse": len(attente), "taux_acceptation": taux, "prix_moyen_accepte": moyenne(acceptees, "prix"),
            "prix_moyen_refuse": moyenne(refusees, "prix"), "pi2_moyen_accepte": moyenne(acceptees, "pi2"),
            "pi2_moyen_refuse": moyenne(refusees, "pi2"), "refus_prix": len(commentaires_prix),
            "commentaires_prix": commentaires_prix[:5], "non_au_premier_contact": refus_contact, "verdict": verdict}


@router.get("/admin/comptable/prix")
async def mes_prix_fonctionnent(annee: int = 0, current_user: dict = Depends(require_admin)):
    db = get_database()
    return {"success": True, "data": await analyse_prix(db, annee or datetime.utcnow().year)}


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
    p = await analyse_prix(db, annee)
    resume += (f" Soumissions envoyées : {p['soumissions']} ({p['acceptees']} acceptées, {p['refusees']} refusées, "
               f"{p['sans_reponse']} sans réponse ; taux d'acceptation {p['taux_acceptation']} %). "
               f"Prix moyen accepté : {_argent(p['prix_moyen_accepte'])}, refusé : {_argent(p['prix_moyen_refuse'])}. "
               f"Refus qui parlent du prix : {p['refus_prix']}. Avis sur les prix : {p['verdict']}")
    reponse = ""
    try:
        from routes.robots import demander_a_l_ia
        reponse = await demander_a_l_ia(CONSIGNES_COMPTABLE, f"Les chiffres :\n{resume}\n\nLa question de Noémie : {question}")
    except Exception as e:
        logger.warning(f"Assistant comptable : IA indisponible : {e}")
    return {"success": True, "reponse": reponse or resume, "chiffres": c, "avec_ia": bool(reponse)}
