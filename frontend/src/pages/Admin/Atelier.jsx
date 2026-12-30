import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { ArrowLeft, Loader2 } from 'lucide-react';
import PublierPlan from '../../components/PublierPlan';

const API = `${process.env.REACT_APP_BACKEND_URL}/api/admin/atelier`;

const appel = async (chemin, options = {}) => {
  const res = await fetch(API + chemin, {
    ...options,
    headers: { ...options.headers, Authorization: `Bearer ${localStorage.getItem('authToken')}` },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const err = new Error(typeof data.detail === 'string' ? data.detail : 'Le serveur ne répond pas bien.');
    err.status = res.status;
    throw err;
  }
  return res;
};

// L'application a été écrite pour fonctionner dans Claude : elle demande sa sauvegarde, ses images
// et ses téléchargements à `window.claude`. Ici, on répond à la même demande avec le serveur d'Abrisia.
const brancher = (fenetre, surSession, surPublier, surVersion) => {
  // Une page laissée ouverte garde l'ancienne application : on compare à chaque lecture et à chaque sauvegarde
  let ouverte = null;
  const comparer = (version) => {
    if (!version) return;
    if (ouverte && version !== ouverte) surVersion();
    ouverte = ouverte || version;
  };
  const suivi = async (chemin, options) => {
    try {
      return await appel(chemin, options);
    } catch (err) {
      if (err.status === 401) localStorage.removeItem('authToken');
      if (err.status === 401 || err.status === 403) surSession();
      throw err;
    }
  };

  const db = {
    collection: () => ({
      onSnapshot(recevoir, erreur) {
        let arret = false;
        let minuterie = null;
        let depuis = 0;
        const lire = async () => {
          try {
            const { plans, lu, version } = await (await suivi(`/plans?depuis=${depuis}`)).json();
            if (arret) return;
            depuis = lu;
            comparer(version);
            recevoir({ docs: plans.map(p => ({ id: p.id, data: () => p })), metadata: { fromCache: false } });
          } catch (err) {
            // Le serveur gratuit se réveille parfois lentement : on réessaie, le plan reste sur l'appareil
            if (err.status === 401 || err.status === 403) erreur?.(err);
            else if (!arret) { clearTimeout(minuterie); minuterie = setTimeout(lire, 15000); }
          }
        };
        lire();
        // En revenant sur la page, on reprend ce qui a été dessiné sur un autre appareil
        const retour = () => { if (!fenetre.document.hidden) lire(); };
        fenetre.document.addEventListener('visibilitychange', retour);
        return () => { arret = true; clearTimeout(minuterie); fenetre.document.removeEventListener('visibilitychange', retour); };
      },
    }),
    doc: (chemin) => ({
      set: async ({ name, updated, json, deleted }) => {
        const res = await suivi(`/plans/${encodeURIComponent(chemin.split('/').pop())}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: String(name || '').slice(0, 300), updated, json: json ?? null, deleted: !!deleted }),
        });
        res.clone().json().then(d => comparer(d.version)).catch(() => {});
        return res;
      },
    }),
  };

  const services = {
    db,
    user: { id: async () => 'moi' },
    assets: {
      upload: async (image) => (await suivi('/images', {
        method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: image,
      })).json(),
    },
    downloads: {
      save: async ({ filename, data }) => {
        const url = fenetre.URL.createObjectURL(data instanceof fenetre.Blob || data instanceof Blob ? data : new Blob([data]));
        const lien = fenetre.document.createElement('a');
        lien.href = url;
        lien.download = filename;
        lien.click();
        setTimeout(() => fenetre.URL.revokeObjectURL(url), 60000);
      },
    },
  };

  // Les images de terrain : l'application les demande à /_blob/<id>
  const fetchOriginal = fenetre.fetch.bind(fenetre);
  fenetre.fetch = (url, options) => (typeof url === 'string' && url.startsWith('/_blob/')
    ? suivi(`/images/${encodeURIComponent(url.slice(7))}`)
    : fetchOriginal(url, options));

  fenetre.claude = { use: async (nom) => services[nom] || null };

  // Les plans officiels : les PDF terminés, gardés en privé dans le compte de la personne
  const officiel = (id) => `/officiels/${encodeURIComponent(id)}`;
  fenetre.claude.officiels = {
    garder: async ({ nom, pdf, plan, statut, client }) => {
      const infos = new URLSearchParams({ nom: nom || '', plan: plan || '', statut: statut || '', client: client || '' });
      return (await suivi(`/officiels?${infos}`, {
        method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: pdf,
      })).json();
    },
    liste: async () => (await suivi('/officiels')).json(),
    ouvrir: async (id) => (await suivi(officiel(id))).blob(),
    supprimer: async (id) => { await suivi(officiel(id), { method: 'DELETE' }); },
  };

  // « Remplir avec un acheteur du site » : seulement pour l'administratrice (le serveur le vérifie aussi).
  // Sans cette fonction, l'application cache son bouton.
  let admin = false;
  try { admin = JSON.parse(localStorage.getItem('adminUser') || '{}').role === 'admin'; } catch { /* pas admin */ }
  if (admin) fenetre.claude.acheteurs = async () => (await suivi('/acheteurs')).json();

  // « Publier sur mon site » : l'application donne { nom, description, photos: [{ nom, image }], pdf, largeur, profondeur,
  // superficie, etages, chambres, sallesDeBain, garage, fondation, pieces }. La réponse dit où c'est publié, ou null si elle ferme.
  if (admin) fenetre.claude.publier = (fiche) => new Promise(fini => surPublier({ fiche, fini }));
};

// L'application garde aussi les plans sur l'appareil. Si une autre personne ouvre l'atelier sur le même
// ordinateur, on range les plans de la première à part : ils ne se mélangent jamais.
const COMPTE = 'atelier_compte';
const changerCompte = (compte) => {
  const avant = localStorage.getItem(COMPTE);
  if (avant && avant !== compte) {
    const cles = Object.keys(localStorage);
    cles.filter(c => c.startsWith('abrisia-')).forEach(c => {
      const v = localStorage.getItem(c);
      localStorage.removeItem(c);
      localStorage.setItem(`atelier:${avant}:${c}`, v);
    });
    const debut = `atelier:${compte}:`;
    cles.filter(c => c.startsWith(debut)).forEach(c => {
      const v = localStorage.getItem(c);
      localStorage.removeItem(c);
      localStorage.setItem(c.slice(debut.length), v);
    });
  }
  localStorage.setItem(COMPTE, compte);
};

// La version à télécharger pour l'ordinateur (gros fichier, demandé seulement au besoin)
const horsLigne = async (script) => {
  try {
    script.src = URL.createObjectURL(await (await appel('/application/hors-ligne')).blob());
  } catch {
    script.dispatchEvent(new Event('error'));
  }
};

// Une seule fois : remplacer le mot de passe de départ, sans le retaper puisqu'elle est déjà connectée
const PremierMotDePasse = ({ surChange }) => {
  const [nouveau, setNouveau] = useState('');
  const [erreur, setErreur] = useState('');
  const [busy, setBusy] = useState(false);

  const envoyer = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErreur('');
    try {
      const res = await fetch(`${process.env.REACT_APP_BACKEND_URL}/api/auth/me/password`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` },
        body: JSON.stringify({ nouveau }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Erreur');
      surChange();
    } catch (err) {
      setErreur(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={envoyer} className="w-full max-w-sm space-y-3 text-left">
      <div>
        <Label htmlFor="premier-mdp">Ton nouveau mot de passe (10 caractères ou plus)</Label>
        {/* Visible : elle voit ce qu'elle écrit, donc pas besoin de l'écrire deux fois */}
        <Input id="premier-mdp" type="text" autoComplete="new-password" autoCapitalize="none" spellCheck={false}
          value={nouveau} onChange={e => setNouveau(e.target.value)} className="mt-1 bg-white" minLength={10} required />
      </div>
      {erreur && <p className="text-sm text-red-700">{erreur}</p>}
      <Button type="submit" disabled={busy} className="w-full bg-teal-800 hover:bg-teal-900">
        {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />} Enregistrer et ouvrir l'atelier
      </Button>
    </form>
  );
};

// Page « Abrisia Atelier » de l'admin : l'application de dessin en plein écran
const Atelier = () => {
  const navigate = useNavigate();
  const [page, setPage] = useState(null);
  const [etat, setEtat] = useState('charge'); // charge | pret | motdepasse | erreur
  const [session, setSession] = useState(true);
  const [publication, setPublication] = useState(null);
  const [nouvelle, setNouvelle] = useState(false);

  const charger = useCallback(async () => {
    setEtat('charge');
    try {
      const html = await (await appel('/application/page')).text();
      changerCompte(JSON.parse(localStorage.getItem('adminUser') || '{}').email || 'inconnu');
      // <base> : le fichier de la vue 3D est dans /atelier/
      setPage(html
        .replace(/<head>/i, '<head><base href="/atelier/"><script>parent.__atelier.brancher(window)</script>')
        .replace("s.src='hors-ligne.js'", 'parent.__atelier.horsLigne(s)'));
      setEtat('pret');
    } catch (err) {
      if (err.status === 401) { localStorage.removeItem('authToken'); navigate('/admin'); return; }
      if (err.status === 403) { navigate('/admin'); return; }
      setEtat(err.status === 428 ? 'motdepasse' : 'erreur');
    }
  }, [navigate]);

  useEffect(() => {
    if (!localStorage.getItem('authToken')) { navigate('/admin'); return undefined; }
    document.title = 'Abrisia Atelier';
    window.__atelier = { brancher: (fenetre) => brancher(fenetre, () => setSession(false), setPublication, () => setNouvelle(true)), horsLigne };
    charger();
    return () => { delete window.__atelier; };
  }, [charger, navigate]);

  return (
    <div className="h-screen flex flex-col bg-gray-50" style={{ height: '100dvh' }}>
      <div className="flex items-center justify-between gap-2 bg-teal-900 text-white px-2 py-1">
        <Button size="sm" variant="ghost" className="text-white hover:bg-teal-800 hover:text-white h-7" onClick={() => navigate('/admin/panel')}>
          <ArrowLeft className="w-4 h-4 mr-1" /> Admin
        </Button>
      </div>

      {!session && (
        <p className="bg-amber-100 text-amber-900 text-sm px-3 py-2">
          Ta connexion est expirée. Tes plans restent sur cet appareil.{' '}
          <a href="/admin" className="underline font-semibold">Reconnecte-toi</a> pour les sauvegarder dans ton compte.
        </p>
      )}

      {nouvelle && (
        <div className="flex flex-wrap items-center gap-3 bg-amber-100 text-amber-900 text-sm px-3 py-2">
          <p>Une nouvelle version de l'atelier est prête. Clique sur « Sauvegarder », puis recharge la page.</p>
          <Button size="sm" className="h-8 bg-teal-800 hover:bg-teal-900" onClick={() => window.location.reload()}>Recharger</Button>
          <Button size="sm" variant="ghost" className="h-8" onClick={() => setNouvelle(false)}>Plus tard</Button>
        </div>
      )}

      {etat === 'pret' && page && (
        <iframe title="Abrisia Atelier" srcDoc={page} className="flex-1 w-full border-0" allow="fullscreen; clipboard-write" />
      )}
      {publication && (
        <PublierPlan fiche={publication.fiche} fermer={(lieu) => { publication.fini(lieu); setPublication(null); }} />
      )}
      {etat === 'charge' && (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-slate-600 px-4 text-center">
          <Loader2 className="w-8 h-8 animate-spin text-teal-800" />
          <p>L'atelier s'ouvre. Si le serveur dormait, ça peut prendre une minute.</p>
        </div>
      )}
      {etat === 'motdepasse' && (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 px-4 text-center">
          <p className="text-lg font-semibold text-slate-800">Une seule fois, puis c'est fini</p>
          <p className="text-slate-700 max-w-md">Ton compte a encore le mot de passe de départ, et d'autres personnes peuvent le trouver. Choisis le tien et note-le : l'atelier s'ouvre tout de suite après.</p>
          <PremierMotDePasse surChange={charger} />
        </div>
      )}
      {etat === 'erreur' && (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 px-4 text-center">
          <p className="text-slate-700">L'atelier n'a pas pu s'ouvrir. Le serveur se réveille peut-être.</p>
          <Button className="bg-teal-800 hover:bg-teal-900" onClick={charger}>Réessayer</Button>
        </div>
      )}
    </div>
  );
};

export default Atelier;
