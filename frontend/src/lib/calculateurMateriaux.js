// Calculateur de matériaux de Noémie (module 14, « Détermination des quantités »).
// Formules reprises telles quelles de son calculateur du 9 décembre. Unités impériales.

// [id, libellé, aide, pieds, pouces | null (unité seule), unité]
export const CHAMPS = {
  projet: [['W', 'A — Largeur sous le pignon', 'portée des fermes', 30, 0], ['L', 'B — Longueur du bâtiment', '', 36, 0], ['Hm', 'Hauteur des murs', 'plancher fini au plafond', 8, 6], ['Hp', 'Hauteur du plancher', 'solives + sous-plancher', 1, 4], ['pente', 'Pente du toit', 'pouces sur 12', 6, null, '/12'], ['eAv', 'Excédent avant', 'bout des fermes', 1, 6], ['eLat', 'Excédent latéral', 'côté pignon', 1, 6], ['perte', 'Perte', 'sur les matériaux', 10, null, '%']],
  formats: [['solin', 'Solin de départ', 'longueur vendue', 12, 0], ['fascia', 'Fascia', 'longueur vendue', 9, 10], ['tw', 'Carreau de céramique', 'largeur', 0, 12], ['tl', 'Carreau de céramique', 'longueur', 0, 24], ['couches', 'Peinture', 'nombre de couches', 2, null, '×'], ['gal', 'Peinture : 1 gallon couvre', '', 400, null, 'pi²'], ['lplaf', 'Laine plafond : 1 paquet', '', 48, null, 'pi²'], ['lmur', 'Laine murs : 1 paquet', 'R-20', 39.8, null, 'pi²'], ['pv', 'Pare-vapeur : 1 rouleau', '', 450, null, 'pi²'], ['pa', 'Pare-air : 1 rouleau', '', 900, null, 'pi²']],
  beton: [['C', 'C — Hauteur du mur de fondation', '', 8, 6], ['D', 'D — Épaisseur de la semelle', '', 0, 8], ['E', 'E — Épaisseur du mur', '', 0, 8], ['F', 'F — Tiers de la semelle', 'semelle = 3 × F', 0, 8], ['dd', 'd — Épaisseur de la dalle', '', 0, 4]],
};

export const EXEMPLES = {
  alpha: { W: [30, 0], L: [36, 0], Hm: [8, 6], Hp: [1, 4], pente: [6], eAv: [1, 6], eLat: [1, 6], C: [8, 6], D: [0, 8], E: [0, 8], F: [0, 8], dd: [0, 4] },
  cours: { W: [24, 0], L: [36, 0], Hm: [8, 4], Hp: [1, 2], pente: [6], eAv: [1, 4], eLat: [1, 0], C: [8, 0], D: [0, 10], E: [0, 10], F: [0, 10], dd: [0, 4] },
};

// Valeurs de départ : { Wp: '30', Wi: '0', pentep: '6', ... }
export const valeursDepart = () => {
  const v = {};
  Object.values(CHAMPS).flat().forEach(([id, , , p, q]) => {
    v[`${id}p`] = String(p);
    if (q !== null) v[`${id}i`] = String(q);
  });
  return v;
};

export const appliquerExemple = (vals, cle) => {
  const ex = EXEMPLES[cle];
  const v = { ...vals };
  Object.entries(ex).forEach(([id, [p, q]]) => {
    v[`${id}p`] = String(p);
    if (`${id}i` in v) v[`${id}i`] = String(q ?? 0);
  });
  return v;
};

export const f = (x, d = 2) => x.toLocaleString('fr-CA', { minimumFractionDigits: d, maximumFractionDigits: d });
const up = (x) => (x > 0 ? Math.ceil(x - 1e-6) : 0);
const ESP = 16 / 12;
const rangs = (h) => (h > 0 ? up(h / ESP) + 1 : 0);

