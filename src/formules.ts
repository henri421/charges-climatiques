/**
 * Description du calcul pour le classeur Excel commun (fiche 11.3, relance
 * T5/T6) : les saisies, les formules en syntaxe Excel avec noms definis, et
 * les valeurs du noyau a mettre en cache. La mise en page est celle
 * d'aedificium-ui (`classeurDeCalcul`) ; ce module ne fournit que des donnees.
 *
 * Les actions climatiques ne verifient rien : le classeur n'a ni sollicitation
 * ni resistance, donc aucune verification. Il represente le cas calcule : le
 * type de toiture, le decoupage des zones, la presence d'un arret de neige ou
 * d'une face dominante y sont des hypotheses figees dans la structure des
 * formules ; les nombres restent modifiables dans Excel.
 *
 * Un coefficient lu dans un tableau de la norme (c_pe des tableaux 7.1 et 7.2,
 * z_0 et z_min du tableau 4.1, c_fr du tableau 7.10) est une DONNEE, prise dans
 * le resultat du noyau : aucune interpolation de tableau n'est recodee. Les
 * expressions de la norme, elles, sont des formules.
 *
 * Import de TYPES seulement depuis aedificium-ui : le noyau reste sans
 * dependance a l'execution. Unites : m, m/s, kN/m2 (ecrit m2), kN, kN/m.
 */

import type { CartoucheXlsx, ClasseurCalcul, GroupeXlsx, LigneCalculXlsx, LigneDonneeXlsx } from 'aedificium-ui';
import type { CasDeNeige, CasDeVent, ResultatNeige, ResultatVent, RoleFace, ValeurZone, Zone } from './domaines/resultat';
import type { Batiment, NomFace } from './model/batiment';
import type { Site } from './model/site';
import type { ProfilNormatif, ValeurSourcee } from './norms/profil';
import { mu1 } from './neige/formes/mu';
import { intensiteDeTurbulence, vitesseMoyenne, type ParametresPression } from './vent/pression-de-pointe';
import { TERRAINS, coefficientDeRugosite, facteurDeTerrain } from './vent/terrain';
import type { OptionsVent } from './vent/verifier-vent';

// --- Constructeurs de lignes ---------------------------------------------------

/** Plus petit nombre de decimales (0 a 3) qui ecrit la valeur sans la deformer. */
function decimalesDe(v: number): number {
  for (let d = 0; d < 3; d++) if (Math.abs(Number(v.toFixed(d)) - v) < 1e-9) return d;
  return 3;
}

/**
 * Source abregee : sans le nom de la norme ni « § », « et » devenant une virgule
 * (la colonne Source est etroite). Une valeur imposee par l'utilisateur garde
 * seulement ce statut ; une valeur d'annexe nationale garde sa clause et son statut.
 */
function court(s: ValeurSourcee): string {
  if (s.source.startsWith('valeur imposée par l’utilisateur')) return 'valeur imposée par l’utilisateur';
  return s.source
    .replace(/^(ILNAS-)?EN 1991-1-\d(\/AN-LU:\d{4})?,\s*/, '')
    .replace(/§/g, '')
    .replace(/ et /g, ', ');
}

const donnee = (grandeur: string, symbole: string, nom: string, valeur: number, unite: string, source?: string): LigneDonneeXlsx => ({
  grandeur,
  symbole,
  nom,
  valeur,
  unite,
  decimales: decimalesDe(valeur),
  source,
});
const texte = (grandeur: string, valeur: string, source?: string): LigneDonneeXlsx => ({ grandeur, symbole: '', valeur, unite: '', source });
const ligne = (grandeur: string, symbole: string, nom: string, formule: string, valeur: number, unite: string, clause?: string): LigneCalculXlsx => ({
  grandeur,
  symbole,
  nom,
  formule,
  valeur,
  unite,
  clause,
});

type Donnees = GroupeXlsx<LigneDonneeXlsx>;
type Calcul = GroupeXlsx<LigneCalculXlsx>;

const M2 = 'm²';
const KN_M2 = 'kN/m²';

// --- Vent ----------------------------------------------------------------------

/** Une valeur de zone d'un cas : sa cle de nom, sa lettre de tableau, la zone et sa valeur. */
interface Entree {
  cle: string;
  lettre: string;
  zone: Zone;
  valeur: ValeurZone;
  role: RoleFace;
}

/**
 * Valeurs de zone d'un cas, sans doublon : les deux parois laterales et les
 * deux coins F de la toiture donnent les memes valeurs, une seule est retenue.
 * Cles : D1, D2... (bandes de la face au vent), E, A, B, C, F, G, H, Ip et Im
 * (les deux valeurs de la zone I).
 */
function entrees(cas: CasDeVent): Entree[] {
  const vus = new Set<string>();
  const sortie: Entree[] = [];
  for (const f of cas.faces) {
    f.zones.forEach((zone, idx) =>
      zone.valeurs.forEach((valeur, j) => {
        let cle: string;
        if (f.role === 'au-vent') cle = `D${idx + 1}`;
        else if (f.role === 'sous-le-vent') cle = 'E';
        else if (f.role === 'laterale') cle = zone.nom;
        else cle = zone.valeurs.length > 1 ? zone.nom + (j === 0 ? 'p' : 'm') : zone.nom;
        if (vus.has(cle)) return;
        vus.add(cle);
        sortie.push({ cle, lettre: f.role === 'au-vent' ? 'D' : f.role === 'toiture' ? cle : zone.nom, zone, valeur, role: f.role });
      })
    );
  }
  return sortie;
}

