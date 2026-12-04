import type { CountryCode } from '../schemas';

export type RegistrationTargetField =
  | 'plateNumber'
  | 'registrationSerial'
  | 'vehicleType'
  | 'make'
  | 'model'
  | 'vin'
  | 'color'
  | 'seatsCount'
  | 'grossWeightKg'
  | 'firstRegistrationDate'
  | 'displacementCc'
  | 'lastInspectionDate'
  | 'powerKw'
  | 'fuelType'
  | 'none';

export type RegistrationCodeRole =
  | 'extracted'
  | 'privacy_ignored'
  | 'excluded_confusion'
  | 'reference_only';

export interface RegistrationFieldReference {
  /** Official field code (e.g. "15", "18", "21", "A", "B", "D.1", "P.1") */
  code: string;
  /** Standard system: CH (OFROU / ASTRA) or EU (Directive 1999/37/CE) */
  standard: 'CH' | 'EU';
  /** Equivalent code in the other standard when applicable */
  equivalentCode?: string;
  /** Official French label */
  labelFr: string;
  /** Concise explanation helping users and deduction logic distinguish fields */
  descriptionFr: string;
  /** Target Car360 Vehicle field (or 'none' if intentionally ignored/reference-only) */
  targetField: RegistrationTargetField;
  /** How the extraction engine treats this code */
  role: RegistrationCodeRole;
}

/**
 * Official Swiss Permis de circulation (Fahrzeugausweis / Licenza di circolazione — OFROU / ASTRA)
 * standardized field numbers (Form. 13.20 A / harmonized right panel).
 */
