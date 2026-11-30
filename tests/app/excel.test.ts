/**
 * Classeur Excel de l'app (fiche 11.3, relance T5/T6) : cartouche, nom de
 * fichier, bouton dans les deux pages, et classeur anglais sans reste de
 * francais, dont les formules concordent toujours avec le noyau.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { classeurDeCalcul, constatsAffichage, definirLangue, ecartsDeConcordance, verifierGabaritXlsx, type ClasseurCalcul } from 'aedificium-ui';
import { verifierNeige, verifierVent } from '../../src/index';
import { coefsDeLAnnexe, profilDeCalcul } from '../../app/src/annexe';
import { classeurDuCalcul, fichierExcel } from '../../app/src/excel';
import { aireChargeeDepuisModele, batimentDepuisModele, modeleParDefaut, siteDepuisModele, type ModeleSaisie } from '../../app/src/form';

const lire = (chemin: string): string => readFileSync(fileURLToPath(new URL(chemin, import.meta.url)), 'utf8');
const INFOS = { titre: 'Charges climatiques', projet: 'Halle', element: 'Halle A', date: '2026-11-29' };

/** Deux versants, obstacle, toiture accolee, debord et arret de neige : tout le vent et toute la neige. */
const COMPLET: ModeleSaisie = {
  ...modeleParDefaut(),
  v_b0: 26,
  s_k: 0.65,
  toiture: 'deux-versants',
  pente1: 20,
  pente2: 35,
  arret: true,
  debord: true,
  obstacle: true,
  obsHauteur: 1.5,
  adjacente: true,
  aireMode: 'saisie',
  aire: 4,
  piMode: 'face-dominante',
  piRapport: 2.5,
  piAbscisse: 5,
  piFace: 'x+',
};
const PLAT: ModeleSaisie = { ...modeleParDefaut(), v_b0: 26, s_k: 0.65, topographie: 'abritee' };

function fabriquer(m: ModeleSaisie): ClasseurCalcul {
  const profil = profilDeCalcul(m.annexe, m.coefs);
  const b = batimentDepuisModele(m);
  const s = siteDepuisModele(m);
  const vent = verifierVent(profil, b, s, { aireChargee: aireChargeeDepuisModele(m) });
  const neige = verifierNeige(profil, b, s);
  return classeurDuCalcul(profil, m, vent, neige, INFOS);
}

const textesDe = (c: ClasseurCalcul): string[] => [
  ...c.donnees.flatMap((g) => [g.titre, ...g.lignes.flatMap((l) => [l.grandeur, l.source ?? '', typeof l.valeur === 'string' ? l.valeur : '', l.unite])]),
  ...c.calcul.flatMap((g) => [g.titre, ...g.lignes.flatMap((l) => [l.grandeur, l.clause ?? '', l.unite])]),
  c.cartouche.annexe ?? '',
];

afterEach(() => definirLangue('fr'));

describe('classeur de l\'app', () => {
  it('francais : concordance et gabarit, cartouche et nom de fichier', () => {
    for (const m of [PLAT, COMPLET]) {
      const c = fabriquer(m);
      expect(ecartsDeConcordance(c)).toEqual([]);
      expect(verifierGabaritXlsx(classeurDeCalcul(c))).toEqual([]);
      expect(c.cartouche.outil).toBe('charges-climatiques');
      expect(c.cartouche.element).toBe('Halle A');
      expect(c.verifications).toEqual([]);
    }
    const f = fichierExcel(fabriquer(PLAT), 'recommande');
    expect(f.nom).toBe('charges-climatiques_Halle-A_recommande_2026-11-29.xlsx');
    expect(f.octets.length).toBeGreaterThan(1000);
  });

  it('element vide : les dimensions du batiment', () => {
    const profil = profilDeCalcul(PLAT.annexe, PLAT.coefs);
    const b = batimentDepuisModele(PLAT);
    const s = siteDepuisModele(PLAT);
    const c = classeurDuCalcul(profil, PLAT, verifierVent(profil, b, s), verifierNeige(profil, b, s), { ...INFOS, element: ' ' });
    expect(c.cartouche.element).toMatch(/^Bâtiment \d/);
  });

  it('annexe luxembourgeoise : normes et sources', () => {
    const m: ModeleSaisie = { ...PLAT, annexe: 'lu', coefs: coefsDeLAnnexe('lu') };
    const c = fabriquer(m);
    expect(c.cartouche.norme).toContain('AN-LU:2020');
    expect(c.cartouche.annexe).toContain('Luxembourg');
    expect(ecartsDeConcordance(c)).toEqual([]);
    expect(verifierGabaritXlsx(classeurDeCalcul(c))).toEqual([]);
  });

  it('anglais : concordance, gabarit, et aucun reste de francais', () => {
    for (const m of [PLAT, COMPLET, { ...PLAT, annexe: 'lu', coefs: coefsDeLAnnexe('lu') } as ModeleSaisie]) {
      definirLangue('fr');
      const fr = fabriquer(m);
      definirLangue('en');
      const en = fabriquer(m);
      expect(ecartsDeConcordance(en)).toEqual([]);
      expect(verifierGabaritXlsx(classeurDeCalcul(en))).toEqual([]);

      // Meme structure : seuls les textes changent.
      expect(en.calcul.map((g) => g.lignes.map((l) => l.nom))).toEqual(fr.calcul.map((g) => g.lignes.map((l) => l.nom)));
      expect(en.donnees.map((g) => g.lignes.map((l) => l.nom))).toEqual(fr.donnees.map((g) => g.lignes.map((l) => l.nom)));

      // Chaque titre de groupe et chaque libelle a change.
      expect(en.donnees.map((g) => g.titre).filter((t, i) => t === fr.donnees[i].titre)).toEqual([]);
      expect(en.calcul.map((g) => g.titre).filter((t, i) => t === fr.calcul[i].titre)).toEqual([]);
      const identiques = en.calcul
        .flatMap((g, i) => g.lignes.filter((l, j) => l.grandeur === fr.calcul[i].lignes[j].grandeur).map((l) => l.grandeur))
        .concat(en.donnees.flatMap((g, i) => g.lignes.filter((l, j) => l.grandeur === fr.donnees[i].lignes[j].grandeur).map((l) => l.grandeur)));
      expect(identiques.filter((g) => g !== 'Coefficient k')).toEqual([]);

      // Les indices de symboles (mu_2, c_s) sont voulus dans les libelles : seuls les restes de francais comptent.
      const constats = constatsAffichage(textesDe(en).join('\n'), { langue: 'en' }).filter((c) => !c.startsWith('« _ »'));
      expect(constats).toEqual([]);
    }
  });

  it('le bouton est dans les deux pages, avant celui du CSV', () => {
    for (const [page, texte, csv] of [
      ['../../app/index.html', 'Classeur (Excel)', 'Résultats (CSV)'],
      ['../../app/en/index.html', 'Workbook (Excel)', 'Results (CSV)'],
    ]) {
      const html = lire(page);
      expect(html).toContain(`<button type="button" data-action="exporter-excel">${texte}</button>`);
      expect(html.indexOf('exporter-excel')).toBeLessThan(html.indexOf(csv));
    }
  });
});
