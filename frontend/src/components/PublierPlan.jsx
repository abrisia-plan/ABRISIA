import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import { Badge } from './ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';
import { Check, FileText, Loader2 } from 'lucide-react';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const appel = async (chemin, options = {}) => {
  let res;
  try {
    res = await fetch(API + chemin, {
      ...options,
      headers: { ...options.headers, Authorization: `Bearer ${localStorage.getItem('authToken')}` },
    });
  } catch {
    throw new Error('Le site ne répond pas. Attends une minute, puis réessaie.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) throw new Error('Ta connexion est expirée. Reconnecte-toi dans l\'admin, puis réessaie.');
  if (!res.ok || data.success === false) throw new Error(typeof data.detail === 'string' ? data.detail : 'La publication n\'a pas marché.');
  return data;
};

const adresse = (nom) => nom.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const pluriel = (n, un, plusieurs) => (n ? `${n} ${n > 1 ? plusieurs : un}` : '');
const nombre = (v) => (Number(v) > 0 ? Number(v) : null);
const enBlob = (x, type) => (x instanceof Blob || typeof x?.arrayBuffer === 'function' ? x : new Blob([x], { type }));
const enDollars = (v) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: 0 }).format(v);

// Publier un plan de l'atelier : Collection (à vendre) ou Inspiration (à regarder).
// Rien n'est envoyé au site avant le bouton de l'aperçu. Les fiches se changent ensuite dans l'admin, comme les autres.
const PublierPlan = ({ fiche, fermer }) => {
  const [etape, setEtape] = useState('choix'); // choix | fiche | apercu | fini
  const [ou, setOu] = useState('');
  const [types, setTypes] = useState({ collection: [], inspiration: [] });
  const [erreur, setErreur] = useState('');
  const [busy, setBusy] = useState('');
  const envoyes = useRef(new Map()); // en cas de nouvel essai, on ne renvoie pas deux fois la même photo

  const faits = useMemo(() => [
    nombre(fiche.superficie) && `${Math.round(fiche.superficie)} pi²`,
    pluriel(fiche.etages, 'étage', 'étages'),
    pluriel(fiche.chambres, 'chambre', 'chambres'),
    pluriel(fiche.sallesDeBain, 'salle de bain', 'salles de bain'),
    fiche.garage && 'Garage',
  ].filter(Boolean), [fiche]);
  const pdfBlob = useMemo(() => (fiche.pdf ? enBlob(fiche.pdf, 'application/pdf') : null), [fiche]);
  const dimensions = nombre(fiche.largeur) && nombre(fiche.profondeur) ? `${fiche.largeur} x ${fiche.profondeur} pi` : '';

  const [form, setForm] = useState({ nom: fiche.nom || '', description: fiche.description || '', categorie: '', prix: '', recoit: '' });
  const changer = (champ) => (e) => { setErreur(''); setForm(f => ({ ...f, [champ]: e.target.value })); };

  const photos = useMemo(() => (fiche.photos || []).map((p, i) => {
    const image = enBlob(p.image, 'image/jpeg');
    return { i, nom: p.nom || `Photo ${i + 1}`, image, url: URL.createObjectURL(image) };
  }), [fiche]);
  useEffect(() => () => photos.forEach(p => URL.revokeObjectURL(p.url)), [photos]);
  const [choisies, setChoisies] = useState(() => (fiche.photos || []).map((_, i) => i)); // la première est la principale
  const montrees = choisies.map(i => photos[i]);
  const basculer = (i) => setChoisies(c => (c.includes(i) ? c.filter(x => x !== i) : [...c, i]));

  useEffect(() => {
    fetch(`${API}/grille-prix`).then(r => r.json())
      .then(d => setTypes(t => ({ ...t, collection: (d.data?.types || []).map(x => x.type).filter(Boolean) }))).catch(() => {});
    appel('/admin/content/categories')
      .then(d => setTypes(t => ({ ...t, inspiration: (d.data || []).map(c => c.name).filter(Boolean) }))).catch(() => {});
  }, []);

  // « Ce que vous recevez » : lu dans les vraies feuilles du PDF, puis modifiable
  const [lecture, setLecture] = useState(''); // '' | en cours | note
  const lirePdf = async () => {
    if (lecture) return;
    setLecture('en cours');
    let lignes = ['Plans en PDF'];
    let note = 'Les feuilles du PDF n\'ont pas pu être lues. Écris la liste toi-même.';
    try {
      const { data } = await appel('/collection/admin/feuilles', { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: pdfBlob });
      lignes = [`Plans en PDF (${pluriel(data.pages, 'feuille', 'feuilles')})`, ...data.feuilles];
      if (data.lues === data.pages) note = 'Pris dans les feuilles de ton PDF. Tu peux changer les mots.';
      else if (data.lues) note = `${data.lues} feuilles sur ${data.pages} ont pu être lues. Relis ton PDF et complète la liste.`;
    } catch { /* la liste reste à écrire à la main */ }
    setForm(f => ({ ...f, recoit: f.recoit.trim() ? f.recoit : lignes.join('\n') }));
    setLecture(note);
    setErreur('');
  };
  const recoit = [...new Set(form.recoit.split('\n').map(l => l.trim()).filter(Boolean))];

  const choisir = (lieu) => {
    if (lieu === 'collection') lirePdf();
    setOu(lieu); setForm(f => ({ ...f, categorie: '' })); setErreur(''); setEtape('fiche');
  };

  const versApercu = (e) => {
    e.preventDefault();
    if (!form.nom.trim() || !adresse(form.nom)) return setErreur('Écris un nom.');
    if (!form.categorie) return setErreur('Choisis une catégorie.');
    if (ou === 'collection' && !(Number(form.prix) > 0)) return setErreur('Écris ton prix.');
    if (ou === 'collection' && lecture === 'en cours') return setErreur('Attends un instant, je lis les feuilles du PDF.');
    if (ou === 'collection' && !recoit.length) return setErreur('Écris ce que l\'acheteur reçoit.');
    if (!choisies.length) return setErreur('Garde au moins une photo.');
    setErreur('');
    return setEtape('apercu');
  };

  const envoyer = async (chemin, blob, nom) => {
    if (!envoyes.current.has(blob)) {
      const corps = new FormData();
      corps.append('file', blob, nom);
      envoyes.current.set(blob, (await appel(chemin, { method: 'POST', body: corps })).file);
    }
    return envoyes.current.get(blob);
  };

  const publier = async () => {
    setErreur('');
    try {
      const nom = form.nom.trim();
      const base = adresse(nom);
      const urls = [];
      for (let n = 0; n < montrees.length; n += 1) {
        setBusy(`Photo ${n + 1} de ${montrees.length}`);
        // eslint-disable-next-line no-await-in-loop
        urls.push((await envoyer('/admin/upload-image', montrees[n].image, `${base}-${n + 1}.jpg`)).url);
      }
      const json = (corps) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
      if (ou === 'collection') {
        setBusy('Plan en PDF');
        const pdf = await envoyer('/admin/upload-private', pdfBlob, `${base}.pdf`);
        setBusy('Fiche');
        await appel('/admin/products', json({
          name: nom, description: form.description.trim(), category: 'Collection', type_modele: form.categorie,
          price: Number(form.prix), slug: base, main_image: urls[0], gallery_images: urls.slice(1),
          surface_area: nombre(fiche.superficie) ? `${Math.round(fiche.superficie)} pi²` : '', dimensions,
          rooms: fiche.pieces || '', includes: recoit, file_formats: ['PDF'],
          bedrooms: nombre(fiche.chambres), bathrooms: nombre(fiche.sallesDeBain), floors: nombre(fiche.etages),
          has_garage: typeof fiche.garage === 'boolean' ? fiche.garage : null, foundation_type: fiche.fondation || null,
          width_ft: nombre(fiche.largeur), depth_ft: nombre(fiche.profondeur),
          plan_file_url: pdf.url, plan_file_name: pdf.filename,
        }));
      } else {
        setBusy('Fiche');
        await appel('/admin/projects', json({
          title: nom, category: form.categorie, image: urls[0], gallery_images: urls.slice(1),
          description: form.description.trim(), details: faits, dimensions,
        }));
      }
      setEtape('fini');
    } catch (err) {
      setErreur(/slug/.test(err.message) ? 'Un modèle de ta Collection porte déjà ce nom. Retourne en arrière et change le nom.' : err.message);
    } finally {
      setBusy('');
    }
  };

  const page = ou === 'collection' ? 'Collection' : 'Inspiration';
  const carre = 'text-left rounded-lg border border-stone-300 p-4 hover:border-teal-700 hover:bg-teal-50 disabled:opacity-60 disabled:hover:bg-white disabled:hover:border-stone-300';

  return (
    <Dialog open onOpenChange={(ouvert) => { if (!ouvert && !busy) fermer(etape === 'fini' ? ou : null); }}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto" data-testid="publier-plan">
        <DialogHeader>
          <DialogTitle className="text-xl">
            {{ choix: 'Publier ce plan sur ton site', fiche: `Ta fiche, page ${page}`, apercu: 'Voici ce que les visiteurs verront', fini: 'C\'est publié' }[etape]}
          </DialogTitle>
          <DialogDescription>
            {{ choix: 'Où veux-tu le mettre ? Rien ne paraît avant ta confirmation.', fiche: 'Tu pourras tout changer plus tard dans l\'admin.', apercu: 'Rien n\'est encore en ligne.', fini: `« ${form.nom.trim()} » est sur ta page ${page}.` }[etape]}
          </DialogDescription>
        </DialogHeader>

        {etape === 'choix' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <button type="button" className={carre} disabled={!pdfBlob} onClick={() => choisir('collection')}>
              <span className="block font-semibold text-slate-900">Collection</span>
              <span className="block text-sm text-slate-600 mt-1">
                {pdfBlob ? 'À vendre, avec ton prix. Un visiteur peut l\'acheter tout de suite.' : 'Il manque le PDF du plan à vendre.'}
              </span>
            </button>
            <button type="button" className={carre} onClick={() => choisir('inspiration')}>
              <span className="block font-semibold text-slate-900">Inspiration</span>
              <span className="block text-sm text-slate-600 mt-1">À regarder seulement, sans prix. Le plan en PDF n'est pas envoyé.</span>
            </button>
          </div>
        )}

        {etape === 'fiche' && (
          <form onSubmit={versApercu} className="space-y-4">
            <div>
              <Label htmlFor="pub-nom">Nom</Label>
              <Input id="pub-nom" value={form.nom} onChange={changer('nom')} maxLength={80} className="mt-1" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="pub-cat">Catégorie</Label>
                <select id="pub-cat" value={form.categorie} onChange={changer('categorie')} className="mt-1 w-full h-10 rounded-md border border-stone-300 bg-white px-3 text-sm text-gray-900">
                  <option value="">Choisir</option>
                  {types[ou].map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              {ou === 'collection' && (
                <div>
                  <Label htmlFor="pub-prix">Ton prix, avant taxes ($)</Label>
                  <Input id="pub-prix" type="number" min="1" step="0.01" inputMode="decimal" value={form.prix} onChange={changer('prix')} className="mt-1" />
                </div>
              )}
            </div>
            <div>
              <Label htmlFor="pub-desc">Description (les visiteurs la liront)</Label>
              <Textarea id="pub-desc" rows={3} value={form.description} onChange={changer('description')} className="mt-1" />
            </div>
            {ou === 'collection' && (
              <div>
                <Label htmlFor="pub-recoit">Ce que l'acheteur reçoit (une ligne par item)</Label>
                <Textarea id="pub-recoit" rows={8} value={form.recoit} onChange={changer('recoit')} disabled={lecture === 'en cours'} className="mt-1" />
                <p className="text-xs text-slate-600 mt-1" role="status">{lecture === 'en cours' ? 'Je lis les feuilles du PDF…' : lecture}</p>
              </div>
            )}
            {[...faits, dimensions].some(Boolean) && <p className="text-sm text-slate-600">Pris dans ton plan : {[...faits, dimensions].filter(Boolean).join(', ')}.</p>}
            <fieldset>
              <legend className="text-sm font-medium">Photos</legend>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-2">
                {photos.map(p => {
                  const garde = choisies.includes(p.i);
                  return (
                    <div key={p.i} className={garde ? '' : 'opacity-50'}>
                      <img src={p.url} alt={p.nom} className="w-full h-24 object-cover rounded" />
                      <label className="flex items-center gap-2 text-sm mt-1">
                        <input type="checkbox" checked={garde} onChange={() => basculer(p.i)} /> {p.nom}
                      </label>
                      {garde && (choisies[0] === p.i
                        ? <span className="text-xs font-semibold text-teal-800">Photo principale</span>
                        : <button type="button" className="text-xs underline text-teal-800" onClick={() => setChoisies(c => [p.i, ...c.filter(x => x !== p.i)])}>Mettre en premier</button>)}
                    </div>
                  );
                })}
              </div>
            </fieldset>
            {erreur && <p role="alert" className="text-sm text-red-700">{erreur}</p>}
            <div className="flex gap-3">
              <Button type="button" variant="outline" onClick={() => setEtape('choix')}>Retour</Button>
              <Button type="submit" className="flex-1 bg-teal-800 hover:bg-teal-900">Voir l'aperçu</Button>
            </div>
          </form>
        )}

        {etape === 'apercu' && (
          <div className="space-y-4 min-w-0">
            <div className="rounded-lg border border-stone-200 overflow-hidden bg-white">
              <div className="relative">
                <img src={montrees[0].url} alt={form.nom} className="w-full h-64 object-cover" />
                <Badge className="absolute top-3 left-3 bg-teal-800 text-white">{form.categorie}</Badge>
              </div>
              {montrees.length > 1 && (
                <div className="flex gap-2 p-2 overflow-x-auto">
                  {montrees.slice(1).map(p => <img key={p.i} src={p.url} alt={p.nom} className="h-16 w-24 object-cover rounded flex-shrink-0" />)}
                </div>
              )}
              <div className="p-4 space-y-2">
                <div className="flex justify-between gap-3">
                  <h3 className="text-lg font-semibold text-slate-800">{form.nom.trim()}</h3>
                  {ou === 'collection' && <span className="text-lg font-bold text-teal-800 whitespace-nowrap">{enDollars(Number(form.prix))}</span>}
                </div>
                {form.description.trim() && <p className="text-sm text-slate-600 whitespace-pre-line">{form.description.trim()}</p>}
                <p className="text-sm text-slate-600">{[...faits, dimensions].filter(Boolean).join(' · ')}</p>
                {ou === 'collection' && (
                  <div data-testid="apercu-recoit">
                    <h4 className="font-semibold text-slate-800 mt-3 mb-1">Ce que vous recevez</h4>
                    <ul className="space-y-1">
                      {recoit.map(l => <li key={l} className="flex items-start text-sm text-slate-600"><Check className="w-4 h-4 text-teal-700 mr-2 mt-0.5 flex-shrink-0" />{l}</li>)}
                    </ul>
                  </div>
                )}
              </div>
            </div>
            {ou === 'collection' && (
              <p className="text-sm text-slate-700 flex gap-2">
                <FileText className="w-4 h-4 mt-0.5 flex-shrink-0" />
                <span>Le plan en PDF reste privé : seul un client qui a payé le reçoit.{' '}
                  <button type="button" className="underline text-teal-800" onClick={() => window.open(URL.createObjectURL(pdfBlob), '_blank')}>Relire le PDF</button>
                </span>
              </p>
            )}
            {erreur && <p role="alert" className="text-sm text-red-700">{erreur}</p>}
            <div className="flex gap-3">
              <Button type="button" variant="outline" disabled={!!busy} onClick={() => { setErreur(''); setEtape('fiche'); }}>Retour</Button>
              <Button type="button" disabled={!!busy} onClick={publier} className="flex-1 bg-teal-800 hover:bg-teal-900">
                {busy ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> {busy}</> : (ou === 'collection' ? `Mettre en vente à ${enDollars(Number(form.prix))}` : 'Publier dans Inspiration')}
              </Button>
            </div>
          </div>
        )}

        {etape === 'fini' && (
          <div className="space-y-4">
            <p className="flex gap-2 text-slate-700"><Check className="w-5 h-5 text-teal-700" /> Pour le changer ou le retirer, va dans l'admin, « {ou === 'collection' ? 'Collection ABRISIA' : 'Inspirations'} ».</p>
            <div className="flex gap-3">
              <Button asChild variant="outline"><a href={ou === 'collection' ? '/collection' : '/inspiration'} target="_blank" rel="noreferrer">Voir la page</a></Button>
              <Button type="button" className="flex-1 bg-teal-800 hover:bg-teal-900" onClick={() => fermer(ou)}>Retour au dessin</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default PublierPlan;
