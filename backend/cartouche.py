"""Plans de la Collection : écrire le nom du client et l'adresse du projet dans la cartouche.

Quand une commande est payée, chaque plan PDF acheté est copié avec, sur chaque page,
« Client : … » et « Adresse du projet : … » dans une case réservée de la cartouche.
L'original n'est jamais modifié. Rien n'est envoyé au client : Noémie envoie le plan comme avant.

Case réservée (à laisser vide dans Plan7), mesurée depuis le coin en bas à droite de chaque feuille :
largeur 3,5 po, hauteur 0,75 po, à 0,5 po du bord droit et 0,5 po du bas. Marche avec tous les formats.

Les PDF d'Abrisia Atelier donnent eux-mêmes la place de leurs cases vides, dans leurs mots-clés :
« abrisia-client:x,y,l,h abrisia-adresse:x,y,l,h » (points, depuis le coin en bas à gauche).
On écrit alors seulement là, et jamais dans la case réservée, qui couvrirait le numéro de feuille.
"""
from io import BytesIO
import logging
import re
from datetime import datetime

from bson import ObjectId

logger = logging.getLogger(__name__)

POUCE = 72.0
LARGEUR = 3.5 * POUCE
HAUTEUR = 0.75 * POUCE
MARGE_DROITE = 0.5 * POUCE
MARGE_BAS = 0.5 * POUCE


def _ligne(c, texte: str, x: float, y: float, largeur: float):
    from reportlab.pdfbase.pdfmetrics import stringWidth
    taille = 9.0
    while taille > 5 and stringWidth(texte, "Helvetica", taille) > largeur:
        taille -= 0.5
    while stringWidth(texte, "Helvetica", taille) > largeur and len(texte) > 4:
        texte = texte[:-2] + "…"
    c.setFont("Helvetica", taille)
    c.drawString(x, y, texte)


def _cases(mots_cles) -> dict:
    """Cases vides données par Abrisia Atelier : {"client": (x, y, l, h), "adresse": (…)}"""
    nombre = r"(\d{1,5}(?:\.\d+)?)"
    trouve = re.findall(rf"abrisia-(client|adresse):{nombre},{nombre},{nombre},{nombre}(?=\s|$)", str(mots_cles or ""))
    return {nom: tuple(float(v) for v in valeurs) for nom, *valeurs in trouve}


def _dans_case(c, texte: str, case: tuple):
    """Écrit le texte dans la case, sur une ligne ou deux, assez petit pour ne jamais en sortir."""
    from reportlab.lib.utils import simpleSplit
    x, y, l, h = case
    taille = 14.0
    while True:
        lignes = simpleSplit(texte, "Helvetica", taille, l - 8)
        if taille <= 5 or len(lignes) * taille * 1.2 <= h - 4:
            break
        taille -= 0.5
    lignes = lignes[:max(1, int((h - 4) / (taille * 1.2)))]
    bas = y + (h + len(lignes) * taille * 1.2) / 2 - taille
    for i, ligne in enumerate(lignes):
        while c.stringWidth(ligne, "Helvetica", taille) > l - 8 and len(ligne) > 4:
            ligne = ligne[:-2] + "…"
        c.setFont("Helvetica", taille)
        c.drawString(x + 4, bas - i * taille * 1.2, ligne)


