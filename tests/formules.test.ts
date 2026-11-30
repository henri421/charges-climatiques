/**
 * Classeur Excel a formules (fiche 11.3, relance T5/T6) : le classeur dit la
 * meme chose que le noyau sur chaque branche (categories de terrain, hauteur
 * sous z_min, bandes de la face au vent, decoupages des parois, toitures
 * plates et a versants, accumulations, debord, arret de neige, pressions
 * interieures), et respecte le gabarit commun. Pas de verification : les
 * actions climatiques n'ont ni sollicitation ni resistance.
 */

import { describe, expect, it } from 'vitest';
import { classeurDeCalcul, ecartsDeConcordance, verifierGabaritXlsx, type CartoucheXlsx, type ClasseurCalcul } from 'aedificium-ui';
import { classeurClimatique, ec1Recommande, verifierNeige, verifierVent, type Batiment, type ResultatNeige, type ResultatVent, type Site } from '../src/index';
import { batimentCourant, siteCourant } from './fixtures';

const P = ec1Recommande();
const CARTOUCHE: CartoucheXlsx = {
  titre: 'Charges climatiques',
  projet: 'Essai',
  element: 'Halle A',
  outil: 'charges-climatiques',
  version: '0.1.0 (test)',
  norme: 'EN 1991-1-3, EN 1991-1-4',
  date: '2026-11-29',
};

interface Cas {
  nom: string;
  batiment?: Partial<Batiment>;
  site?: Partial<Site>;
  aire?: number | null;
}

const SAISI = { mode: 'saisi', valeur: 1.15 } as const;

const CAS: Cas[] = [
  { nom: 'halle plate, enveloppe de pression interieure' },
  { nom: 'tour : bandes intermediaires de la face au vent', batiment: { longueur: 12, largeur: 6, hauteur: 20, coefficientStructural: SAISI } },
  { nom: 'parois : e < d', batiment: { longueur: 10, largeur: 30, hauteur: 3 } },
  { nom: 'parois : e >= 5 d, h/d = 5', batiment: { longueur: 40, largeur: 6, hauteur: 30, coefficientStructural: SAISI } },
  { nom: 'toiture plate sans zone I, frottement applicable', batiment: { longueur: 30, largeur: 4 } },
  { nom: 'terrain categorie 0', site: { categorieTerrain: '0' } },
  { nom: 'terrain categorie I, orographie saisie', site: { categorieTerrain: 'I', orographie: { mode: 'saisi', c_o: 1.2 } } },
  { nom: 'terrain categorie III', site: { categorieTerrain: 'III' } },
  { nom: 'terrain categorie IV, h < z_min', site: { categorieTerrain: 'IV' } },
  { nom: 'face dominante, rapport 2,5, face laterale', batiment: { pressionInterieure: { mode: 'face-dominante', face: 'x+', rapport: 2.5, abscisse: 5 } } },
  { nom: 'face dominante, rapport 4, face au vent', batiment: { pressionInterieure: { mode: 'face-dominante', face: 'y-', rapport: 4, abscisse: 10 } } },
  { nom: 'aire chargee saisie entre 1 et 10 m2', aire: 3 },
  { nom: 'aire chargee saisie sous 1 m2', aire: 0.5 },
  { nom: 'aire chargee saisie au-dela de 10 m2', aire: 20 },
  { nom: 'acrotere interpole', batiment: { toiture: { type: 'plate', acrotere: 0.5 }, rugosite: 'rugueuse' } },
  { nom: 'acrotere au-dela de h_p/h = 0,1', batiment: { toiture: { type: 'plate', acrotere: 1.5 }, rugosite: 'tres-rugueuse' } },
  { nom: 'un versant 10 degres', batiment: { toiture: { type: 'un-versant', pente: 10 } } },
  { nom: 'un versant 45 degres', batiment: { toiture: { type: 'un-versant', pente: 45 } } },
  { nom: 'un versant 65 degres : charge nulle', batiment: { toiture: { type: 'un-versant', pente: 65 } } },
  { nom: 'un versant 45 degres avec arret de neige', batiment: { toiture: { type: 'un-versant', pente: 45 } }, site: { arretDeNeige: true } },
  { nom: 'deux versants 15 / 25 degres, topographie battue', batiment: { toiture: { type: 'deux-versants', pente1: 15, pente2: 25 } }, site: { topographieNeige: 'battue-par-les-vents' } },
  {
    nom: 'deux versants 35 / 50 degres, debord et arret de neige',
    batiment: { toiture: { type: 'deux-versants', pente1: 35, pente2: 50 } },
    site: { arretDeNeige: true, debord: true, altitude: 900, topographieNeige: 'abritee', C_t: 0.8 },
  },
  { nom: 'deux versants 20 / 70 degres, debord sur un seul versant charge', batiment: { toiture: { type: 'deux-versants', pente1: 20, pente2: 70 } }, site: { debord: true } },
  { nom: 'debord sur toiture plate', site: { debord: true } },
  {
    nom: 'obstacles : bornes de mu_2 et de l_s',
    site: { obstacles: [{ nom: 'Edicule', hauteur: 0.2 }, { nom: 'Cheminee', hauteur: 3 }, { nom: 'Lanterneau', hauteur: 10 }] },
  },
  { nom: 'toiture basse accolee, pente haute 10, b_2 > l_s', site: { toitureAdjacente: { face: 'y+', difference: 3, largeurHaute: 10, penteHaute: 10 } } },
  { nom: 'toiture basse accolee, pente haute 40, b_2 < l_s, mu_w au plancher', site: { toitureAdjacente: { face: 'x-', difference: 20, largeurHaute: 1, penteHaute: 40 } } },
  {
    nom: 'toiture basse accolee, mu_w au plafond, arret de neige',
    site: { s_k: 3, arretDeNeige: true, toitureAdjacente: { face: 'y-', difference: 1, largeurHaute: 40, penteHaute: 45 } },
  },
  {
    nom: 'obstacle et toiture basse accolee ensemble',
    site: { obstacles: [{ nom: 'Edicule', hauteur: 1 }], toitureAdjacente: { face: 'y+', difference: 2, largeurHaute: 8, penteHaute: 20 } },
  },
];

