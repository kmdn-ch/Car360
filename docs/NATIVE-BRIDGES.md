# Bridges Natifs Android & iOS (Capacitor 8)

Car360 encapsule toutes les capacités natives mobiles derrière des contrats TypeScript stricts dans `src/native/`, garantissant une dégradation propre hors-ligne (PWA/WebView) et zéro dépendance cloud.

## 1. Plugins Capacitor officiels déjà câblés
- `@capacitor/filesystem` + `@capacitor/share` (`src/native/nativeFiles.ts`) :
  - Export natif des rappels calendrier `.ics`, des sauvegardes chiffrées `.car360backup` et des PDF déchiffrés via la feuille de partage native Android / iOS, avec **suppression immédiate** du fichier temporaire de cache après partage.

## 2. Contrats de plugins natifs optionnels (Android Kotlin / iOS Swift)

| Nom du plugin Capacitor | Rôle | Implémentation Android cible | Implémentation iOS cible |
| :--- | :--- | :--- | :--- |
| `Car360DocumentOcr` | OCR local sur photos / PDF scannés (`src/native/ocrBridge.ts`) | Google ML Kit Document Scanner + Text Recognition v2 (on-device) | Apple VisionKit (`VNDocumentCameraViewController`) + `VNRecognizeTextRequest` |
| `Car360LocalAi` | Inférence SLM locale INT4 (`src/native/localAiBridge.ts`) | MediaPipe LiteRT / Android AICore (Gemini Nano) / `llama.cpp` JNI | Apple Foundation Models / `llama.cpp` XCFramework |
| `Car360BiometricAuth` | Déverrouillage biométrique (`src/native/appLock.ts`) | Android `BiometricPrompt` + Keystore | iOS `LocalAuthentication` (FaceID / TouchID) + Keychain |

## 3. Garantie Privacy-First
- Aucun de ces bridges ne nécessite de connexion Internet pour traiter les documents de l'utilisateur.
- Tant qu'un plugin natif n'est pas installé sur un appareil, Car360 bascule automatiquement sur le socle 100 % fonctionnel : extraction PDF native (`pdfjs-dist`), parseurs déterministes (`RulesOnlyIntelligenceEngine`) et verrouillage PIN local Argon2id (`AppLockManager`).