/** Cle de la zone d'une face contenant l'abscisse donnee (c_pe au droit des ouvertures, §7.2.9(5)). */
function cleAuDroitDe(cas: CasDeVent, face: NomFace, abscisse: number): string {
  const f = cas.faces.find((x) => x.nom === face);
  if (f === undefined) throw new Error(`Classeur : face dominante inconnue ${face}.`);
  const idx = f.zones.findIndex((z) => {
    const xs = z.contour.map((p) => p.x);
    return abscisse >= Math.min(...xs) - 1e-9 && abscisse <= Math.max(...xs) + 1e-9;
  });
  if (idx < 0) throw new Error(`Classeur : abscisse ${abscisse} hors de la face ${face}.`);
  if (f.role === 'au-vent') return `D${idx + 1}`;
  if (f.role === 'sous-le-vent') return 'E';
  return f.zones[idx].nom;
}

/** Une orientation du vent : une face au vent b et une profondeur d (les directions 0 et 180, 90 et 270, la partagent). */
interface Orientation {
  /** Rang, a partir de 1. */
  o: number;
  cas: CasDeVent;
  /** Vrai si b est la longueur du batiment. */
  bEstLongueur: boolean;
  entrees: Entree[];
}

/** Niveau de hauteur de reference z_e et ses grandeurs de pression de pointe. */
interface Niveau {
  id: string;
  z: number;
  formule: string;
  q_p: number;
}

/** Formule de c_pe interpole pour l'aire chargee A, §7.2.1 figure 7.2 : trois branches. */
const formuleCpe = (A: string, c1: string, c10: string): string => `IF(${A}<=1,${c1},IF(${A}>=10,${c10},${c1}-(${c1}-${c10})*LN(${A})/LN(10)))`;

const origineCo = (o: string): string => (o === 'saisi' ? 'saisie' : '4.3.3');

