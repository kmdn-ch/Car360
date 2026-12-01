# Politique de sécurité — Car360

La protection des documents sensibles stockés localement dans Car360 est une priorité absolue.

## Principes de sécurité visés
- **Stockage local chiffré** : base de données locale chiffrée (SQLCipher / couche WebCrypto) et coffre-fort de pièces jointes chiffré en AES-256-GCM.
- **Protection des clés** : stockage des clés maîtresses via Android Keystore / iOS Keychain (et verrouillage biométrique optionnel).
- **Sauvegardes portables sécurisées** : dérivation de clé robuste (Argon2id) + chiffrement authentifié AES-256-GCM.
- **Intégrité des modèles IA locaux** : vérification cryptographique SHA-256 obligatoire avant chargement d'un pack modèle téléchargé en opt-in.
- **Zéro fuite dans les journaux** : aucune donnée contractuelle, texte OCR ou clé ne doit apparaître dans les logs de production.

## Signaler une vulnérabilité
Merci de **ne pas ouvrir d'issue publique** pour une faille de sécurité active (chiffrement, fuite mémoire, exfiltration, contournement de verrouillage).

Utilisez **GitHub Security Advisories** (*Security → Report a vulnerability*) sur le dépôt `kmdn-ch/Car360` en incluant :
1. Une description claire de la vulnérabilité et de son impact.
2. Les étapes minimales pour la reproduire (avec des données strictement fictives).
3. La plateforme concernée (Android, iOS, PWA) et la version.

Nous accusons réception dès que possible et publions un correctif coordonné avec mention (si souhaitée) du rapporteur.