def tamponner(pdf: bytes, client: str, adresse: str) -> bytes:
    """Retourne une copie du PDF avec le client et l'adresse dans la case réservée de chaque page."""
    from pypdf import PdfReader, PdfWriter, Transformation
    from reportlab.pdfgen import canvas

    lecteur = PdfReader(BytesIO(pdf))
    mots_cles = str((lecteur.metadata or {}).get("/Keywords") or "")
    cases = _cases(mots_cles)
    atelier = "abrisia-" in mots_cles  # fait dans Abrisia Atelier : jamais la case réservée de Plan7
    ecrivain = PdfWriter(clone_from=lecteur)
    for page in ecrivain.pages:
        if page.rotation:
            page.transfer_rotation_to_content()
        boite = page.mediabox
        l, h = float(boite.width), float(boite.height)
        tampon = BytesIO()
        c = canvas.Canvas(tampon, pagesize=(l, h))
        if atelier:
            for nom, texte in (("client", client), ("adresse", adresse)):
                if nom in cases and texte:
                    _dans_case(c, texte, cases[nom])
        else:
            x = l - MARGE_DROITE - LARGEUR + 6
            haut = MARGE_BAS + HAUTEUR
            _ligne(c, f"Client : {client}", x, haut - 18, LARGEUR - 12)
            _ligne(c, f"Adresse du projet : {adresse or '—'}", x, haut - 36, LARGEUR - 12)
        c.showPage()
        c.save()
        tampon.seek(0)
        calque = PdfReader(tampon).pages[0]
        page.merge_transformed_page(calque, Transformation().translate(float(boite.left), float(boite.bottom)))
    sortie = BytesIO()
    ecrivain.write(sortie)
    return sortie.getvalue()


def _id_fichier(url: str):
    m = re.search(r"/api/fichiers/([0-9a-f]{24})", url or "")
    return m.group(1) if m else None


async def generer_plans_cartouche(db, order: dict) -> list:
    """Pour chaque plan acheté : copie avec la cartouche remplie, gardée en privé et notée sur la commande."""
    import file_storage
    if order.get("modification"):
        return []  # plan avec modifications : redessiné dans l'atelier, jamais une copie du plan d'origine
    client = (order.get("customer_name") or "").strip()
    adresse = (order.get("project_address") or "").strip()
    paires = [(it.get("product_id"), it.get("variant_id")) for it in (order.get("items") or []) if it.get("product_id")] \
        or [(order.get("kit_id"), None)]
    a_remplir = []  # (nom, adresse du PDF)
    for pid, vid in dict.fromkeys((p, v) for p, v in paires if p and ObjectId.is_valid(str(p))):
        produit = await db.products.find_one({"_id": ObjectId(str(pid))}, {"name": 1, "plan_file_url": 1}) or {}
        nom, url_plan = produit.get("name", "Modèle"), produit.get("plan_file_url")
        if vid and ObjectId.is_valid(str(vid)):
            # Variante achetée : son propre plan s'il y en a un, sinon celui du modèle de base
            variante = await db.variants.find_one({"_id": ObjectId(str(vid))}, {"name": 1, "plan_file_url": 1})
            if variante:
                nom = f"{nom} – {variante.get('name', '')}"
                url_plan = variante.get("plan_file_url") or url_plan
        a_remplir.append((nom, url_plan))
    # Les plans cochés en plus (garage, abri… à côté de la maison)
    cochees = {o["id"]: o["name"] for it in (order.get("items") or []) for o in it.get("selected_options") or []}
    for oid, nom in cochees.items():
        option = await db.product_options.find_one({"_id": ObjectId(oid)}, {"plan_file_url": 1})
        a_remplir.append((nom, (option or {}).get("plan_file_url")))

    plans, erreurs = [], []
    for nom, url_plan in a_remplir:
        fid = _id_fichier(url_plan)
        if not fid:
            erreurs.append(f"{nom} : pas de plan PDF dans la fiche du modèle")
            continue
        try:
            doc = await file_storage.get_file_doc(fid)
            if not doc or not doc.get("filename", "").lower().endswith(".pdf"):
                erreurs.append(f"{nom} : le plan n'est pas un PDF")
                continue
            original = await file_storage.read_bytes(doc)
            copie = tamponner(original, client, adresse)
            info = await file_storage.save_file(copie, f"{order.get('order_number', 'commande')} - {nom}.pdf",
                                                "application/pdf", "collection-cartouche", public=False)
            plans.append({"modele": nom, "filename": info["filename"], "url": info["url"], "id": info["id"]})
        except Exception as e:
            logger.error(f"Cartouche {order.get('order_number')} / {nom} : {e}")
            erreurs.append(f"{nom} : la cartouche n'a pas pu être remplie ({type(e).__name__})")
    await db.kit_orders.update_one({"_id": order["_id"]}, {"$set": {
        "plans_cartouche": plans, "plans_cartouche_erreurs": erreurs, "plans_cartouche_le": datetime.utcnow()}})
    return plans