function grandeursDuVent(
  profil: ProfilNormatif,
  batiment: Batiment,
  site: Site,
  options: OptionsVent,
  vent: ResultatVent
): { donnees: Donnees[]; calcul: Calcul[] } {
  const h = batiment.hauteur;
  const pi = batiment.pressionInterieure;
  const categorie = site.categorieTerrain;
  const T = TERRAINS[categorie];
  const parametres: ParametresPression = { categorie, v_b: vent.v_b, c_o: vent.c_o, rho: profil.vent.rho.valeur, k_I: profil.vent.k_I.valeur };

  // Orientations, dans l'ordre d'apparition des cas.
  const orientations: Orientation[] = [];
  for (const cas of vent.cas) {
    if (orientations.some((x) => Math.abs(x.cas.b - cas.b) < 1e-9 && Math.abs(x.cas.d - cas.d) < 1e-9)) continue;
    orientations.push({ o: orientations.length + 1, cas, bEstLongueur: cas.direction % 180 === 0, entrees: entrees(cas) });
  }
  const orientationDe = (cas: CasDeVent): Orientation =>
    orientations.find((x) => Math.abs(x.cas.b - cas.b) < 1e-9 && Math.abs(x.cas.d - cas.d) < 1e-9) as Orientation;

  // Niveaux de hauteur de reference : h d'abord, puis ceux des bandes de la face au vent.
  const niveaux: Niveau[] = [{ id: 'h', z: h, formule: 'h_bat', q_p: vent.q_p_h }];
  const niveauDe = (z: number, formule: string, q_p: number): string => {
    const existant = niveaux.find((n) => Math.abs(n.z - z) < 1e-9 * Math.max(1, z));
    if (existant !== undefined) return existant.id;
    const id = String(niveaux.length);
    niveaux.push({ id, z, formule, q_p });
    return id;
  };

  // --- Donnees ---
  const dSite: LigneDonneeXlsx[] = [
    texte('Catégorie de terrain', categorie, 'tableau 4.1'),
    donnee('Longueur de rugosité', 'z_0', 'z_0', T.z_0, 'm', 'tableau 4.1'),
    donnee('Hauteur minimale', 'z_min', 'z_min', T.z_min, 'm', 'tableau 4.1'),
    donnee('Vitesse de référence de base', 'v_b,0', 'v_b0', site.v_b0 as number, 'm/s', 'carte nationale'),
    donnee('Coefficient d’orographie', 'c_o', 'c_o', vent.c_o, '-', origineCo(vent.origines.c_o)),
    donnee('Coefficient de direction', 'c_dir', 'c_dir', profil.vent.c_dir.valeur, '-', court(profil.vent.c_dir)),
    donnee('Coefficient de saison', 'c_season', 'c_season', profil.vent.c_season.valeur, '-', court(profil.vent.c_season)),
    donnee('Masse volumique de l’air', 'rho', 'rho', profil.vent.rho.valeur, 'kg/m³', court(profil.vent.rho)),
    donnee('Coefficient de turbulence', 'k_I', 'k_I', profil.vent.k_I.valeur, '-', court(profil.vent.k_I)),
  ];
  if (options.aireChargee !== null) dSite.push(donnee('Aire chargée', 'A_ch', 'A_ch', options.aireChargee, M2, 'saisie'));
  const cs = vent.cas[0];
  dSite.push(
    texte('Coefficient structural', String(cs.c_s_c_d).replace('.', ','), cs.motifStructural.startsWith('Valeur saisie') ? 'saisi' : '6.2(1)'),
    texte('Rugosité des parois', { lisse: 'lisse', rugueuse: 'rugueuse', 'tres-rugueuse': 'très rugueuse' }[batiment.rugosite], 'tableau 7.10')
  );
  if (pi.mode === 'enveloppe') {
    if (vent.cas.some((c) => c.origineCpi === 'enveloppe-positive')) {
      dSite.push(donnee('Pression intérieure, valeur positive', 'c_pi,+', 'c_pi_pos', profil.vent.c_pi_positif.valeur, '-', court(profil.vent.c_pi_positif)));
    }
    if (vent.cas.some((c) => c.origineCpi === 'enveloppe-negative')) {
      dSite.push(donnee('Pression intérieure, valeur négative', 'c_pi,-', 'c_pi_neg', profil.vent.c_pi_negatif.valeur, '-', court(profil.vent.c_pi_negatif)));
    }
  } else {
    dSite.push(texte('Face dominante', pi.face, '7.2.9(5)'), donnee('Rapport des aires d’ouvertures', 'r', 'r_ouv', pi.rapport, '-', '7.2.9(5)'));
  }

  const donnees: Donnees[] = [{ titre: 'Vent : site et coefficients', lignes: dSite }];

  // Coefficients des tableaux 7.1 (par orientation) et 7.2 (toiture, communs).
  for (const x of orientations) {
    const lignes: LigneDonneeXlsx[] = [];
    for (const e of x.entrees.filter((y) => y.role !== 'toiture')) {
      if (lignes.some((l) => l.nom === `c10_${e.lettre}_o${x.o}`)) continue;
      lignes.push(
        donnee('Coefficient de pression extérieure, 10 m²', `c_pe,10 ${e.lettre}`, `c10_${e.lettre}_o${x.o}`, e.valeur.c_pe_10, '-', 'tableau 7.1'),
        donnee('Coefficient de pression extérieure, 1 m²', `c_pe,1 ${e.lettre}`, `c1_${e.lettre}_o${x.o}`, e.valeur.c_pe_1, '-', 'tableau 7.1')
      );
    }
    donnees.push({ titre: `Vent : coefficients de pression, orientation ${x.o}`, lignes });
  }
  const toiture: LigneDonneeXlsx[] = [];
  for (const x of orientations) {
    for (const e of x.entrees.filter((y) => y.role === 'toiture')) {
      if (toiture.some((l) => l.nom === `c10_${e.cle}`)) continue;
      toiture.push(
        donnee('Coefficient de pression extérieure, 10 m²', `c_pe,10 ${e.cle}`, `c10_${e.cle}`, e.valeur.c_pe_10, '-', 'tableau 7.2'),
        donnee('Coefficient de pression extérieure, 1 m²', `c_pe,1 ${e.cle}`, `c1_${e.cle}`, e.valeur.c_pe_1, '-', 'tableau 7.2')
      );
    }
  }
  if (toiture.length > 0) donnees.push({ titre: 'Vent : coefficients de pression, toiture', lignes: toiture });

  // Frottement : c_fr n'est une donnee que si une orientation y est soumise.
  const frottantes = orientations.filter((x) => x.cas.frottement.applicable);
  if (frottantes.length > 0) {
    const c_fr = frottantes[0].cas.frottement.c_fr as number;
    donnees[0].lignes = [...donnees[0].lignes, donnee('Coefficient de frottement', 'c_fr', 'c_fr', c_fr, '-', 'tableau 7.10')];
  }

  // --- Calcul : orientations, puis niveaux, puis cas ---
  const groupesOrientation: Calcul[] = [];
  for (const x of orientations) {
    const o = x.o;
    const s = `_o${o}`;
    const cas = x.cas;
    const b = `b${s}`;
    const d = `d${s}`;
    const e = `e${s}`;
    const hd = `hd${s}`;
    const base: LigneCalculXlsx[] = [
      ligne('Largeur de la face au vent', 'b', b, x.bEstLongueur ? 'L_bat' : 'B_bat', cas.b, 'm'),
      ligne('Profondeur du bâtiment', 'd', d, x.bEstLongueur ? 'B_bat' : 'L_bat', cas.d, 'm'),
      ligne('Paramètre e', 'e', e, `MIN(${b},2*h_bat)`, cas.e, 'm', '7.2.2(2)'),
      ligne('Rapport h/d', 'h/d', hd, `h_bat/${d}`, h / cas.d, '-'),
      ligne('Facteur de corrélation', 'k_corr', `k_corr${s}`, `IF(${hd}<=1,0.85,IF(${hd}>=5,1,0.85+(1-0.85)*(${hd}-1)/4))`, cas.facteurCorrelation, '-', '7.2.2(3)'),
    ];

    // Decoupage de la face au vent en bandes de hauteur de reference, §7.2.2(1).
    const nb = cas.bandes.length;
    const pas = `pas${s}`;
    const grand = h > 2 * cas.b;
    if (grand) {
      const milieu = h - 2 * cas.b;
      const n = Math.ceil(milieu / cas.b - 1e-9);
      base.push(
        ligne('Nombre de bandes intermédiaires', 'n', `n${s}`, `ROUNDUP((h_bat-2*${b})/${b}-1E-9,0)`, n, '-', '7.2.2(1)'),
        ligne('Hauteur d’une bande intermédiaire', 'p', pas, `(h_bat-2*${b})/n${s}`, milieu / n, 'm', '7.2.2(1)')
      );
    }
    const bande = (i: number): { aire: string; z: string | null } => {
      if (h <= cas.b) return { aire: `${b}*h_bat`, z: null };
      if (h <= 2 * cas.b) return i === 0 ? { aire: `${b}*${b}`, z: b } : { aire: `${b}*(h_bat-${b})`, z: null };
      if (i === 0) return { aire: `${b}*${b}`, z: b };
      if (i < nb - 1) return { aire: `${b}*${pas}`, z: `${b}+${i}*${pas}` };
      return { aire: `${b}*${b}`, z: null };
    };

    // Frottement, §7.5.
    const fr = cas.frottement;
    const paralleles = 2 * cas.d * h + cas.b * cas.d;
    const perpendiculaires = 2 * cas.b * h;
    base.push(
      ligne('Surfaces parallèles au vent', 'A_par', `S_par${s}`, `2*${d}*h_bat+${b}*${d}`, paralleles, M2, '7.5(3)'),
      ligne('Surfaces perpendiculaires au vent', 'A_perp', `S_perp${s}`, `2*${b}*h_bat`, perpendiculaires, M2, '7.5(3)'),
      ligne('Rapport des surfaces', 'A_par/A_perp', `k_S${s}`, `S_par${s}/S_perp${s}`, paralleles / perpendiculaires, '-', '7.5(3)')
    );
    if (fr.applicable) {
      const distance = Math.min(2 * cas.b, 4 * h);
      const reste = Math.max(0, cas.d - distance);
      base.push(
        ligne('Distance au bord au vent', 'x_fr', `x_fr${s}`, `MIN(2*${b},4*h_bat)`, distance, 'm', '7.5(3)'),
        ligne('Longueur soumise au frottement', 'x_res', `x_res${s}`, `MAX(0,${d}-x_fr${s})`, reste, 'm', '7.5(3)'),
        ligne('Aire soumise au frottement', 'A_fr', `A_fr${s}`, `2*h_bat*x_res${s}+${b}*x_res${s}`, fr.A_fr as number, M2, '7.5(3)'),
        ligne('Force de frottement', 'F_fr', `F_fr${s}`, `c_fr*q_p_h*A_fr${s}`, fr.F_fr as number, 'kN', '(5.7)')
      );
    }

    // Zones : aires, c_pe interpole, pression exterieure.
    const plate = batiment.toiture.type === 'plate';
    const u1 = `u1${s}`;
    const u2 = `u2${s}`;
    if (plate) {
      base.push(
        ligne('Profondeur des zones F et G', 'e/10', u1, `MIN(${e}/10,${d})`, Math.min(cas.e / 10, cas.d), 'm', '7.2.3'),
        ligne('Profondeur jusqu’à la zone I', 'e/2', u2, `MIN(${e}/2,${d})`, Math.min(cas.e / 2, cas.d), 'm', '7.2.3')
      );
    }
    const lat: Record<string, string> =
      cas.e < cas.d
        ? { A: `(${e}/5)*h_bat`, B: `(${e}-${e}/5)*h_bat`, C: `(${d}-${e})*h_bat` }
        : cas.e < 5 * cas.d
          ? { A: `(${e}/5)*h_bat`, B: `(${d}-${e}/5)*h_bat` }
          : { A: `${d}*h_bat` };
    const roof: Record<string, string> = {
      F: `${u1}*(${e}/4)`,
      G: `${u1}*(${b}-${e}/2)`,
      H: `(${u2}-${u1})*${b}`,
      Ip: `(${d}-${u2})*${b}`,
      Im: `(${d}-${u2})*${b}`,
    };
    const zones: LigneCalculXlsx[] = [];
    for (const en of x.entrees) {
      let aire: string;
      let niveau: string;
      if (en.role === 'au-vent') {
        const i = Number(en.cle.slice(1)) - 1;
        const bd = bande(i);
        aire = bd.aire;
        niveau = bd.z === null ? 'h' : niveauDe(en.zone.z_e, bd.z, en.zone.q_p);
      } else {
        aire = en.role === 'sous-le-vent' ? `${b}*h_bat` : en.role === 'laterale' ? lat[en.cle] : roof[en.cle];
        niveau = 'h';
      }
      const A = `A_${en.cle}${s}`;
      const c10 = en.role === 'toiture' ? `c10_${en.cle}` : `c10_${en.lettre}${s}`;
      const c1 = en.role === 'toiture' ? `c1_${en.cle}` : `c1_${en.lettre}${s}`;
      const cpe = `c_pe_${en.cle}${s}`;
      zones.push(
        ligne('Aire de la zone', `A ${en.cle}`, A, aire, en.zone.aire, M2, '7.2'),
        ligne('Coefficient de pression extérieure', `c_pe ${en.cle}`, cpe, formuleCpe(options.aireChargee !== null ? 'A_ch' : A, c1, c10), en.valeur.c_pe, '-', '7.1.2'),
        ligne('Pression extérieure', `w_e ${en.cle}`, `w_e_${en.cle}${s}`, `q_p_${niveau}*${cpe}`, en.valeur.w_e, KN_M2, '5.2')
      );
    }
    groupesOrientation.push({ titre: `Vent : orientation ${o}`, lignes: base }, { titre: `Vent : zones, orientation ${o}`, lignes: zones });
  }

  // Niveaux : pression de pointe a chaque hauteur de reference.
  const pression: LigneCalculXlsx[] = [
    ligne('Vitesse de référence', 'v_b', 'v_b', 'c_dir*c_season*v_b0', vent.v_b, 'm/s', '(4.1)'),
    ligne('Facteur de terrain', 'k_r', 'k_r', '0.19*POWER(z_0/0.05,0.07)', facteurDeTerrain(categorie), '-', '(4.5)'),
  ];
  for (const n of niveaux) {
    const z = `z_e_${n.id}`;
    const suf = n.id === 'h' ? '(h)' : `(z_e${n.id})`;
    pression.push(
      ligne('Hauteur de référence', `z_e${n.id === 'h' ? ',h' : n.id}`, z, n.formule, n.z, 'm', '7.2.2'),
      ligne('Coefficient de rugosité', `c_r${suf}`, `c_r_${n.id}`, `k_r*LN(MAX(${z},z_min)/z_0)`, coefficientDeRugosite(categorie, n.z), '-', '(4.4)'),
      ligne('Vitesse moyenne', `v_m${suf}`, `v_m_${n.id}`, `c_r_${n.id}*c_o*v_b`, vitesseMoyenne(parametres, n.z), 'm/s', '(4.3)'),
      ligne('Intensité de turbulence', `I_v${suf}`, `I_v_${n.id}`, `k_I/(c_o*LN(MAX(${z},z_min)/z_0))`, intensiteDeTurbulence(parametres, n.z), '-', '(4.7)'),
      ligne('Pression dynamique de pointe', `q_p${suf}`, `q_p_${n.id}`, `(1+7*I_v_${n.id})*0.5*rho*POWER(v_m_${n.id},2)/1000`, n.q_p, KN_M2, '(4.8)')
    );
  }

  // Cas : pression interieure, puis pression nette de chaque zone.
  const groupesCas: Calcul[] = [];
  vent.cas.forEach((cas, k) => {
    const ci = k + 1;
    const x = orientationDe(cas);
    const lignes: LigneCalculXlsx[] = [];
    let cpi: string;
    if (cas.origineCpi === 'face-dominante' && pi.mode === 'face-dominante') {
      const cle = cleAuDroitDe(cas, pi.face, pi.abscisse);
      cpi = `c_pi_${ci}`;
      lignes.push(ligne('Coefficient de pression intérieure', 'c_pi', cpi, `IF(r_ouv>=3,0.9,0.75+0.15*(r_ouv-2))*c_pe_${cle}_o${x.o}`, cas.c_pi, '-', '7.2.9(5)'));
    } else {
      cpi = cas.origineCpi === 'enveloppe-positive' ? 'c_pi_pos' : 'c_pi_neg';
    }
    lignes.push(ligne('Pression intérieure', 'w_i', `w_i_${ci}`, `q_p_h*${cpi}`, cas.w_i, KN_M2, '5.2'));
    for (const en of entrees(cas)) {
      lignes.push(ligne('Pression nette sur la zone', `w_net ${en.cle}`, `w_net_${ci}_${en.cle}`, `w_e_${en.cle}_o${x.o}-w_i_${ci}`, en.valeur.w_net, KN_M2, '5.2'));
    }
    groupesCas.push({ titre: `Vent : cas ${ci}, ${cas.libelle}`, lignes });
  });

  return { donnees, calcul: [{ titre: 'Vent : pression de pointe', lignes: pression }, ...groupesOrientation, ...groupesCas] };
}

