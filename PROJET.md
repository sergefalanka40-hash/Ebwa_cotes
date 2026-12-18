# EBWA_COTES — résumé technique (pour reprendre le travail)

Cahier des charges : voir le document d'origine (21 parties). Développement en 4 phases.

## Avancement
- [x] Phase 1 : architecture, tableau de bord, création/gestion des fiches, réutilisation des listes.
- [ ] Phase 2 : élèves (nom, post-nom, sexe), import Excel, maxima avec contrôle, saisie des cotes, curseur vertical automatique, TOT1/TOT2/TG, validation, rouge sous la moitié du max.
- [ ] Phase 3 : sauvegarde/restauration, export .xlsx, impression, observations (OBS), absences (ABS).
- [ ] Phase 4 : PWA (manifest, service worker, icônes), hors connexion, optimisation Android, tests, ZIP final.

## Fichiers
- `index.html` — page unique, charge `style.css`, `js/db.js`, `js/app.js`.
- `js/db.js` — `window.DB` : open, all, get, put, del, byFiche, delByFiche (IndexedDB `ebwa_cotes` v1).
- `js/app.js` — interface (DOM construit par `h()`, jamais d'innerHTML avec des données utilisateur), routage par hash (`#/` et `#/fiche/ID`), fenêtres `modal()`.
- `style.css` — thème vert, clair/sombre, mobile d'abord.

## Modèle de données (IndexedDB)
- `fiches` : `{id, cours, classe, annee, etablissement, titulaire, listeId, maxima{p1,p2,e1,p3,p4,e2}, archive, createdAt, updatedAt}`
- `listes` : `{id, nom, classe, annee, eleves[{id, nom, postnom, sexe}], createdAt, updatedAt}` — partagée par référence entre fiches.
- `cotes` : prévu `{id: ficheId+'|'+eleveId, ficheId, eleveId, p1,p2,e1,p3,p4,e2, obs}` (index `ficheId`). Aucune donnée en Phase 1.
- `meta` : `{cle:'profil', valeur:{nom, etablissement, annee}}`.

## Décisions de la Phase 1
- Dupliquer une fiche copie les réglages et garde la même liste, sans les cotes.
- Supprimer une fiche supprime ses cotes mais conserve la liste.
- Tant que des cotes existent, la liste et les maxima d'une fiche sont verrouillés (contrôle complet prévu en Phase 2).
- Maxima par défaut : 10 / 10 / 20 | 10 / 10 / 20 (modifiables). TOT1 = P1+P2+EX1, TOT2 = P3+P4+EX2, TG = TOT1+TOT2 (jamais de moyenne).

## Points à confirmer par l'école (non décidés)
1. Signification exacte de la colonne MAX de la fiche officielle.
2. Traitement des absences (ABS) dans les totaux.
3. Notes décimales autorisées ou non.

## À faire avant la Phase 4
- Bibliothèque Excel (SheetJS) à copier dans `libs/` (pas de CDN : fonctionnement hors connexion exigé).
