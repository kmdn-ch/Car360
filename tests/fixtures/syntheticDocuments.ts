/**
 * Strictly 100% synthetic document fixtures (ZERO real PII, ZERO real brands).
 */

export const SYNTHETIC_CH_REGISTRATION_TEXT = `
PERMIS DE CIRCULATION — CONFÉDÉRATION DÉMO
01 Plaque : VD 900123
18 N° matricule : 123.456.789
21 Marque et type : AlpinDemo Tourer 200 Hybrid
23 N° de châssis : TEST0000000000101
26 Couleur : Gris métallisé
36 1ère mise en circulation : 15.03.2024
37 Cylindrée : 1998 cm3
76 Puissance : 145 kW
Carburant / Énergie : Hybride essence/électrique
`;

export const SYNTHETIC_FR_CARTE_GRISE_TEXT = `
CERTIFICAT D'IMMATRICULATION (CARTE GRISE)
A Immatriculation : AB-123-CD
B 1ère mise en circulation : 22/09/2025
D.1 Marque : CityDemo
D.3 Modèle : Compact E-Line
E Numéro de châssis : TEST0000000000202
P.1 Cylindrée : 0 cm3
P.2 Puissance : 150 kW
P.3 Énergie : Électrique
`;

export const SYNTHETIC_INSURANCE_POLICY_TEXT = `
POLICE D'ASSURANCE AUTOMOBILE — DÉMO
Assureur : Assurance AlpinDemo SA
N° de police : MOT-99001122
Carte verte : CH/099/MOT-99001122
CGA MOT 2026.01
Période : du 01.01.2026 au 31.12.2027
Délai de résiliation : 3 mois avant échéance
Prime annuelle : CHF 1'920.00
Paiement : Mensuelle
Centrale sinistre 24/7 : +41 800 000 111
Urgences étranger : +41 44 000 01 11
Email sinistres : claims@alpindemo.invalid

Couvertures incluses :
Responsabilité civile : CHF 100'000'000, Franchise CHF 0.–, Bonus protégé
Casco partielle : Franchise CHF 200.–
Bris de glace plus (pare-brise et phares) : Franchise CHF 200.–
Dommages de parc : Illimités, Franchise CHF 0.–, Rapport de police obligatoire
Casco complète (Collision) : Franchise CHF 500.–, Protection de bonus incluse
Négligence grave : Incluse

Exclusions explicites :
Assistance dépannage : Exclue
Protection juridique : Non couverte
`;

export const SYNTHETIC_LEASING_CONTRACT_TEXT = `
CONTRAT DE LEASING AUTOMOBILE — DÉMO
Bailleur : Leasing AlpinDemo Finances SA
N° de contrat : LSG-2026-8844
Concessionnaire : Garage Exemple Lausanne SA
Tél. service clients : +41 58 000 05 55
Email : leasing@alpindemo.invalid
Signature : 10.01.2026
Début du leasing : 01.02.2026
Fin du leasing : 31.01.2030
Durée : 48 mois
Prix net du véhicule : CHF 48'000.00
1er loyer : CHF 4'000.00
Caution : CHF 500.00
Redevance mensuelle : CHF 680.00
Taux nominal : 4.25 %
Taux annuel effectif : 4.35 %
Valeur résiduelle : CHF 18'000.00
Kilométrage annuel : 20'000 km
Km excédentaire : CHF 0.35 / km
Préavis de résiliation anticipée : 30 jours
Seuil de déclaration sinistre : CHF 1'000.00
Options incluses : Pack Hiver, Attelage amovible, Extension service

Tableau d'amortissement et valeur de rachat anticipée (CHF)
Mois | Date | Capital restant | Valeur de rachat
1 | 01.03.2026 | 43'475.00 | 44'344.50
12 | 01.02.2027 | 37'500.00 | 38'250.00
24 | 01.02.2028 | 30'800.00 | 31'416.00
36 | 01.02.2029 | 24'100.00 | 24'582.00
48 | 01.02.2030 | 18'000.00 | 18'000.00
`;

export const SYNTHETIC_MAINTENANCE_INVOICE_TEXT = `
FACTURE D'ENTRETIEN PÉRIODIQUE
Garage : Atelier Exemple SA
Date : 18.10.2026
Kilométrage : 42'500 km
Objet : Service périodique 40'000 km et appoint d'huile
- Vidange huile moteur 0W-30 synthétique (5.2 L)
- Remplacement filtre à huile et filtre habitacle
- Contrôle freins et pression pneus
Total TTC : CHF 485.50
`;

export const SYNTHETIC_WARRANTY_TEXT = `
CERTIFICAT D'EXTENSION DE GARANTIE
Extension de garantie constructeur + batterie haute tension
Prestataire : AlpinDemo Mobility SA
Début : 15.03.2024
Fin : 14.03.2029
Plafond : 160'000 km
Couverture : Groupe motopropulseur, électronique et batterie haute tension
`;

function escapePdfLiteral(str: string): string {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7E]/g, ' ');
}

/**
 * Generates a minimal, valid in-memory PDF 1.4 binary containing the given ASCII text lines.
 * Allows testing Mozilla pdfjs-dist binary extraction without committing any PDF assets.
 */
export function buildMinimalSyntheticPdfBytes(lines: string[]): Uint8Array {
  const textOps = lines
    .map((line, i) => {
      const y = 760 - i * 16;
      return `BT /F1 11 Tf 40 ${y} Td (${escapePdfLiteral(line)}) Tj ET`;
    })
    .join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${textOps.length} >>\nstream\n${textOps}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    const off = offsets[i] ?? 0;
    pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}