export const SWISS_REGISTRATION_NOMENCLATURE: readonly RegistrationFieldReference[] =
  [
    {
      code: '01–06',
      standard: 'CH',
      equivalentCode: 'C.1 / C.3',
      labelFr: 'Détenteur (nom, prénom, adresse)',
      descriptionFr:
        'Identité et domicile du détenteur (données personnelles ignorées par Car360).',
      targetField: 'none',
      role: 'privacy_ignored',
    },
    {
      code: '14',
      standard: 'CH',
      labelFr: 'Décisions de l’autorité',
      descriptionFr:
        'Mentions spéciales cantonales (ex. code 178 : changement de détenteur interdit / leasing).',
      targetField: 'none',
      role: 'reference_only',
    },
    {
      code: '15',
      standard: 'CH',
      equivalentCode: 'A',
      labelFr: 'Plaques d’immatriculation',
      descriptionFr:
        'Numéro de plaque cantonal du véhicule (ex. VD 123456, GE 456 789) — distinct du n° matricule (18).',
      targetField: 'plateNumber',
      role: 'extracted',
    },
    {
      code: '18',
      standard: 'CH',
      labelFr: 'N° de matricule (Stammnummer)',
      descriptionFr:
        'Identifiant unique à 9 chiffres du véhicule en Suisse (ex. 123.456.789), conservé à vie — différent de la plaque (15).',
      targetField: 'registrationSerial',
      role: 'extracted',
    },
    {
      code: '19',
      standard: 'CH',
      equivalentCode: 'J / J.1',
      labelFr: 'Genre de véhicule',
      descriptionFr:
        'Classification officielle (ex. Voiture de tourisme, Voiture de livraison, Motocycle).',
      targetField: 'vehicleType',
      role: 'extracted',
    },
    {
      code: '21',
      standard: 'CH',
      equivalentCode: 'D.1 / D.3',
      labelFr: 'Marque et type',
      descriptionFr:
        'Constructeur automobile et désignation commerciale du modèle.',
      targetField: 'make',
      role: 'extracted',
    },
    {
      code: '23',
      standard: 'CH',
      equivalentCode: 'E',
      labelFr: 'N° de châssis (VIN)',
      descriptionFr:
        'Numéro d’identification unique du véhicule à 17 caractères (ISO 3779, sans I, O, Q).',
      targetField: 'vin',
      role: 'extracted',
    },
    {
      code: '24',
      standard: 'CH',
      equivalentCode: 'K',
      labelFr: 'Réception par type',
      descriptionFr:
        'Numéro d’homologation suisse (ou mention X / IVI pour import direct) — distinct du modèle et du VIN.',
      targetField: 'none',
      role: 'excluded_confusion',
    },
    {
      code: '25',
      standard: 'CH',
      equivalentCode: 'J.2 / J.3',
      labelFr: 'Carrosserie',
      descriptionFr:
        'Forme de carrosserie (ex. Limousine, Break, SUV) — utilisée en complément si le champ 19 manque.',
      targetField: 'vehicleType',
      role: 'extracted',
    },
    {
      code: '26',
      standard: 'CH',
      equivalentCode: 'R',
      labelFr: 'Couleur',
      descriptionFr: 'Couleur principale du véhicule.',
      targetField: 'color',
      role: 'extracted',
    },
    {
      code: '27',
      standard: 'CH',
      equivalentCode: 'S.1',
      labelFr: 'Places',
      descriptionFr:
        'Nombre total de places assises autorisées (conducteur compris ; parfois suivi des places avant).',
      targetField: 'seatsCount',
      role: 'extracted',
    },
    {
      code: '30',
      standard: 'CH',
      equivalentCode: 'G / G.1',
      labelFr: 'Poids à vide (kg)',
      descriptionFr:
        'Masse du véhicule prêt à circuler sans chargement — distinct du poids total (33).',
      targetField: 'none',
      role: 'excluded_confusion',
    },
    {
      code: '31',
      standard: 'CH',
      equivalentCode: 'O.1',
      labelFr: 'Poids remorquable (kg)',
      descriptionFr:
        'Masse maximale tractable avec remorque — distinct du poids total (33).',
      targetField: 'none',
      role: 'excluded_confusion',
    },
    {
      code: '32',
      standard: 'CH',
      labelFr: 'Charge utile / sur sellette (kg)',
      descriptionFr:
        'Différence entre poids total et poids à vide — distinct du poids total (33).',
      targetField: 'none',
      role: 'excluded_confusion',
    },
    {
      code: '33',
      standard: 'CH',
      equivalentCode: 'F.1 / F.2',
      labelFr: 'Poids total (kg)',
      descriptionFr: 'Poids maximal autorisé du véhicule en charge (kg).',
      targetField: 'grossWeightKg',
      role: 'extracted',
    },
    {
      code: '35',
      standard: 'CH',
      equivalentCode: 'F.3',
      labelFr: 'Poids de l’ensemble (kg)',
      descriptionFr:
        'Poids maximal autorisé véhicule + remorque — distinct du poids total du véhicule seul (33).',
      targetField: 'none',
      role: 'excluded_confusion',
    },
    {
      code: '36',
      standard: 'CH',
      equivalentCode: 'B',
      labelFr: '1re mise en circulation',
      descriptionFr:
        'Date initiale d’immatriculation du véhicule (permet aussi de déduire l’année).',
      targetField: 'firstRegistrationDate',
      role: 'extracted',
    },
    {
      code: '37',
      standard: 'CH',
      equivalentCode: 'P.1',
      labelFr: 'Cylindrée (cm³)',
      descriptionFr: 'Cylindrée du moteur thermique en cm³ (vide pour un véhicule 100 % électrique).',
      targetField: 'displacementCc',
      role: 'extracted',
    },
    {
      code: '39',
      standard: 'CH',
      equivalentCode: 'X.1',
      labelFr: 'Expertises (MFK)',
      descriptionFr:
        'Date(s) des contrôles techniques périodiques effectués auprès du service des automobiles.',
      targetField: 'lastInspectionDate',
      role: 'extracted',
    },
    {
      code: '55',
      standard: 'CH',
      labelFr: 'Charge sur le toit (kg)',
      descriptionFr:
        'Charge maximale admissible sur le toit — distincte du poids total (33).',
      targetField: 'none',
      role: 'excluded_confusion',
    },
    {
      code: '72',
      standard: 'CH',
      equivalentCode: 'V.9',
      labelFr: 'Code d’émissions',
      descriptionFr: 'Norme antipollution suisse/Euro (ex. B6d).',
      targetField: 'none',
      role: 'reference_only',
    },
    {
      code: '76',
      standard: 'CH',
      equivalentCode: 'P.2',
      labelFr: 'Puissance (kW)',
      descriptionFr: 'Puissance nominale maximale du moteur en kilowatts (kW).',
      targetField: 'powerKw',
      role: 'extracted',
    },
    {
      code: '78',
      standard: 'CH',
      equivalentCode: 'Q',
      labelFr: 'Rapport puissance/poids (kW/kg)',
      descriptionFr:
        'Ratio kW/kg — distinct de la puissance moteur brute en kW (76).',
      targetField: 'none',
      role: 'excluded_confusion',
    },
  ];

