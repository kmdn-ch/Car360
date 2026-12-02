<p align="center">
  <img src="./docs/assets/car360-logo.jpg" alt="Car360" width="240" />
</p>

<h1 align="center">Car360</h1>

<p align="center">
  <strong>Application Open Source native mobile (Android, iOS &amp; PWA) pour la gestion quotidienne, 100 % hors-ligne et confidentielle de vos véhicules — avec extraction locale de contrats (OCR + règles + SLM on-device).</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/licence-MIT-blue.svg" alt="Licence MIT" />
  <img src="https://img.shields.io/badge/offline--first-100%25%20local-18A96B.svg" alt="Offline-First" />
  <img src="https://img.shields.io/badge/confidentialit%C3%A9-RGPD%20%26%20nLPD-0066FF.svg" alt="RGPD &amp; nLPD" />
  <img src="https://img.shields.io/badge/statut-v0.1%20Open%20Source%20%C2%B7%20Android%20%26%20iOS-18A96B.svg" alt="Statut" />
</p>

---

## Pourquoi Car360 ?

Les informations vitales d'une voiture sont éparpillées partout : permis de circulation dans la boîte à gants, polices d'assurance dans des emails, tableau d'amortissement du leasing dans un PDF, factures de garage et date du dernier changement de pneus dans des notes.

**Car360 réunit tous vos documents et le suivi quotidien de vos véhicules sous un seul toit, 100 % sur votre smartphone :**

1. **Onboarding guidé** : choix du pays/devise (numéros d'urgence automatiques `117`/`17`/`110`/`112`), enregistrement du véhicule (analyse locale du permis de circulation / carte grise PDF ou saisie rapide) et import initial des contrats.
2. **Extraction documentaire locale hybride** : extraction PDF native hors-ligne (`pdfjs-dist`), parseurs déterministes (permis/carte grise, polices multi-couvertures, contrats de leasing + tableaux d'amortissement, garanties, factures), adaptateur SLM local INT4 opt-in vérifié par **SHA-256** et **validation humaine obligatoire**.
3. **Onglet « Marche à suivre » (Sinistre & Urgences)** : *pare-brise fissuré sur un parking, accrochage, crevaison ou panne ?* Un moteur **100 % déterministe** croise toutes vos polices actives, recommande la meilleure couverture (franchise la plus basse, sans impact bonus), affiche l'appel direct 1 tap, recommande d'appeler la police si nécessaire et signale le seuil de déclaration du bailleur de leasing.
4. **Contrats (Assurances, Garanties & Financement)** : multi-polices cumulables, préavis de résiliation `.ics`, garanties, contrat de leasing/crédit/comptant, tableau d'amortissement & rachat anticipé et simulateur rachat vs restitution.
5. **Entretien, Pneus & Accessoires** : saisie manuelle rapide (huile, services périodiques, freins, réparations), échéances `.ics`, jeux de roues été/hiver/4 saisons + suivi de resserrage, et accessoires.
6. **Coffre-fort chiffré & Centre RGPD/nLPD** : chiffrement local **AES-256-GCM** (clé maître non-extractible), verrouillage local **Argon2id** + hook biométrique, sauvegarde portable chiffrée `.car360backup` (**Argon2id + AES-256-GCM**), export JSON de portabilité et purge irréversible en 1 action.

---

## Télécharger les builds mobiles (Android & iOS)

Toutes les évolutions passent obligatoirement par la branche **`test`** (pré-releases de validation) avant d'être promues en release sur **`main`** :
- **Release `main` — Android (`Car360.apk`)** : https://github.com/kmdn-ch/Car360/releases/tag/apk-main
- **Release `main` — iOS (`Car360-iOS-unsigned.ipa`)** : https://github.com/kmdn-ch/Car360/releases/tag/ios-main — installable sur iPhone via **AltStore / SideStore / Sideloadly** (identifiant Apple gratuit) ou re-signable dans Xcode pour TestFlight / App Store.
- **Pré-releases de validation `test`** : https://github.com/kmdn-ch/Car360/releases/tag/apk-test (Android) et https://github.com/kmdn-ch/Car360/releases/tag/ios-test (iOS).

---

## Développement local

Prérequis : **Node.js 22+** (et JDK 21 + Android SDK 36 pour compiler l'APK localement, ou Xcode pour iOS).

```bash
npm ci
npm run dev          # Prévisualisation mobile locale (http://localhost:5173)
npm run typecheck    # Vérification TypeScript strict
npm run lint         # ESLint
npm test             # Suite Vitest (30 tests unitaires & flux UI sur fixtures synthétiques)
npm run build        # Build production + Service Worker PWA
npx cap sync         # Synchronisation Android & iOS (SPM)
```

Compiler l'APK Android en local :

```bash
cd android
./gradlew assembleDebug
```

---

## Confidentialité : RGPD (UE) & nLPD (Suisse)

- **Zéro serveur, zéro compte, zéro télémétrie, zéro CDN externe** (polices bundlées localement).
- **Durcissement natif Android & iOS** : `allowBackup="false"` / `usesCleartextTraffic="false"` (Android), `NSAllowsArbitraryLoads="false"` / `UIFileSharingEnabled="false"` (iOS) — aucune copie silencieuse ni trafic non chiffré.
- **Chiffrement au repos** : base structurée et coffre-fort documentaire chiffrés en **AES-256-GCM** + contrôle d'intégrité **SHA-256**.
- **Droits natifs** : validation humaine (exactitude), export `.car360backup` / JSON (portabilité) et purge sécurisée complète (effacement).

Voir [PRIVACY.md](./PRIVACY.md) et [SECURITY.md](./SECURITY.md).

---

## Architecture & Documentation

- **Architecture globale** : [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- **Bridges natifs Android / iOS** : [docs/NATIVE-BRIDGES.md](./docs/NATIVE-BRIDGES.md)
- **Schémas d'extraction documentaire** : [docs/schemas/extraction-contracts.md](./docs/schemas/extraction-contracts.md)
- **Mémoire projet, ADR & Feuille de route** : [docs/memory/README.md](./docs/memory/README.md)
- **Configuration Gemini / Antigravity** : [GEMINI.md](./GEMINI.md)

---

## Contribuer & Licence

Consultez [CONTRIBUTING.md](./CONTRIBUTING.md) avant d'ouvrir une Pull Request (règle stricte **zéro donnée personnelle réelle** et **zéro logo tiers**).

Distribué sous licence **MIT** — voir [LICENSE](./LICENSE).
