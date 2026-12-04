import type { BrandBadgeMeta } from './insurers';

/**
 * Offline reference list of common European/Swiss automotive makes and popular models
 * with original geometric monogram badge metadata (zero third-party trademarked logos).
 */
export interface VehicleMakePreset {
  make: string;
  aliases?: string[];
  models: readonly string[];
  badge: BrandBadgeMeta;
}

export const VEHICLE_MAKE_PRESETS: readonly VehicleMakePreset[] = [
  { make: 'Alfa Romeo', models: ['Giulia', 'Stelvio', 'Tonale', 'Junior'], badge: { code: 'AR', accent: '#B91C1C' } },
  { make: 'Audi', models: ['A1', 'A3', 'A4', 'A5', 'A6', 'Q2', 'Q3', 'Q4 e-tron', 'Q5', 'Q8 e-tron'], badge: { code: 'AU', accent: '#475569' } },
  { make: 'BMW', models: ['Série 1', 'Série 2', 'Série 3', 'Série 4', 'Série 5', 'X1', 'X3', 'X5', 'iX1', 'i4', 'iX'], badge: { code: 'BMW', accent: '#0284C7' } },
  { make: 'BYD', models: ['Atto 3', 'Dolphin', 'Seal', 'Seal U'], badge: { code: 'BYD', accent: '#DC2626' } },
  { make: 'Citroën', aliases: ['Citroen'], models: ['C3', 'C4', 'C5 Aircross', 'ë-C3', 'Berlingo'], badge: { code: 'CI', accent: '#DC2626' } },
  { make: 'Cupra', models: ['Born', 'Formentor', 'Leon', 'Tavascan', 'Terramar'], badge: { code: 'CU', accent: '#B45309' } },
  { make: 'Dacia', models: ['Sandero', 'Duster', 'Jogger', 'Spring', 'Bigster'], badge: { code: 'DA', accent: '#4D7C0F' } },
  { make: 'DS Automobiles', aliases: ['DS'], models: ['DS 3', 'DS 4', 'DS 7'], badge: { code: 'DS', accent: '#64748B' } },
  { make: 'Fiat', models: ['500', '500e', '600', 'Panda', 'Tipo'], badge: { code: 'FI', accent: '#991B1B' } },
  { make: 'Ford', models: ['Fiesta', 'Focus', 'Puma', 'Kuga', 'Explorer', 'Mustang Mach-E'], badge: { code: 'FO', accent: '#1D4ED8' } },
  { make: 'Honda', models: ['Civic', 'Jazz', 'HR-V', 'ZR-V', 'CR-V'], badge: { code: 'HO', accent: '#DC2626' } },
  { make: 'Hyundai', models: ['i10', 'i20', 'i30', 'Kona', 'Tucson', 'Ioniq 5', 'Ioniq 6'], badge: { code: 'HY', accent: '#1E40AF' } },
  { make: 'Jeep', models: ['Avenger', 'Renegade', 'Compass', 'Wrangler'], badge: { code: 'JP', accent: '#3F6212' } },
  { make: 'Kia', models: ['Picanto', 'Ceed', 'Niro', 'Sportage', 'EV3', 'EV6', 'EV9'], badge: { code: 'KIA', accent: '#E11D48' } },
  { make: 'Land Rover', models: ['Defender', 'Discovery Sport', 'Range Rover Evoque', 'Range Rover Velar'], badge: { code: 'LR', accent: '#15803D' } },
  { make: 'Lexus', models: ['LBX', 'UX', 'NX', 'RX', 'RZ'], badge: { code: 'LX', accent: '#334155' } },
  { make: 'Mazda', models: ['Mazda2', 'Mazda3', 'CX-30', 'CX-5', 'CX-60', 'MX-5'], badge: { code: 'MZ', accent: '#991B1B' } },
  {
    make: 'Mercedes-Benz',
    aliases: ['Mercedes', 'Daimler'],
    models: ['Classe A', 'Classe B', 'Classe C', 'Classe E', 'CLA', 'GLA', 'GLB', 'GLC', 'EQA', 'EQB', 'EQE'],
    badge: { code: 'MB', accent: '#64748B' },
  },
  { make: 'MG', models: ['MG3', 'MG4', 'ZS', 'HS'], badge: { code: 'MG', accent: '#DC2626' } },
  { make: 'MINI', models: ['Cooper', 'Aceman', 'Countryman'], badge: { code: 'MI', accent: '#0F766E' } },
  { make: 'Mitsubishi', models: ['Space Star', 'ASX', 'Eclipse Cross', 'Outlander'], badge: { code: 'MT', accent: '#B91C1C' } },
  { make: 'Nissan', models: ['Micra', 'Juke', 'Qashqai', 'X-Trail', 'Ariya', 'Leaf'], badge: { code: 'NI', accent: '#DC2626' } },
  { make: 'Opel', models: ['Corsa', 'Astra', 'Mokka', 'Grandland', 'Frontera'], badge: { code: 'OP', accent: '#CA8A04' } },
  { make: 'Peugeot', models: ['208', 'e-208', '2008', '308', '3008', '408', '5008'], badge: { code: 'PE', accent: '#1D4ED8' } },
  { make: 'Polestar', models: ['Polestar 2', 'Polestar 3', 'Polestar 4'], badge: { code: 'PS', accent: '#475569' } },
  { make: 'Porsche', models: ['911', 'Cayenne', 'Macan', 'Panamera', 'Taycan'], badge: { code: 'PO', accent: '#B45309' } },
  { make: 'Renault', models: ['Clio', 'Captur', 'Megane E-Tech', 'Scenic E-Tech', 'Austral', 'Rafale', 'Renault 5'], badge: { code: 'RE', accent: '#CA8A04' } },
  { make: 'SEAT', models: ['Ibiza', 'Arona', 'Leon', 'Ateca'], badge: { code: 'SE', accent: '#EA580C' } },
  { make: 'Škoda', aliases: ['Skoda'], models: ['Fabia', 'Scala', 'Octavia', 'Kamiq', 'Karoq', 'Kodiaq', 'Enyaq', 'Elroq'], badge: { code: 'SK', accent: '#15803D' } },
  { make: 'Smart', models: ['#1', '#3', 'Fortwo'], badge: { code: 'SM', accent: '#D97706' } },
  { make: 'Subaru', models: ['Crosstrek', 'Forester', 'Outback', 'Solterra'], badge: { code: 'SU', accent: '#1D4ED8' } },
  { make: 'Suzuki', models: ['Swift', 'Ignis', 'Vitara', 'S-Cross'], badge: { code: 'SZ', accent: '#DC2626' } },
  { make: 'Tesla', models: ['Model 3', 'Model Y', 'Model S', 'Model X'], badge: { code: 'TS', accent: '#E11D48' } },
  { make: 'Toyota', models: ['Aygo X', 'Yaris', 'Yaris Cross', 'Corolla', 'C-HR', 'RAV4', 'bZ4X'], badge: { code: 'TY', accent: '#DC2626' } },
  {
    make: 'Volkswagen',
    aliases: ['VW'],
    models: ['Polo', 'Golf', 'T-Cross', 'T-Roc', 'Tiguan', 'Passat', 'ID.3', 'ID.4', 'ID.5', 'ID.7', 'ID. Buzz'],
    badge: { code: 'VW', accent: '#1E40AF' },
  },
  { make: 'Volvo', models: ['EX30', 'XC40', 'EX40', 'XC60', 'XC90', 'V60'], badge: { code: 'VO', accent: '#0369A1' } },
];

