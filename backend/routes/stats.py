"""Tableau de bord, visiteurs et rapports annuels (Excel).

- Les visites sont comptées une fois par jour et par navigateur (identifiant anonyme).
  Le navigateur de l'admin n'envoie rien (voir frontend/src/lib/visits.js).
- Les devis et commandes faits avec les courriels de test de la propriétaire ne sont pas comptés.
"""
from datetime import datetime, timedelta
from io import BytesIO
import logging
import re

from fastapi import APIRouter, Depends, HTTPException, Request
import time
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from auth import require_admin, require_equipe
from database import get_database
import statuts

logger = logging.getLogger(__name__)
router = APIRouter(tags=["stats"])

# Courriels utilisés pour tester le site : exclus des chiffres et des rapports
DEFAULT_TEST_EMAILS = ["abrisia0plan@gmail.com", "noemie66667@gmail.com", "admin@abrisia-plan.ca"]

MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet",
        "août", "septembre", "octobre", "novembre", "décembre"]


class Visit(BaseModel):
    visitor_id: str
    path: str = "/"


async def _test_emails(db) -> list:
    doc = await db.site_settings.find_one({"key": "test_emails"})
    emails = (doc or {}).get("emails") or DEFAULT_TEST_EMAILS
    return [e.strip().lower() for e in emails if e and e.strip()]


def _not_test(field: str, emails: list) -> dict:
    """Filtre Mongo : exclut les courriels de test (sans tenir compte des majuscules)."""
    if not emails:
        return {}
    return {field: {"$not": re.compile("^(" + "|".join(re.escape(e) for e in emails) + ")$", re.I)}}


def _as_date(value):
    if isinstance(value, datetime):
        return value
    if isinstance(value, str):
        try:
            return datetime.fromisoformat(value.replace("Z", ""))
        except ValueError:
            return None
    return None


# Robots connus (Google, Facebook, outils de test...) : jamais comptés comme visiteurs
_ROBOTS = re.compile(r"bot|crawl|spider|slurp|facebookexternalhit|preview|headless|lighthouse|python|curl|wget|"
                     r"httpclient|java/|go-http|okhttp|axios|node-fetch|scrapy|monitor|uptime|pingdom", re.I)


def _est_robot(request: Request) -> bool:
    ua = request.headers.get("user-agent") or ""
    return len(ua) < 20 or bool(_ROBOTS.search(ua))


@router.post("/visit")
async def record_visit(visit: Visit, request: Request):
    """Compte un visiteur par jour (public, anonyme)."""
    if _est_robot(request):
        return {"success": False}
    vid = (visit.visitor_id or "")[:64]
    if not vid:
        return {"success": False}
    try:
        db = get_database()
        day = datetime.utcnow().strftime("%Y-%m-%d")
        await db.visits.update_one(
            {"day": day, "visitor_id": vid},
            {"$setOnInsert": {"day": day, "visitor_id": vid, "path": visit.path[:200], "created_at": datetime.utcnow()}},
            upsert=True,
        )
    except Exception as e:
        logger.warning(f"Visite non enregistrée: {e}")
    return {"success": True}


class PageView(BaseModel):
    path: str = "/"
    source: str = ""


# Anti-abus : au plus 60 pages vues par minute pour une même adresse (gardé en mémoire, jamais enregistré)
_vues_recentes: dict = {}
_index_pret = {"ok": False}


