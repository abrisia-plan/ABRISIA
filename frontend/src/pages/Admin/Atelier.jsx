import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import { ArrowLeft, Loader2, Upload } from 'lucide-react';
import { useToast } from '../../hooks/use-toast';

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
const brancher = (fenetre, surSession) => {
  const suivi = async (chemin, options) => {
    try {
      return await appel(chemin, options);
    } catch (err) {
      if (err.status === 401 || err.status === 403) surSession();
      throw err;
    }
  };

  const db = {
    collection: () => ({
      onSnapshot(recevoir, erreur) {
        let arret = false;
        let minuterie = null;
        const lire = async () => {
          try {
            const { plans } = await (await suivi('/plans')).json();
            if (!arret) recevoir({ docs: plans.map(p => ({ id: p.id, data: () => p })), metadata: { fromCache: false } });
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
      set: ({ name, updated, json, deleted }) => suivi(`/plans/${encodeURIComponent(chemin.split('/').pop())}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: String(name || '').slice(0, 300), updated, json: json ?? null, deleted: !!deleted }),
      }),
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
};

// Page « Abrisia Atelier » de l'admin : l'application de dessin en plein écran
const Atelier = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const fichier = useRef(null);
  const [page, setPage] = useState(null);
  const [etat, setEtat] = useState('charge'); // charge | pret | vide | erreur
  const [session, setSession] = useState(true);
  const [envoi, setEnvoi] = useState(false);

  const charger = useCallback(async () => {
    setEtat('charge');
    try {
      const html = await (await appel('/application')).text();
      // <base> : le fichier de la vue 3D est dans /atelier/
      setPage(html.replace(/<head>/i, '<head><base href="/atelier/"><script>parent.__brancherAtelier(window)</script>'));
      setEtat('pret');
    } catch (err) {
      if (err.status === 401) { localStorage.removeItem('authToken'); navigate('/admin'); return; }
      if (err.status === 403) { navigate('/admin/panel'); return; }
      setEtat(err.status === 404 ? 'vide' : 'erreur');
    }
  }, [navigate]);

  useEffect(() => {
    if (!localStorage.getItem('authToken')) { navigate('/admin'); return undefined; }
    document.title = 'Abrisia Atelier';
    window.__brancherAtelier = (fenetre) => brancher(fenetre, () => setSession(false));
    charger();
    return () => { delete window.__brancherAtelier; };
  }, [charger, navigate]);

  const installer = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setEnvoi(true);
    try {
      await appel('/application', { method: 'PUT', headers: { 'Content-Type': 'text/html' }, body: f });
      toast({ title: 'Abrisia Atelier est à jour', description: "Tes plans n'ont pas changé." });
      setPage(null);
      await charger();
    } catch (err) {
      toast({ title: "Le fichier n'a pas été installé", description: err.message, variant: 'destructive' });
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <div className="h-screen flex flex-col bg-gray-50" style={{ height: '100dvh' }}>
      <div className="flex items-center justify-between gap-2 bg-teal-900 text-white px-2 py-1">
        <Button size="sm" variant="ghost" className="text-white hover:bg-teal-800 hover:text-white h-7" onClick={() => navigate('/admin/panel')}>
          <ArrowLeft className="w-4 h-4 mr-1" /> Admin
        </Button>
        <Button size="sm" variant="ghost" className="text-white hover:bg-teal-800 hover:text-white h-7" disabled={envoi} onClick={() => fichier.current.click()}>
          {envoi ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Upload className="w-4 h-4 mr-1" />} Mettre à jour
        </Button>
        <input ref={fichier} type="file" accept=".html,text/html" className="hidden" data-testid="atelier-fichier" onChange={installer} />
      </div>

      {!session && (
        <p className="bg-amber-100 text-amber-900 text-sm px-3 py-2">
          Ta connexion est expirée. Tes plans restent sur cet appareil.{' '}
          <a href="/admin" className="underline font-semibold">Reconnecte-toi</a> pour les sauvegarder dans ton compte.
        </p>
      )}

      {etat === 'pret' && page && (
        <iframe title="Abrisia Atelier" srcDoc={page} className="flex-1 w-full border-0" allow="fullscreen; clipboard-write" />
      )}
      {etat === 'charge' && (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-slate-600 px-4 text-center">
          <Loader2 className="w-8 h-8 animate-spin text-teal-800" />
          <p>L'atelier s'ouvre. Si le serveur dormait, ça peut prendre une minute.</p>
        </div>
      )}
      {etat === 'vide' && (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 px-4 text-center">
          <p className="text-slate-700">L'application n'est pas encore installée ici. Choisis le fichier d'Abrisia Atelier.</p>
          <Button className="bg-teal-800 hover:bg-teal-900" disabled={envoi} onClick={() => fichier.current.click()}>Choisir le fichier</Button>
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