export function calculer(vals) {
  const num = (id) => {
    if (!(id in vals)) return 0;
    const v = parseFloat(String(vals[id]).replace(',', '.'));
    return Number.isFinite(v) ? v : 0;
  };
  const ft = (id) => num(`${id}p`) + num(`${id}i`) / 12;

  const W = ft('W'), L = ft('L'), Hm = ft('Hm'), Hp = ft('Hp'), s = num('pentep'), eA = ft('eAv'), eL = ft('eLat'), k = 1 + num('pertep') / 100;
  const sol = ft('solin'), fas = ft('fascia'), tile = (ft('tw') * ft('tl')) || 1, cou = num('couchesp'), gal = num('galp') || 400, lp = num('lplafp') || 48, lm = num('lmurp') || 39.8, pv = num('pvp') || 450, pa = num('pap') || 900;
  const C = ft('C'), D = ft('D'), E = ft('E'), Fv = ft('F'), d = ft('dd');
  const Q = (x, unit, base) => ({ q: up(x * k), u: unit, b: base });

  // Béton
  const mur = 2 * ((W - 2 * E) * C * E) + 2 * (L * C * E), sem = 2 * ((W - 4 * Fv) * D * 3 * Fv) + 2 * ((L + 2 * Fv) * D * 3 * Fv), dal = (W - 2 * E) * (L - 2 * E) * d, tot = mur + sem + dal;
  const beton = {
    gros: `${f(tot / 27)} vg³`,
    sousTitre: `Béton total : ${f(tot)} pi³ · ${f(tot / 35.3147)} m³ (sans perte)`,
    lignes: [['Mur de fondation', '2×((A−2E)×C×E) + 2×(B×C×E)', f(mur)], ['Semelles', '2×((A−4F)×D×3F) + 2×((B+2F)×D×3F)', f(sem)], ['Dalle', '(A−2E)×(B−2E)×d', f(dal)], ['Total', '', f(tot)]],
    totalPi3: tot,
  };

  // Toit
  const base = W / 2 + eA, P = base * s / 12, H = Math.hypot(base, P), Lt = L + 2 * eL, St = 2 * H * Lt, Pt = 2 * Lt + 4 * H, Sof = 2 * Lt * eA + 4 * H * eL;
  const geoToit = [['Base', 'A ÷ 2 + excédent avant', `${f(base)} pi`], ['Hauteur du pignon P', `base × ${f(s, 0)} ÷ 12`, `${f(P)} pi`], ['Hypoténuse H', '√(base² + P²)', `${f(H)} pi`], ['Longueur du toit', 'B + 2 × excédent latéral', `${f(Lt)} pi`], ['Surface du toit', '2 × H × longueur', `${f(St, 1)} pi²`], ['Périmètre du toit', '2 × longueur + 4 × H', `${f(Pt)} pi`], ['Surface du soffite', '2 × longueur × exc. avant + 4 × H × exc. latéral', `${f(Sof, 1)} pi²`]];
  const toit = [
    ['07 31 13', 'Bardeaux d’asphalte (avec départ et faîte)', Q(St / 33 + Pt / 29 + Lt / 29, 'paquets', `${f(St, 0)} ÷ 33 + ${f(Pt, 1)} ÷ 29 + ${f(Lt, 1)} ÷ 29`)],
    ['06 10 10', 'Contreplaqué 5/8 po 4 × 8', Q(St / 32, 'feuilles', 'surface ÷ 32 pi²')],
    ['07 31 13', 'Membrane de départ', Q(Pt / 65, 'rouleaux', 'périmètre ÷ 65 pi')],
    ['07 31 13', 'Sous-couche', Q(St / 1000, 'rouleaux', 'surface ÷ 1000 pi²')],
    ['07 62 00', 'Solin de départ', Q(Pt / (sol || 10), 'longueurs', `périmètre ÷ ${f(sol)} pi`)],
    ['07 62 00', 'Fascia', Q(Pt / (fas || 10), 'longueurs', `périmètre ÷ ${f(fas)} pi`)],
    ['07 62 00', 'Soffite ventilé', Q(Sof / 16, 'feuilles', 'surface soffite ÷ 16 pi²')],
    ['07 62 00', 'Moulure en J', Q(Pt / 12, 'longueurs', 'périmètre ÷ 12 pi')]];

  // Plafond
  const Ap = W * L, rp = rangs(W), fp = (L / 12) * rp + 2 * W / 12;
  const plafond = [
    ['07 21 16', 'Laine isolante au plafond', Q(Ap / lp, 'paquets', `${f(Ap, 0)} pi² ÷ ${f(lp, 1)}`)],
    ['06 16 00', 'Carton fibre naturel 4 × 8', Q(Ap / 32, 'panneaux', 'surface ÷ 32 pi²')],
    ['07 26 00', 'Pare-vapeur plafond', Q(Ap / pv, 'rouleaux', `surface ÷ ${f(pv, 0)} pi²`)],
    ['09 22 14', 'Fourrures 1 × 3 × 12 pi', Q(fp, 'fourrures', `${f(L / 12)} par rangée × ${rp} rangées + 2 × A ÷ 12`)],
    ['09 21 16', 'Gypse 1/2 po 4 × 12', Q(Ap / 48, 'panneaux', 'surface ÷ 48 pi²')],
    ['09 91 23', 'Peinture plafond', Q(Ap * cou / gal, 'gallons', `surface × ${f(cou, 0)} couches ÷ ${f(gal, 0)}`)]];

  // Murs
  const per = 2 * (W + L), Si = per * Hm, Pg = (W / 2) * s / 12, Sp = W * Pg, Se = per * (Hm + Hp) + Sp;
  const geoMurs = [['Périmètre', '2 × (A + B)', `${f(per)} pi`], ['Surface intérieure', 'périmètre × hauteur du mur', `${f(Si, 1)} pi²`], ['Hauteur des pignons', '(A ÷ 2) × pente ÷ 12', `${f(Pg)} pi`], ['Surface des pignons (2)', 'A × hauteur du pignon', `${f(Sp, 1)} pi²`], ['Surface extérieure', 'périmètre × (mur + plancher) + pignons', `${f(Se, 1)} pi²`]];
  const ri = rangs(Hm), re = rangs(Hm + Hp), rg = rangs(Pg);
  const fext = up(per / 12 * re * k) + up(rg * (W / 12) * 1.2);
  const lg = (h) => (h <= 8 ? 8 : h <= 10 ? 10 : 12);
  const vm = up(per / ESP) + 1 + 8, vp = up(W / ESP) + 4, fvm = up(vm * k), fvp = up(vp * 1.2);
  const murs = [
    ['07 21 16', 'Laine isolante murs ext. R-20', Q(Si / lm, 'paquets', `${f(Si, 0)} pi² ÷ ${f(lm, 1)}`)],
    ['06 16 00', 'Carton fibre naturel 4 × 8 (murs ext.)', Q(Si / 32, 'panneaux', 'surface int. ÷ 32 pi²')],
    ['07 26 00', 'Pare-vapeur aluminium (murs)', Q(Si / pv, 'rouleaux', `surface int. ÷ ${f(pv, 0)} pi²`)],
    ['09 22 14', 'Fourrures intérieures 1 × 3 × 12 pi', Q(per / 12 * ri, 'fourrures', `${f(per / 12)} par rangée × ${ri} rangées`)],
    ['09 21 16', 'Gypse 1/2 po 4 × 12 (murs)', Q(Si / 48, 'panneaux', 'surface int. ÷ 48 pi²')],
    ['09 91 23', 'Peinture murs', Q(Si * cou / gal, 'gallons', `surface × ${f(cou, 0)} couches ÷ ${f(gal, 0)}`)],
    ['06 20 00', 'Plinthe 12 pi', Q(per / 12, 'longueurs', 'périmètre ÷ 12 pi')],
    ['07 21 13', 'Isolant rigide ext. 1 1/2 po 2 × 8', Q(Se / 16, 'panneaux', 'surface ext. ÷ 16 pi²')],
    ['06 10 10', 'Lisse et double sablière 2 × 6 × 12', Q(per * 3 / 12, 'longueurs', 'périmètre × 3 ÷ 12 pi')],
    ['07 27 10', 'Pare-air (murs et pignons)', { q: up(Se * k / pa), u: 'rouleaux', b: `${f(Se * k, 0)} pi² avec perte ÷ ${f(pa, 0)}` }],
    ['09 22 14', 'Fourrures ext. horizontales 1 × 3 × 12 (si revêtement vertical)', { q: fext, u: 'fourrures', b: `murs ${f(per / 12)} × ${re} rangées + pignons ${rg} × ${f(W / 12)} (+20 %)` }],
    ['09 22 14', `Fourrures ext. verticales murs 1 × 3 × ${lg(Hm + Hp)} (si déclin horizontal)`, { q: fvm, u: 'fourrures', b: 'périmètre ÷ 1,33 + 1 + 2 par coin (8)' }],
    ['09 22 14', `Fourrures ext. verticales pignons 1 × 3 × ${lg(Pg)} (si déclin horizontal)`, { q: fvp, u: 'fourrures', b: `A ÷ 1,33 + 4 (+20 %)${Pg > 12 ? ' — pignon plus haut que 12 pi : à vérifier' : ''}` }]];

  // Plancher
  const Sd = Math.max(0, (W - 2 * E) * (L - 2 * E));
  const plancher = [
    ['09 30 13', `Céramique ${f(ft('tw') * 12, 0)} × ${f(ft('tl') * 12, 0)} po`, Q(Ap / tile, 'carreaux', `${f(Ap, 0)} pi² ÷ ${f(tile, 2)} pi²`)],
    ['07 21 13', 'Isolant rigide sous la dalle 2 × 8', Q(Sd / 16, 'panneaux', `${f(Sd, 0)} pi² ÷ 16 pi²`)]];

  const liste = [['03 30 00', 'Béton (mur, semelles, dalle)', { q: f(tot / 27), u: `vg³ (${f(tot, 0)} pi³)`, n: tot / 27 }], ...toit, ...plafond, ...murs, ...plancher]
    .sort((a, b) => a[0].localeCompare(b[0]));

  return { beton, geoToit, toit, plafond, geoMurs, murs, plancher, liste, perimetreToit: Pt, surfaceSoffite: Sof };
}

