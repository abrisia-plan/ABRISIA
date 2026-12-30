import smtplib
import os
import html
import email_texts
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from email.mime.application import MIMEApplication
from email.mime.image import MIMEImage
from datetime import datetime
from zoneinfo import ZoneInfo
import logging

logger = logging.getLogger(__name__)


def _now_qc():
    """Heure du Québec (le serveur Render est à l'heure universelle)"""
    return datetime.now(ZoneInfo("America/Toronto"))


def _format_size(size):
    if size < 1024 * 1024:
        return f"{max(1, round(size / 1024))} Ko"
    return f"{size / 1024 / 1024:.1f} Mo"

# Guides envoyés aux clients (frontend/public/guides), en liens dans les courriels.
# Le Guide des dimensions et les documents internes ne sont jamais envoyés.
# Logo blanc du bandeau vert des courriels, intégré au courriel (cid)
LOGO_CID = "logo-abrisia"
try:
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", "logo-email-blanc.png"), "rb") as _f:
        LOGO_BYTES = _f.read()
except OSError:
    LOGO_BYTES = b""

GUIDE_1 = ('Abrisia — Guide 1 : Avant votre devis', 'guide-1-avant-la-soumission.pdf')
GUIDE_CROQUIS = ('Guide de croquis — Abrisia Plan', 'guide-de-croquis.pdf')
GUIDE_2 = ('Abrisia — Guide 2 : Démarrage du contrat', 'guide-2-demarrage-du-contrat.pdf')
GUIDE_3 = ('Abrisia — Guide 3 : Votre projet et votre municipalité', 'guide-3-votre-projet-et-votre-municipalite.pdf')
GUIDE_APPAREILS = ('Abrisia — Guide des appareils', 'guide-des-appareils.pdf')
GUIDE_FICHE_CHOIX = ('Abrisia — Fiche de choix (sur mesure)', 'fiche-de-choix-sur-mesure.pdf')

# Guides qu'on peut joindre (en liens) à un courriel envoyé à la main depuis l'admin
GUIDES_MANUELS = {
    'guide_1': GUIDE_1, 'croquis': GUIDE_CROQUIS, 'guide_2': GUIDE_2, 'guide_3': GUIDE_3,
    'appareils': GUIDE_APPAREILS, 'fiche_choix': GUIDE_FICHE_CHOIX,
}

# Qui signe le courriel : clé -> (nom affiché, adresse, signature).
# Une seule adresse pour les clients (contact@) : c'est plus simple pour eux, et toutes les
# réponses reviennent au même endroit (Gmail, par ImprovMX). Seule la signature change.
FACEBOOK_URL = 'https://www.facebook.com/profile.php?id=61595755656587'

EXPEDITEURS = {
    'contact': ('Abrisia Plan', 'contact@abrisia-plan.ca', 'Abrisia Plan'),
    'noemie': ('Noémie – Abrisia Plan', 'contact@abrisia-plan.ca', 'Noémie, dessinatrice – Abrisia Plan'),
    'claudia': ('Claudia – Abrisia Plan', 'contact@abrisia-plan.ca', 'Claudia, dessinatrice – Abrisia Plan'),
    # Robot Vendeur : soumissions, contrats, factures, relances (préparés par l'assistant, vérifiés par l'équipe)
    'devis': ('Abrisia Plan', 'contact@abrisia-plan.ca', "L'équipe Abrisia Plan"),
}

# Moyen de communication choisi -> mots du courriel de dépôt
CONTACT_MOYENS = {'Par téléphone': 'téléphone', 'Par courriel': 'courriel', 'Par texto': 'texto',
                  'telephone': 'téléphone', 'courriel': 'courriel', 'texto': 'texto'}
FORFAITS = ('permis', 'complet', 'sur_mesure')
FORFAIT_NOMS = {'permis': 'Plan pour permis', 'complet': 'Plan complet', 'sur_mesure': 'Sur mesure'}


def html_to_text(body: str) -> str:
    """Le texte lisible d'un courriel, pour la note dans Zoho."""
    import re
    text = re.sub(r'<a [^>]*href="([^"]+)"[^>]*>(.*?)</a>', r'\2 (\1)', body, flags=re.S)
    text = re.sub(r'<(br|/p|/h2|/li|/div)\s*/?>', '\n', text)
    text = re.sub(r'<[^>]+>', '', text)
    text = html.unescape(text)
    return re.sub(r'\n\s*\n+', '\n\n', '\n'.join(line.strip() for line in text.splitlines())).strip()


