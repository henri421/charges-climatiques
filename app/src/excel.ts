/**
 * Classeur Excel du calcul courant (fiche 11.3). Module PUR : la description
 * vient du noyau (`classeurClimatique`), la mise en page d'aedificium-ui ; ici,
 * seulement le cartouche et la traduction des libelles du noyau.
 */

import { classeurDeCalcul, libelleAnnexe, nomDeFichierXlsx, type CartoucheXlsx, type ClasseurCalcul } from 'aedificium-ui';
import { classeurClimatique, type ProfilNormatif, type ResultatNeige, type ResultatVent } from '../../src/index';
import { aireChargeeDepuisModele, batimentDepuisModele, siteDepuisModele, type ModeleSaisie } from './form';
import { nomDuBatiment, normesDe } from './note';
import { phrase, sourceAffichee } from './textes';
import { VERSION_OUTIL } from './version';

export const TYPE_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Classeur traduit dans la langue courante (les libelles du noyau sont en francais). */
export function classeurDuCalcul(
  profil: ProfilNormatif,
  m: ModeleSaisie,
  vent: ResultatVent | string,
  neige: ResultatNeige | string,
  infos: { titre: string; projet: string; element: string; date: string }
): ClasseurCalcul {
  const cartouche: CartoucheXlsx = {
    titre: infos.titre,
    projet: infos.projet,
    element: infos.element.trim() === '' ? nomDuBatiment(m) : infos.element,
    outil: 'charges-climatiques',
    version: VERSION_OUTIL,
    norme: normesDe(m.annexe),
    annexe: libelleAnnexe(m.annexe),
    date: infos.date,
  };
  const c = classeurClimatique(profil, batimentDepuisModele(m), siteDepuisModele(m), { aireChargee: aireChargeeDepuisModele(m) }, vent, neige, cartouche);
  const p_ = (t: string | undefined): string | undefined => (t === undefined ? t : sourceAffichee(t));
  return {
    ...c,
    donnees: c.donnees.map((g) => ({
      titre: phrase(g.titre),
      lignes: g.lignes.map((l) => ({ ...l, grandeur: phrase(l.grandeur), source: p_(l.source), valeur: typeof l.valeur === 'string' ? phrase(l.valeur) : l.valeur })),
    })),
    calcul: c.calcul.map((g) => ({ titre: phrase(g.titre), lignes: g.lignes.map((l) => ({ ...l, grandeur: phrase(l.grandeur), clause: p_(l.clause) })) })),
  };
}

/** Octets et nom du fichier. */
export function fichierExcel(c: ClasseurCalcul, annexe: string): { nom: string; octets: Uint8Array } {
  return {
    nom: nomDeFichierXlsx('charges-climatiques', c.cartouche.element, annexe, c.cartouche.date),
    octets: classeurDeCalcul(c),
  };
}
