# Car360

> **Application Open Source mobile-first (Android, iOS & PWA) pour la gestion quotidienne, 100 % hors-ligne et confidentielle de vos véhicules — avec extraction locale de contrats par IA légère.**

![Licence MIT](https://img.shields.io/badge/licence-MIT-blue.svg)
![Offline-First](https://img.shields.io/badge/offline--first-100%25%20local-18A96B.svg)
![Conformité](https://img.shields.io/badge/confidentialit%C3%A9-RGPD%20%26%20nLPD-0066FF.svg)
![Statut](https://img.shields.io/badge/statut-Phase%202%20%E2%80%94%20App%20hors--ligne%20fonctionnelle-18A96B.svg)

---

## Pourquoi Car360 ?

Les informations vitales d'une voiture sont éparpillées partout : permis de circulation dans la boîte à gants, polices d'assurance dans des emails, tableau d'amortissement du leasing dans un PDF, factures de garage et date du dernier changement de pneus dans des notes.

**Car360 réunit tous vos documents et le suivi quotidien de votre voiture sous un seul toit, 100 % sur votre appareil :**

1. **Onboarding guidé** : enregistrez votre véhicule (manuellement ou par scan du permis de circulation / carte grise), puis importez vos contrats.
2. **Extraction locale légère (OCR + règles + SLM on-device)** : Car360 extrait les données clés de vos contrats d'assurance, de leasing/crédit et de garanties directement sur votre smartphone, **sans jamais envoyer vos documents dans le cloud**, avec validation humaine obligatoire.
3. **Onglet « Marche à suivre » (Assistant Sinistre)** : *pare-brise fissuré sur un parking, accrochage, pneu crevé ou panne ?* Sélectionnez le sinistre : un moteur déterministe croise toutes vos polices actives, propose la meilleure couverture (franchise la plus favorable, protection bonus), affiche le numéro d'appel direct et indique s'il faut contacter la police (`117` / `112`).
4. **Assurances & Garanties** : vue consolidée multi-polices (couvertures, franchises, mensualités, exclusions, préavis de résiliation) et suivi des garanties.
5. **Leasing, Crédit & Financement** : informations contractuelles, tableau d'amortissement / valeurs de rachat, suivi du plafond kilométrique et options.
6. **Entretien, Pneus & Accessoires** : saisie manuelle rapide (appoint d'huile, services périodiques concessionnaire, réparations, accessoires), suivi des jeux de pneus été/hiver et rappels d'échéances.
7. **Coffre-fort documentaire chiffré** : tous vos PDF et photos consultables hors-ligne et exportables dans une sauvegarde chiffrée portable.

---

## Confidentialité : RGPD (UE) & nLPD (Suisse)

Car360 est conçu selon les principes **Privacy by Design & by Default** :
- **Zéro serveur, zéro compte, zéro télémétrie** : vos documents et données ne quittent jamais votre appareil.
- **IA 100 % locale** : OCR natif OS + parseurs déterministes + modèle de langage léger (SLM quantifié INT4 optionnel) exécuté sur l'appareil.
- **Chiffrement au repos & sauvegardes chiffrées** : stockage local chiffré et export portable protégé par mot de passe.
- **Contrôle total** : validation humaine des extractions, export complet (portabilité) et purge sécurisée en un clic (droit à l'effacement).

Voir [PRIVACY.md](./PRIVACY.md) et [SECURITY.md](./SECURITY.md).

---

## Architecture & Documentation

- **Architecture globale** : [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- **Schémas d'extraction documentaire** : [docs/schemas/extraction-contracts.md](./docs/schemas/extraction-contracts.md)
- **Mémoire projet & Feuille de route** : [docs/memory/README.md](./docs/memory/README.md)
  - [Vision & Périmètre](./docs/memory/01-vision-and-scope.md)
  - [Architecture Technique Cible](./docs/memory/02-architecture.md)
  - [Décisions d'Architecture (ADR)](./docs/memory/03-decisions-adr.md)
  - [Conformité RGPD & nLPD](./docs/memory/04-privacy-gdpr-nlpd.md)
  - [Contexte Actif](./docs/memory/05-active-context.md)
  - [Feuille de Route](./docs/memory/06-roadmap-progress.md)
- **Configuration Gemini / Antigravity** : [GEMINI.md](./GEMINI.md)

---

## Stack prévue

- **Frontend** : React 19, TypeScript (strict), Vite, Tailwind CSS 4, Zod, `i18next` (FR en v1, prêt pour DE/IT/EN)
- **Mobile & Hors-ligne** : Capacitor 8 (Android & iOS) + PWA
- **Stockage** : SQLite chiffré (SQLCipher) + coffre-fort fichiers AES-256-GCM
- **Intelligence documentaire locale** : extraction texte PDF native + OCR OS (Apple Vision / Google ML Kit / fallback WASM) + parseurs déterministes + adaptateur SLM on-device opt-in

---

## Contribuer & Licence

Les contributions sont les bienvenues dès l'ouverture publique du dépôt — consultez [CONTRIBUTING.md](./CONTRIBUTING.md) (en particulier la règle stricte **zéro donnée personnelle réelle** dans les fixtures et PR).

Distribué sous licence **MIT** — voir [LICENSE](./LICENSE).