def _trop_de_vues(request: Request) -> bool:
    ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "")).split(",")[0].strip()
    minute = int(time.time() // 60)
    if len(_vues_recentes) > 5000:
        _vues_recentes.clear()
    cle = (ip, minute)
    _vues_recentes[cle] = _vues_recentes.get(cle, 0) + 1
    return _vues_recentes[cle] > 60


@router.post("/page-view")
async def record_page_view(view: PageView, request: Request):
    """Compte une page vue (public, anonyme : aucun identifiant, seulement la page et la provenance)."""
    if _est_robot(request) or _trop_de_vues(request):
        return {"success": False}
    try:
        if not _index_pret["ok"]:
            # Les pages vues s'effacent toutes seules après 13 mois
            await get_database().page_views.create_index("created_at", expireAfterSeconds=400 * 24 * 3600)
            _index_pret["ok"] = True
        path = (view.path or "/").split("?")[0][:120] or "/"
        if path.startswith("/suivi/"):
            path = "/suivi"  # le lien personnel d'un client n'est jamais gardé
        elif path.startswith("/reponse/"):
            path = "/reponse"  # page Accepter / Refuser d'une soumission : même règle
        source = re.sub(r"[^\w .-]", "", (view.source or ""))[:40]
        doc = {"day": datetime.utcnow().strftime("%Y-%m-%d"), "path": path, "created_at": datetime.utcnow()}
        if source:
            doc["source"] = source
        await get_database().page_views.insert_one(doc)
    except Exception as e:
        logger.warning(f"Page vue non enregistrée: {e}")
    return {"success": True}


async def _graphique_visites(db, now) -> dict:
    """30 derniers jours : visiteurs par jour, provenance et pages les plus vues."""
    jours = [(now - timedelta(days=i)).strftime("%Y-%m-%d") for i in range(29, -1, -1)]
    par_jour = {j: 0 for j in jours}
    async for row in db.visits.aggregate([{"$match": {"day": {"$gte": jours[0]}}},
                                          {"$group": {"_id": "$day", "n": {"$sum": 1}}}]):
        if row["_id"] in par_jour:
            par_jour[row["_id"]] = row["n"]
    sources = [{"nom": r["_id"], "n": r["n"]} async for r in db.page_views.aggregate([
        {"$match": {"day": {"$gte": jours[0]}, "source": {"$exists": True}}},
        {"$group": {"_id": "$source", "n": {"$sum": 1}}}, {"$sort": {"n": -1}}, {"$limit": 8}])]
    pages = [{"page": r["_id"], "n": r["n"]} async for r in db.page_views.aggregate([
        {"$match": {"day": {"$gte": jours[0]}}},
        {"$group": {"_id": "$path", "n": {"$sum": 1}}}, {"$sort": {"n": -1}}, {"$limit": 8}])]
    return {"visites_par_jour": [{"jour": j, "n": par_jour[j]} for j in jours], "sources": sources, "pages": pages}


async def _demandes_populaires(db, depuis, devis_filter) -> dict:
    """Ce que les clients demandent le plus (12 derniers mois) : options cochées, types de projet, forfaits."""
    options, types, forfaits = {}, {}, {}
    noms_forfaits = {"permis": "Plan pour permis", "complet": "Plan complet", "sur_mesure": "Sur mesure"}
    async for d in db.devis.find({**devis_filter, "created_at": {"$gte": depuis}},
                                 {"plans_noms": 1, "project_type": 1, "calculateur": 1}):
        for nom in d.get("plans_noms") or []:
            nom = re.sub(r"\s*\([^)]*\)\s*$", "", str(nom)).strip()  # « Plan de fondation (300 $) » -> « Plan de fondation »
            if nom:
                options[nom] = options.get(nom, 0) + 1
        t = (d.get("project_type") or (d.get("calculateur") or {}).get("type") or "").strip()
        if t:
            types[t] = types.get(t, 0) + 1
        f = (d.get("calculateur") or {}).get("forfait")
        if f:
            forfaits[noms_forfaits.get(f, f)] = forfaits.get(noms_forfaits.get(f, f), 0) + 1
    top = lambda dct: [{"nom": k, "n": v} for k, v in sorted(dct.items(), key=lambda kv: -kv[1])[:8]]
    return {"options_populaires": top(options), "types_populaires": top(types), "forfaits_populaires": top(forfaits)}


async def _mes_modeles(db, current_user: dict) -> dict:
    nom = (current_user.get("name") or "").strip()
    # Le créateur choisi dans la fiche du modèle ; sinon qui l'a ajouté, ou le nom de la dessinatrice
    sans_createur = {"createur_id": {"$in": [None, ""]}}
    conditions = [{"createur_id": current_user.get("id")},
                  {**sans_createur, "propose_par_id": current_user.get("id")}]
    if nom:
        conditions.append({**sans_createur, "designer_name": re.compile(f"^{re.escape(nom)}$", re.I)})
    from routes.ecommerce import ventes_par_modele
    ventes = await ventes_par_modele(db)
    modeles, vendus, vues = 0, 0, 0
    async for p in db.products.find({"$or": conditions}, {"views_count": 1}):
        modeles += 1
        vendus += ventes.get(str(p["_id"]), 0)
        vues += int(p.get("views_count") or 0)
    # Ses variantes d'un modèle de quelqu'un d'autre : leurs achats comptent aussi pour elle
    mes_variantes = {str(v["_id"]) async for v in db.variants.find({"createur_id": current_user.get("id")}, {"_id": 1})}
    if mes_variantes:
        modeles += len(mes_variantes)
        async for o in db.kit_orders.find({"status": {"$in": ["paid", "completed"]}, "items.variant_id": {"$in": list(mes_variantes)}},
                                          {"items": 1}):
            vendus += sum(1 for it in o.get("items") or [] if str(it.get("variant_id")) in mes_variantes)
    return {"mes_modeles": modeles, "mes_modeles_vendus": vendus, "mes_modeles_vues": vues}


@router.get("/admin/tableau-equipe")
async def tableau_equipe(current_user: dict = Depends(require_equipe)):
    """Petit tableau de bord de l'équipe (Claudia…) : le travail à faire et les visites.
    Jamais d'argent : ni revenus, ni paiements, ni prix, ni ventes."""
    from datetime import date
    db = get_database()
    emails = await _test_emails(db)
    now = datetime.utcnow()
    month_start = datetime(now.year, now.month, 1)
    devis_filter = _not_test("email", emails)
    pro_filter = _not_test("email", emails)
    aujourdhui = date.today().isoformat()  # même jour que l'agenda
    month_prefix = now.strftime("%Y-%m")
    return {
        "success": True,
        "mois": f"{MOIS[now.month - 1]} {now.year}",
        "visiteurs_mois": len(await db.visits.distinct("visitor_id", {"day": {"$regex": f"^{month_prefix}"}})),
        "visiteurs_jour": len(await db.visits.distinct("visitor_id", {"day": now.strftime("%Y-%m-%d")})),
        "devis_total": await db.devis.count_documents(devis_filter),
        "devis_mois": await db.devis.count_documents({**devis_filter, "created_at": {"$gte": month_start}}),
        "devis_a_traiter": await db.devis.count_documents({**devis_filter, "status": statuts.NOUVELLE}),
        "devis_en_cours": await db.devis.count_documents(
            {**devis_filter, "status": {"$in": [statuts.ENVOYE, statuts.A_REVISER, statuts.SIGNE, statuts.EN_COURS]}}),
        "a_approuver": await db.robot_actions.count_documents({"statut": "a_approuver", "type": {"$ne": "soumission"}}),
        "messages_total": await db.contacts.count_documents({}),
        "messages_a_traiter": await db.contacts.count_documents({"prospect_id": {"$in": [None, ""]}}),
        "rappels": await db.agenda.count_documents({"fait": {"$ne": True}, "jour": {"$lte": aujourdhui},
                                                     "pour": {"$ne": "Noémie seulement"}}),
        "partenaires_actifs": len(await db.pro_contacts.distinct("email", {**pro_filter, "suivi": "Partenaire actif"})),
        "pro_a_traiter": await db.pro_contacts.count_documents(
            {**pro_filter, "suivi": {"$nin": ["Partenaire actif", "Dossier fermé"]}}),
        "modeles_en_attente": await db.products.count_documents({"en_attente": True}),
        # Ses modèles de la Collection (ajoutés par elle, ou à son nom comme dessinatrice) : le nombre vendu seulement
        **(await _mes_modeles(db, current_user)),
        # Graphiques des visiteurs (30 jours, provenance, pages) et ce que les clients demandent : aucun montant
        **(await _graphique_visites(db, now)),
        # Ce que les clients demandent le plus : les types de projet seulement (choix de Noémie)
        "types_populaires": (await _demandes_populaires(db, now - timedelta(days=365), devis_filter))["types_populaires"],
    }


@router.get("/admin/dashboard")
async def dashboard(periode: str = "mois", current_user: dict = Depends(require_admin)):
    db = get_database()
    emails = await _test_emails(db)
    now = datetime.utcnow()
    month_start = datetime(now.year, now.month, 1)
    year_start = datetime(now.year, 1, 1)
    # Période choisie en haut du tableau de bord : ce mois, cette année ou depuis le début
    # ou un mois précis, écrit AAAA-MM (ex. 2026-11)
    fin = datetime(2100, 1, 1)
    if re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", periode or ""):
        a, m = int(periode[:4]), int(periode[5:])
        debut = datetime(a, m, 1)
        fin = datetime(a + 1, 1, 1) if m == 12 else datetime(a, m + 1, 1)
        jour_prefixe = periode
    else:
        if periode not in ("mois", "annee", "tout"):
            periode = "mois"
        debut = {"mois": month_start, "annee": year_start, "tout": datetime(2000, 1, 1)}[periode]
        jour_prefixe = {"mois": now.strftime("%Y-%m"), "annee": str(now.year), "tout": ""}[periode]
    dans_periode = {"$gte": debut, "$lt": fin}

    devis_filter = _not_test("email", emails)
    orders_filter = _not_test("customer_email", emails)

    devis_mois = await db.devis.count_documents({**devis_filter, "created_at": {"$gte": month_start}})
    devis_attente = await db.devis.count_documents({**devis_filter, "status": statuts.NOUVELLE})
    commandes_mois = await db.kit_orders.count_documents({**orders_filter, "created_at": {"$gte": month_start}})
    commandes_annee = await db.kit_orders.count_documents({**orders_filter, "created_at": {"$gte": year_start}})
    # Demandes Pro (Espace Pro) : un bloc à part, ce ne sont pas des devis de particuliers
    pro_filter = _not_test("email", emails)
    pro_mois = await db.pro_contacts.count_documents({**pro_filter, "created_at": {"$gte": month_start}})
    pro_a_traiter = await db.pro_contacts.count_documents(
        {**pro_filter, "suivi": {"$nin": ["Partenaire actif", "Dossier fermé"]}})
    # Revenus des plans sur mesure et des entrepreneurs (Pro) : paiements notés cette année
    # (dépôt et solde). Pro = devis fait avec le courriel d'un entrepreneur de l'Espace Pro.
    courriels_pro = {str(e).strip().lower() for e in await db.pro_contacts.distinct("email") if e}
    revenus_sur_mesure, revenus_pro = 0.0, 0.0
    async for d in db.devis.find({**devis_filter, "$or": [{"depot_recu": {"$ne": None}}, {"solde_paye": {"$ne": None}}]},
                                 {"email": 1, "depot_recu": 1, "solde_paye": 1}):
        refs = set()
        for paiement in (d.get("depot_recu"), d.get("solde_paye")):
            if not isinstance(paiement, dict):
                continue
            ref = paiement.get("reference")
            if ref and ref in refs:
                continue  # paiement complet noté deux fois avec la même référence
            refs.add(ref)
            date = _as_date(paiement.get("date"))
            if not date or date < debut or date >= fin:
                continue
            try:
                montant = float(paiement.get("montant") or 0)
            except (TypeError, ValueError):
                montant = 0.0
            if str(d.get("email") or "").strip().lower() in courriels_pro:
                revenus_pro += montant
            else:
                revenus_sur_mesure += montant
    revenus_collection_periode = 0.0
    async for o in db.kit_orders.find({**orders_filter, "created_at": dans_periode,
                                        "status": {"$in": ["paid", "completed"]}}, {"total_amount": 1}):
        revenus_collection_periode += float(o.get("total_amount") or 0)
    revenus_annee = 0.0
    async for o in db.kit_orders.find({**orders_filter, "created_at": {"$gte": year_start},
                                        "status": {"$in": ["paid", "completed"]}}, {"total_amount": 1}):
        revenus_annee += float(o.get("total_amount") or 0)

    today = now.strftime("%Y-%m-%d")
    month_prefix = now.strftime("%Y-%m")
    visiteurs_jour = len(await db.visits.distinct("visitor_id", {"day": today}))
    visiteurs_mois = len(await db.visits.distinct("visitor_id", {"day": {"$regex": f"^{month_prefix}"}}))
    since = (now - timedelta(days=29)).strftime("%Y-%m-%d")
    visites_30j = await db.visits.count_documents({"day": {"$gte": since}})

    years = set()
    for coll in (db.devis, db.kit_orders):
        async for d in coll.find({}, {"created_at": 1}):
            dt = _as_date(d.get("created_at"))
            if dt:
                years.add(dt.year)
    years.add(now.year)

    return {
        "success": True,
        "mois": f"{MOIS[now.month - 1]} {now.year}",
        "annee": now.year,
        "devis_mois": devis_mois,
        "devis_attente": devis_attente,
        "periode": periode,
        "devis_periode": await db.devis.count_documents({**devis_filter, "created_at": dans_periode}),
        "commandes_periode": await db.kit_orders.count_documents({**orders_filter, "created_at": dans_periode}),
        "pro_periode": await db.pro_contacts.count_documents({**pro_filter, "created_at": dans_periode}),
        "revenus_collection_periode": round(revenus_collection_periode, 2),
        "visiteurs_periode": len(await db.visits.distinct(
            "visitor_id", {"day": {"$regex": f"^{jour_prefixe}"}} if jour_prefixe else {})),
        "revenus_sur_mesure": round(revenus_sur_mesure, 2),
        "revenus_pro": round(revenus_pro, 2),
        "pro_mois": pro_mois,
        "pro_a_traiter": pro_a_traiter,
        "commandes_mois": commandes_mois,
        "commandes_annee": commandes_annee,
        "revenus_annee": round(revenus_annee, 2),
        "visiteurs_jour": visiteurs_jour,
        "visiteurs_mois": visiteurs_mois,
        "visites_30j": visites_30j,
        "annees": sorted(years, reverse=True),
        "courriels_test": emails,
        "devis_sans_reponse": await db.devis.count_documents(
            {**devis_filter, "status": statuts.NOUVELLE, "created_at": {"$lt": now - timedelta(hours=24)}}),
        **(await _graphique_visites(db, now)),
        **(await _demandes_populaires(db, now - timedelta(days=365), devis_filter)),
    }


async def registre_factures(db, year: int, emails: list) -> list:
    """Toutes les factures de l'année (dépôt et solde), en ordre de numéro."""
    lignes = []
    async for d in db.devis.find({**_not_test("email", emails),
                                  "$or": [{"facture_depot.numero": {"$exists": True}}, {"facture_solde.numero": {"$exists": True}}]}):
        client = f"{d.get('prenom', '')} {d.get('nom', '')}".strip()
        for sorte, champ, paye in (("Dépôt", "facture_depot", "depot_recu"), ("Solde", "facture_solde", "solde_paye")):
            f = d.get(champ) or {}
            dt = _as_date(f.get("date"))
            if not f.get("numero") or not dt or dt.year != year:
                continue
            p = d.get(paye) or {}
            dp = _as_date(p.get("date"))
            lignes.append([f["numero"], dt.strftime("%Y-%m-%d"), client, d.get("email", ""), sorte,
                           d.get("estimated_budget") or "", p.get("montant", "") if p else "",
                           dp.strftime("%Y-%m-%d") if dp else "", p.get("mode", "") if p else "", p.get("reference", "") if p else ""])
    return sorted(lignes, key=lambda l: l[0])


@router.get("/admin/reports/{year}/csv")
async def report_csv(year: int, current_user: dict = Depends(require_admin)):
    """Le même rapport en CSV, encodé UTF-8 avec BOM et séparé par des points-virgules :
    Excel (français) l'ouvre directement, avec les accents."""
    import csv, io
    db = get_database()
    emails = await _test_emails(db)
    start, end = datetime(year, 1, 1), datetime(year + 1, 1, 1)
    out = io.StringIO()
    w = csv.writer(out, delimiter=";")
    w.writerow(["Date", "Prénom", "Nom", "Courriel", "Type de projet", "Statut", "Prix convenu ($)", "Dépôt payé ($)", "Solde payé ($)"])
    async for d in db.devis.find({**_not_test("email", emails), "created_at": {"$gte": start, "$lt": end}}).sort("created_at", 1):
        dt = _as_date(d.get("created_at"))
        w.writerow([dt.strftime("%Y-%m-%d") if dt else "", d.get("prenom", ""), d.get("nom", ""), d.get("email", ""),
                    d.get("project_type", ""), d.get("status", ""), d.get("estimated_budget") or "",
                    (d.get("depot_recu") or {}).get("montant", ""), (d.get("solde_paye") or {}).get("montant", "")])
    contenu = "﻿" + out.getvalue()
    return StreamingResponse(iter([contenu.encode("utf-8")]), media_type="text/csv; charset=utf-8",
                             headers={"Content-Disposition": f'attachment; filename="Abrisia-rapport-{year}.csv"'})


@router.get("/admin/reports/{year}")
async def yearly_report(year: int, current_user: dict = Depends(require_admin)):
    """Rapport Excel d'une année : résumé par mois, devis, commandes."""
    try:
        from openpyxl import Workbook
        from openpyxl.styles import Font, PatternFill
    except ImportError:
        raise HTTPException(status_code=500, detail="Module Excel non installé sur le serveur")

    db = get_database()
    emails = await _test_emails(db)
    start, end = datetime(year, 1, 1), datetime(year + 1, 1, 1)

    devis = [d async for d in db.devis.find({**_not_test("email", emails), "created_at": {"$gte": start, "$lt": end}})
             .sort("created_at", 1)]
    orders = [o async for o in db.kit_orders.find({**_not_test("customer_email", emails), "created_at": {"$gte": start, "$lt": end}})
              .sort("created_at", 1)]
    visits = [v async for v in db.visits.find({"day": {"$regex": f"^{year}-"}}, {"day": 1, "visitor_id": 1})]

    wb = Workbook()
    bold = Font(bold=True, color="FFFFFF")
    fill = PatternFill("solid", fgColor="0F5E5A")

    def header(ws, cols, widths):
        ws.append(cols)
        for i, c in enumerate(ws[1]):
            c.font, c.fill = bold, fill
            ws.column_dimensions[c.column_letter].width = widths[i] if i < len(widths) else 18
        ws.freeze_panes = "A2"

    ws = wb.active
    ws.title = "Résumé"
    header(ws, ["Mois", "Demandes de devis", "Commandes Collection", "Revenus payés ($)", "Visiteurs"], [14, 18, 20, 18, 12])
    for m in range(1, 13):
        dv = sum(1 for d in devis if _as_date(d.get("created_at")) and _as_date(d["created_at"]).month == m)
        od = [o for o in orders if _as_date(o.get("created_at")) and _as_date(o["created_at"]).month == m]
        rev = sum(float(o.get("total_amount") or 0) for o in od if o.get("status") in ("paid", "completed"))
        vis = len({v["visitor_id"] for v in visits if v["day"][5:7] == f"{m:02d}"})
        ws.append([MOIS[m - 1], dv, len(od), round(rev, 2), vis])
    ws.append(["Total", len(devis), len(orders),
               round(sum(float(o.get("total_amount") or 0) for o in orders if o.get("status") in ("paid", "completed")), 2),
               len({v["visitor_id"] for v in visits})])
    for c in ws[ws.max_row]:
        c.font = Font(bold=True)

    ws = wb.create_sheet("Devis")
    header(ws, ["Date", "Prénom", "Nom", "Courriel", "Téléphone", "Type de projet", "Services choisis",
                "Estimation calculateur ($)", "Statut", "Notes"], [12, 14, 16, 28, 14, 18, 50, 14, 12, 60])
    for d in devis:
        dt = _as_date(d.get("created_at"))
        calc = d.get("calculateur") or {}
        ws.append([dt.strftime("%Y-%m-%d") if dt else "", d.get("prenom", ""), d.get("nom", ""), d.get("email", ""),
                   d.get("telephone", ""), d.get("project_type", ""), ", ".join(d.get("plans_noms") or d.get("plans_choisis") or []),
                   calc.get("estimation") or "", d.get("status", ""), (d.get("notes") or "")[:2000]])

    ws = wb.create_sheet("Commandes")
    header(ws, ["Date", "Numéro", "Modèle", "Client", "Courriel", "Sous-total ($)", "Taxes ($)", "Total ($)", "Statut"],
           [12, 18, 28, 22, 28, 14, 12, 12, 12])
    for o in orders:
        dt = _as_date(o.get("created_at"))
        ws.append([dt.strftime("%Y-%m-%d") if dt else "", o.get("order_number", ""), o.get("kit_name", ""),
                   o.get("customer_name", ""), o.get("customer_email", ""), o.get("subtotal") or 0,
                   o.get("tax_amount") or 0, o.get("total_amount") or 0, o.get("status", "")])

    # Factures de l'année (dépôt et solde) : le registre à garder pour la comptabilité
    ws = wb.create_sheet("Factures")
    header(ws, ["Numéro", "Date", "Client", "Courriel", "Facture", "Prix du contrat ($)", "Payé ($)", "Date du paiement", "Mode", "Référence"],
           [12, 12, 24, 28, 10, 16, 12, 16, 16, 24])
    for ligne in await registre_factures(db, year, emails):
        ws.append(ligne)

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="Abrisia-rapport-{year}.xlsx"'},
    )
