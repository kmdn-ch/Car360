# Contrats de schémas d'extraction documentaire

Ce document définit les contrats de données attendus à la sortie du pipeline d'extraction locale (Étage 2 → Étage 3 Validation humaine), avant écriture dans la base chiffrée Car360.

---

## 1. Enveloppe universelle d'extraction (`ExtractionEnvelope<T>`)

Chaque document analysé produit une enveloppe standardisée garantissant la traçabilité (exigence d'exactitude RGPD art. 5 / nLPD art. 6) :

```ts
export type DocumentKind =
  | 'vehicle_registration' // Permis de circulation (CH) / Carte grise (EU)
  | 'insurance_policy'     // Police d'assurance auto / complémentaire / assistance / PJ
  | 'financing_contract'   // Leasing ou crédit auto (+ tableau d'amortissement)
  | 'warranty_certificate' // Garantie constructeur, extension, batterie, pneus
  | 'maintenance_invoice'  // Facture entretien, pneus, accessoires, réparation
  | 'other';

export interface FieldProvenance {
  pageNumber: number;      // 1-indexed
  quote?: string;          // Extrait court (< 160 chars) issu du document
  extractor: 'deterministic' | 'local_slm' | 'hybrid';
}

export interface ExtractedField<T> {
  value: T | null;
  confidence: number;      // 0.0 à 1.0 (seuil UI: < 0.75 = à vérifier en priorité)
  provenance?: FieldProvenance;
}

export interface ExtractionEnvelope<TPayload> {
  schemaVersion: 1;
  documentId: string;
  detectedKind: DocumentKind;
  detectedLanguage: 'fr' | 'de' | 'it' | 'en' | 'unknown';
  engineUsed: 'rules_only' | 'os_native_ai' | 'local_slm';
  extractedAt: string;     // ISO-8601
  warnings: string[];      // Ex: "Scan flou page 3", "Tableau amortissement partiel"
  payload: TPayload;
}
```

---

## 2. Permis de circulation (CH) / Carte grise (EU)

Champs normalisés (codes harmonisés européens B, D.1, D.3, E, P.1, P.3 et champs du permis de circulation suisse) :

```ts
export interface VehicleRegistrationExtraction {
  make: ExtractedField<string>;                 // D.1 / Champ 21 (Marque)
  model: ExtractedField<string>;                // D.3 / Champ 21 (Type)
  vin: ExtractedField<string>;                  // E / Champ 23 (17 caractères alphanumériques)
  plateNumber: ExtractedField<string>;          // A / Champ 01 (Plaque d'immatriculation)
  firstRegistrationDate: ExtractedField<string>;// B / Champ 36 (YYYY-MM-DD)
  registrationSerial: ExtractedField<string>;   // N° matricule (CH champ 18)
  color: ExtractedField<string>;                // Champ 26
  fuelType: ExtractedField<'petrol' | 'diesel' | 'hybrid' | 'phev' | 'ev' | 'other'>;
  powerKw: ExtractedField<number>;              // P.2 / Champ 76
  displacementCc: ExtractedField<number>;       // P.1 / Champ 37
}
```

---

## 3. Police d'assurance (`InsurancePolicyExtraction`)

Conçue pour supporter **toute police** (assurance auto principale, assurance complémentaire leasing/pneus/jantes/clé, assistance dépannage, protection juridique) quel que soit l'assureur ou le pays :

```ts
export type CoverageCategory =
  | 'liability'        // Responsabilité civile (RC / Tiers)
  | 'partial_casco'    // Casco partielle (vol, incendie, éléments naturels, fouine)
  | 'full_casco'       // Casco complète / Tous risques / Collision
  | 'glass'            // Bris de glace (pare-brise, optiques, toit vitré)
  | 'parking_damage'   // Dommages de parc / véhicule stationné
  | 'gross_negligence' // Renonciation faute grave / négligence grave
  | 'roadside'         // Assistance dépannage / remorquage
  | 'legal_protection' // Protection juridique circulation
  | 'tire_rim'         // Pneus & jantes
  | 'key_protection'   // Perte ou vol de clés
  | 'occupants'        // Accidents occupants / conducteur
  | 'personal_items'   // Effets personnels transportés
  | 'replacement_car'  // Véhicule de remplacement
  | 'rental_cdw'       // Rachat franchise véhicule de location
  | 'other';

export interface ExtractedCoverageRule {
  category: CoverageCategory;
  label: string;
  isCovered: boolean;
  deductibleAmount: number | null;     // Franchise par sinistre
  limitPerEvent: number | null;        // Plafond par événement
  limitPerYear: number | null;         // Plafond annuel
  bonusProtected: boolean | null;      // Protection de bonus incluse ?
  policeReportRequired: boolean | null;// Plainte police obligatoire (vol, parking, clé) ?
  notes?: string;
  confidence: number;
  provenance?: FieldProvenance;
}

export interface InsurancePolicyExtraction {
  insurerName: ExtractedField<string>;
  policyNumber: ExtractedField<string>;
  policyRole: ExtractedField<'primary_auto' | 'complementary' | 'roadside' | 'legal' | 'other'>;
  greenCardCode: ExtractedField<string>;
  currency: ExtractedField<string>;            // CHF, EUR, ...
  startDate: ExtractedField<string>;           // YYYY-MM-DD
  endDate: ExtractedField<string>;             // YYYY-MM-DD
  cancellationNoticeDays: ExtractedField<number>;
  annualPremium: ExtractedField<number>;
  monthlyPremium: ExtractedField<number>;
  paymentInterval: ExtractedField<'monthly' | 'quarterly' | 'semiannual' | 'annual'>;
  emergencyPhoneLocal: ExtractedField<string>;
  emergencyPhoneAbroad: ExtractedField<string>;
  claimsEmail: ExtractedField<string>;
  cgaVersion: ExtractedField<string>;
  coverages: ExtractedCoverageRule[];
  exclusions: ExtractedField<string[]>;
}
```

---

## 4. Contrat de financement — Leasing / Crédit (`FinancingContractExtraction`)

Inclut l'extraction dédiée (par parseur de table déterministe en priorité) du **tableau d'amortissement / valeurs de rachat anticipé** :

```ts
export interface AmortizationRowExtraction {
  monthIndex: number;                  // Mois 1..N
  dueDate?: string;                    // YYYY-MM-DD si présent
  monthlyPayment?: number;
  principalAmount?: number;
  interestAmount?: number;
  remainingBalance?: number;           // Capital restant dû
  earlyBuyoutValue?: number;           // Valeur de rachat / résiliation anticipée
  earlyTerminationFactorPct?: number;  // Facteur / table de résiliation si leasing CH
}

export interface FinancingContractExtraction {
  financingType: ExtractedField<'leasing' | 'loan'>;
  lenderName: ExtractedField<string>;
  contractNumber: ExtractedField<string>;
  lenderPhone: ExtractedField<string>;
  lenderEmail: ExtractedField<string>;
  dealerName: ExtractedField<string>;
  currency: ExtractedField<string>;
  signatureDate: ExtractedField<string>;
  startDate: ExtractedField<string>;
  endDate: ExtractedField<string>;
  durationMonths: ExtractedField<number>;
  netVehiclePrice: ExtractedField<number>;
  downPayment: ExtractedField<number>;
  securityDeposit: ExtractedField<number>;
  monthlyPayment: ExtractedField<number>;
  nominalRatePct: ExtractedField<number>;
  effectiveRatePct: ExtractedField<number>;
  residualValue: ExtractedField<number>;
  annualKmAllowance: ExtractedField<number>;
  excessKmFee: ExtractedField<number>;
  earlyTerminationNoticeDays: ExtractedField<number>;
  damageNotificationThreshold: ExtractedField<number>;
  includedOptions: ExtractedField<string[]>;
  amortizationSchedule: {
    rows: AmortizationRowExtraction[];
    confidence: number;
    provenance?: FieldProvenance;
  };
}
```

---

## 5. Garantie & Facture d'entretien (`WarrantyExtraction` / `MaintenanceInvoiceExtraction`)

```ts
export interface WarrantyExtraction {
  title: ExtractedField<string>;
  provider: ExtractedField<string>;
  category: ExtractedField<'manufacturer' | 'extended' | 'battery' | 'parts' | 'other'>;
  startDate: ExtractedField<string>;
  endDate: ExtractedField<string>;
  maxKm: ExtractedField<number>;
  coverageSummary: ExtractedField<string>;
}

export interface MaintenanceInvoiceExtraction {
  date: ExtractedField<string>;
  odometerKm: ExtractedField<number>;
  providerName: ExtractedField<string>;
  category: ExtractedField<'oil' | 'service' | 'brakes' | 'tires' | 'inspection' | 'repair' | 'accessory' | 'other'>;
  title: ExtractedField<string>;
  totalAmount: ExtractedField<number>;
  currency: ExtractedField<string>;
  lineItems: ExtractedField<string[]>;
}
```
