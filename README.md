# Planning

Application de bureau pour gérer son planning my.epitech.eu : propositions selon tes règles,
semaine heure par heure, inscriptions vérifiées, notifications et rappels.

Rust + Tauri 2 pour la coque et l'accès à l'API, React 19 + Tailwind 4 pour l'interface.
Linux, Windows et macOS.

## Fonctions

- **Propositions** : activités ouvertes qui correspondent à tes règles sur 4 semaines. « S'inscrire » vérifie puis inscrit.
- **Semaine** : grille horaire (inscrites en plein, proposées en pointillés, une couleur par famille de module), liste pour 2 semaines à 3 mois, filtres par module, moment, examens, places.
- **Modules** : ceux qui ferment bientôt en premier.
- **Règles** : mots-clés, personnes suivies, exclusions, horaires. Enregistrées dans `rules.md`, lu aussi par l'agent `/planning`.
- **Paramètres** : 6 thèmes clairs et sombres (ou celui du système), transparence (Linux), notifications, rappels, actualisation.
- **Notifications** : planning modifié (ajout, retrait, horaire), nouvelles propositions, rappel avant chaque activité.
- **Recherche** : `Ctrl K` partout, sans tenir compte des accents. `?` affiche tous les raccourcis.
- Responsive : ordinateur, tablette, téléphone.

## Sécurité

- Les inscriptions sont **désactivées** sauf si l'app est lancée avec `EPIPLAN_ENABLE_WRITES=1`. Chaque inscription est d'abord simulée (dry run), puis confirmée. 5 au plus par lancement (`EPIPLAN_MAX_WRITES`), toutes notées dans `audit.jsonl`.
- Jetons dans `~/.config/epiplan/tokens.json`, lisibles par l'utilisateur seul (`0600` sous Unix).
- Seul réseau : `https://my.epitech.eu/api`. Content Security Policy stricte (aucun script externe), prototypes JS figés, permissions Tauri minimales (`core:default`, `notification:default`).
- Une seule instance à la fois : un second lancement remet la fenêtre existante au premier plan.

## Développement

```sh
npm ci
npx tauri dev            # fenêtre avec rechargement à chaud
npm run check            # types + lint + tests front + tests Rust
npx tauri build          # paquets .deb / .AppImage / .msi / .dmg selon le système
npx tauri build --no-bundle   # binaire seul : target/release/planning-app
```

| Dossier | Contenu |
|---|---|
| `crates/planning-core` | Client my.epitech.eu, règles, conseils, écritures gardées (partagé avec le serveur MCP) |
| `src-tauri` | Coque Tauri : commandes minces, plugins (notifications, instance unique, état de fenêtre) |
| `src/lib` | Logique sans interface : dates, mise en page de la grille, surveillance, erreurs, thèmes. Testée dans `logic.test.ts` |
| `src/pages`, `src/components` | Interface |

Choix du lint (`.oxlintrc.json`) : les rôles ARIA sur `<button>` (radio, switch) suivent le modèle W3C et restent autorisés.
La remise en chargement dans un effet et la dépendance `version` (déclencheur d'actualisation) sont voulues.

## Configuration

`~/.config/epiplan/` : `planning_app.json` et `rules.md` (règles), `refused.json` (activités ignorées),
`tokens.json` et `session.json` (connexion), `audit.jsonl` (journal). Les préférences d'affichage
sont dans le stockage local de la fenêtre. Connexion : `epiplan login`.