function calculer(c: Cas): { b: Batiment; s: Site; vent: ResultatVent; neige: ResultatNeige; classeur: ClasseurCalcul } {
  const b = batimentCourant(c.batiment);
  const s = siteCourant(c.site);
  const vent = verifierVent(P, b, s, { aireChargee: c.aire ?? null });
  const neige = verifierNeige(P, b, s);
  return { b, s, vent, neige, classeur: classeurClimatique(P, b, s, { aireChargee: c.aire ?? null }, vent, neige, CARTOUCHE) };
}

const noms = (c: ClasseurCalcul): string[] => c.calcul.flatMap((g) => g.lignes.map((l) => l.nom));
const lignesDe = (c: ClasseurCalcul) => c.calcul.flatMap((g) => g.lignes);
const toutesLesNoms: Set<string> = new Set();
const toutesLesFormules: string[] = [];

describe('concordance du classeur avec le noyau', () => {
  for (const cas of CAS) {
    it(cas.nom, () => {
      const { classeur } = calculer(cas);
      expect(ecartsDeConcordance(classeur)).toEqual([]);
      expect(verifierGabaritXlsx(classeurDeCalcul(classeur))).toEqual([]);
      for (const n of noms(classeur)) toutesLesNoms.add(n);
      for (const l of lignesDe(classeur)) toutesLesFormules.push(l.formule ?? '');
    });
  }
});

