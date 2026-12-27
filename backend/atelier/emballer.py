"""Prépare Abrisia Atelier pour le site : compresse et chiffre les fichiers (ce dépôt est public).

    ATELIER_CLE=... python backend/atelier/emballer.py <dossier de l'application>

La clé est la même que dans la base (settings, « atelier_cle »). Ne jamais l'écrire dans ce dépôt.
"""
import gzip
import os
import shutil
import sys
from pathlib import Path

from cryptography.fernet import Fernet

source, ici = Path(sys.argv[1]), Path(__file__).resolve().parent
cle = Fernet(os.environ["ATELIER_CLE"])
for nom, fichier in {"page": "index.html", "hors-ligne": "hors-ligne.js"}.items():
    data = (source / fichier).read_bytes()
    if b"<title>Abrisia Atelier<" not in data[:20000]:
        sys.exit(f"{fichier} n'est pas Abrisia Atelier")
    (ici / f"{nom}.bin").write_bytes(cle.encrypt(gzip.compress(data, 9, mtime=0)))
    print(nom, (ici / f"{nom}.bin").stat().st_size // 1024, "Ko")

# Bibliothèques libres (licence MIT, avis gardé dans le fichier) : publiques, chargées seulement au besoin
for fichier in ("three.min.js", "dwg.js"):
    shutil.copyfile(source / fichier, ici.parents[1] / "frontend" / "public" / "atelier" / fichier)