export const texteListe = (liste) => `LISTE DE MATÉRIAUX — ABRISIA\n${liste.map(r => `${r[0]}  ${r[1]} : ${r[2].q} ${r[2].u}`).join('\n')}`;

// Prix du marché (Québec, décembre 2026, avant taxes), pris dans le haut des prix relevés : sans rabais.
// Modifiables dans l'admin.
// [clé, matériau, format, prix, à confirmer]
export const PRIX_MATERIAUX = [
  ['beton', 'Béton', 'vg³ (sans livraison)', 220, false],
  ['bardeaux', 'Bardeaux d’asphalte', 'paquet', 47, false],
  ['contreplaque', 'Contreplaqué 5/8 po 4 × 8', 'feuille', 52, false],
  ['membrane', 'Membrane de départ', 'rouleau 36 po × 65 pi', 170, false],
  ['souscouche', 'Sous-couche synthétique', 'rouleau', 93, false],
  ['solin', 'Solin de départ', 'longueur', 11, false],
  ['fascia', 'Fascia aluminium 6 po', 'longueur', 12.95, false],
  ['soffite', 'Soffite ventilé 16 po × 12 pi', 'feuille', 29.27, false],
  ['moulurej', 'Moulure en J 12 pi', 'longueur', 10, false],
  ['laineplafond', 'Laine isolante plafond', 'paquet', 86.98, false],
  ['lainemurs', 'Laine isolante murs R-20', 'paquet', 36, false],
  ['carton', 'Carton fibre 4 × 8', 'panneau', 22, true],
  ['parevapeur', 'Pare-vapeur', 'rouleau', 25, true],
  ['pareair', 'Pare-air 9 × 100 pi', 'rouleau', 140, false],
  ['fourrure', 'Fourrure 1 × 3', 'morceau', 2.89, false],
  ['lisse', 'Lisse 2 × 6 × 12', 'morceau', 12.82, false],
  ['gypse', 'Gypse 1/2 po 4 × 12', 'panneau', 29.98, false],
  ['peinture', 'Peinture', 'gallon', 55, false],
  ['plinthe', 'Plinthe MDF 12 pi', 'longueur', 34, false],
  ['rigideext', 'Isolant rigide 1 1/2 po 2 × 8', 'panneau', 22.48, false],
  ['rigidedalle', 'Isolant rigide 2 po 2 × 8 (sous la dalle)', 'panneau', 32.99, false],
  ['ceramique', 'Céramique', 'carreau', 8, true],
];

