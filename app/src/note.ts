/**
 * Contenu de la note de calcul commune (`noteDeCalculHtml` d'aedificium-ui).
 *
 * Module PUR. Les actions climatiques ne verifient rien : la note n'a pas de
 * conclusions, seulement les actions caracteristiques et leur provenance.
 */

import { avertissementAnnexeLu, libelleAnnexe, nombreAffiche, type ElementNote, type NoteDeCalcul } from 'aedificium-ui';
import type { ProfilNormatif, ResultatNeige, ResultatVent } from '../../src/index';
import { COEFS, SYMBOLES, valeurDe } from './annexe';
import { batimentDepuisModele, type ModeleSaisie } from './form';
import { dessinCasDeVent } from './dessin-vent';
import { chargeMaximale, dessinCasDeNeige } from './dessin-neige';
import { avertissementsDeLaNote, blocsDEntree, blocsNeige, blocsVent, lignesOrigines } from './vue';
import { phrase, sourceAffichee, textes } from './textes';
import { VERSION_OUTIL } from './version';

/** Hypotheses et limites rappelees dans la note de calcul. */
export const HYPOTHESES: string[] = textes().note.hypotheses;

export const AVERTISSEMENT_PROFIL = textes().note.avertissementProfil;

/** Normes citees dans le cartouche de la note et du classeur. */
export function normesDe(annexe: ModeleSaisie['annexe']): string {
  return annexe === 'lu'
    ? 'EN 1991-1-3, EN 1991-1-4, ILNAS-EN 1991-1-3/AN-LU:2020, ILNAS-EN 1991-1-4/AN-LU:2020'
    : 'EN 1991-1-3, EN 1991-1-4';
}

export function nomDuBatiment(m: ModeleSaisie): string {
  return textes().note.batiment(nombreAffiche(m.longueur, 2), nombreAffiche(m.largeur, 2), nombreAffiche(m.hauteur, 2));
}

/**
 * Note du calcul courant. Vent et neige sont independants : un calcul
 * impossible (chaine) laisse son motif a sa place, l'autre est complet.
 */
export function noteDuCalcul(
  profil: ProfilNormatif,
  m: ModeleSaisie,
  vent: ResultatVent | string,
  neige: ResultatNeige | string,
  cartouche: { projet: string; element: string; date: string }
): NoteDeCalcul {
  const t = textes();
  const [batiment, site] = blocsDEntree(m);
  const calculs: ElementNote[] = [];

  // Chaque cas suit son schema : le dessin illustre le bloc qui le suit.
  const bv = blocsVent(vent);
  calculs.push({ type: 'bloc', bloc: bv[0] });
  if (typeof vent !== 'string') {
    vent.cas.forEach((c, i) => {
      calculs.push({ type: 'figure', svg: dessinCasDeVent(c), legende: phrase(c.libelle) });
      calculs.push({ type: 'bloc', bloc: bv[i + 1] });
    });
  }

  const bn = blocsNeige(neige);
  calculs.push({ type: 'bloc', bloc: bn[0] });
  if (typeof neige !== 'string') {
    const sMax = chargeMaximale(neige.cas);
    const toiture = batimentDepuisModele(m).toiture;
    neige.cas.forEach((c, i) => {
      calculs.push({ type: 'figure', svg: dessinCasDeNeige(c, toiture, sMax), legende: `${phrase(c.nom)} — ${phrase(c.description)}` });
      calculs.push({ type: 'bloc', bloc: bn[i + 1] });
    });
    // Debord et arret de neige.
    for (const b of bn.slice(neige.cas.length + 1)) calculs.push({ type: 'bloc', bloc: b });
  }

  const origines = lignesOrigines(
    profil,
    typeof vent === 'string' ? null : vent,
    typeof neige === 'string' ? null : neige
  );

  return {
    cartouche: {
      version: VERSION_OUTIL,
      projet: cartouche.projet,
      element: cartouche.element.trim() === '' ? nomDuBatiment(m) : cartouche.element,
      date: cartouche.date,
      norme: normesDe(m.annexe),
      outil: 'charges-climatiques',
    },
    sections: {
      geometrie: [{ type: 'bloc', bloc: batiment }],
      hypotheses: [
        { type: 'texte', texte: t.note.profil(phrase(profil.nom), profil.date, phrase(profil.perimetre)) },
        {
          type: 'bloc',
          bloc: {
            titre: `${t.annexe.coefficients} : ${libelleAnnexe(m.annexe)}`,
            lignes: COEFS.map((k) => {
              const v = valeurDe(profil, k);
              return {
                symbole: SYMBOLES[k],
                libelle: `${t.annexe.libelles[k]} (${sourceAffichee(v.source)})`,
                valeur: nombreAffiche(v.valeur, 4),
              };
            }),
            note: null,
          },
        },
        { type: 'liste', items: t.note.hypotheses },
        { type: 'texte', texte: t.note.avertissementProfil },
      ],
      charges: [
        { type: 'bloc', bloc: site },
        ...(origines.length === 0
          ? []
          : [{ type: 'tableau' as const, titre: t.note.provenance, entetes: t.origine.entetes, lignes: origines }]),
      ],
      calculs,
    },
    verifications: [],
    avertissements: [...(m.annexe === 'lu' ? [avertissementAnnexeLu()] : []), ...avertissementsDeLaNote(vent, neige)],
  };
}