/**
 * Official European harmonized registration certificate nomenclature
 * (Directive 1999/37/CE — France, Allemagne, Italie, Autriche, Belgique, Luxembourg).
 */
export const EU_REGISTRATION_NOMENCLATURE: readonly RegistrationFieldReference[] =
  [
    {
      code: 'A',
      standard: 'EU',
      equivalentCode: '15',
      labelFr: 'Numéro d’immatriculation',
      descriptionFr: 'Plaque minéralogique officielle (ex. AB-123-CD).',
      targetField: 'plateNumber',
      role: 'extracted',
    },
    {
      code: 'B',
      standard: 'EU',
      equivalentCode: '36',
      labelFr: 'Date de 1re immatriculation',
      descriptionFr: 'Date de première mise en circulation du véhicule.',
      targetField: 'firstRegistrationDate',
      role: 'extracted',
    },
    {
      code: 'C.1 / C.3',
      standard: 'EU',
      equivalentCode: '01–06',
      labelFr: 'Titulaire et adresse',
      descriptionFr:
        'Nom, prénom et adresse du titulaire (données personnelles ignorées par Car360).',
      targetField: 'none',
      role: 'privacy_ignored',
    },
    {
      code: 'D.1',
      standard: 'EU',
      equivalentCode: '21',
      labelFr: 'Marque',
      descriptionFr: 'Constructeur du véhicule.',
      targetField: 'make',
      role: 'extracted',
    },
    {
      code: 'D.2 / D.2.1',
      standard: 'EU',
      equivalentCode: '24',
      labelFr: 'Type, variante, version / CNIT',
      descriptionFr: 'Code technique d’homologation (distinct du modèle commercial D.3).',
      targetField: 'none',
      role: 'excluded_confusion',
    },
    {
      code: 'D.3',
      standard: 'EU',
      equivalentCode: '21',
      labelFr: 'Dénomination commerciale (Modèle)',
      descriptionFr: 'Nom commercial du modèle (ex. 3008, Golf, Clio).',
      targetField: 'model',
      role: 'extracted',
    },
    {
      code: 'E',
      standard: 'EU',
      equivalentCode: '23',
      labelFr: 'N° d’identification (VIN)',
      descriptionFr: 'Numéro de châssis à 17 caractères (ISO 3779).',
      targetField: 'vin',
      role: 'extracted',
    },
    {
      code: 'F.1 / F.2',
      standard: 'EU',
      equivalentCode: '33',
      labelFr: 'Masse maximale en charge (PTAC, kg)',
      descriptionFr: 'Poids total autorisé en charge du véhicule (kg).',
      targetField: 'grossWeightKg',
      role: 'extracted',
    },
    {
      code: 'F.3',
      standard: 'EU',
      equivalentCode: '35',
      labelFr: 'Masse de l’ensemble (PTRA, kg)',
      descriptionFr:
        'Masse maximale véhicule + remorque — distincte du PTAC (F.1 / F.2).',
      targetField: 'none',
      role: 'excluded_confusion',
    },
    {
      code: 'G / G.1',
      standard: 'EU',
      equivalentCode: '30',
      labelFr: 'Masse en service / Poids à vide (kg)',
      descriptionFr: 'Poids à vide du véhicule — distinct du poids total (F.1 / F.2).',
      targetField: 'none',
      role: 'excluded_confusion',
    },
    {
      code: 'I',
      standard: 'EU',
      labelFr: 'Date du certificat',
      descriptionFr:
        'Date d’émission de la carte grise — distincte de la 1re mise en circulation (B).',
      targetField: 'none',
      role: 'excluded_confusion',
    },
    {
      code: 'J / J.1 / J.3',
      standard: 'EU',
      equivalentCode: '19 / 25',
      labelFr: 'Catégorie / Genre / Carrosserie',
      descriptionFr:
        'Catégorie UE (M1), genre national (VP, CTTE) et type de carrosserie (CI, Break…).',
      targetField: 'vehicleType',
      role: 'extracted',
    },
    {
      code: 'K',
      standard: 'EU',
      equivalentCode: '24',
      labelFr: 'N° de réception par type',
      descriptionFr: 'Numéro d’homologation européenne — distinct du VIN (E).',
      targetField: 'none',
      role: 'excluded_confusion',
    },
    {
      code: 'P.1',
      standard: 'EU',
      equivalentCode: '37',
      labelFr: 'Cylindrée (cm³)',
      descriptionFr: 'Cylindrée du moteur en cm³.',
      targetField: 'displacementCc',
      role: 'extracted',
    },
    {
      code: 'P.2',
      standard: 'EU',
      equivalentCode: '76',
      labelFr: 'Puissance nette maximale (kW)',
      descriptionFr: 'Puissance moteur en kW (distincte de la puissance fiscale P.6).',
      targetField: 'powerKw',
      role: 'extracted',
    },
    {
      code: 'P.3',
      standard: 'EU',
      labelFr: 'Carburant / Source d’énergie',
      descriptionFr:
        'Code énergie : ES (Essence), GO (Diesel), EL (Électrique), EE/GL (Hybride rechargeable), EH/GH (Hybride), EG/GP (GPL), H2 (Hydrogène).',
      targetField: 'fuelType',
      role: 'extracted',
    },
    {
      code: 'P.6',
      standard: 'EU',
      labelFr: 'Puissance fiscale (CV)',
      descriptionFr: 'Chevaux fiscaux nationaux — distincts des kW (P.2).',
      targetField: 'none',
      role: 'excluded_confusion',
    },
    {
      code: 'R',
      standard: 'EU',
      equivalentCode: '26',
      labelFr: 'Couleur',
      descriptionFr: 'Couleur du véhicule (présente sur certains certificats UE).',
      targetField: 'color',
      role: 'extracted',
    },
    {
      code: 'S.1',
      standard: 'EU',
      equivalentCode: '27',
      labelFr: 'Nombre de places assises',
      descriptionFr: 'Places assises y compris le conducteur (distinct des places debout S.2).',
      targetField: 'seatsCount',
      role: 'extracted',
    },
    {
      code: 'X.1',
      standard: 'EU',
      equivalentCode: '39',
      labelFr: 'Visite technique (CT)',
      descriptionFr: 'Date du contrôle technique périodique.',
      targetField: 'lastInspectionDate',
      role: 'extracted',
    },
  ];