export const prixDepart = () => Object.fromEntries(PRIX_MATERIAUX.map(([c, , , p]) => [c, p]));

// Quel prix va avec quelle ligne de la liste (selon le début du nom du matériau)
const CORRESPONDANCES = [
  ['Béton', 'beton'], ['Bardeaux', 'bardeaux'], ['Contreplaqué', 'contreplaque'], ['Membrane', 'membrane'],
  ['Sous-couche', 'souscouche'], ['Solin', 'solin'], ['Fascia', 'fascia'], ['Soffite', 'soffite'], ['Moulure en J', 'moulurej'],
  ['Laine isolante au plafond', 'laineplafond'], ['Laine isolante murs', 'lainemurs'], ['Carton fibre', 'carton'],
  ['Pare-vapeur', 'parevapeur'], ['Pare-air', 'pareair'], ['Fourrures', 'fourrure'], ['Lisse', 'lisse'], ['Gypse', 'gypse'],
  ['Peinture', 'peinture'], ['Plinthe', 'plinthe'], ['Isolant rigide ext', 'rigideext'], ['Isolant rigide sous', 'rigidedalle'],
  ['Céramique', 'ceramique'],
];
export const cleMateriau = (libelle) => (CORRESPONDANCES.find(([debut]) => libelle.startsWith(debut)) || [])[1];

// Les fourrures extérieures dépendent du revêtement : on n'en prend qu'une sorte, donc elles restent hors du total
export const estOption = (libelle) => /\(si (revêtement|déclin)/.test(libelle);

// Coût de chaque ligne et total (avant taxes)
export function couts(liste, prix) {
  let total = 0;
  const lignes = liste.map((l) => {
    const cle = cleMateriau(l[1]);
    const pu = cle !== undefined ? Number(String(prix[cle] ?? '').replace(',', '.')) : NaN;
    const qte = l[2].n !== undefined ? l[2].n : Number(l[2].q);
    const cout = Number.isFinite(pu) && Number.isFinite(qte) ? qte * pu : null;
    const option = estOption(l[1]);
    if (cout !== null && !option) total += cout;
    return { pu: Number.isFinite(pu) ? pu : null, cout, option };
  });
  return { lignes, total };
}

export const argent = (x) => `${f(x)} $`;
