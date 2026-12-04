/**
 * Offline reference list of common European/Swiss automotive makes and popular models
 * used for form autocomplete and deterministic splitting of multi-word makes on
 * registration certificates (Permis de circulation / Carte grise).
 *
 * Strictly text-only nominative reference (zero logos, zero external calls).
 */
export interface VehicleMakePreset {
  make: string;
  aliases?: string[];
  models: readonly string[];
}

export const VEHICLE_MAKE_PRESETS: readonly VehicleMakePreset[] = [
  { make: 'Alfa Romeo', models: ['Giulia', 'Stelvio', 'Tonale', 'Junior'] },
  { make: 'Audi', models: ['A1', 'A3', 'A4', 'A5', 'A6', 'Q2', 'Q3', 'Q4 e-tron', 'Q5', 'Q8 e-tron'] },
  { make: 'BMW', models: ['Série 1', 'Série 2', 'Série 3', 'Série 4', 'Série 5', 'X1', 'X3', 'X5', 'iX1', 'i4', 'iX'] },
  { make: 'BYD', models: ['Atto 3', 'Dolphin', 'Seal', 'Seal U'] },
  { make: 'Citroën', aliases: ['Citroen'], models: ['C3', 'C4', 'C5 Aircross', 'ë-C3', 'Berlingo'] },
  { make: 'Cupra', models: ['Born', 'Formentor', 'Leon', 'Tavascan', 'Terramar'] },
  { make: 'Dacia', models: ['Sandero', 'Duster', 'Jogger', 'Spring', 'Bigster'] },
  { make: 'DS Automobiles', aliases: ['DS'], models: ['DS 3', 'DS 4', 'DS 7'] },
  { make: 'Fiat', models: ['500', '500e', '600', 'Panda', 'Tipo'] },
  { make: 'Ford', models: ['Fiesta', 'Focus', 'Puma', 'Kuga', 'Explorer', 'Mustang Mach-E'] },
  { make: 'Honda', models: ['Civic', 'Jazz', 'HR-V', 'ZR-V', 'CR-V'] },
  { make: 'Hyundai', models: ['i10', 'i20', 'i30', 'Kona', 'Tucson', 'Ioniq 5', 'Ioniq 6'] },
  { make: 'Jeep', models: ['Avenger', 'Renegade', 'Compass', 'Wrangler'] },
  { make: 'Kia', models: ['Picanto', 'Ceed', 'Niro', 'Sportage', 'EV3', 'EV6', 'EV9'] },
  { make: 'Land Rover', models: ['Defender', 'Discovery Sport', 'Range Rover Evoque', 'Range Rover Velar'] },
  { make: 'Lexus', models: ['LBX', 'UX', 'NX', 'RX', 'RZ'] },
  { make: 'Mazda', models: ['Mazda2', 'Mazda3', 'CX-30', 'CX-5', 'CX-60', 'MX-5'] },
  {
    make: 'Mercedes-Benz',
    aliases: ['Mercedes', 'Daimler'],
    models: ['Classe A', 'Classe B', 'Classe C', 'Classe E', 'CLA', 'GLA', 'GLB', 'GLC', 'EQA', 'EQB', 'EQE'],
  },
  { make: 'MG', models: ['MG3', 'MG4', 'ZS', 'HS'] },
  { make: 'MINI', models: ['Cooper', 'Aceman', 'Countryman'] },
  { make: 'Mitsubishi', models: ['Space Star', 'ASX', 'Eclipse Cross', 'Outlander'] },
  { make: 'Nissan', models: ['Micra', 'Juke', 'Qashqai', 'X-Trail', 'Ariya', 'Leaf'] },
  { make: 'Opel', models: ['Corsa', 'Astra', 'Mokka', 'Grandland', 'Frontera'] },
  { make: 'Peugeot', models: ['208', 'e-208', '2008', '308', '3008', '408', '5008'] },
  { make: 'Polestar', models: ['Polestar 2', 'Polestar 3', 'Polestar 4'] },
  { make: 'Porsche', models: ['911', 'Cayenne', 'Macan', 'Panamera', 'Taycan'] },
  { make: 'Renault', models: ['Clio', 'Captur', 'Megane E-Tech', 'Scenic E-Tech', 'Austral', 'Rafale', 'Renault 5'] },
  { make: 'SEAT', models: ['Ibiza', 'Arona', 'Leon', 'Ateca'] },
  { make: 'Škoda', aliases: ['Skoda'], models: ['Fabia', 'Scala', 'Octavia', 'Kamiq', 'Karoq', 'Kodiaq', 'Enyaq', 'Elroq'] },
  { make: 'Smart', models: ['#1', '#3', 'Fortwo'] },
  { make: 'Subaru', models: ['Crosstrek', 'Forester', 'Outback', 'Solterra'] },
  { make: 'Suzuki', models: ['Swift', 'Ignis', 'Vitara', 'S-Cross'] },
  { make: 'Tesla', models: ['Model 3', 'Model Y', 'Model S', 'Model X'] },
  { make: 'Toyota', models: ['Aygo X', 'Yaris', 'Yaris Cross', 'Corolla', 'C-HR', 'RAV4', 'bZ4X'] },
  {
    make: 'Volkswagen',
    aliases: ['VW'],
    models: ['Polo', 'Golf', 'T-Cross', 'T-Roc', 'Tiguan', 'Passat', 'ID.3', 'ID.4', 'ID.5', 'ID.7', 'ID. Buzz'],
  },
  { make: 'Volvo', models: ['EX30', 'XC40', 'EX40', 'XC60', 'XC90', 'V60'] },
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

export function getModelsForMake(makeInput: string): readonly string[] {
  const norm = normalizeText(makeInput.trim());
  if (!norm) return [];
  const found = VEHICLE_MAKE_PRESETS.find(
    (entry) =>
      normalizeText(entry.make) === norm ||
      entry.aliases?.some((a) => normalizeText(a) === norm)
  );
  return found?.models ?? [];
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

  // Match longest make/alias first to avoid partial prefixes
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