describe('contenu', () => {
  it('toutes les lignes de calcul sont des formules, sans verification', () => {
    for (const cas of CAS) {
      const { classeur } = calculer(cas);
      expect(classeur.verifications).toEqual([]);
      for (const l of lignesDe(classeur)) expect(l.formule, `${cas.nom} : ${l.nom}`).toBeDefined();
    }
  });

  it('les valeurs en cache sont celles du noyau', () => {
    const { classeur, vent, neige } = calculer({ nom: 'x', batiment: { toiture: { type: 'deux-versants', pente1: 15, pente2: 25 } } });
    const v = (n: string): number => lignesDe(classeur).find((l) => l.nom === n)?.valeur ?? NaN;
    expect(v('v_b')).toBe(vent.v_b);
    expect(v('q_p_h')).toBe(vent.q_p_h);
    expect(v('s_ref')).toBe(neige.C_e * neige.C_t * neige.s_k);
    expect(v('s_1')).toBe(neige.cas[0].troncons[0].s0);
    expect(v('s_2')).toBe(neige.cas[0].troncons[1].s0);
    expect(v('s_1d')).toBe(neige.cas[1].troncons[0].s0);
    expect(v('s_2d')).toBe(neige.cas[2].troncons[1].s0);
    vent.cas.forEach((cas, i) => {
      expect(v(`w_i_${i + 1}`)).toBe(cas.w_i);
      const net = lignesDe(classeur).filter((l) => l.nom.startsWith(`w_net_${i + 1}_`));
      const attendues = cas.faces.flatMap((f) => f.zones.flatMap((z) => z.valeurs.map((x) => x.w_net)));
      for (const l of net) expect(attendues).toContain(l.valeur);
    });
  });

  it('chaque cas de vent a sa pression interieure et ses pressions nettes', () => {
    const { classeur, vent } = calculer({ nom: 'x' });
    expect(vent.cas).toHaveLength(4);
    for (let i = 1; i <= 4; i++) {
      expect(noms(classeur)).toContain(`w_i_${i}`);
      expect(noms(classeur).some((n) => n.startsWith(`w_net_${i}_`))).toBe(true);
    }
  });

  it('les groupes du classeur suivent la note : batiment, vent, neige', () => {
    const { classeur } = calculer({ nom: 'x', site: { obstacles: [{ nom: 'Edicule', hauteur: 1 }], debord: true } });
    const donnees = classeur.donnees.map((g) => g.titre);
    expect(donnees[0]).toBe('Bâtiment');
    expect(donnees).toContain('Vent : site et coefficients');
    expect(donnees).toContain('Neige : site et coefficients');
    const calcul = classeur.calcul.map((g) => g.titre);
    expect(calcul[0]).toBe('Vent : pression de pointe');
    expect(calcul).toContain('Neige : grandeurs de base');
    expect(calcul).toContain('Neige : accumulation contre un obstacle 1');
    expect(calcul).toContain('Neige : débord de rive');
    expect(calcul.indexOf('Neige : grandeurs de base')).toBeGreaterThan(calcul.findIndex((t) => t.startsWith('Vent : cas')));
  });

  it('les coefficients des tableaux sont des donnees du noyau, avec leur source', () => {
    const { classeur, vent } = calculer({ nom: 'x' });
    const donnees = classeur.donnees.flatMap((g) => g.lignes);
    const cas = vent.cas[0];
    const zoneA = cas.faces.find((f) => f.role === 'laterale')?.zones.find((z) => z.nom === 'A');
    const c10 = donnees.find((l) => l.nom === 'c10_A_o1');
    expect(c10?.valeur).toBe(zoneA?.valeurs[0].c_pe_10);
    expect(c10?.source).toBe('tableau 7.1');
    expect(donnees.find((l) => l.nom === 'c10_F')?.source).toBe('tableau 7.2');
    // Aucune formule ne recode l'interpolation de h/d : seul c_pe(A) (figure 7.2) est une formule.
    const formules = lignesDe(classeur).map((l) => l.formule ?? '');
    expect(formules.some((f) => f.includes('hd_o1') && f.includes('c10_'))).toBe(false);
  });

  it('vent impossible : la neige reste complete, et inversement', () => {
    const b = batimentCourant();
    const s = siteCourant({ v_b0: null });
    const neige = verifierNeige(P, b, s);
    const sansVent = classeurClimatique(P, b, s, { aireChargee: null }, 'v_b,0 absente', neige, CARTOUCHE);
    expect(noms(sansVent).some((n) => n.startsWith('q_p_'))).toBe(false);
    expect(noms(sansVent)).toContain('s_ref');
    expect(ecartsDeConcordance(sansVent)).toEqual([]);
    expect(verifierGabaritXlsx(classeurDeCalcul(sansVent))).toEqual([]);

    const s2 = siteCourant({ s_k: null });
    const vent = verifierVent(P, b, s2);
    const sansNeige = classeurClimatique(P, b, s2, { aireChargee: null }, vent, 's_k absente', CARTOUCHE);
    expect(noms(sansNeige)).toContain('q_p_h');
    expect(noms(sansNeige)).not.toContain('s_ref');
    expect(sansNeige.donnees.flatMap((g) => g.lignes).some((l) => l.nom === 'alpha_1')).toBe(false);
    expect(ecartsDeConcordance(sansNeige)).toEqual([]);
    expect(verifierGabaritXlsx(classeurDeCalcul(sansNeige))).toEqual([]);

    const rien = classeurClimatique(P, b, siteCourant({ v_b0: null, s_k: null }), { aireChargee: null }, 'a', 'b', CARTOUCHE);
    expect(rien.calcul).toEqual([]);
    expect(verifierGabaritXlsx(classeurDeCalcul(rien))).toEqual([]);
  });
});

describe('couverture des branches du noyau', () => {
  const a = (n: string): void => {
    it(`une ligne ${n} apparait dans au moins un cas`, () => {
      // Les cas de concordance ci-dessus ont deja rempli l'ensemble.
      expect(toutesLesNoms.has(n) || [...toutesLesNoms].some((x) => x.startsWith(n))).toBe(true);
    });
  };
  for (const n of [
    'n_o', 'pas_o', 'q_p_1', 'q_p_2', 'F_fr_o', 'x_res_o', 'c_pi_1', 'u1_o', 'w_net_1_Ip', 'w_net_1_Im', 'w_net_1_C', 'c_pe_B_o',
    'mu_1_acc', 'mu_1_1', 'mu_2_brut_1', 'mu_2_3', 'mu_w_plafond', 'mu_1_adj', 'mu_s', 'mu_2_fin', 's_adj_pied', 's_deb_ym', 's_deb_yp', 's_e_ym', 'F_s_1', 'F_s_2',
  ]) {
    a(n);
  }
  it('les trois branches de mu_1 et celle de l\'arret de neige', () => {
    expect(toutesLesFormules.some((f) => f.startsWith('IF(alpha_1<=30,0.8,IF(alpha_1<60'))).toBe(true);
    expect(toutesLesFormules).toContain('0.8');
  });
  it('les trois branches de c_pe(A)', () => {
    expect(toutesLesFormules.some((f) => f.startsWith('IF(A_ch<=1,'))).toBe(true);
    expect(toutesLesFormules.some((f) => f.startsWith('IF(A_D1_o1<=1,'))).toBe(true);
  });
});
