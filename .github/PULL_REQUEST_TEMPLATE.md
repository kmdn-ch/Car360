## Résumé

- Décrivez clairement le changement et son objectif.

## Checklist obligatoire (RGPD / nLPD & Qualité)

- [ ] **Zéro PII réelle** : aucun contrat réel, nom, adresse, plaque, VIN, IBAN ou numéro de police réel dans le code, les tests ou les captures.
- [ ] **Zéro logo tiers** : aucune marque déposée d'assureur, constructeur ou bailleur.
- [ ] **100 % hors-ligne** : aucun appel réseau implicite, aucune télémétrie, aucune police CDN externe.
- [ ] **i18n** : aucune chaîne visible en dur dans les composants UI.
- [ ] **Vérifications locales au vert** : `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
- [ ] **Mémoire projet** : `docs/memory/03-decisions-adr.md` et `05-active-context.md` mis à jour si décision structurante.
