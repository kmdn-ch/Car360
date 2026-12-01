# Architecture de Car360

Ce document présente la vue d'ensemble publique de l'architecture **Car360**. Les spécifications détaillées et les décisions d'architecture (ADR) sont maintenues dans [docs/memory/02-architecture.md](./memory/02-architecture.md) et [docs/memory/03-decisions-adr.md](./memory/03-decisions-adr.md).

---

## 1. Vue d'ensemble du système (100 % Local-Only)

```mermaid
flowchart TB
    UI["Interface Mobile-First\nReact 19 + Tailwind CSS + i18next"]
    UI --> Onboarding["Onboarding & Garage\nMulti-véhicules"]
    UI --> Tabs["Onglets Quotidiens\nAperçu · Entretien & Pneus · Assurances · Financement · Documents"]
    UI --> IncidentUI["Onglet Marche à suivre\nSinistre & Urgences"]

    IncidentUI --> IncidentEngine["Moteur Sinistre Déterministe\n0 % LLM · 100 % testable"]
    Tabs --> Domain["Domaine Métier Pur\nSchémas Zod · Calculs Leasing · Alertes"]
    Onboarding --> Pipeline["Pipeline Extraction Locale\n3 étages"]

    Pipeline --> Stage1["1. PDF Texte / OCR Natif OS\nVision iOS · ML Kit Android · WASM"]
    Stage1 --> Stage2["2. Extraction Hybride\nParseurs Déterministes + SLM Local INT4"]
    Stage2 --> Stage3["3. Validation Humaine Obligatoire\nConfiance + Extrait Source"]
    Stage3 --> Domain

    Domain --> EncryptedDB["Base Locale Chiffrée\nSQLCipher / WebCrypto"]
    Domain --> EncryptedVault["Coffre-fort Fichiers\nAES-256-GCM"]
    EncryptedDB --- KeyMgmt["Keychain iOS / Keystore Android\n+ Biométrie optionnelle"]
    EncryptedVault --- KeyMgmt
```

---

## 2. Exemple de flux : Sinistre « Pare-brise endommagé sur un parking »

```mermaid
flowchart LR
    User["Utilisateur ouvre\nMarche à suivre"] --> Pick["Sélectionne : Pare-brise\n+ Contexte : Garé en parking"]
    Pick --> Engine["IncidentDecisionEngine"]
    Policies["Polices validées en base\n(Auto RC/Casco, Complémentaire, Assistance)"] --> Engine
    Leasing["Contrat Leasing actif\n(seuil de déclaration)"] --> Engine
    Country["Profil Pays\n(CH: 117 / EU: 112)"] --> Engine

    Engine --> Rank["Classement déterministe\n1. Casco Partielle Bris de glace (franchise min., sans malus)\n2. Option alternative si non couvert"]
    Engine --> PoliceCheck["Évaluation Police\nTiers inconnu / vandalisme / exigence contrat ?\n→ Recommandation explicite d'appeler la Police"]
    Engine --> Action["Carte d'action hors-ligne\n• Appel 1-tap assureur + n° police\n• Checklist photos / accord avant réparation\n• Alerte bailleur leasing si applicable"]
```

---

## 3. Principes directeurs

1. **Séparation stricte Domaine / UI / Natif** : `src/domain/` n'importe jamais React ni Capacitor. Toute la logique critique (décision sinistre, amortissement, alertes, validation Zod) est exécutable et testable directement sous Node/Vitest.
2. **Moteur IA interchangeable** : `DocumentIntelligenceEngine` isole l'inférence locale (Apple Foundation Models, Android AICore, MediaPipe LiteRT, `llama.cpp`, ou mode léger sans SLM).
3. **Confidentialité vérifiable** : zéro télémétrie, zéro backend, chiffrement local par défaut, sauvegarde portable chiffrée par mot de passe et purge irréversible.