// --- Neige ---------------------------------------------------------------------

/** Cache de la valeur d'un intermediaire d'un cas de neige, par son symbole. */
function inter(cas: CasDeNeige, symbole: string): number {
  const g = cas.intermediaires.find((x) => x.symbole === symbole);
  if (g === undefined) throw new Error(`Classeur : intermediaire ${symbole} absent du cas ${cas.nom}.`);
  return g.valeur;
}

/** Formule de mu_1(alpha), tableau 5.2 ; sans reduction avec un arret de neige (§5.3.3(4)). */
const formuleMu1 = (a: string, arret: boolean): string => (arret ? '0.8' : `IF(${a}<=30,0.8,IF(${a}<60,0.8*(60-${a})/30,0))`);

const nomTopographie = { 'battue-par-les-vents': 'battue par les vents', normale: 'normale', abritee: 'abritée' } as const;

function grandeursDeLaNeige(
  profil: ProfilNormatif,
  batiment: Batiment,
  site: Site,
  neige: ResultatNeige
): { donnees: Donnees[]; calcul: Calcul[] } {
  const arret = site.arretDeNeige;
  const t = batiment.toiture;
  const sourceCe =
    site.topographieNeige === 'battue-par-les-vents' ? profil.neige.C_e_battu : site.topographieNeige === 'abritee' ? profil.neige.C_e_abrite : profil.neige.C_e_normal;
  const accumulations = site.obstacles.length > 0 || site.toitureAdjacente !== null;
  const rad = (a: string): string => `RADIANS(${a})`;

  // --- Donnees ---
  const dSite: LigneDonneeXlsx[] = [
    donnee('Charge de neige au sol', 's_k', 's_k', neige.s_k, KN_M2, 'carte nationale'),
    texte('Topographie du site', nomTopographie[site.topographieNeige], 'tableau 5.1'),
    donnee('Coefficient d’exposition', 'C_e', 'C_e', neige.C_e, '-', court(sourceCe)),
    donnee('Coefficient thermique', 'C_t', 'C_t', neige.C_t, '-', neige.origines.C_t === 'saisi' ? 'saisi' : court(profil.neige.C_t)),
    texte('Dispositif d’arrêt de neige', arret ? 'oui' : 'non', '5.3.3(4)'),
  ];
  const dToiture: LigneDonneeXlsx[] = [];
  if (t.type === 'un-versant') dToiture.push(donnee('Pente du versant', 'α', 'alpha_1', t.pente, '°'));
  if (t.type === 'deux-versants') {
    dToiture.push(donnee('Pente du versant y-', 'α_1', 'alpha_1', t.pente1, '°'), donnee('Pente du versant y+', 'α_2', 'alpha_2', t.pente2, '°'));
  }
  const donnees: Donnees[] = [{ titre: 'Neige : site et coefficients', lignes: dSite }];
  if (dToiture.length > 0) donnees.push({ titre: 'Neige : toiture', lignes: dToiture });
  const dAcc: LigneDonneeXlsx[] = [];
  const n = profil.neige;
  if (site.obstacles.length > 0) {
    dAcc.push(
      donnee('Poids volumique de la neige, accumulations', 'gamma_acc', 'gamma_acc', n.gamma_accumulation.valeur, 'kN/m³', court(n.gamma_accumulation)),
      donnee('Borne inférieure de mu_2', 'mu_2,min', 'mu_2_min', n.mu_obstacle_min.valeur, '-', court(n.mu_obstacle_min)),
      donnee('Borne supérieure de mu_2', 'mu_2,max', 'mu_2_max', n.mu_obstacle_max.valeur, '-', court(n.mu_obstacle_max))
    );
  }
  if (site.toitureAdjacente !== null) {
    if (site.obstacles.length === 0) {
      dAcc.push(donnee('Poids volumique de la neige, accumulations', 'gamma_acc', 'gamma_acc', n.gamma_accumulation.valeur, 'kN/m³', court(n.gamma_accumulation)));
    }
    dAcc.push(
      donnee('Borne inférieure de mu_w', 'mu_w,min', 'mu_w_min', n.mu_w_min.valeur, '-', court(n.mu_w_min)),
      donnee('Borne supérieure de mu_w', 'mu_w,max', 'mu_w_max', n.mu_w_max.valeur, '-', court(n.mu_w_max))
    );
  }
  if (accumulations) {
    dAcc.push(
      donnee('Longueur d’accumulation minimale', 'l_s,min', 'l_s_min', n.l_s_min.valeur, 'm', court(n.l_s_min)),
      donnee('Longueur d’accumulation maximale', 'l_s,max', 'l_s_max', n.l_s_max.valeur, 'm', court(n.l_s_max))
    );
  }
  site.obstacles.forEach((ob, k) => dAcc.push(donnee('Hauteur de l’obstacle', 'h', `h_obst_${k + 1}`, ob.hauteur, 'm', 'saisie')));
  const adj = site.toitureAdjacente;
  if (adj !== null) {
    dAcc.push(
      texte('Face contre laquelle s’élève la toiture haute', adj.face, '5.3.6'),
      donnee('Différence de hauteur', 'h', 'h_adj', adj.difference, 'm', 'saisie'),
      donnee('Largeur de la toiture haute', 'b_1', 'b_1', adj.largeurHaute, 'm', 'saisie'),
      donnee('Pente de la toiture haute', 'α_adj', 'alpha_adj', adj.penteHaute, '°', 'saisie')
    );
  }
  if (neige.debord.applicable) dAcc.push(donnee('Poids volumique de la neige, débord', 'gamma_deb', 'gamma_deb', n.gamma_debord.valeur, 'kN/m³', court(n.gamma_debord)));
  if (dAcc.length > 0) donnees.push({ titre: 'Neige : accumulations et rives', lignes: dAcc });

  // --- Calcul ---
  const base: LigneCalculXlsx[] = [ligne('Charge de neige de référence', 'C_e C_t s_k', 's_ref', 'C_e*C_t*s_k', neige.C_e * neige.C_t * neige.s_k, KN_M2, '5.2(3)')];
  if (accumulations) base.push(ligne('Coefficient courant, accumulations', 'mu_1', 'mu_1_acc', '0.8', 0.8, '-', '6.2'));
  const calcul: Calcul[] = [{ titre: 'Neige : grandeurs de base', lignes: base }];

  // Cas sans accumulation : un ou trois cas, selon la toiture.
  const toit: LigneCalculXlsx[] = [];
  const largeurPlan = 'B_bat';
  const c0 = neige.cas[0];
  let nbSans = 1;
  if (t.type === 'plate') {
    toit.push(
      ligne('Coefficient de forme', 'mu_1', 'mu_1', '0.8', 0.8, '-', '5.3.2'),
      ligne('Charge de neige sur la toiture', 's', 's_1', 'mu_1*s_ref', c0.troncons[0].s0, KN_M2, '(5.1)')
    );
  } else if (t.type === 'un-versant') {
    toit.push(
      ligne('Coefficient de forme', 'mu_1', 'mu_1', formuleMu1('alpha_1', arret), mu1(t.pente, arret), '-', 'tableau 5.2'),
      ligne('Charge de neige sur la toiture', 's', 's_1', 'mu_1*s_ref', c0.troncons[0].s0, KN_M2, '(5.1)')
    );
  } else {
    nbSans = 3;
    toit.push(
      ligne('Coefficient de forme, versant y-', 'mu_1(α_1)', 'mu_1_1', formuleMu1('alpha_1', arret), mu1(t.pente1, arret), '-', 'tableau 5.2'),
      ligne('Coefficient de forme, versant y+', 'mu_1(α_2)', 'mu_1_2', formuleMu1('alpha_2', arret), mu1(t.pente2, arret), '-', 'tableau 5.2'),
      ligne('Largeur en plan du versant y-', 'w_1', 'w_1', `${largeurPlan}*TAN(${rad('alpha_2')})/(TAN(${rad('alpha_1')})+TAN(${rad('alpha_2')}))`, inter(c0, 'w_1'), 'm', '5.3.4'),
      ligne('Largeur en plan du versant y+', 'w_2', 'w_2', `${largeurPlan}-w_1`, batiment.largeur - inter(c0, 'w_1'), 'm', '5.3.4'),
      ligne('Charge de neige, versant y-', 's_1', 's_1', 'mu_1_1*s_ref', c0.troncons[0].s0, KN_M2, '(5.1)'),
      ligne('Charge de neige, versant y+', 's_2', 's_2', 'mu_1_2*s_ref', c0.troncons[1].s0, KN_M2, '(5.1)'),
      ligne('Charge de neige, versant y- à demi-charge', 's_1d', 's_1d', '0.5*mu_1_1*s_ref', neige.cas[1].troncons[0].s0, KN_M2, '5.3.4'),
      ligne('Charge de neige, versant y+ à demi-charge', 's_2d', 's_2d', '0.5*mu_1_2*s_ref', neige.cas[2].troncons[1].s0, KN_M2, '5.3.4')
    );
  }
  calcul.push({ titre: 'Neige : toiture', lignes: toit });
  // Charges les plus defavorables, en rive d'egout y- et y+, et sur chaque versant.
  const chargeY1 = t.type === 'deux-versants' ? 'MAX(s_1,s_1d)' : 's_1';
  const chargeY2 = t.type === 'deux-versants' ? 'MAX(s_2,s_2d)' : 's_1';

  // Obstacles.
  site.obstacles.forEach((_ob, k) => {
    const cas = neige.cas[nbSans + k];
    const i = k + 1;
    const h = `h_obst_${i}`;
    calcul.push({
      titre: `Neige : accumulation contre un obstacle ${i}`,
      lignes: [
        ligne('Valeur brute de mu_2', 'gamma h / s_k', `mu_2_brut_${i}`, `gamma_acc*${h}/s_k`, inter(cas, 'gamma h / s_k'), '-', '6.2'),
        ligne('Coefficient mu_2 au pied de l’obstacle', 'mu_2', `mu_2_${i}`, `MIN(mu_2_max,MAX(mu_2_min,mu_2_brut_${i}))`, inter(cas, 'mu_2'), '-', '6.2'),
        ligne('Longueur d’accumulation', 'l_s', `l_s_${i}`, `MIN(l_s_max,MAX(l_s_min,2*${h}))`, inter(cas, 'l_s'), 'm', '6.2'),
        ligne('Charge de neige au pied de l’obstacle', 's_pied', `s_obst_pied_${i}`, `mu_2_${i}*s_ref`, cas.troncons[0].s0, KN_M2, '6.2'),
        ligne('Charge de neige à la fin de l’accumulation', 's_fin', `s_obst_fin_${i}`, 'mu_1_acc*s_ref', cas.troncons[0].s1, KN_M2, '6.2'),
      ],
    });
  });

  // Toiture basse accolee a une construction plus haute, §5.3.6.
  if (adj !== null) {
    const iAdj = nbSans + site.obstacles.length;
    const ci = neige.cas[iAdj];
    const cii = neige.cas[iAdj + 1];
    const b2 = adj.face === 'y-' || adj.face === 'y+' ? batiment.largeur : batiment.longueur;
    const pente1 = adj.penteHaute <= 15 ? 0.8 : mu1(adj.penteHaute, arret);
    calcul.push({
      titre: 'Neige : toiture basse accolée',
      lignes: [
        ligne('Largeur de la toiture basse', 'b_2', 'b_2', adj.face === 'y-' || adj.face === 'y+' ? 'B_bat' : 'L_bat', b2, 'm', '5.3.6'),
        ligne('Longueur d’accumulation', 'l_s', 'l_s_adj', 'MIN(l_s_max,MAX(l_s_min,2*h_adj))', inter(cii, 'l_s'), 'm', '5.3.6'),
        ligne('Valeur brute de mu_w', '(b_1+b_2)/2h', 'mu_w_brut', '(b_1+b_2)/(2*h_adj)', inter(cii, '(b_1+b_2)/2h'), '-', '5.3.6'),
        ligne('Plafond de mu_w', 'gamma h / s_k', 'mu_w_plafond', 'gamma_acc*h_adj/s_k', inter(cii, 'gamma h / s_k'), '-', '5.3.6'),
        ligne('Coefficient mu_w, borné', 'mu_w', 'mu_w', 'MIN(mu_w_max,MAX(mu_w_min,MIN(mu_w_brut,mu_w_plafond)))', inter(cii, 'mu_w'), '-', '5.3.6'),
        ligne('Coefficient de forme de la toiture haute', 'mu_1(α_adj)', 'mu_1_adj', formuleMu1('alpha_adj', arret), pente1, '-', 'tableau 5.2'),
        ligne('Coefficient dû au glissement', 'mu_s', 'mu_s', 'IF(alpha_adj<=15,0,mu_1_adj*b_1/l_s_adj)', inter(cii, 'mu_s'), '-', '5.3.6'),
        ligne('Coefficient mu_2 au pied du mur', 'mu_2', 'mu_2_adj', 'mu_s+mu_w', inter(cii, 'mu_2'), '-', '5.3.6'),
        ligne(
          'Coefficient mu_2 à la fin de l’accumulation',
          'mu_2,fin',
          'mu_2_fin',
          'mu_2_adj+(mu_1_acc-mu_2_adj)*MIN(l_s_adj,b_2)/l_s_adj',
          cii.troncons[0].mu1,
          '-',
          '5.3.6'
        ),
        ligne('Charge de neige, cas (i)', 's_i', 's_adj_i', 'mu_1_acc*s_ref', ci.troncons[0].s0, KN_M2, '5.3.6'),
        ligne('Charge de neige au pied du mur, cas (ii)', 's_pied', 's_adj_pied', 'mu_2_adj*s_ref', cii.troncons[0].s0, KN_M2, '5.3.6'),
        ligne('Charge de neige à la fin de l’accumulation, cas (ii)', 's_fin', 's_adj_fin', 'mu_2_fin*s_ref', cii.troncons[0].s1, KN_M2, '5.3.6'),
      ],
    });
  }

  // Debord de rive, §6.3.
  if (neige.debord.applicable) {
    const lignes: LigneCalculXlsx[] = [];
    for (const c of neige.debord.charges) {
      const rive = c.nom.endsWith('y-') ? 'ym' : 'yp';
      const sRive = c.nom.endsWith('y-') ? sDebord(neige, 'debut') : sDebord(neige, 'fin');
      const gamma = profil.neige.gamma_debord.valeur;
      const d = sRive / gamma;
      const k = Math.min(3 / d, d * gamma);
      lignes.push(
        ligne('Charge de neige en rive', `s ${rive === 'ym' ? 'y-' : 'y+'}`, `s_deb_${rive}`, c.nom.endsWith('y-') ? chargeY1 : chargeY2, sRive, KN_M2, '6.3'),
        ligne('Épaisseur de neige', 'd', `d_deb_${rive}`, `s_deb_${rive}/gamma_deb`, d, 'm', '6.3(2)'),
        ligne('Coefficient k', 'k', `k_deb_${rive}`, `MIN(3/d_deb_${rive},d_deb_${rive}*gamma_deb)`, k, '-', '6.3(2)'),
        ligne('Charge linéique de débord', 's_e', `s_e_${rive}`, `k_deb_${rive}*POWER(s_deb_${rive},2)/gamma_deb`, c.valeur, 'kN/m', '(6.4)')
      );
    }
    calcul.push({ titre: 'Neige : débord de rive', lignes });
  }

  // Arret de neige, §6.4.
  if (neige.arretDeNeige.applicable && neige.arretDeNeige.charges.length > 0) {
    const lignes: LigneCalculXlsx[] = [];
    neige.arretDeNeige.charges.forEach((c, k) => {
      if (t.type === 'un-versant') {
        lignes.push(ligne('Effort sur le dispositif d’arrêt de neige', 'F_s', 'F_s_1', `s_1*B_bat*SIN(${rad('alpha_1')})`, c.valeur, 'kN/m', '(6.5)'));
      } else if (k === 0) {
        lignes.push(ligne('Effort sur le dispositif, versant y-', 'F_s,1', 'F_s_1', `${chargeY1}*w_1*SIN(${rad('alpha_1')})`, c.valeur, 'kN/m', '(6.5)'));
      } else {
        lignes.push(ligne('Effort sur le dispositif, versant y+', 'F_s,2', 'F_s_2', `${chargeY2}*w_2*SIN(${rad('alpha_2')})`, c.valeur, 'kN/m', '(6.5)'));
      }
    });
    calcul.push({ titre: 'Neige : arrêt de neige', lignes });
  }

  return { donnees, calcul };
}

