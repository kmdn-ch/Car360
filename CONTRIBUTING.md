# Contribuer à Car360

Merci de votre intérêt pour **Car360** ! Ce projet Open Source (MIT) vise une qualité élevée en matière de confidentialité, de fiabilité hors-ligne et d'accessibilité multilingue.

---

## Règles absolues (non négociables)

1. **Zéro donnée personnelle réelle (RGPD & nLPD)** :
   - Ne commitez **jamais** de vrais contrats, factures, permis de circulation, plaques, VIN, noms, adresses, téléphones personnels ou IBAN — même « partiellement floutés ».
   - Toutes les données d'exemple et de test dans `tests/fixtures/` doivent être **100 % synthétiques** (noms fictifs, plaques `XX 000000`, VIN factices).
2. **Zéro marque déposée ou logo tiers** :
   - N'ajoutez aucun logo d'assureur, de constructeur automobile ou d'organisme de financement dans le dépôt.
3. **Zéro dépendance réseau / télémétrie** :
   - Toute fonctionnalité doit fonctionner en mode avion strict. Aucun SDK analytics, aucune police distante CDN, aucun appel API IA cloud.
4. **Assistant sinistre déterministe** :
   - Toute logique de recommandation dans « Marche à suivre » doit être déterministe et accompagnée de tests unitaires.
5. **Internationalisation (i18n)** :
   - Aucune chaîne de texte visible en dur dans les composants UI : utilisez exclusivement les clés `i18next`.

---

## Flux de contribution

1. Lisez [docs/memory/02-architecture.md](./docs/memory/02-architecture.md) et [docs/memory/03-decisions-adr.md](./docs/memory/03-decisions-adr.md) avant un changement structurel.
2. Travaillez sur une branche dédiée (`feat/...`, `fix/...`, `docs/...`, `refactor/...`) et ciblez la branche **`test`** (toute évolution passe obligatoirement par `test` et ses builds de validation avant promotion vers `main`).
3. Suivez les commits conventionnels en anglais :
   - `feat(incident): add hail damage rule to decision engine`
   - `fix(leasing): handle zero residual value in buyout schedule`
   - `docs(privacy): clarify Argon2id backup parameters`
4. Assurez-vous que le typage strict, le lint et tous les tests unitaires passent avant d'ouvrir une Pull Request.
5. Pour toute décision d'architecture durable, proposez un nouvel ADR dans [docs/memory/03-decisions-adr.md](./docs/memory/03-decisions-adr.md).
