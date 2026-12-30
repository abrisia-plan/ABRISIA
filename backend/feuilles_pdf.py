"""Collection : la liste des feuilles d'un jeu de plans fait dans Abrisia Atelier, en mots simples.

Chaque feuille porte dans sa cartouche « A-3 de 26 », puis son titre, puis son format (« 11 x 17 »).
On lit seulement ce qui est écrit : une feuille absente du PDF n'est jamais dans la liste.
"""
import re
from io import BytesIO

NUMERO = re.compile(r"^[A-Z]{1,2}-\d+ de \d+$")
FORMAT = re.compile(r"^\d+(?:[.,]\d+)? ?x ?\d+(?:[.,]\d+)?(?: po)?$")

# (forme du titre, texte sur le site) : {} reçoit ce qui est entre parenthèses dans la forme, regroupé
GROUPES = [
    (r"Plan : (.+)", "Plans cotés : {}"),
    (r"Plan d'implantation.*", "Plan d'implantation (la maison sur le terrain)"),
    (r"Plan de fondation", "Plan de fondation"),
    (r"Plan de toiture", "Plan du toit"),
    (r"Élévation (avant|arrière|gauche|droite)\b.*", "Façades : {}"),
    (r"Coupe A-A|Coupe du bâtiment", "Coupe du bâtiment (vue de l'intérieur, du toit au sol)"),
    (r"Coupe de mur.*", "Coupe de mur, du toit à la fondation"),
    (r"Détail (?:du|de la|de l') ?(toit|plancher|fondation|plafond|faîte)\b.*", "Détails de construction : {}"),
    (r"Tableau des (portes|fenêtres)\b.*", "Tableaux avec les grandeurs : {}"),
    (r"Coupe des escaliers|Détail d'escalier.*|Marche et garde-corps", "Détails de l'escalier"),
    (r"Murs types|Compositions|Isolant selon l'endroit", "Composition des murs, des planchers et du toit"),
]


def titres(pdf: bytes) -> tuple:
    """(titres dans l'ordre, nombre total de pages)"""
    from pypdf import PdfReader
    lecteur = PdfReader(BytesIO(pdf))
    trouves = []
    for page in lecteur.pages:
        lignes = [x.strip() for x in page.extract_text().split("\n") if x.strip()]
        for i in range(len(lignes) - 1, -1, -1):
            if NUMERO.match(lignes[i]):
                titre = []
                for suite in lignes[i + 1:]:
                    if FORMAT.match(suite):
                        break
                    titre.append(suite)
                if 0 < len(titre) <= 3:
                    trouves.append(" ".join(titre)[:120])
                break
    return trouves, len(lecteur.pages)


def en_mots_simples(liste: list) -> list:
    groupes = {}  # texte -> morceaux, dans l'ordre des feuilles
    for titre in liste:
        for forme, texte in GROUPES:
            m = re.fullmatch(forme, titre, re.I)
            if m:
                morceaux = groupes.setdefault(texte, [])
                if m.groups() and m.group(1) and m.group(1).lower() not in morceaux:
                    morceaux.append(m.group(1).lower())
                break
        else:
            groupes.setdefault(titre.replace("{", "(").replace("}", ")"), [])
    return [texte.format(", ".join(morceaux)) for texte, morceaux in groupes.items()]


def lire(pdf: bytes) -> dict:
    liste, pages = titres(pdf)
    return {"feuilles": en_mots_simples(liste), "pages": pages, "lues": len(liste)}