export function getRegistrationNomenclatureForCountry(
  countryCode: CountryCode
): {
  primary: readonly RegistrationFieldReference[];
  secondary: readonly RegistrationFieldReference[];
  primaryStandard: 'CH' | 'EU';
} {
  if (countryCode === 'CH') {
    return {
      primary: SWISS_REGISTRATION_NOMENCLATURE,
      secondary: EU_REGISTRATION_NOMENCLATURE,
      primaryStandard: 'CH',
    };
  }
  return {
    primary: EU_REGISTRATION_NOMENCLATURE,
    secondary: SWISS_REGISTRATION_NOMENCLATURE,
    primaryStandard: 'EU',
  };
}

/**
 * Returns the short official reference code badge for a given Car360 vehicle field
 * according to the active country (e.g. CH -> "15", FR -> "A").
 */
export function getOfficialCodeForField(
  field: Exclude<RegistrationTargetField, 'none'>,
  countryCode: CountryCode
): string | null {
  const chMap: Record<Exclude<RegistrationTargetField, 'none'>, string | null> = {
    plateNumber: '15',
    registrationSerial: '18',
    vehicleType: '19',
    make: '21',
    model: '21',
    vin: '23',
    color: '26',
    seatsCount: '27',
    grossWeightKg: '33',
    firstRegistrationDate: '36',
    displacementCc: '37',
    lastInspectionDate: '39',
    powerKw: '76',
    fuelType: 'P.3',
  };
  const euMap: Record<Exclude<RegistrationTargetField, 'none'>, string | null> = {
    plateNumber: 'A',
    firstRegistrationDate: 'B',
    make: 'D.1',
    model: 'D.3',
    vin: 'E',
    grossWeightKg: 'F.2',
    vehicleType: 'J.1',
    displacementCc: 'P.1',
    powerKw: 'P.2',
    fuelType: 'P.3',
    color: 'R',
    seatsCount: 'S.1',
    lastInspectionDate: 'X.1',
    registrationSerial: null,
  };
  return countryCode === 'CH' ? chMap[field] : euMap[field];
}
