# Journal des versions

## 0.2.1 — 2026-10-31

Audit qualité.

- Accessibilité : tous les thèmes respectent le contraste WCAG AA (4,5:1) pour le texte. Le focus clavier entre dans les panneaux et fenêtres, y reste avec Tab, et revient à sa place à la fermeture. La palette suit le modèle combobox du W3C.
- Erreurs en français avec la marche à suivre (connexion perdue, session expirée, activité complète…). Écran « Réessayer » si les règles ne peuvent pas être lues au démarrage.
- Une seule instance de l'app : plus de notifications en double. Taille et position de la fenêtre retenues.
- La ligne « maintenant » de la grille avance, et « aujourd'hui » change à minuit.
- 13 tests de l'interface (Vitest), lint (oxlint, clippy) sans avertissement, README.

## 0.2.0 — 2026-10-31

- 6 thèmes clairs et sombres, ou celui du système. Transparence sous Linux.
- Notifications : planning modifié, nouvelles propositions. Rappels avant chaque activité.
- Page Paramètres. Recherche `Ctrl K`, raccourcis clavier, aide `?`.
- Filtres avancés de la semaine. Interface responsive (ordinateur, tablette, téléphone).
- Sécurité : Content Security Policy stricte, permissions minimales. Compatibilité Windows et macOS du cœur.

## 0.1.0 — 2026-10-27

- Réécriture en Rust + Tauri + React de l'app Python : Propositions, Semaine, Modules, Règles.
