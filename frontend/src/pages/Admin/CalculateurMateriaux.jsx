import React, { useState, useMemo, useEffect } from 'react';
import { Card, CardContent } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { Calculator, Printer, FolderPlus, Trash2 } from 'lucide-react';
import { imprimerCalcul } from '../../lib/pdfCalcul';
import { STATUT_FERME } from '../../lib/statuts';
import { CHAMPS, valeursDepart, appliquerExemple, calculer, texteListe, PRIX_MATERIAUX, prixDepart, couts, argent } from '../../lib/calculateurMateriaux';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const entetesAuth = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` });

const CLE_MEMOIRE = 'abrisia-calc2';

const lireMemoire = () => {
  const v = valeursDepart();
  try {
    const o = JSON.parse(localStorage.getItem(CLE_MEMOIRE) || 'null');
    if (o) Object.keys(v).forEach((id) => { if (o[id] !== undefined) v[id] = String(o[id]); });
  } catch { /* navigation privée */ }
  return v;
};

const Champ = ({ def, vals, onChange }) => {
  const [id, lab, aide, , q, unite] = def;
  const entree = (cle, etiquette) => (
    <input id={cle} inputMode="decimal" value={vals[cle] ?? ''} aria-label={etiquette}
      onChange={(e) => onChange(cle, e.target.value)}
      className="w-16 h-11 px-2 text-right rounded-md border border-stone-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-600" />
  );
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-center px-3 py-1.5 rounded-lg border border-stone-200 bg-white">
      <label htmlFor={`${id}p`} className="font-medium leading-tight text-sm">
        {lab}{aide && <span className="block text-xs font-normal text-stone-500">{aide}</span>}
      </label>
      <div className="flex items-center gap-1.5 text-sm text-stone-500">
        {q === null ? (
          <>{entree(`${id}p`, `${lab} ${unite || ''}`)}<span className="min-w-[1.2rem]">{unite}</span></>
        ) : (
          <>{entree(`${id}p`, `${lab} pieds`)}<span>pi</span>{entree(`${id}i`, `${lab} pouces`)}<span>po</span></>
        )}
      </div>
    </div>
  );
};

const Tableau = ({ entetes, lignes }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm border-collapse">
      <thead>
        <tr className="text-left text-xs text-stone-500">
          {entetes.map((h, i) => <th key={h} className={`py-2 px-1.5 font-semibold border-b border-stone-200 ${i === entetes.length - 1 ? 'text-right' : ''}`}>{h}</th>)}
        </tr>
      </thead>
      <tbody>
        {lignes.map((l, i) => (
          <tr key={i} className="align-top">
            <td className="py-2 px-1.5 border-b border-stone-200">{l[0]}</td>
            <td className="py-2 px-1.5 border-b border-stone-200 text-stone-600">{l[1]}</td>
            <td className="py-2 px-1.5 border-b border-stone-200 text-right whitespace-nowrap font-semibold tabular-nums">{l[2]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const aCommander = (rangs) => rangs.map(r => [r[1], r[2].b, `${r[2].q} ${r[2].u}`]);

const Feuille = ({ titre, sousTitre, gauche, droite }) => (
  <Card>
    <CardContent className="p-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] items-start">
      <div>
        <h3 className="text-xl font-bold text-gray-900">{titre}</h3>
        {sousTitre && <p className="text-sm text-stone-600 mt-1 mb-3">{sousTitre}</p>}
        {gauche}
      </div>
      <div className="rounded-xl bg-stone-100 p-4">{droite}</div>
    </CardContent>
  </Card>
);

// L'équipe (rôle « editor ») calcule et garde ses calculs ; seule la propriétaire change les prix gardés et supprime
const estAdmin = () => {
  try { return JSON.parse(localStorage.getItem('adminUser') || '{}').role === 'admin'; } catch { return false; }
};

// Calculateur de matériaux (admin et équipe) : formules du module 14 de Noémie
const CalculateurMateriaux = () => {
  const admin = estAdmin();
  const [vals, setVals] = useState(lireMemoire);
  const [message, setMessage] = useState('');
  const r = useMemo(() => calculer(vals), [vals]);
  const [prix, setPrix] = useState(prixDepart);
  const [prixModifie, setPrixModifie] = useState(false);
  const c = useMemo(() => couts(r.liste, prix), [r, prix]);

  // Prix enregistrés sur le serveur (les mêmes sur tous les ordinateurs)
  useEffect(() => {
    fetch(`${BACKEND_URL}/api/admin/prix-materiaux`, { headers: entetesAuth() })
      .then(res => res.json())
      .then(d => { if (d.success && d.data) setPrix(p => ({ ...p, ...d.data })); })
      .catch(() => {});
  }, []);

  const changerPrix = (cle, valeur) => { setPrix(p => ({ ...p, [cle]: valeur })); setPrixModifie(true); };
  const enregistrerPrix = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/prix-materiaux`, { method: 'PUT', headers: entetesAuth(), body: JSON.stringify({ prix }) });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.detail || 'Erreur');
      setPrixModifie(false);
      dire('Prix enregistrés.');
    } catch (e) { dire(`Prix non enregistrés : ${e.message}`); }
  };
  // Dossier du client : garder ce calcul, le rouvrir, en faire un PDF
  const [clients, setClients] = useState([]);
  const [clientId, setClientId] = useState(() => { try { return sessionStorage.getItem('abrisia-calcul-client') || ''; } catch { return ''; } });
  const [titre, setTitre] = useState(`Calcul du ${new Date().toLocaleDateString('fr-CA', { day: 'numeric', month: 'long', year: 'numeric' })}`);
  const [calculs, setCalculs] = useState([]);
  const nomClient = (d) => `${d.prenom || ''} ${d.nom || ''}`.trim() || d.email;
  const clientChoisi = clients.find(d => d.id === clientId);

  useEffect(() => {
    try { sessionStorage.removeItem('abrisia-calcul-client'); } catch { /* rien */ }
    fetch(`${BACKEND_URL}/api/admin/devis?per_page=300`, { headers: entetesAuth() })
      .then(res => res.json())
      // Seulement les dossiers ouverts : un dossier fermé (et ses anciens noms « Terminé », « Rejeté ») n'est pas offert
      .then(d => { if (d.success) setClients((d.data || []).filter(c => ![STATUT_FERME, 'Terminé', 'Rejeté'].includes(c.status))); })
      .catch(() => {});
  }, []);

  const chargerCalculs = (id) => {
    if (!id) { setCalculs([]); return; }
    fetch(`${BACKEND_URL}/api/admin/calculs-materiaux?devis_id=${id}`, { headers: entetesAuth() })
      .then(res => res.json())
      .then(d => setCalculs(d.success ? d.data : []))
      .catch(() => setCalculs([]));
  };
  useEffect(() => { chargerCalculs(clientId); }, [clientId]);

  const enregistrerCalcul = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/calculs-materiaux`, {
        method: 'POST', headers: entetesAuth(),
        body: JSON.stringify({ devisId: clientId, titre, vals, prix, total: Math.round(c.total * 100) / 100 }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.detail || 'Erreur');
      dire('Calcul enregistré dans le dossier du client.');
      chargerCalculs(clientId);
    } catch (e) { dire(`Calcul non enregistré : ${e.message}`); }
  };
  const ouvrirCalcul = (k) => {
    setVals({ ...valeursDepart(), ...k.vals });
    setPrix(p => ({ ...p, ...k.prix }));
    setTitre(k.titre);
    dire(`« ${k.titre} » ouvert (avec ses prix).`);
  };
  const supprimerCalcul = async (k) => {
    if (!window.confirm(`Supprimer « ${k.titre} » du dossier ?`)) return;
    await fetch(`${BACKEND_URL}/api/admin/calculs-materiaux/${k.id}`, { method: 'DELETE', headers: entetesAuth() }).catch(() => {});
    chargerCalculs(clientId);
  };
  const pdf = (v = vals, p = prix, t = titre, date = new Date()) => {
    if (!imprimerCalcul({ vals: v, prix: p, client: clientChoisi ? nomClient(clientChoisi) : '', titre: t, date })) {
      dire('Le navigateur a bloqué la fenêtre : autorisez les fenêtres pour ce site.');
    }
  };

  const prixDuMarche = () => { setPrix(prixDepart()); setPrixModifie(true); dire('Prix du marché remis. Cliquez sur Enregistrer pour les garder.'); };

  useEffect(() => {
    try { localStorage.setItem(CLE_MEMOIRE, JSON.stringify(vals)); } catch { /* navigation privée */ }
  }, [vals]);

  const dire = (t) => { setMessage(t); setTimeout(() => setMessage(''), 3500); };
  const changer = (cle, valeur) => setVals(v => ({ ...v, [cle]: valeur }));
  const exemple = (cle, nom) => { setVals(v => appliquerExemple(v, cle)); dire(`${nom} chargé.`); };
  const copier = async () => {
    try { await navigator.clipboard.writeText(texteListe(r.liste)); dire('Liste copiée.'); } catch { dire('Copie refusée par le navigateur.'); }
  };
  const champs = (groupe) => <div className="grid gap-2">{CHAMPS[groupe].map(d => <Champ key={d[0]} def={d} vals={vals} onChange={changer} />)}</div>;

  return (
    <div className="space-y-5" data-testid="calculateur-materiaux">
      <div className="rounded-xl bg-foret text-white p-5 space-y-3">
        <h2 className="text-2xl font-bold flex items-center gap-2"><Calculator className="w-6 h-6" /> Calculateur de matériaux</h2>
        <p className="text-sm text-white/85 max-w-3xl">
          Les formules viennent du module 14, Détermination des quantités. Entrez les cotes en pieds et pouces : la liste de commande se met à jour, perte incluse.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button className="bg-white text-foret hover:bg-stone-100" onClick={() => exemple('alpha', 'Projet Alpha')}>Projet Alpha</Button>
          <Button variant="outline" className="bg-transparent text-white border-white/70 hover:bg-white/10 hover:text-white" onClick={() => exemple('cours', 'Exemple du cours 24 × 36')}>Exemple du cours 24 × 36</Button>
          <Button variant="outline" className="bg-transparent text-white border-white/70 hover:bg-white/10 hover:text-white" onClick={copier}>Copier la liste</Button>
        </div>
        <p role="status" className="min-h-[1.25rem] text-sm font-semibold">{message}</p>
      </div>

      <Card>
        <CardContent className="p-5 space-y-3">
          <h3 className="text-xl font-bold text-gray-900">Dossier du client</h3>
          <p className="text-sm text-stone-600">Choisissez le client, puis gardez ce calcul dans son dossier. Le bouton PDF ouvre une page à imprimer ou à enregistrer en PDF.</p>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-sm font-medium space-y-1">
              <span>Client</span>
              <select value={clientId} onChange={(e) => setClientId(e.target.value)}
                className="w-full h-11 px-2 rounded-md border border-stone-300 bg-white text-gray-900">
                <option value="">— Aucun client (calcul libre) —</option>
                {clientId && !clientChoisi && <option value={clientId}>Client choisi dans sa fiche</option>}
                {clients.map(d => <option key={d.id} value={d.id}>{nomClient(d)}{d.projectType ? ` — ${d.projectType}` : ''}</option>)}
              </select>
            </label>
            <label className="text-sm font-medium space-y-1">
              <span>Nom du calcul</span>
              <input value={titre} onChange={(e) => setTitre(e.target.value)}
                className="w-full h-11 px-2 rounded-md border border-stone-300 bg-white text-gray-900" />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={enregistrerCalcul} disabled={!clientId}><FolderPlus className="w-4 h-4 mr-1" /> Enregistrer dans le dossier</Button>
            <Button variant="outline" onClick={() => pdf()}><Printer className="w-4 h-4 mr-1" /> Imprimer / PDF</Button>
          </div>
          {clientId && (
            calculs.length === 0
              ? <p className="text-sm text-stone-500">Aucun calcul gardé pour ce client.</p>
              : (
                <ul className="divide-y divide-stone-200 rounded-lg border border-stone-200 bg-white" data-testid="calculs-client">
                  {calculs.map(k => (
                    <li key={k.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm text-gray-900">
                      <span className="flex-1 min-w-[12rem]"><b>{k.titre}</b><span className="block text-xs text-stone-500">{k.date ? new Date(k.date).toLocaleDateString('fr-CA') : ''} · {argent(k.total)}</span></span>
                      <Button size="sm" variant="outline" onClick={() => ouvrirCalcul(k)}>Ouvrir</Button>
                      <Button size="sm" variant="outline" onClick={() => pdf({ ...valeursDepart(), ...k.vals }, { ...prixDepart(), ...k.prix }, k.titre, k.date || new Date())}><Printer className="w-4 h-4" /></Button>
                      {admin && <Button size="sm" variant="ghost" aria-label={`Supprimer ${k.titre}`} onClick={() => supprimerCalcul(k)}><Trash2 className="w-4 h-4" /></Button>}
                    </li>
                  ))}
                </ul>
              )
          )}
        </CardContent>
      </Card>

      <Feuille titre="Cotes du projet" sousTitre="Dimensions extérieures. A est le côté du pignon (portée des fermes), B la longueur du bâtiment."
        gauche={champs('projet')}
        droite={<><h4 className="font-bold mb-1">Formats et capacités</h4><p className="text-sm text-stone-600 mb-3">Selon le tableau du module 14. Changez-les selon votre fournisseur.</p>{champs('formats')}</>} />

      <Feuille titre="Béton de la fondation" sousTitre="Semelle large de 3 × F. Les cotes A et B viennent du projet."
        gauche={champs('beton')}
        droite={<>
          <div className="text-4xl font-bold text-foret tabular-nums">{r.beton.gros}</div>
          <p className="text-sm text-stone-600 mt-1 mb-3">{r.beton.sousTitre}</p>
          <Tableau entetes={['Partie', 'Formule', 'pi³']} lignes={r.beton.lignes} />
          <p className="text-xs text-stone-500 mt-3">1 vg³ = 27 pi³. Exemple du cours (24 × 36, 10 po) : 1 275,69 pi³. Le cours arrondit 10 po à 0,833 pi; ici la valeur est exacte, d'où un léger écart.</p>
        </>} />

      <Feuille titre="Toiture" sousTitre="Base = A ÷ 2 + excédent avant. Hauteur du pignon P par règle de 3, puis hypoténuse H = √(base² + P²)."
        gauche={<Tableau entetes={['Mesure', 'Calcul', 'Résultat']} lignes={r.geoToit} />}
        droite={<>
          <Tableau entetes={['Matériau', 'Calcul', 'À commander']} lignes={aCommander(r.toit)} />
          <p className="text-xs text-stone-500 mt-3">Bardeaux : surface ÷ 33 + rang de départ (périmètre ÷ 29) + faîte (longueur ÷ 29), puis la perte, comme à la page 19.</p>
        </>} />

      <Feuille titre="Plafond" sousTitre="Surface = A × B. Les fourrures sont perpendiculaires aux fermes, à 16 po c/c, plus une rangée de chaque côté pour fixer le gypse."
        droite={<Tableau entetes={['Matériau', 'Calcul', 'À commander']} lignes={aCommander(r.plafond)} />} />

      <Feuille titre="Murs" sousTitre="Intérieur : périmètre × hauteur du mur. Extérieur : périmètre × (mur + plancher), plus les deux pignons."
        gauche={<Tableau entetes={['Mesure', 'Calcul', 'Résultat']} lignes={r.geoMurs} />}
        droite={<>
          <Tableau entetes={['Matériau', 'Calcul', 'À commander']} lignes={aCommander(r.murs)} />
          <p className="text-xs text-stone-500 mt-3">Fourrures extérieures : prenez les horizontales si le revêtement est vertical (page 22), les verticales si c'est un déclin horizontal (page 23). Pas les deux. Les pignons prennent 20 % de perte. Le cours arrondit 16 po à 1,33 pi, ce qui peut donner une fourrure de plus que le calculateur.</p>
        </>} />

      <Feuille titre="Plancher" sousTitre="Céramique sur A × B. Isolant rigide sous la dalle, sur la surface intérieure de la fondation."
        droite={<Tableau entetes={['Matériau', 'Calcul', 'À commander']} lignes={aCommander(r.plancher)} />} />

      <Card>
        <CardContent className="p-5 space-y-2">
          <h3 className="text-xl font-bold text-gray-900">Liste complète par division du devis</h3>
          <p className="text-sm text-stone-600">Classée selon le DDN (MasterFormat 2004). Quantités arrondies à l'unité supérieure, perte incluse. Le fournisseur et l'entrepreneur confirment la commande.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="text-left text-xs text-stone-500">
                  {['Code', 'Matériau', 'Quantité', 'Prix', 'Coût'].map((h, i) => <th key={h} className={`py-2 px-1.5 font-semibold border-b border-stone-200 ${i > 1 ? 'text-right' : ''}`}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {r.liste.map((l, i) => {
                  const k = c.lignes[i];
                  return (
                    <tr key={i} className={`align-top ${k.option ? 'text-stone-500' : ''}`}>
                      <td className="py-2 px-1.5 border-b border-stone-200">{l[0]}</td>
                      <td className="py-2 px-1.5 border-b border-stone-200">{l[1]}{k.option && <span className="block text-xs">Option : hors du total</span>}</td>
                      <td className="py-2 px-1.5 border-b border-stone-200 text-right whitespace-nowrap tabular-nums">{`${l[2].q} ${l[2].u}`}</td>
                      <td className="py-2 px-1.5 border-b border-stone-200 text-right whitespace-nowrap tabular-nums">{k.pu !== null ? argent(k.pu) : '—'}</td>
                      <td className="py-2 px-1.5 border-b border-stone-200 text-right whitespace-nowrap font-semibold tabular-nums">{k.cout !== null ? argent(k.cout) : '—'}</td>
                    </tr>
                  );
                })}
                <tr>
                  <td colSpan={4} className="py-3 px-1.5 text-right font-bold">Total des matériaux (avant taxes)</td>
                  <td className="py-3 px-1.5 text-right whitespace-nowrap text-lg font-bold text-foret tabular-nums" data-testid="total-materiaux">{argent(c.total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-xs text-stone-500 pt-2">Estimation basée sur le module 14 du cours de dessin de bâtiment (CFP). Prix du marché en quincaillerie au Québec, avant taxes et sans livraison. La charpente et les fenêtres ne sont pas incluses. Sert à estimer, pas à commander sans vérification.</p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-5 space-y-3">
          <h3 className="text-xl font-bold text-gray-900">Prix des matériaux</h3>
          <p className="text-sm text-stone-600">Prix du marché au Québec (décembre 2026, avant taxes), dans le haut des prix relevés : baissez-les quand il y a un rabais. Mettez vos prix de constructeur, puis cliquez sur Enregistrer : ils seront gardés pour tous vos ordinateurs. ⚠️ = prix estimé, à confirmer.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {PRIX_MATERIAUX.map(([cle, nom, format, , aConfirmer]) => (
              <div key={cle} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-center px-3 py-1.5 rounded-lg border border-stone-200 bg-white">
                <label htmlFor={`prix-${cle}`} className="font-medium leading-tight text-sm">
                  {nom}{aConfirmer && ' ⚠️'}<span className="block text-xs font-normal text-stone-500">{format}</span>
                </label>
                <div className="flex items-center gap-1.5 text-sm text-stone-500">
                  <input id={`prix-${cle}`} inputMode="decimal" value={prix[cle] ?? ''} onChange={(e) => changerPrix(cle, e.target.value)}
                    className="w-20 h-11 px-2 text-right rounded-md border border-stone-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-600" />
                  <span>$</span>
                </div>
              </div>
            ))}
          </div>
          {admin ? (
            <div className="flex flex-wrap gap-2 pt-1">
              <Button onClick={enregistrerPrix} disabled={!prixModifie}>Enregistrer les prix</Button>
              <Button variant="outline" onClick={prixDuMarche}>Remettre les prix du marché</Button>
            </div>
          ) : (
            <p className="text-xs text-stone-500 pt-1">Vous pouvez changer un prix pour votre calcul. Les prix gardés pour tout le monde sont gérés par Noémie.</p>
          )}
          <p role="status" className="min-h-[1.25rem] text-sm font-semibold">{message}</p>
        </CardContent>
      </Card>
    </div>
  );
};

export default CalculateurMateriaux;