class EmailService:
    def __init__(self):
        self.smtp_server = os.getenv('SMTP_HOST', 'smtp.gmail.com')
        self.smtp_port = int(os.getenv('SMTP_PORT', 587))
        self.sender_email = os.getenv('SENDER_EMAIL', 'abrisia0plan@gmail.com')
        self.sender_password = os.getenv('SENDER_PASSWORD')
        self.app_url = os.getenv('APP_URL', 'https://www.abrisia-plan.ca')
        # Adresse montrée aux clients (bas de chaque courriel) : une seule, celle de la compagnie
        self.contact_public = os.getenv('CONTACT_EMAIL', 'contact@abrisia-plan.ca')
        # Envoi via l'API web de Resend (Render gratuit bloque le SMTP)
        self.resend_api_key = os.getenv('RESEND_API_KEY')
        # Tant que le domaine abrisia-plan.ca n'est pas vérifié chez Resend,
        # on utilise l'adresse de test, qui ne peut écrire qu'au propriétaire du compte.
        self.resend_from = os.getenv('RESEND_FROM', 'Abrisia Plan <onboarding@resend.dev>')

    def _branded_header(self):
        return f"""
        <div style="background: linear-gradient(135deg, #0f766e 0%, #115e59 100%); padding: 24px 30px; text-align: center;">
            <table style="margin: 0 auto;"><tr>
                <td style="padding-right: 12px; vertical-align: middle;">
                    <img src="cid:{LOGO_CID}" alt="Abrisia" width="56" height="55" style="display: block; width: 56px; height: 55px; border: 0;">
                </td>
                <td style="vertical-align: middle;">
                    <span style="color: white; font-size: 22px; font-weight: bold; letter-spacing: 1px;">ABRISIA PLAN</span>
                </td>
            </tr></table>
            <p style="color: #99f6e4; font-size: 12px; margin: 8px 0 0 0; letter-spacing: 0.5px;">Des espaces sur mesure, conçus pour votre réalité</p>
        </div>"""

    def _branded_footer(self):
        # Pied aux couleurs d'Abrisia : notre vert et le doré (pas de bleu), les mêmes coordonnées que le site
        lien = 'color: #D9B97E; text-decoration: none; font-size: 12px; margin: 0 8px;'
        return f"""
        <div style="background: #0F524D; padding: 24px 30px; text-align: center;">
            <p style="color: #ffffff; font-size: 13px; margin: 0 0 6px 0; font-weight: 600;">ABRISIA PLAN</p>
            <p style="color: #E9E3D6; font-size: 12px; margin: 0 0 4px 0;">Des espaces sur mesure, conçus pour votre réalité</p>
            <p style="color: #E9E3D6; font-size: 12px; margin: 0 0 4px 0;">Plans pour permis partout au Québec, 100 % en ligne, en français</p>
            <p style="color: #E9E3D6; font-size: 12px; margin: 0 0 12px 0;">Selon le Code de construction du Québec</p>
            <div style="border-top: 1px solid #2E6E68; padding-top: 12px; margin-top: 4px;">
                <a href="{self.app_url}" style="{lien}">abrisia-plan.ca</a>
                <a href="mailto:{self.contact_public}" style="{lien}">{self.contact_public}</a>
                <a href="{FACEBOOK_URL}" style="{lien}">Facebook</a>
                <a href="{self.app_url}/rendez-vous" style="{lien}">Prendre rendez-vous</a>
            </div>
            <p style="color: #B9CFCB; font-size: 11px; margin: 10px 0 0 0;">© {_now_qc().year} Abrisia Plan. Tous droits réservés.</p>
        </div>"""

    def _wrap_email(self, body_content):
        """Enveloppe le contenu dans le template brandé"""
        # Mode sombre : on déclare que le courriel supporte les deux modes, et on donne nos propres couleurs sombres
        # (Gmail et les téléphones assombrissent sinon les couleurs tout seuls, parfois mal)
        return f"""
        <html>
        <head>
        <meta name="color-scheme" content="light dark">
        <meta name="supported-color-schemes" content="light dark">
        <style>
          :root {{ color-scheme: light dark; supported-color-schemes: light dark; }}
          @media (prefers-color-scheme: dark) {{
            .abr-fond {{ background: #0b1f1f !important; }}
            .abr-carte {{ background: #102a2a !important; color: #e6f2f1 !important; }}
            .abr-carte p, .abr-carte li, .abr-carte td, .abr-carte strong {{ color: #e6f2f1 !important; }}
            .abr-carte a {{ color: #5eead4 !important; }}
            .abr-carte h1, .abr-carte h2, .abr-carte h3 {{ color: #5eead4 !important; }}
            .abr-carte div[style*="background: #f"], .abr-carte div[style*="background:#f"],
            .abr-carte div[style*="background: white"], .abr-carte table[style*="border-top"] {{ background: #163838 !important; }}
            .abr-carte a[style*="background"] {{ color: #ffffff !important; }}
            /* Bouton blanc cassé (« Prendre rendez-vous ») : il garde son texte vert, lisible */
            .abr-carte a.abr-btn-clair {{ color: #0f766e !important; background: #f5f0e6 !important; }}
          }}
          [data-ogsc] .abr-carte, [data-ogsc] .abr-carte p {{ color: #e6f2f1 !important; }}
        </style>
        </head>
        <body class="abr-fond" style="font-family: 'Segoe UI', Arial, sans-serif; color: #333; line-height: 1.6; background: #f1f5f9; padding: 20px; margin: 0;">
            <div class="abr-carte" style="max-width: 600px; margin: 0 auto; background: white; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.08);">
                {self._branded_header()}
                <div style="padding: 30px;">
                    {body_content}
                </div>
                {self._branded_footer()}
            </div>
        </body>
        </html>"""
    
    def _send_email(self, to_email, subject, html_content, attachments=None, expediteur=None):
        # Le logo blanc voyage dans le courriel (image intégrée) : il s'affiche sans « Afficher les images »
        if f"cid:{LOGO_CID}" in (html_content or "") and not LOGO_BYTES:
            html_content = html_content.replace(f"cid:{LOGO_CID}", f"{self.app_url}/logo-email-blanc.png")
        """Méthode interne pour envoyer un email.

        attachments : liste de (nom du fichier, contenu en bytes), envoyés en pièces jointes.
        expediteur : (nom affiché, adresse) choisi dans l'admin ; sinon l'expéditeur habituel du site.
        """
        if self.resend_api_key:
            return self._send_email_resend(to_email, subject, html_content, attachments, expediteur)
        try:
            message = MIMEMultipart("mixed")
            corps = MIMEMultipart("related")
            message.attach(corps)
            message["Subject"] = subject
            message["From"] = f"Abrisia Plan <{self.sender_email}>"
            message["To"] = to_email
            copie = self._copie_pour_abrisia(to_email)
            if copie:
                message["Bcc"] = copie

            html_part = MIMEText(html_content, "html")
            corps.attach(html_part)
            if LOGO_BYTES and f"cid:{LOGO_CID}" in html_content:
                logo = MIMEImage(LOGO_BYTES, "png")
                logo.add_header("Content-ID", f"<{LOGO_CID}>")
                logo.add_header("Content-Disposition", "inline", filename="logo-abrisia.png")
                corps.attach(logo)
            for filename, content in attachments or []:
                part = MIMEApplication(content, Name=filename)
                part["Content-Disposition"] = f'attachment; filename="{filename}"'
                message.attach(part)
            
            with smtplib.SMTP(self.smtp_server, self.smtp_port) as server:
                server.starttls()
                server.login(self.sender_email, self.sender_password)
                server.send_message(message)
            
            logger.info(f"✅ Email envoyé à {to_email}")
            return True
        except Exception as e:
            logger.error(f"❌ Erreur envoi email à {to_email}: {str(e)}")
            return False

    def _copie_pour_abrisia(self, to_email):
        """Une copie cachée de chaque courriel envoyé à un client arrive dans le Gmail d'Abrisia
        (par le site, les robots, Noémie ou Claudia), pour en garder la trace. Pas de copie des avis internes."""
        copie = os.getenv('ADMIN_EMAIL', 'abrisia0plan@gmail.com').strip()
        destinataire = str(to_email or '').strip().lower()
        internes = {copie.lower(), str(self.sender_email or '').lower(), 'contact@abrisia-plan.ca'}
        if not copie or destinataire in internes or destinataire.endswith('@abrisia-plan.ca'):
            return None
        return copie

    def _send_email_resend(self, to_email, subject, html_content, attachments=None, expediteur=None):
        """Envoie un email par l'API web de Resend (https://resend.com)"""
        import requests
        import base64
        payload = {
            "from": f"{expediteur[0]} <{expediteur[1]}>" if expediteur else self.resend_from,
            "to": [to_email],
            # La réponse du client revient à l'adresse choisie (reçue dans Gmail grâce à ImprovMX)
            "reply_to": expediteur[1] if expediteur else self.sender_email,
            "subject": subject,
            "html": html_content,
        }
        copie = self._copie_pour_abrisia(to_email)
        if copie:
            payload["bcc"] = [copie]
        if attachments:
            payload["attachments"] = [
                {"filename": name, "content": base64.b64encode(content).decode()}
                for name, content in attachments
            ]
        if LOGO_BYTES and f"cid:{LOGO_CID}" in html_content:
            payload.setdefault("attachments", []).append(
                {"filename": "logo-abrisia.png", "content": base64.b64encode(LOGO_BYTES).decode(), "content_id": LOGO_CID,
                 # Sans ce type, Resend l'envoie comme « application/octet-stream » et Gmail montre une image cassée
                 "content_type": "image/png"})
        try:
            resp = requests.post(
                "https://api.resend.com/emails",
                headers={"Authorization": f"Bearer {self.resend_api_key}"},
                json=payload,
                timeout=120,
            )
            if resp.status_code >= 300:
                logger.error(f"❌ Resend a refusé l'email à {to_email}: {resp.status_code} {resp.text}")
                return False
            logger.info(f"✅ Email envoyé à {to_email} (Resend)")
            return True
        except Exception as e:
            logger.error(f"❌ Erreur envoi email (Resend) à {to_email}: {str(e)}")
            return False

    @staticmethod
    def _kit_options(order_data):
        """Les plans cochés en plus (garage, abri…), déjà comptés dans le prix du modèle (noms échappés)."""
        return list(dict.fromkeys(html.escape(o["name"]) for it in order_data.get("items") or [] for o in it.get("selected_options") or []))

    @staticmethod
    def _kit_tableau(order_data):
        """Détail d'une commande de la Collection : modèle, sous-total, taxes, total (valeurs déjà échappées)."""
        cellule = 'padding: 10px; border-bottom: 1px solid #e5e7eb;'
        materiaux = ""
        if order_data.get('include_materials'):
            materiaux = (f'<tr><td style="{cellule}">+ Liste des matériaux</td>'
                         f'<td style="{cellule} text-align: right;">{order_data["materials_price"]:.2f} $</td></tr>')
        modif = order_data.get('modification')
        if modif:
            materiaux += (f'<tr><td style="{cellule}"><strong>{"Plans de meubles" if modif.get("meubles") else "Modifications"}</strong><br><span style="white-space: pre-wrap;">{html.escape(modif["liste"])}</span></td>'
                          f'<td style="{cellule} text-align: right; vertical-align: top;">{modif["prix"]:.2f} $</td></tr>')
        options = EmailService._kit_options(order_data)
        if options:
            materiaux = (f'<tr><td style="{cellule}">Plans choisis en plus :<br>{"<br>".join(options)}</td>'
                         f'<td style="{cellule} text-align: right; vertical-align: top;">Inclus</td></tr>') + materiaux
        taxes = ""
        if order_data.get('tax_amount'):
            taxes = (f'<tr><td style="{cellule}">Taxes (TPS + TVQ)</td>'
                     f'<td style="{cellule} text-align: right;">{order_data["tax_amount"]:.2f} $</td></tr>')
        return f"""
            <div style="background: #f0fdf4; border-radius: 8px; padding: 16px; margin: 16px 0; text-align: center;">
                <p style="margin: 0 0 4px 0; color: #64748b; font-size: 13px;">Numéro de commande</p>
                <p style="margin: 0; font-size: 22px; font-weight: bold; color: #0f766e; font-family: monospace;">{order_data['order_number']}</p>
            </div>
            <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
                <tr style="background: #f8fafc;">
                    <td style="{cellule} font-weight: bold;">Modèle : {order_data['kit_name']}</td>
                    <td style="{cellule} text-align: right;">{order_data['base_price']:.2f} $</td>
                </tr>
                {materiaux}
                <tr><td style="{cellule}">Sous-total</td><td style="{cellule} text-align: right;">{order_data['subtotal']:.2f} $</td></tr>
                {taxes}
                <tr style="background: #0f766e; color: white;">
                    <td style="padding: 14px; font-weight: bold; font-size: 16px;">TOTAL</td>
                    <td style="padding: 14px; text-align: right; font-weight: bold; font-size: 16px;">{order_data['total_amount']:.2f} $</td>
                </tr>
            </table>"""

    @staticmethod
    def _kit_echappe(order_data):
        return {**order_data,
                "customer_name": html.escape(str(order_data.get('customer_name') or '')),
                "kit_name": html.escape(str(order_data.get('kit_name') or ''))}

    def send_kit_order_confirmation_to_client(self, order_data, awaiting_invoice=False):
        """Confirmation de commande de la Collection (textes de l'admin, page « Courriels »).
        awaiting_invoice : commande sans paiement en ligne, la facture suit par courriel."""
        try:
            order_data = self._kit_echappe(order_data)
            prenom = order_data['customer_name'].split(' ')[0] if order_data['customer_name'] else ''
            subject = email_texts.get('kit_confirmation_objet')
            modif = order_data.get('modification')
            texte = email_texts.get('meubles_payee' if modif and modif.get('meubles') else 'modif_payee' if modif else 'kit_confirmation_facture' if awaiting_invoice else 'kit_confirmation_payee')
            fin = email_texts.get('modif_fin' if modif else 'kit_confirmation_fin')
            maison = order_data.get('meubles_pour')
            meubles = (email_texts.as_html(email_texts.get('meubles_invitation'), modele=maison['name'])
                       + self._gros_bouton(f"{self.app_url}/collection?meubles={maison['id']}", 'Demander mes meubles')) if maison else ''
            body = f"""
                        <p style="font-size: 16px;">Bonjour {prenom},</p>
                        <h2 style="color: #0f766e; margin: 20px 0 10px 0; font-size: 20px;">{'Commande reçue' if awaiting_invoice else 'Commande confirmée'}</h2>
                        {email_texts.as_html(texte)}
                        {self._kit_tableau(order_data)}
                        {email_texts.as_html(fin)}
                        {self._gros_bouton(f"{self.app_url}/rendez-vous", 'Choisir mon rendez-vous')}
                        {meubles}
                        <p style="margin-top: 20px; font-size: 14px;">Au plaisir,<br><strong>Abrisia Plan</strong></p>
            """
            return self._send_email(order_data['customer_email'], subject, self._wrap_email(body))
        except Exception as e:
            logger.error(f"❌ Erreur envoi confirmation client: {str(e)}")
            return False

    def corps_kit_courriel(self, order_data, sorte):
        """Facture ou envoi des plans d'un modèle de la Collection (texte de l'admin) : le contenu du courriel."""
        # Les valeurs sont échappées par as_html : on lui passe le prénom et le modèle tels quels
        valeurs = {"prenom": str(order_data.get('customer_name') or '').split(' ')[0], "modele": order_data.get('kit_name') or ''}
        cle = 'collection_facture' if sorte == 'facture' else 'collection_plans'
        order_data = self._kit_echappe(order_data)
        corps = email_texts.as_html(email_texts.get(cle), **valeurs)
        if sorte == 'facture':
            corps += self._kit_tableau(order_data)
            corps += ('<div style="background: #f0fdfa; border-left: 4px solid #0f766e; border-radius: 6px; padding: 14px 16px; margin: 20px 0;">'
                      '<p style="margin: 0 0 6px 0;"><strong>Comment payer</strong></p>'
                      + email_texts.as_html(email_texts.get('contrat_paiement')).replace('{numero}', html.escape(order_data['order_number']))
                      + f'<p style="margin: 6px 0 0 0;">Numéro de commande : <strong>{order_data["order_number"]}</strong></p></div>')
        else:
            nom, fichier = GUIDES_MANUELS['guide_3']
            corps += (f'<div style="background: #f0fdfa; border-left: 4px solid #0f766e; border-radius: 6px; padding: 14px 16px; margin: 20px 0;">'
                      f'<p style="margin: 0;">📄 <a href="{self.app_url}/guides/{fichier}" style="color: #0f766e;">{nom}</a></p></div>')
        corps += self._gros_bouton(f"{self.app_url}/rendez-vous", 'Choisir mon rendez-vous')
        corps += '<p style="margin-top: 20px;">Au plaisir,<br><strong>Abrisia Plan</strong></p>'
        return corps

    def send_kit_courriel(self, order_data, sorte, attachments=None):
        """Envoie la facture (sorte='facture') ou les plans (sorte='plans') d'un modèle de la Collection.
        Retourne le texte envoyé (pour l'historique), ou None."""
        try:
            to = (order_data.get('customer_email') or '').strip()
            if not to:
                return None
            objet = email_texts.get('collection_facture_objet' if sorte == 'facture' else 'collection_plans_objet')
            if sorte == 'facture':
                objet += f" no {order_data['order_number']}"
            body = self.corps_kit_courriel(order_data, sorte)
            if not self._send_email(to, objet, self._wrap_email(body), attachments=attachments):
                return None
            return f"Objet : {objet}\n\n{html_to_text(body)}"
        except Exception as e:
            logger.error(f"Erreur courriel Collection ({sorte}) : {e}")
            return None

    def send_kit_order_notification_to_admin(self, order_data):
        """Envoie notification de nouvelle commande à l'admin"""
        try:
            subject = f"🛒 Nouvelle commande kit #{order_data['order_number']} - {order_data['customer_name']}"
            
            modif = order_data.get('modification')
            modif_html = f"""<h3 style="color: #0f766e;">✏️ {'Meubles' if modif.get('meubles') else 'Modifications'} à dessiner ({modif['prix']:.2f} $)</h3>
                        <p style="white-space: pre-wrap; background: #f8f9fa; border-radius: 8px; padding: 15px;">{html.escape(modif['liste'])}</p>
                        <p><strong>Adresse du projet :</strong> {html.escape(order_data.get('project_address') or 'Non précisée')}</p>""" if modif else ''
            reste = ("Tu peux commencer à dessiner les meubles." if modif.get('meubles') else "Tu peux commencer à dessiner les modifications.") if modif else "Il reste à envoyer le plan au client."
            materials_info = "❌ Non incluse" if not order_data.get('include_materials') else f"✅ Incluse (+{order_data['materials_price']:.2f} $)"
            
            if order_data.get('status') == 'paid':
                paiement = f"""<div style="background: #ecfdf5; border-radius: 8px; padding: 15px; text-align: center;">
                            <p style="margin: 0; color: #065f46;">
                                ✅ <strong>Paiement reçu par carte</strong><br>
                                <span style="font-size: 14px;">{reste}</span>
                            </p>
                        </div>"""
            else:
                paiement = """<div style="background: #fef3c7; border-radius: 8px; padding: 15px; text-align: center;">
                            <p style="margin: 0; color: #92400e;">
                                ⏳ <strong>En attente de paiement</strong><br>
                                <span style="font-size: 14px;">Envoyez la facture au client, ou surveillez votre boîte Interac.</span>
                            </p>
                        </div>"""

            html_content = f"""
            <html>
            <body style="font-family: Arial, sans-serif; color: #333; line-height: 1.6; background: #f5f5f5; padding: 20px;">
                <div style="max-width: 600px; margin: 0 auto; background: white; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
                    
                    <div style="background: linear-gradient(135deg, #0f766e 0%, #115e59 100%); color: white; padding: 30px; text-align: center;">
                        <h1 style="margin: 0; font-size: 28px;">🛒 Nouvelle commande !</h1>
                        <p style="margin: 10px 0 0 0; font-size: 20px; font-family: monospace;">{order_data['order_number']}</p>
                    </div>
                    
                    <div style="padding: 30px;">
                        
                        <div style="background: #ecfdf5; border: 1px solid #10b981; border-radius: 8px; padding: 20px; margin-bottom: 20px;">
                            <h3 style="margin: 0 0 10px 0; color: #065f46;">💰 Montant total</h3>
                            <p style="margin: 0; font-size: 32px; font-weight: bold; color: #0f766e;">{order_data['total_amount']:.2f} $</p>
                        </div>
                        
                        <h3 style="color: #0f766e;">👤 Client</h3>
                        <table style="width: 100%; margin-bottom: 20px;">
                            <tr>
                                <td style="padding: 5px 0;"><strong>Nom :</strong></td>
                                <td>{order_data['customer_name']}</td>
                            </tr>
                            <tr>
                                <td style="padding: 5px 0;"><strong>Email :</strong></td>
                                <td><a href="mailto:{order_data['customer_email']}" style="color: #0f766e;">{order_data['customer_email']}</a></td>
                            </tr>
                            <tr>
                                <td style="padding: 5px 0;"><strong>Téléphone :</strong></td>
                                <td>{order_data.get('customer_phone') or 'Non fourni'}</td>
                            </tr>
                        </table>
                        
                        <h3 style="color: #0f766e;">📦 Commande</h3>
                        <table style="width: 100%; margin-bottom: 20px;">
                            <tr>
                                <td style="padding: 5px 0;"><strong>Kit :</strong></td>
                                <td>{order_data['kit_name']}</td>
                            </tr>
                            <tr>
                                <td style="padding: 5px 0;"><strong>Plans cochés en plus :</strong></td>
                                <td>{', '.join(self._kit_options(order_data)) or 'Aucun'}</td>
                            </tr>
                            <tr>
                                <td style="padding: 5px 0;"><strong>Prix kit :</strong></td>
                                <td>{order_data['base_price']:.2f} $</td>
                            </tr>
                            <tr>
                                <td style="padding: 5px 0;"><strong>Liste matériaux :</strong></td>
                                <td>{materials_info}</td>
                            </tr>
                            <tr>
                                <td style="padding: 5px 0;"><strong>Taxes :</strong></td>
                                <td>{order_data['tax_amount']:.2f} $</td>
                            </tr>
                        </table>
                        {modif_html}
                        
                        {f'''
                        <div style="background: #f8fafc; border-radius: 8px; padding: 15px; margin-bottom: 20px;">
                            <h4 style="margin: 0 0 10px 0; color: #64748b;">📝 Notes du client</h4>
                            <p style="margin: 0;">{order_data.get("notes")}</p>
                        </div>
                        ''' if order_data.get('notes') else ''}
                        
                        {paiement}
                        
                    </div>
                    
                    <div style="background: #f8fafc; padding: 20px; text-align: center; font-size: 12px; color: #64748b;">
                        <p style="margin: 0;">Commande reçue le {_now_qc().strftime('%d/%m/%Y à %H:%M')}</p>
                    </div>
                </div>
            </body>
            </html>
            """
            
            return self._send_email(self.sender_email, subject, html_content)
            
        except Exception as e:
            logger.error(f"❌ Erreur envoi notification admin: {str(e)}")
            return False

    def send_candidature_notification(self, candidature_data, attachments=None):
        """Envoie la candidature (avec le CV en pièce jointe) à l'adresse de l'entreprise"""
        try:
            esc = lambda key, default='': html.escape(str(candidature_data.get(key) or default))
            subject = f"Nouvelle candidature - {candidature_data.get('nom', 'Candidat')}"
            message = esc('message').replace('\n', '<br>')
            body = f"""
                <h2 style="color: #0f766e; margin: 0 0 16px 0;">Nouvelle candidature</h2>
                <p style="color: #64748b; font-size: 13px; margin: 0 0 16px 0;">{_now_qc().strftime('%d/%m/%Y à %H:%M')}</p>
                <table style="width: 100%; margin-bottom: 20px;">
                    <tr><td style="padding: 6px 0; font-weight: bold; width: 30%;">Nom :</td><td>{esc('nom')}</td></tr>
                    <tr><td style="padding: 6px 0; font-weight: bold;">Courriel :</td><td><a href="mailto:{esc('email')}" style="color: #0f766e;">{esc('email')}</a></td></tr>
                    <tr><td style="padding: 6px 0; font-weight: bold;">Téléphone :</td><td>{esc('telephone', 'Non fourni')}</td></tr>
                    <tr><td style="padding: 6px 0; font-weight: bold;">CV :</td><td>{esc('cv_filename', 'Fichier joint')} (en pièce jointe)</td></tr>
                </table>
                {f'<div style="background: #f8f9fa; border-radius: 8px; padding: 15px; border-left: 4px solid #0f766e;"><p style="margin: 0;">{message}</p></div>' if message else ''}
            """
            recipient = os.getenv('ADMIN_EMAIL', 'abrisia0plan@gmail.com')
            return self._send_email(recipient, subject, self._wrap_email(body), attachments)
        except Exception as e:
            logger.error(f"Erreur envoi notification candidature: {str(e)}")
            return False

    def send_modele_propose_notification(self, nom_modele, par):
        """Avis à Noémie : un membre de l'équipe a proposé un modèle pour la Collection"""
        from html import escape
        subject = f"🏠 Modèle à approuver - {nom_modele}"
        body = f"""
            <h2 style="margin-top: 0;">Un modèle attend ton approbation</h2>
            <p><strong>{escape(par or "L'équipe")}</strong> a ajouté le modèle <strong>{escape(nom_modele or "")}</strong> à la Collection.</p>
            <p>Il est caché du site. Pour le publier : Admin, Collection ABRISIA, bouton « Publier ».</p>
            <p style="text-align: center; margin: 24px 0;"><a href="{self.app_url}/admin" style="display: inline-block; background: #0f766e; color: white; padding: 12px 25px; border-radius: 8px; text-decoration: none; font-weight: bold;">Ouvrir l'admin</a></p>
        """
        return self._send_email(self.sender_email, subject, self._wrap_email(body))

    def send_review_notification(self, review_data):
        """Envoie notification de nouveau temoignage à l'admin"""
        try:
            stars = "⭐" * review_data.get('rating', 5)
            subject = f"💬 Nouveau témoignage - {review_data.get('client_name', 'Client')} ({stars})"
            html_content = f"""
            <html>
            <body style="font-family: Arial, sans-serif; color: #333; line-height: 1.6; background: #f5f5f5; padding: 20px;">
                <div style="max-width: 600px; margin: 0 auto; background: white; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
                    <div style="background: linear-gradient(135deg, #0f766e 0%, #115e59 100%); color: white; padding: 30px; text-align: center;">
                        <h1 style="margin: 0; font-size: 24px;">💬 Nouveau témoignage client</h1>
                        <p style="margin: 10px 0 0 0; font-size: 28px;">{stars}</p>
                    </div>
                    <div style="padding: 30px;">
                        <table style="width: 100%; margin-bottom: 20px;">
                            <tr><td style="padding: 5px 0; font-weight: bold;">Client :</td><td>{review_data.get('client_name', '')}</td></tr>
                            <tr><td style="padding: 5px 0; font-weight: bold;">Courriel :</td><td>{review_data.get('client_email', '')}</td></tr>
                            <tr><td style="padding: 5px 0; font-weight: bold;">Note :</td><td>{review_data.get('rating', 5)}/5</td></tr>
                            <tr><td style="padding: 5px 0; font-weight: bold;">Projet :</td><td>{review_data.get('project_type', 'Non spécifié')}</td></tr>
                            <tr><td style="padding: 5px 0; font-weight: bold;">Recommanderait Abrisia :</td><td>{f"{review_data['recommande_note']}/5 (pour vous seulement)" if review_data.get('recommande_note') else 'Pas répondu'}</td></tr>
                        </table>
                        <div style="background: #f8f9fa; border-radius: 8px; padding: 20px; border-left: 4px solid #0f766e;">
                            <p style="margin: 0; font-style: italic; font-size: 16px;">"{review_data.get('comment', '')}"</p>
                        </div>
                        <div style="background: #fef3c7; border-radius: 8px; padding: 15px; text-align: center; margin-top: 20px;">
                            <p style="margin: 0; color: #92400e;">⏳ <strong>En attente d'approbation</strong><br>Connectez-vous à l'admin pour approuver ou rejeter cet avis.</p>
                        </div>
                        <div style="text-align: center; margin: 20px 0;">
                            <a href="{self.app_url}/admin" style="display: inline-block; background: #0f766e; color: white; padding: 12px 25px; border-radius: 8px; text-decoration: none; font-weight: bold;">Gérer les témoignages</a>
                        </div>
                    </div>
                </div>
            </body>
            </html>
            """
            return self._send_email(self.sender_email, subject, html_content)
        except Exception as e:
            logger.error(f"❌ Erreur envoi notification temoignage: {str(e)}")
            return False
        
    def client_link(self, devis_data, etape: str) -> str:
        """Lien personnel du client vers une étape de son dossier (questionnaire, vérification)."""
        if not devis_data.get('_id') or not devis_data.get('client_token'):
            return ''
        return f"{self.app_url}/suivi/{devis_data['_id']}/{etape}?t={devis_data['client_token']}"

    def _suivi_block(self, devis_data, etape, titre, texte, bouton, guides):
        """Encadré du courriel client : bouton vers son lien personnel et guides PDF."""
        link = self.client_link(devis_data, etape)
        button = (f'<p style="margin: 12px 0;"><a href="{html.escape(link)}" style="display: inline-block; background: #0f766e; color: #ffffff; '
                  f'text-decoration: none; padding: 10px 18px; border-radius: 999px; font-weight: bold;">{bouton}</a></p>') if link else ''
        guide_links = "".join(
            f'<p style="margin: 0 0 4px 0;">📄 <a href="{self.app_url}/guides/{fichier}" style="color: #0f766e;">{nom}</a></p>'
            for nom, fichier in guides
        )
        return f"""
                <div style="background: #f0fdfa; border-left: 4px solid #0f766e; border-radius: 6px; padding: 14px 16px; margin: 20px 0;">
                    <p style="margin: 0 0 6px 0;"><strong>{titre}</strong></p>
                    {f'<p style="margin: 0;">{texte}</p>' if link else ''}
                    {button}
                    <p style="margin: 10px 0 6px 0;"><strong>Nos guides, au besoin :</strong></p>
                    {guide_links}
                </div>"""

    def build_depot_email(self, devis_data):
        """Courriel de confirmation du dépôt, selon le forfait : (objet, html), ou None sans forfait."""
        forfait = devis_data.get('forfait') or (devis_data.get('calculateur') or {}).get('forfait')
        if forfait not in FORFAITS:
            forfait = None
        values = {
            'prenom': devis_data.get('prenom') or '',
            'moyen': CONTACT_MOYENS.get((devis_data.get('contact_preference') or '').strip(),
                                        'le moyen de communication que vous préférez'),
        }
        guides = [GUIDE_2]
        if forfait in ('complet', 'sur_mesure'):
            guides.append(GUIDE_APPAREILS)
        if forfait == 'sur_mesure':
            guides.append(GUIDE_FICHE_CHOIX)
        liens = "".join(
            f'<p style="margin: 0 0 4px 0;">📄 <a href="{self.app_url}/guides/{fichier}" style="color: #0f766e;">{nom}</a></p>'
            for nom, fichier in guides
        )
        link = self.client_link(devis_data, 'verification')
        bouton = (f'<p style="margin: 20px 0;"><a href="{html.escape(link)}" style="display: inline-block; background: #0f766e; color: #ffffff; '
                  f'text-decoration: none; padding: 10px 18px; border-radius: 999px; font-weight: bold;">Ouvrir ma liste de vérification</a></p>') if link else ''
        # Un seul courriel au paiement : « Dessin 1 · Premier contact » (félicitations, ce qui a été approuvé,
        # on commence le plan préliminaire), avec les guides et la liste de vérification
        try:
            from routes.devis import _resume_besoins
            values['resume'] = _resume_besoins(devis_data)
        except Exception:
            values['resume'] = ''
        values['projet'] = (devis_data.get('project_type') or 'votre projet').lower()
        subject = email_texts.fill(email_texts.get('modele_bienvenue_objet'), **values)
        body = f"""
                <h2 style="color: #0d4f4f; margin: 0 0 16px 0;">{html.escape(subject)}</h2>
                {self.texte_riche(email_texts.fill(email_texts.get('modele_bienvenue'), **values))}
                <div style="background: #f0fdfa; border-left: 4px solid #0f766e; border-radius: 6px; padding: 14px 16px; margin: 20px 0;">
                    {liens}
                </div>
                {bouton}
                <p style="margin-top: 24px;">Au plaisir,<br><strong>Abrisia Plan</strong></p>
            """
        return subject, body

    @staticmethod
    def texte_riche(text):
        """Le texte d'un courriel, mis en page aux couleurs d'Abrisia :
        - « Titre :» suivi de lignes « • … » → encadré avec une liste (✓ pour ce qui est inclus) ;
        - lignes « Libellé : 1 234 $ » → tableau de prix (Total en gras, Dépôt en vert) ;
        - le reste → paragraphes normaux."""
        import re
        blocs = []
        for para in [p.strip() for p in str(text).split("\n\n") if p.strip()]:
            lignes = [l.strip() for l in para.split("\n") if l.strip()]
            puces = [l for l in lignes[1:] if l.startswith("•")]
            if len(lignes) > 1 and lignes[0].endswith(":") and len(puces) == len(lignes) - 1:
                titre = html.escape(lignes[0].rstrip(":").strip())
                inclus = "inclus" in titre.lower() or "compris" in titre.lower()
                marque = "✓" if inclus else "•"
                items = "".join(
                    f'<li style="margin: 0 0 6px 0; padding-left: 22px; position: relative;">'
                    f'<span style="position: absolute; left: 0; color: #0f766e; font-weight: bold;">{marque}</span>'
                    f'{html.escape(l.lstrip("•").strip())}</li>' for l in puces)
                fond = "#f0fdfa" if inclus else "#f8fafc"
                blocs.append(f'<div style="background: {fond}; border-radius: 10px; padding: 14px 18px; margin: 16px 0;">'
                             f'<p style="margin: 0 0 8px 0; color: #0f766e; font-weight: bold;">{titre}</p>'
                             f'<ul style="list-style: none; margin: 0; padding: 0;">{items}</ul></div>')
            elif all(re.search(r"\s:\s.*\d.*\$", l) for l in lignes):
                rangees = ""
                for l in lignes:
                    lib, val = [x.strip() for x in l.split(" : ", 1)]
                    val = val.rstrip(".")
                    if lib.lower().startswith("dépôt"):
                        style = "background: #0f766e; color: #ffffff; font-weight: bold;"
                    elif lib.lower().startswith(("total", "prix proposé")):
                        style = "font-weight: bold; font-size: 17px; border-top: 2px solid #0f172a;"
                    else:
                        style = "color: #334155;"
                    rangees += (f'<tr><td style="padding: 9px 14px; {style}">{html.escape(lib)}</td>'
                                f'<td style="padding: 9px 14px; text-align: right; white-space: nowrap; {style}">{html.escape(val)}</td></tr>')
                blocs.append(f'<table style="width: 100%; border-collapse: collapse; margin: 18px 0; border: 1px solid #e2e8f0; '
                             f'border-radius: 10px; overflow: hidden;">{rangees}</table>')
            else:
                blocs.append(f'<p style="margin: 0 0 14px 0;">{"<br>".join(html.escape(l) for l in lignes)}</p>')
        return "".join(blocs)

    # Boutons de réponse ajoutés à certains modèles : (texte du bouton, choix, couleur)
    BOUTONS_REPONSE = {
        'preliminaires': ("Votre réponse en un clic :", [("J'approuve", 'preliminaire_ok', '#0d9488'),
                                                          ("J'ai des changements", 'preliminaire_changements', '#475569')]),
        'mise_a_jour': ("Votre réponse en un clic :", [("Je suis prêt à passer en mode approbation pour mon plan final", 'pret_approbation', '#0d9488'),
                                                        ("J'ai d'autres changements", 'preliminaire_changements', '#475569')]),
        'pre_final': ("Votre plan vous convient-il ?", [("Oui, il me convient", 'approbation_oui', '#0d9488'),
                                                         ("Non, il manque quelque chose", 'approbation_non', '#475569')]),
    }

    def lien_reponse(self, devis_data, choix):
        if not devis_data.get('_id') or not devis_data.get('client_token'):
            return ''
        return f"{self.app_url}/reponse/{devis_data['_id']}?t={devis_data['client_token']}&choix={choix}"

    def lien_contrat(self, devis_data):
        if not devis_data.get('_id') or not devis_data.get('client_token'):
            return ''
        return f"{self.app_url}/contrat/{devis_data['_id']}?t={devis_data['client_token']}"

    def lien_facture(self, devis_data):
        if not devis_data.get('_id') or not devis_data.get('client_token'):
            return ''
        return f"{self.app_url}/facture/{devis_data['_id']}?t={devis_data['client_token']}"

    @staticmethod
    def _gros_bouton(lien, texte, aide=''):
        """Bouton aux couleurs d'Abrisia, lisible aussi en mode sombre (couleurs pleines, texte blanc)"""
        return (f'<div style="margin: 22px 0;"><a href="{html.escape(lien)}" '
                f'style="display: inline-block; background: #0d9488; color: #ffffff; text-decoration: none; '
                f'padding: 12px 22px; border-radius: 999px; font-weight: bold;">{html.escape(texte)}</a>'
                + (f'<p style="margin: 8px 0 0 0; color: #64748b; font-size: 13px;">{html.escape(aide)}</p>' if aide else '')
                + '</div>')

    def _bloc_boutons(self, devis_data, modele):
        # Soumission et contrat : un seul bouton, vers la page « Ma soumission » (soumission + contrat, réponse en ligne)
        if modele in ('soumission', 'contrat') and devis_data.get('client_token'):
            return self._gros_bouton(self.lien_contrat(devis_data), 'Voir mon devis',
                                     'Votre forfait, ce qu\'il comprend, le prix et le contrat, sur une seule page. '
                                     'Vous pouvez y revenir quand vous voulez.')
        # Remerciement : un bouton vers la page Témoignage du site
        if modele == 'merci':
            return self._gros_bouton(f"{self.app_url}/temoignage", 'Laisser un témoignage', 'Quelques mots sur votre expérience nous aideraient beaucoup.')
        # Réponse à un message « Nous joindre » : un seul bouton, prendre rendez-vous (appel ou rencontre)
        if modele == 'message':
            style = ('display: inline-block; margin: 4px 6px 4px 0; text-decoration: none; padding: 10px 16px; '
                     'border-radius: 999px; font-weight: bold;')
            return (f'<div style="margin: 22px 0;">'
                    f'<a href="{html.escape(self.app_url)}/rendez-vous" style="{style} background: #0d9488; color: #ffffff;">Prendre rendez-vous</a>'
                    f'</div>')
        if modele not in self.BOUTONS_REPONSE or not devis_data.get('client_token'):
            return ''
        titre, boutons = self.BOUTONS_REPONSE[modele]
        liens = "".join(
            f'<a href="{html.escape(self.lien_reponse(devis_data, choix))}" style="display: inline-block; margin: 4px 6px 4px 0; '
            f'background: {couleur}; color: #ffffff; text-decoration: none; padding: 10px 16px; border-radius: 999px; '
            f'font-weight: bold;">{html.escape(texte)}</a>'
            for texte, choix, couleur in boutons
        )
        # Premier contact : le client peut aussi réserver un appel tout de suite (page « Prendre rendez-vous »)
        rdv = ''
        if modele == 'contact':
            rdv = (f'<p style="margin: 14px 0 6px 0;">Vous préférez en parler ?</p>'
                   f'<a class="abr-btn-clair" href="{html.escape(self.app_url)}/rendez-vous" style="display: inline-block; margin: 4px 6px 4px 0; '
                   f'background: #f5f0e6; color: #0f766e; border: 2px solid #0d9488; text-decoration: none; padding: 8px 16px; '
                   f'border-radius: 999px; font-weight: bold;">Choisir l\'heure de mon appel</a>')
        return f'<div style="margin: 22px 0;"><p style="margin: 0 0 8px 0;"><strong>{html.escape(titre)}</strong></p>{liens}{rdv}</div>'

    def corps_courriel_manuel(self, devis_data, text, guide_keys, expediteur_key='contact', modele=None):
        """Le contenu du courriel tel que le client le reçoit (texte, boutons, guides, signature) : sert à l'envoi et à l'aperçu."""
        nom, adresse, signature = EXPEDITEURS.get(expediteur_key, EXPEDITEURS['contact'])
        guides = [GUIDES_MANUELS[k] for k in guide_keys or [] if k in GUIDES_MANUELS]
        liens = "".join(
            f'<p style="margin: 0 0 4px 0;">📄 <a href="{self.app_url}/guides/{fichier}" style="color: #0f766e;">{nom}</a></p>'
            for nom, fichier in guides
        )
        return f"""
                {self.texte_riche(text)}
                {self._bloc_boutons(devis_data, modele)}
                {f'<div style="background: #f0fdfa; border-left: 4px solid #0f766e; border-radius: 6px; padding: 14px 16px; margin: 20px 0;">{liens}</div>' if liens else ''}
                <p style="margin-top: 24px;">Au plaisir,<br><strong>{html.escape(signature.split(chr(10))[0])}</strong>{''.join(f'<br><span style="color: #64748b; font-size: 12px;">{html.escape(l)}</span>' for l in signature.split(chr(10))[1:])}</p>
            """

    def apercu_courriel_manuel(self, devis_data, subject, text, guide_keys, expediteur_key='contact', modele=None):
        """Aperçu exact (HTML complet) d'un courriel, sans l'envoyer."""
        # Dans l'aperçu (navigateur), le logo vient du site
        return self._wrap_email(self.corps_courriel_manuel(devis_data, text, guide_keys, expediteur_key, modele)).replace(
            f"cid:{LOGO_CID}", f"{self.app_url}/logo-email-blanc.png")

    def send_manual_email(self, devis_data, subject, text, guide_keys, expediteur_key='contact', attachments=None, modele=None):
        """Courriel écrit (ou choisi parmi les modèles) dans l'admin, envoyé au client
        depuis l'adresse choisie (contact@ ou noemie@), avec la signature de cette adresse.
        Soumission et remerciement : boutons de réponse en un clic (accepte, satisfait…).
        Retourne le texte envoyé (pour l'historique), ou None si l'envoi a échoué."""
        try:
            to = (devis_data.get('email') or '').strip()
            if not to:
                return None
            nom, adresse, signature = EXPEDITEURS.get(expediteur_key, EXPEDITEURS['contact'])
            body = self.corps_courriel_manuel(devis_data, text, guide_keys, expediteur_key, modele)
            if not self._send_email(to, subject, self._wrap_email(body), attachments=attachments, expediteur=(nom, adresse)):
                return None
            joints = "".join(f"\n📎 {name}" for name, _ in attachments or [])
            return f"De : {nom} <{adresse}>\nObjet : {subject}\n\n{html_to_text(body)}{joints}"
        except Exception as e:
            logger.error(f"Erreur courriel manuel: {str(e)}")
            return None

    def send_facture(self, devis_data, subject, text, numero, montants, paiement, sorte='depot'):
        """Facture par courriel (après la signature, ou pour le solde) : montants, bouton de paiement par carte,
        virement Interac avec le numéro de facture, la suite, et le lien vers le contrat signé (PDF).
        Retourne le texte envoyé (pour l'historique), ou None."""
        try:
            to = (devis_data.get('email') or '').strip()
            if not to or not devis_data.get('client_token'):
                return None
            argent = lambda n: f"{n:,.2f} $".replace(",", " ").replace(".", ",")
            if sorte == 'solde':
                lignes = f'<tr><td style="padding: 6px 0;">Solde à payer</td><td style="padding: 6px 0; text-align: right;"><strong>{argent(montants["solde"])}</strong></td></tr>'
            else:
                lignes = (f'<tr><td style="padding: 6px 0;">Dépôt de 50 %</td><td style="padding: 6px 0; text-align: right;"><strong>{argent(montants["depot"])}</strong></td></tr>'
                          f'<tr><td style="padding: 6px 0;">ou le prix complet</td><td style="padding: 6px 0; text-align: right;"><strong>{argent(montants["complet"])}</strong></td></tr>')
            interac = "<br>".join(html.escape(l.replace('le numéro de la facture', f'le numéro {numero}')) for l in (paiement or '').split('\n'))
            body = f"""
                {self.texte_riche(text)}
                <table role="presentation" style="width: 100%; border-collapse: collapse; margin: 16px 0; border-top: 2px solid #0d4f4f; border-bottom: 2px solid #0d4f4f;">
                  <tr><td style="padding: 6px 0; color: #64748b;">Facture</td><td style="padding: 6px 0; text-align: right; color: #64748b;">No {html.escape(numero)}</td></tr>
                  {lignes}
                  <tr><td colspan="2" style="padding: 4px 0; color: #64748b; font-size: 12px;">Sans taxes.</td></tr>
                </table>
                {self._gros_bouton(self.lien_facture(devis_data), 'Voir ma facture et payer par carte', 'Paiement sécurisé. Votre carte ne passe jamais par notre site.')}
                <div style="background: #f0fdfa; border-left: 4px solid #0d9488; border-radius: 6px; padding: 14px 16px; margin: 20px 0;">
                  <p style="margin: 0 0 4px 0;"><strong>Ou par virement Interac</strong></p>
                  <p style="margin: 0;">{interac}</p>
                </div>
                <p style="margin: 0 0 4px 0;">📄 <a href="{html.escape(self.lien_contrat(devis_data))}" style="color: #0d9488;">Votre contrat signé (à enregistrer en PDF)</a></p>
                <p style="margin-top: 24px;">Merci de votre confiance,<br><strong>Abrisia Plan</strong></p>
            """
            nom, adresse, _sig = EXPEDITEURS.get('contact', EXPEDITEURS[next(iter(EXPEDITEURS))])
            if not self._send_email(to, subject, self._wrap_email(body), expediteur=(nom, adresse)):
                return None
            return f"Objet : {subject}\n\n{html_to_text(body)}"
        except Exception as e:
            logger.error(f"Erreur courriel facture: {str(e)}")
            return None

    def lien_refus(self, devis_data, choix):
        if not devis_data.get('_id') or not devis_data.get('client_token'):
            return ''
        return f"{self.app_url}/autre-devis/{devis_data['_id']}?t={devis_data['client_token']}&choix={choix}"

    def send_refus_devis(self, devis_data, subject, text, numero):
        """Le client a refusé son devis : courriel automatique avec le numéro du devis et deux boutons,
        « Recevoir un autre devis » et « Fermer mon dossier ». Retourne le texte envoyé (pour l'historique), ou None."""
        try:
            to = (devis_data.get('email') or '').strip()
            if not to or not devis_data.get('client_token'):
                return None
            bouton = lambda lien, texte, couleur: (
                f'<a href="{html.escape(lien)}" style="display: inline-block; background: {couleur}; color: #ffffff; '
                f'text-decoration: none; padding: 12px 22px; border-radius: 999px; font-weight: bold; margin: 0 8px 10px 0;">'
                f'{html.escape(texte)}</a>')
            body = f"""
                {self.texte_riche(text)}
                <p style="margin: 16px 0; color: #64748b;">Devis no {html.escape(numero)}</p>
                <div style="margin: 22px 0;">
                  {bouton(self.lien_refus(devis_data, 'autre'), 'Recevoir un autre devis', '#0d9488')}
                  {bouton(self.lien_refus(devis_data, 'fermer'), 'Fermer mon dossier', '#475569')}
                </div>
                <p style="margin-top: 24px;">Merci,<br><strong>Abrisia Plan</strong></p>
            """
            nom, adresse, _sig = EXPEDITEURS.get('contact', EXPEDITEURS[next(iter(EXPEDITEURS))])
            if not self._send_email(to, subject, self._wrap_email(body), expediteur=(nom, adresse)):
                return None
            return f"Objet : {subject}\n\n{html_to_text(body)}"
        except Exception as e:
            logger.error(f"Erreur courriel devis refusé: {str(e)}")
            return None

    def send_reponse_client_notification(self, devis_data, choix, phrase, message=""):
        """Avertit Abrisia quand un client répond en un clic (accepte, refuse, question, satisfaction)."""
        try:
            recipient_email = os.getenv('ADMIN_EMAIL', 'abrisia0plan@gmail.com')
            client = html.escape(f"{devis_data.get('prenom', '')} {devis_data.get('nom', '')}".strip() or 'Un client')
            emoji = {'contrat_signe': '✍️', 'accepte': '🎉', 'refuse': '🙁', 'question': '❓', 'satisfait': '⭐', 'insatisfait': '⚠️', 'autre_devis': '🔁', 'dossier_ferme': '📁'}.get(choix, '🔔')
            suite = {'accepte': "Le Robot Vendeur a préparé le contrat dans « À approuver » de l'admin.",
                     'contrat_signe': "Vérifiez la réception du dépôt.",
                     'question': "Répondez-lui avec « Envoyer un courriel » dans sa fiche.",
                     'autre_devis': "Son commentaire est dans son dossier. Envoyez-lui son nouveau devis dans les 24 heures ouvrables."}.get(choix, '')
            body = f"""
                <h2 style="color: #0f766e; margin: 0 0 16px 0;">{emoji} {client} {html.escape(phrase)}</h2>
                {f'<p><strong>Son message :</strong><br>{html.escape(message)}</p>' if message else ''}
                {f'<p>{suite}</p>' if suite else ''}
                <p><a href="{self.app_url}/admin" style="color: #0f766e;">Ouvrir l'admin</a></p>
            """
            return self._send_email(recipient_email, f"{emoji} {client} {phrase}", self._wrap_email(body))
        except Exception as e:
            logger.error(f"Erreur avis de réponse client: {str(e)}")
            return False

    def send_verification_request(self, devis_data):
        """Après le dépôt : envoie la confirmation selon le forfait. Retourne le texte envoyé, ou None."""
        try:
            to = (devis_data.get('email') or '').strip()
            built = self.build_depot_email(devis_data)
            if not to or not built:
                return None
            subject, body = built
            if not self._send_email(to, subject, self._wrap_email(body)):
                return None
            return f"Objet : {subject}\n\n{html_to_text(body)}"
        except Exception as e:
            logger.error(f"Erreur courriel de dépôt: {str(e)}")
            return None

    def send_suivi_notification(self, devis_data, titre, reponses, fichiers, attachments=None):
        """Courriel à Abrisia quand un client répond par son lien personnel"""
        try:
            recipient_email = os.getenv('ADMIN_EMAIL', 'abrisia0plan@gmail.com')
            client = html.escape(f"{devis_data.get('prenom', '')} {devis_data.get('nom', '')}".strip() or 'Client')
            rows, section = "", None
            for item in reponses:
                if item.get('section') and item['section'] != section:
                    section = item['section']
                    rows += f'<tr><td colspan="2" style="padding: 10px 0 4px 0; font-weight: bold; color: #0f766e;">{html.escape(section)}</td></tr>'
                rows += (f'<tr><td style="padding: 6px 0; font-weight: bold; width: 45%; vertical-align: top;">{html.escape(item["question"])} :</td>'
                         f'<td>{html.escape(item["reponse"])}</td></tr>')
            files_html = "".join(
                f'<li>{html.escape(f["filename"])} <span style="color: #64748b; font-size: 12px;">({_format_size(f["size"])})</span></li>'
                for f in fichiers
            )
            body = f"""
                <h2 style="color: #0f766e; margin: 0 0 16px 0;">{html.escape(titre)} reçu</h2>
                <p><strong>{client}</strong> ({html.escape(devis_data.get('email') or '')}) a répondu par son lien personnel.
                Les réponses sont aussi dans l'admin, dans sa demande de devis.</p>
                {f'<table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">{rows}</table>' if rows else ''}
                {f'<h3 style="color: #0f766e;">Fichiers ({len(fichiers)}) en pièces jointes</h3><ul>{files_html}</ul>' if fichiers else ''}
            """
            subject = f"{titre} - {client} - {_now_qc().strftime('%d/%m/%Y')}"
            sent = self._send_email(recipient_email, subject, self._wrap_email(body), attachments)
            if not sent and attachments:
                sent = self._send_email(recipient_email, subject, self._wrap_email(body), attachments)
            return sent
        except Exception as e:
            logger.error(f"Erreur courriel de suivi: {str(e)}")
            return False

    def send_devis_confirmation_to_client(self, devis_data):
        """Accusé de réception envoyé au client après sa demande de devis"""
        try:
            to = (devis_data.get('email') or '').strip()
            if not to:
                return False
            esc = lambda v: html.escape(str(v or ''))
            prenom = esc(devis_data.get('prenom')) or 'bonjour'
            projet = esc(devis_data.get('project_type'))
            plans = devis_data.get('plans_noms') or []
            fichiers = devis_data.get('fichiers') or []
            pref = esc(devis_data.get('contact_preference'))
            lignes = ''
            if projet:
                lignes += f'<li>Projet : {projet}</li>'
            if plans:
                # « Forfait : Plan complet (Selon la superficie) » devient « Forfait demandé : Plan complet »
                forfaits = [str(p).split(':', 1)[-1].split(' (')[0].strip() for p in plans if str(p).lower().startswith('forfait')]
                options = [str(p).split(' (')[0].strip() for p in plans if p and not str(p).lower().startswith('forfait')]
                if forfaits:
                    lignes += f'<li>Forfait demandé : {esc(", ".join(forfaits))}</li>'
                if options:
                    lignes += f'<li>Options demandées : {esc(", ".join(options))}</li>'
            if fichiers:
                lignes += f'<li>Fichiers reçus : {len(fichiers)}</li>'
            if pref:
                lignes += f'<li>Pour en discuter, vous préférez être joint : {pref}</li>'
            body = f"""
                <h2 style="color: #0f766e; margin: 0 0 16px 0;">Nous avons bien reçu votre demande</h2>
                <p>Bonjour {prenom},</p>
                <p>Merci d'avoir pensé à Abrisia Plan pour votre projet. Nous préparons votre devis et vous l'envoyons
                dans les 24 heures ouvrables.</p>
                {f'<ul style="color: #334155; line-height: 1.8;">{lignes}</ul>' if lignes else ''}
                {email_texts.as_html(email_texts.get('confirmation_rappel'), prenom=devis_data.get('prenom'))}
                {self._gros_bouton(f"{self.app_url}/rendez-vous", 'Choisir mon rendez-vous')}
                <p>Vous avez oublié un détail ou un fichier ? Répondez simplement à ce courriel.</p>
                <p style="margin-top: 24px;">À bientôt,<br><strong>Abrisia Plan</strong></p>
                <p style="color: #64748b; font-size: 13px;">Ceci est une confirmation automatique. Vous pouvez quand même répondre directement à ce courriel : nous lisons chaque réponse.</p>
            """
            subject = "Nous avons bien reçu votre demande de devis – Abrisia Plan"
            if not self._send_email(to, subject, self._wrap_email(body)):
                return None
            # Le texte envoyé, pour la note dans le dossier Zoho du client
            return f"Objet : {subject}\n\n{html_to_text(body)}"
        except Exception as e:
            logger.error(f"Erreur confirmation devis client: {str(e)}")
            return None

    def send_devis_notification(self, devis_data, attachments=None):
        """Envoie une notification email brandée pour un nouveau devis"""
        try:
            recipient_email = os.getenv('ADMIN_EMAIL', 'abrisia0plan@gmail.com')
            # Les textes viennent du client : on les échappe pour qu'ils ne puissent pas injecter de HTML
            esc = lambda key, default='Non spécifié': html.escape(str(devis_data.get(key) or default))
            # Noms lisibles des plans (« Plan de fondation (300$) »), sinon les codes
            plans = devis_data.get('plans_noms') or devis_data.get('plans_choisis') or devis_data.get('plansChoisis') or []
            plans_choisis_text = "<br>".join(html.escape(p) for p in plans)
            project_type = html.escape(devis_data.get('project_type') or devis_data.get('projectType') or '')

            representation_labels = {
                'technique': 'Plans techniques détaillés',
                'visuel': 'Représentation visuelle/esthétique',
                'both': 'Les deux (technique + visuel)',
            }
            contact_labels = {
                'telephone': 'Par téléphone',
                'courriel': 'Par courriel',
                'texto': 'Par texto',
                'peu-importe': 'Peu importe',
            }
            representation = representation_labels.get(devis_data.get('representation_type') or '', devis_data.get('representation_type') or '')
            contact_pref = contact_labels.get(devis_data.get('contact_preference') or '', devis_data.get('contact_preference') or '')
            styles = ", ".join(devis_data.get('styles') or [])

            def row(label, value):
                return f'<tr><td style="padding: 6px 0; font-weight: bold; width: 35%; vertical-align: top;">{label} :</td><td>{value}</td></tr>' if value else ''

            calc = devis_data.get('calculateur') or {}
            num = lambda x: f"{x:g}" if isinstance(x, (int, float)) else str(x)
            calc_section = ""
            if calc.get('surface') or calc.get('estimation'):
                calc_section = f"""
                    <h3 style="color: #0f766e; border-bottom: 2px solid #e5e7eb; padding-bottom: 8px;">Calculateur de prix</h3>
                    <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
                        {row('Type de construction', html.escape(calc.get('type') or ''))}
                        {row('Forfait', html.escape(FORFAIT_NOMS.get(calc.get('forfait'), calc.get('forfait') or '')))}
                        {row('Dimensions', html.escape(f"{num(calc.get('largeur'))} pi × {num(calc.get('profondeur'))} pi"))}
                        {row('Étages', html.escape(str(calc.get('etages'))))}
                        {row('Surface totale', html.escape(f"{num(calc.get('surface'))} pi²"))}
                        {row('Estimation affichée', html.escape(f"~ {calc.get('estimation'):,} $".replace(',', ' ')) if calc.get('estimation') else '')}
                    </table>
                """

            questionnaire_section = ""
            questionnaire = devis_data.get('questionnaire') or []
            if questionnaire:
                rows, section = "", None
                for item in questionnaire:
                    if item.get('section') and item['section'] != section:
                        section = item['section']
                        rows += f'<tr><td colspan="2" style="padding: 10px 0 4px 0; font-weight: bold; color: #0f766e;">{html.escape(section)}</td></tr>'
                    rows += row(html.escape(item['question']), html.escape(item['reponse']))
                questionnaire_section = f"""
                    <h3 style="color: #0f766e; border-bottom: 2px solid #e5e7eb; padding-bottom: 8px;">Questionnaire du projet</h3>
                    <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">{rows}</table>
                """

            subject = f"Nouveau devis - {devis_data.get('prenom', '')} {devis_data.get('nom', 'Client')} - {_now_qc().strftime('%d/%m/%Y')}"

            notes_section = ""
            if devis_data.get('notes'):
                notes_section = f"""
                    <h3 style="color: #0f766e; border-bottom: 2px solid #e5e7eb; padding-bottom: 8px;">Description</h3>
                    <div style="background: #f8f9fa; padding: 15px; border-radius: 6px; border-left: 4px solid #0f766e; margin-bottom: 20px;">
                        <p style="margin: 0; white-space: pre-wrap;">{esc('notes', '')}</p>
                    </div>
                """

            fichiers = devis_data.get('fichiers') or []
            fichiers_section = ""
            if fichiers:
                items = "".join(
                    f'<li style="margin: 6px 0;">{html.escape(f["filename"])}'
                    f' <span style="color: #64748b; font-size: 12px;">({_format_size(f["size"])})</span></li>'
                    for f in fichiers
                )
                fichiers_section = f"""
                    <h3 style="color: #0f766e; border-bottom: 2px solid #e5e7eb; padding-bottom: 8px;">Fichiers du client ({len(fichiers)})</h3>
                    <p style="margin: 0 0 8px 0; color: #64748b; font-size: 13px;">En pièces jointes de ce courriel. Ils ne sont pas gardés sur le site : téléchargez-les ou placez-les dans votre WorkDrive.</p>
                    <ul style="margin: 0 0 20px 0; padding-left: 20px;">{items}</ul>
                """

            body = f"""
                <h2 style="color: #0f766e; margin: 0 0 16px 0;">Nouvelle demande de devis{' (par l’assistant du site)' if devis_data.get('source') == 'chatbot' else ''}</h2>
                <p style="color: #64748b; font-size: 13px; margin: 0 0 20px 0;">{_now_qc().strftime('%d/%m/%Y à %H:%M')}</p>

                <h3 style="color: #0f766e; border-bottom: 2px solid #e5e7eb; padding-bottom: 8px;">Informations client</h3>
                <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
                    <tr><td style="padding: 6px 0; font-weight: bold; width: 30%;">Prénom :</td><td>{esc('prenom')}</td></tr>
                    <tr><td style="padding: 6px 0; font-weight: bold;">Nom :</td><td>{esc('nom')}</td></tr>
                    <tr><td style="padding: 6px 0; font-weight: bold;">Courriel :</td><td><a href="mailto:{esc('email', '')}" style="color: #0f766e;">{esc('email')}</a></td></tr>
                    <tr><td style="padding: 6px 0; font-weight: bold;">Téléphone :</td><td>{esc('telephone')}</td></tr>
                </table>

                <h3 style="color: #0f766e; border-bottom: 2px solid #e5e7eb; padding-bottom: 8px;">Détails du projet</h3>
                <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
                    {row('Type', project_type)}
                    {row('Plans demandés', plans_choisis_text or 'Aucun')}
                    {row('Recherche', html.escape(representation))}
                    {row('Style', html.escape(styles))}
                    {row('Préfère être contacté', f'<strong>{html.escape(contact_pref)}</strong>' if contact_pref else '')}
                </table>

                {calc_section}
                {questionnaire_section}
                {notes_section}
                {fichiers_section}

                <div style="background: #f0fdf4; border-radius: 8px; padding: 12px; text-align: center;">
                    <p style="margin: 0; font-size: 13px; color: #166534;">
                        Répondre à <strong>{esc('email', '')}</strong> | Appeler au <strong>{esc('telephone', 'N/A')}</strong>
                    </p>
                </div>
            """

            sent = self._send_email(recipient_email, subject, self._wrap_email(body), attachments)
            if not sent and attachments:
                # Les fichiers ne sont gardés nulle part : on réessaie une fois
                sent = self._send_email(recipient_email, subject, self._wrap_email(body), attachments)
            return sent

        except Exception as e:
            logger.error(f"Erreur envoi email devis: {str(e)}")
            return False

    def send_contact_confirmation_to_client(self, contact_data):
        """Remerciement envoyé à la personne qui écrit par le formulaire de contact (pas la confirmation de devis)."""
        try:
            to = (contact_data.get('email') or '').strip()
            if not to:
                return False
            # Texte modifiable dans l'admin (Courriels et modèles > Automatiques > Confirmation de contact)
            prenom = str(contact_data.get('nom') or '').strip().split(' ')[0]
            body = f"""
                <h2 style="color: #0f766e; margin: 0 0 16px 0;">Merci pour votre message</h2>
                {email_texts.as_html(email_texts.get('contact_confirmation'), prenom=prenom)}
                <p style="margin-top: 24px;">À bientôt,<br><strong>Abrisia Plan</strong></p>
                <p style="color: #64748b; font-size: 13px;">Ceci est une confirmation automatique. Vous pouvez quand même répondre directement à ce courriel : nous lisons chaque réponse.</p>
            """
            return self._send_email(to, email_texts.get('contact_confirmation_objet'), self._wrap_email(body))
        except Exception as e:
            logger.error(f"Erreur confirmation contact: {str(e)}")
            return False

    def send_contact_notification(self, contact_data):
        """Notification d'un message reçu par le formulaire de contact"""
        try:
            esc = lambda key: html.escape(str(contact_data.get(key) or ''))
            prefix = "⚠️ PLAINTE" if contact_data.get('type') == 'plainte' else "Nouveau message"
            subject = f"{prefix} - {contact_data.get('nom', 'Visiteur')} - {contact_data.get('sujet') or 'Contact'}"
            body = f"""
                <h2 style="color: #0f766e; margin: 0 0 16px 0;">{'Plainte reçue par le chatbot' if contact_data.get('type') == 'plainte' else ('Message reçu par le chatbot' if contact_data.get('source') == 'chatbot' else 'Nouveau message — formulaire de contact')}</h2>
                <p style="color: #64748b; font-size: 13px; margin: 0 0 16px 0;">{_now_qc().strftime('%d/%m/%Y à %H:%M')}</p>
                <table style="width: 100%; margin-bottom: 20px;">
                    <tr><td style="padding: 6px 0; font-weight: bold; width: 30%;">Nom :</td><td>{esc('nom')}</td></tr>
                    <tr><td style="padding: 6px 0; font-weight: bold;">Courriel :</td><td><a href="mailto:{esc('email')}" style="color: #0f766e;">{esc('email')}</a></td></tr>
                    <tr><td style="padding: 6px 0; font-weight: bold;">Téléphone :</td><td>{esc('telephone') or 'Non fourni'}</td></tr>
                    <tr><td style="padding: 6px 0; font-weight: bold;">Sujet :</td><td>{esc('sujet') or 'Aucun'}</td></tr>
                </table>
                <div style="background: #f8f9fa; border-radius: 8px; padding: 15px; border-left: 4px solid #0f766e;">
                    <p style="margin: 0; white-space: pre-wrap;">{esc('message')}</p>
                </div>
            """
            return self._send_email(os.getenv('ADMIN_EMAIL', 'abrisia0plan@gmail.com'), subject, self._wrap_email(body))
        except Exception as e:
            logger.error(f"Erreur envoi notification contact: {str(e)}")
            return False

    def send_customize_notification(self, demande):
        """Avis à Noémie : quelqu'un veut personnaliser un modèle de la Collection"""
        try:
            esc = lambda key: html.escape(str(demande.get(key) or ''))
            nom = f"{demande.get('first_name') or ''} {demande.get('last_name') or ''}".strip()
            meubles = demande.get('demande_type') == 'meubles'
            subject = f"{'🪑 Meubles demandés' if meubles else '🏠 Modèle à personnaliser'} - {demande.get('model_name') or 'Collection'} - {nom}".replace('\n', ' ').replace('\r', ' ')
            body = f"""
                <h2 style="color: #0f766e; margin: 0 0 16px 0;">{'Demande de meubles pour une maison' if meubles else "Demande de personnalisation d'un modèle"}</h2>
                <p style="color: #64748b; font-size: 13px; margin: 0 0 16px 0;">{_now_qc().strftime('%d/%m/%Y à %H:%M')}</p>
                <table style="width: 100%; margin-bottom: 20px;">
                    <tr><td style="padding: 6px 0; font-weight: bold; width: 30%;">Modèle :</td><td>{esc('model_name') or 'Non précisé'}</td></tr>
                    <tr><td style="padding: 6px 0; font-weight: bold;">Nom :</td><td>{html.escape(nom)}</td></tr>
                    <tr><td style="padding: 6px 0; font-weight: bold;">Courriel :</td><td><a href="mailto:{esc('email')}" style="color: #0f766e;">{esc('email')}</a></td></tr>
                    <tr><td style="padding: 6px 0; font-weight: bold;">Téléphone :</td><td>{esc('phone') or 'Non fourni'}</td></tr>
                    <tr><td style="padding: 6px 0; font-weight: bold;">Adresse du projet :</td><td>{esc('project_address') or 'Non précisée'}</td></tr>
                </table>
                <div style="background: #f8f9fa; border-radius: 8px; padding: 15px; border-left: 4px solid #0f766e;">
                    <p style="margin: 0; white-space: pre-wrap;">{esc('message') or 'Aucun message'}</p>
                </div>
                <p>Le client n'a rien payé. Donne ton prix pour les {'plans des meubles' if meubles else 'modifications'} dans l'admin, à « Commandes Collection » : il recevra un lien pour payer {'les plans de ses meubles' if meubles else 'le plan et les modifications'}.</p>
                {self._gros_bouton(self.app_url + '/admin', "Ouvrir l'admin")}
            """
            return self._send_email(os.getenv('ADMIN_EMAIL', 'abrisia0plan@gmail.com'), subject, self._wrap_email(body))
        except Exception as e:
            logger.error(f"Erreur avis de personnalisation: {str(e)}")
            return False

    def send_customize_confirmation(self, demande):
        """Au client qui veut modifier un modèle : sa demande est gratuite, et voici la suite."""
        try:
            cle = 'meubles_recue' if demande.get('demande_type') == 'meubles' else 'modif_recue'
            body = f"""
                <h2 style="color: #0f766e; margin: 0 0 16px 0;">Votre demande est bien reçue</h2>
                {email_texts.as_html(email_texts.get(cle), prenom=demande.get('first_name'), modele=demande.get('model_name') or 'choisi')}
                <p style="margin-top: 24px;">À bientôt,<br><strong>Abrisia Plan</strong></p>
            """
            return self._send_email(demande['email'], email_texts.get(cle + '_objet'), self._wrap_email(body))
        except Exception as e:
            logger.error(f"Erreur confirmation de personnalisation: {str(e)}")
            return False

    def send_prix_modifications(self, demande, offre, panier, modele, lien):
        """Au client : le prix des modifications et son lien pour payer. Envoyé quand Noémie donne son prix."""
        try:
            argent = lambda v: f"{v:,.2f}".replace(',', ' ').replace('.', ',') + ' $'
            case = 'padding: 10px; border-bottom: 1px solid #e5e7eb;'
            ligne = lambda nom, prix: f'<tr><td style="{case}">{nom}</td><td style="{case} text-align: right; white-space: nowrap; vertical-align: top;">{prix}</td></tr>'
            meubles = bool(offre.get('meubles'))
            cle = 'meubles_prix' if meubles else 'modif_prix'
            options = ''.join(f'<br>+ {html.escape(o["name"])}' for o in offre['plan']['selected_options'])
            message = f'<p style="white-space: pre-wrap;">{html.escape(offre["message"])}</p>' if offre.get('message') else ''
            body = f"""
                <h2 style="color: #0f766e; margin: 0 0 16px 0;">Le prix de vos {'plans de meubles' if meubles else 'modifications'}</h2>
                {email_texts.as_html(email_texts.get(cle), prenom=demande.get('first_name'), modele=modele)}
                {message}
                <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
                    {'' if meubles else ligne('Plan ' + html.escape(modele) + options, 'Déjà payé' if offre['plan_deja_paye'] else argent(offre['plan']['item_total']))}
                    {ligne('<strong>' + ('Plans de meubles' if meubles else 'Modifications') + '</strong><br><span style="white-space: pre-wrap;">' + html.escape(offre['liste']) + '</span>', argent(offre['prix']))}
                    {ligne('Taxes (TPS + TVQ)', argent(panier['tax_amount'])) if panier['tax_amount'] else ''}
                    {ligne('<strong>Total</strong>', '<strong>' + argent(panier['total']) + '</strong>')}
                </table>
                {self._gros_bouton(lien, 'Voir et payer', 'Paiement sécurisé par carte. Le dessin commence une fois le paiement reçu.')}
                {email_texts.as_html(email_texts.get(cle + '_fin'))}
                <p style="margin-top: 24px;">À bientôt,<br><strong>Abrisia Plan</strong></p>
            """
            return self._send_email(demande['email'], email_texts.get(cle + '_objet'), self._wrap_email(body))
        except Exception as e:
            logger.error(f"Erreur envoi du prix des modifications: {str(e)}")
            return False

    def send_pro_contact_confirmation(self, contact_data):
        """Accusé de réception envoyé à l'entrepreneur qui écrit par l'Espace Pro (aucun prix)."""
        try:
            to = (contact_data.get('email') or '').strip()
            if not to:
                return False
            prenom = str(contact_data.get('contact_name') or '').strip().split(' ')[0]
            noms = [html.escape(f.get('filename', '')) for f in contact_data.get('fichiers') or [] if f.get('filename')]
            fichiers = (f'<p><strong>Fichiers reçus :</strong> {", ".join(noms)}</p>') if noms else ''
            body = f"""
                <h2 style="color: #0f766e; margin: 0 0 16px 0;">Demande bien reçue</h2>
                {email_texts.as_html(email_texts.get('pro_confirmation'), prenom=prenom)}
                {fichiers}
                <p style="margin-top: 24px;">À bientôt,<br><strong>Abrisia Plan</strong></p>
                <p style="color: #64748b; font-size: 13px;">Ceci est une confirmation automatique. Vous pouvez quand même répondre directement à ce courriel : nous lisons chaque réponse.</p>
            """
            return self._send_email(to, email_texts.get('pro_confirmation_objet'), self._wrap_email(body))
        except Exception as e:
            logger.error(f"Erreur confirmation entrepreneur: {str(e)}")
            return False

    def send_pro_contact_notification(self, contact_data, attachments=None):
        """Envoie notification de demande entrepreneur à l'admin"""
        try:
            recipient_email = "abrisia0plan@gmail.com"
            company = html.escape(str(contact_data.get('company') or ''))
            contact_name = html.escape(str(contact_data.get('contact_name') or 'Entrepreneur'))
            subject = f"Nouvelle demande entrepreneur - {company} ({contact_name}) - {_now_qc().strftime('%d/%m/%Y')}"
            body = f"""
                <h2 style="color: #0f766e; margin: 0 0 16px 0;">Nouvelle demande — Espace Pro</h2>
                <p style="color: #64748b; font-size: 13px; margin: 0 0 16px 0;">{_now_qc().strftime('%d/%m/%Y à %H:%M')}</p>
                <table style="width: 100%; margin-bottom: 20px;">
                    <tr><td style="padding: 6px 0; font-weight: bold; width: 30%;">Entreprise :</td><td>{company}</td></tr>
                    <tr><td style="padding: 6px 0; font-weight: bold;">Nom du contact :</td><td>{contact_name}</td></tr>
                    <tr><td style="padding: 6px 0; font-weight: bold;">Courriel :</td><td><a href="mailto:{contact_data.get('email', '')}" style="color: #0f766e;">{contact_data.get('email', '')}</a></td></tr>
                    <tr><td style="padding: 6px 0; font-weight: bold;">Téléphone :</td><td>{contact_data.get('phone', 'Non fourni')}</td></tr>
                </table>
                {f'<div style="background: #f8f9fa; border-radius: 8px; padding: 15px; border-left: 4px solid #0f766e;"><h4 style="margin: 0 0 8px 0; color: #0f766e;">Message :</h4><p style="margin: 0;">{html.escape(str(contact_data.get("message") or ""))}</p></div>' if contact_data.get('message') else ''}
                {('<p style="margin: 16px 0 0 0;"><strong>Fichiers joints :</strong> ' + ', '.join(html.escape(f.get('filename', '')) for f in contact_data.get('fichiers') or []) + '</p>') if contact_data.get('fichiers') else ''}
                <div style="text-align: center; margin: 24px 0;">
                    <a href="{self.app_url}/admin" style="display: inline-block; background: #0f766e; color: white; padding: 12px 25px; border-radius: 8px; text-decoration: none; font-weight: bold;">Voir dans l'admin</a>
                </div>
            """
            sent = self._send_email(recipient_email, subject, self._wrap_email(body), attachments)
            if not sent and attachments:
                # Fichiers trop gros pour le courriel : ils restent dans l'admin
                sent = self._send_email(recipient_email, subject, self._wrap_email(body))
            return sent
        except Exception as e:
            logger.error(f"Erreur envoi notification entrepreneur: {str(e)}")
            return False


# Instance globale du service email
email_service = EmailService()