# Fixtures de test synthétiques

Ce répertoire est destiné exclusivement aux **documents et données 100 % synthétiques** utilisés pour tester les parseurs déterministes, le pipeline d'extraction locale et le moteur de décision sinistre.

## Règles strictes
- **Aucune donnée personnelle réelle** (interdiction formelle d'y déposer des PDF réels, même caviardés).
- **Aucune marque réelle obligatoire** : utilisez des entités fictives (`Assurance HelvetiaDemo`, `Leasing AlpinDemo`, `Garage Exemple SA`, plaque `XX 000000`, VIN `TEST0000000000001`).
- Chaque nouvelle fixture ajoutée pour un type de document doit être accompagnée d'un résultat attendu JSON vérifié par Vitest.
