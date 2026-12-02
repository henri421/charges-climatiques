/**
 * Textes des infobulles d'aide des champs (aedificium-ui, `brancherAides`). PUR.
 *
 * Cle : le `data-champ` (ou `data-role`) d'un champ de la page. Texte [francais, anglais],
 * lu au rendu dans la langue courante. Une clause n'est citee que si elle est sure.
 */

import { langueCourante } from 'aedificium-ui';

const AIDES: Record<string, [string, string]> = {
  // --- Annexe nationale et coefficients ---
  annexe: ['Annexe nationale qui fixe les valeurs recommandées ou nationales des coefficients. Elle préremplit les coefficients ci-dessous, que vous pouvez modifier un par un.', 'National Annex that sets the recommended or national values of the coefficients. It pre-fills the coefficients below, which you can change one by one.'],
  coef_c_dir: ['Facteur de direction du vent. La valeur recommandée est 1, sauf choix contraire de l’annexe nationale.', 'Directional factor. The recommended value is 1, unless the National Annex sets another.'],
  coef_c_season: ['Facteur saisonnier. La valeur recommandée est 1.', 'Seasonal factor. The recommended value is 1.'],
  coef_rho: ['Masse volumique de l’air, 1,25 kg/m³ dans les valeurs recommandées. Elle sert à la pression de référence.', 'Air density, 1.25 kg/m³ in the recommended values. It is used for the reference pressure.'],
  coef_k_I: ['Coefficient d’intensité de turbulence, 1 dans les valeurs recommandées.', 'Turbulence intensity factor, 1 in the recommended values.'],
  coef_c_pi_positif: ['Coefficient de pression intérieure pour une enveloppe en surpression : 0,2 dans les valeurs recommandées.', 'Internal pressure coefficient for a positive envelope: 0.2 in the recommended values.'],
  coef_c_pi_negatif: ['Coefficient de pression intérieure pour une enveloppe en dépression : -0,3 dans les valeurs recommandées.', 'Internal pressure coefficient for a negative envelope: -0.3 in the recommended values.'],
  coef_C_e_battu: ['Coefficient d’exposition Ce pour un site battu, fonction de la hauteur et de la catégorie de terrain (tableau 5.1).', 'Exposure factor Ce for an exposed site, depending on the height and the terrain category (Table 5.1).'],
  coef_C_e_normal: ['Coefficient d’exposition Ce pour un site normal, fonction de la hauteur et de la catégorie de terrain (tableau 5.1).', 'Exposure factor Ce for a normal site, depending on the height and the terrain category (Table 5.1).'],
  coef_C_e_abrite: ['Coefficient d’exposition Ce pour un site abrité, fonction de la hauteur et de la catégorie de terrain (tableau 5.1).', 'Exposure factor Ce for a sheltered site, depending on the height and the terrain category (Table 5.1).'],
  coef_C_t: ['Coefficient de température. Valeur recommandée 1 ; il baisse pour une toiture déperditive, où la chaleur fond la neige.', 'Thermal coefficient. Recommended value 1; it drops for a heat-losing roof, where heat melts the snow.'],
  coef_gamma_accumulation: ['Poids volumique de la neige accumulée, qui convertit une hauteur de neige en charge. Valeur de la norme pour le cas courant.', 'Unit weight of accumulated snow, which turns a snow depth into a load. Standard value for the usual case.'],
  coef_gamma_debord: ['Poids volumique de la neige en débord de rive, qui convertit la hauteur de débord en charge (§6.3).', 'Unit weight of snow overhanging an eave, which turns the overhang depth into a load (§6.3).'],
  coef_mu_obstacle_min: ['Coefficient de forme minimal de l’accumulation contre un obstacle (μ2). Bornes de la norme, à ne modifier que sur justification.', 'Minimum shape coefficient of the drift against an obstacle (μ2). Standard limits, change only with justification.'],
  coef_mu_obstacle_max: ['Coefficient de forme maximal de l’accumulation contre un obstacle (μ2). Bornes de la norme, à ne modifier que sur justification.', 'Maximum shape coefficient of the drift against an obstacle (μ2). Standard limits, change only with justification.'],
  coef_mu_w_min: ['Coefficient de forme minimal de l’accumulation contre une construction plus haute (μw). Bornes de la norme.', 'Minimum shape coefficient of the drift against a taller construction (μw). Standard limits.'],
  coef_mu_w_max: ['Coefficient de forme maximal de l’accumulation contre une construction plus haute (μw). Bornes de la norme.', 'Maximum shape coefficient of the drift against a taller construction (μw). Standard limits.'],
  coef_l_s_min: ['Longueur minimale de l’accumulation (ls), en mètres.', 'Minimum drift length (ls), in metres.'],
  coef_l_s_max: ['Longueur maximale de l’accumulation (ls), en mètres.', 'Maximum drift length (ls), in metres.'],
  // --- Bâtiment ---
  longueur: ['Dimension du bâtiment selon x, en mètres. Le rectangle de base sert au calcul zone par zone.', 'Building dimension along x, in metres. The rectangular footprint is used for the zone-by-zone calculation.'],
  largeur: ['Dimension du bâtiment selon y, en mètres.', 'Building dimension along y, in metres.'],
  hauteur: ['Hauteur h du bâtiment, en mètres. Elle fixe la pression de référence et l’exposition au vent.', 'Building height h, in metres. It sets the reference pressure and the wind exposure.'],
  toiture: ['Forme de la toiture : plate, à un versant, ou à deux versants avec faîtage selon x. Les autres formes sont hors périmètre.', 'Roof shape: flat, monopitch, or duopitch with ridge along x. Other shapes are out of scope.'],
  acrotere: ['Hauteur de l’acrotère en rive de toiture plate, en mètres. Zéro s’il n’y en a pas.', 'Parapet height at the edge of a flat roof, in metres. Zero if there is none.'],
  pente: ['Pente du versant unique, en degrés, descendant vers y-.', 'Pitch of the single roof slope, in degrees, falling towards y-.'],
  pente1: ['Pente du versant y-, en degrés.', 'Pitch of the y- slope, in degrees.'],
  pente2: ['Pente du versant y+, en degrés.', 'Pitch of the y+ slope, in degrees.'],
  // --- Vent · site ---
  v_b0: ['Vitesse de référence du vent, en m/s, lue sur la carte nationale. Champ obligatoire : sans elle, le calcul du vent reste bloqué.', 'Basic wind velocity, in m/s, read from the national map. Required: without it, the wind calculation stays blocked.'],
  categorie: ['Catégorie de terrain autour du bâtiment, de 0 (mer) à IV (ville). Elle fixe le coefficient de rugosité.', 'Terrain category around the building, from 0 (sea) to IV (urban). It sets the roughness factor.'],
  oro_mode: ['Orographie négligeable (co = 1), ou coefficient co saisi d’après l’annexe A.3 lorsque le site est en relief.', 'Orography negligible (co = 1), or a co value entered from Annex A.3 when the site is on a hill or ridge.'],
  c_o: ['Coefficient d’orographie co, d’après l’annexe A.3. Il vaut 1 si le relief est négligeable.', 'Orography factor co, from Annex A.3. It is 1 when the relief is negligible.'],
  // --- Vent · bâtiment ---
  pi_mode: ['Pression intérieure : enveloppe fermée (+0,2 / -0,3), ou face dominante lorsque les ouvertures d’une face commandent la pression intérieure.', 'Internal pressure: closed envelope (+0.2 / -0.3), or dominant face when the openings on one face govern the internal pressure.'],
  pi_face: ['Face où se trouve l’ouverture dominante : long pan y- ou y+, pignon x- ou x+.', 'Face holding the dominant opening: long side y- or y+, gable x- or x+.'],
  pi_rapport: ['Rapport des aires d’ouvertures sur les autres faces, sans dimension. Il règle le coefficient de pression intérieure.', 'Ratio of the opening areas on the other faces, dimensionless. It sets the internal pressure coefficient.'],
  pi_abscisse: ['Abscisse de l’ouverture dominante le long de la face, en mètres.', 'Position of the dominant opening along the face, in metres.'],
  cs_mode: ['Coefficient structural cscd : dispense du §6.2(1), ou valeur saisie.', 'Structural factor cscd: exemption under §6.2(1), or a value entered.'],
  cs_ossature: ['Cocher si l’ossature est contreventée par des murs. Ce cas accompagne la dispense du §6.2(1) : à vérifier contre la norme.', 'Tick if the frame is braced by shear walls. This case goes with the exemption of §6.2(1): check it against the standard.'],
  cs_valeur: ['Valeur saisie de cscd. Une valeur de 1 convient à une structure peu sensible aux rafales.', 'Entered cscd value. A value of 1 suits a structure that is not sensitive to gusts.'],
  rugosite: ['Rugosité des surfaces parallèles au vent : lisses (frottement 0,01), rugueuses (0,02), très rugueuses (0,04). Elle sert au calcul de la force de frottement.', 'Roughness of the surfaces parallel to the wind: smooth (friction 0.01), rough (0.02), very rough (0.04). It sets the friction force.'],
  aire_mode: ['Aire chargée pour le coefficient de pression cpe : aire de chaque zone du bâtiment, ou aire saisie pour un élément.', 'Loaded area for the external pressure coefficient cpe: area of each building zone, or an area entered for an element.'],
  aire: ['Aire chargée A d’un élément, en m². Plus elle est grande, plus le cpe baisse, la norme le donnant selon l’aire.', 'Loaded area A of an element, in m². The larger the area, the lower the cpe, as the standard sets it by area.'],
  // --- Neige ---
  s_k: ['Charge de neige caractéristique au sol, en kN/m², lue sur la carte nationale, altitude comprise. Champ obligatoire : sans elle, le calcul de la neige reste bloqué.', 'Characteristic snow load on the ground, in kN/m², read from the national map, altitude included. Required: without it, the snow calculation stays blocked.'],
  altitude: ['Altitude du site, en mètres, à reprendre avec la carte nationale pour sk.', 'Site altitude, in metres, used with the national map for sk.'],
  topographie: ['Exposition de la toiture : battue par les vents, normale ou abritée. Une toiture battue garde moins de neige.', 'Roof exposure: wind-swept, normal or sheltered. A wind-swept roof keeps less snow.'],
  ct_saisi: ['Imposer Ct : pour une toiture déperditive, où la chaleur du bâtiment fond la neige.', 'Set Ct by hand: for a roof that loses heat, where the heat from the building melts the snow.'],
  C_t: ['Valeur imposée du coefficient de température. Valeur recommandée 1 pour une toiture non déperditive.', 'Set value of the thermal coefficient. Recommended value 1 for a roof that does not lose heat.'],
  arret: ['Cocher si un arrêt de neige ou un acrotère retient la neige en rive basse.', 'Tick if a snow guard or a parapet holds the snow at the lower edge.'],
  debord: ['Cocher si la neige déborde de la rive (§6.3).', 'Tick if snow overhangs the eave (§6.3).'],
  // --- Neige · accumulations ---
  obstacle: ['Cocher si un obstacle en toiture crée une accumulation (§6.2).', 'Tick if an obstacle on the roof creates a drift (§6.2).'],
  obs_nom: ['Nom de l’obstacle, pour le repérer dans les sorties. Il n’a pas d’effet sur le calcul.', 'Name of the obstacle, to identify it in the outputs. It has no effect on the calculation.'],
  obs_hauteur: ['Hauteur de l’obstacle au-dessus de la toiture, en mètres. Elle fixe la longueur de l’accumulation.', 'Height of the obstacle above the roof, in metres. It sets the drift length.'],
  adjacente: ['Cocher si une construction plus haute est accolée au bâtiment : elle crée une accumulation contre sa face (§5.3.6).', 'Tick if a taller construction is adjoining the building: it creates a drift against its face (§5.3.6).'],
  adj_face: ['Face du bâtiment contre laquelle la construction haute est accolée.', 'Face of the building against which the taller construction is adjoining.'],
  adj_difference: ['Différence de hauteur h entre la construction haute et le bâtiment, en mètres.', 'Height difference h between the taller construction and the building, in metres.'],
  adj_largeur: ['Largeur b1 de la toiture haute, en mètres, sur laquelle la neige s’accumule.', 'Width b1 of the taller roof, in metres, on which the snow accumulates.'],
  adj_pente: ['Pente de la toiture haute, en degrés.', 'Pitch of the taller roof, in degrees.'],
};

/** Texte de l'aide d'une cle, dans la langue courante ; `undefined` si la cle n'a pas d'aide. */
export function aide(cle: string): string | undefined {
  const a = AIDES[cle];
  return a ? a[langueCourante() === 'en' ? 1 : 0] : undefined;
}

/** Toutes les cles qui ont une aide. */
export const CLES_AIDE: readonly string[] = Object.keys(AIDES);