function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function getVehicleMakePresets(): readonly VehicleMakePreset[] {
  return VEHICLE_MAKE_PRESETS;
}

export function findVehicleMakePreset(
  makeInput: string | null | undefined
): VehicleMakePreset | null {
  if (!makeInput?.trim()) return null;
  const norm = normalizeText(makeInput.trim());
  return (
    VEHICLE_MAKE_PRESETS.find(
      (entry) =>
        normalizeText(entry.make) === norm ||
        entry.aliases?.some((a) => normalizeText(a) === norm)
    ) ?? null
  );
}

export function getModelsForMake(makeInput: string): readonly string[] {
  return findVehicleMakePreset(makeInput)?.models ?? [];
}

/**
 * Splits a combined "Make + Model" string (such as Swiss Permis field 21 "Marque et type")
 * accurately even for multi-word makes like "Mercedes-Benz", "Land Rover", or "Alfa Romeo".
 */
export function splitKnownVehicleMakeAndModel(
  combined: string
): { make: string; model: string } | null {
  const cleaned = combined.trim().replace(/\s+/g, ' ');
  if (!cleaned) return null;
  const normCombined = normalizeText(cleaned);

  const candidates: { canonical: string; token: string }[] = [];
  for (const preset of VEHICLE_MAKE_PRESETS) {
    candidates.push({ canonical: preset.make, token: preset.make });
    for (const alias of preset.aliases ?? []) {
      candidates.push({ canonical: preset.make, token: alias });
    }
  }
  candidates.sort((a, b) => b.token.length - a.token.length);

  for (const { canonical, token } of candidates) {
    const normToken = normalizeText(token);
    if (
      normCombined === normToken ||
      normCombined.startsWith(`${normToken} `) ||
      normCombined.startsWith(`${normToken}-`)
    ) {
      const rest = cleaned
        .slice(token.length)
        .replace(/^[\s-]+/, '')
        .trim();
      return { make: canonical, model: rest };
    }
  }
  return null;
}