/** Charge la plus defavorable des cas sans accumulation en rive d'egout (debut : y-, fin : y+), kN/m2. */
function sDebord(neige: ResultatNeige, rive: 'debut' | 'fin'): number {
  const sans = neige.cas.filter((c) => /^Cas \((i|ii|iii)\)$/.test(c.nom));
  return Math.max(...sans.map((c) => (rive === 'debut' ? c.troncons[0].s0 : c.troncons[c.troncons.length - 1].s1)));
}

// --- Classeur ------------------------------------------------------------------

/**
 * Le classeur du calcul : donnees, calcul, aucune verification. Vent et neige
 * sont independants : un calcul impossible (le resultat est alors le motif, une
 * chaine) n'a pas de groupes ; l'autre est complet.
 */
export function classeurClimatique(
  profil: ProfilNormatif,
  batiment: Batiment,
  site: Site,
  options: OptionsVent,
  vent: ResultatVent | string,
  neige: ResultatNeige | string,
  cartouche: CartoucheXlsx
): ClasseurCalcul {
  const t = batiment.toiture;
  const donnees: Donnees[] = [
    {
      titre: 'Bâtiment',
      lignes: [
        donnee('Longueur du bâtiment', 'L', 'L_bat', batiment.longueur, 'm'),
        donnee('Largeur du bâtiment', 'l', 'B_bat', batiment.largeur, 'm'),
        donnee('Hauteur du bâtiment', 'h', 'h_bat', batiment.hauteur, 'm'),
        texte('Type de toiture', t.type === 'plate' ? 'plate' : t.type === 'un-versant' ? 'un versant' : 'deux versants'),
        ...(t.type === 'plate' ? [texte('Hauteur d’acrotère', `${String(t.acrotere).replace('.', ',')} m`, 'tableau 7.2')] : []),
      ],
    },
  ];
  const calcul: Calcul[] = [];
  if (typeof vent !== 'string') {
    const g = grandeursDuVent(profil, batiment, site, options, vent);
    donnees.push(...g.donnees);
    calcul.push(...g.calcul);
  }
  if (typeof neige !== 'string') {
    const g = grandeursDeLaNeige(profil, batiment, site, neige);
    donnees.push(...g.donnees);
    calcul.push(...g.calcul);
  }
  return { cartouche, donnees, calcul, verifications: [] };
}
