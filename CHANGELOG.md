# Journal des versions

## Prochaine version

- Nouvelle apparence « calendrier pro » : la grille Semaine et une vraie vue Mois sont dessinées par SVAR React Calendar (MIT). Blocs arrondis teintés de la couleur du module avec une barre à gauche, propositions en pointillés, ligne « maintenant » rouge, colonne du jour teintée.
- Vue Mois : le mois entier (6 semaines) d'un coup, l'heure de début devant chaque activité, un clic sur un numéro de jour ouvre sa semaine. `←` / `→` passent de mois en mois.
- Thèmes sombres uniquement : 13 au choix, avec une courte description chacun. Nouveaux : Catppuccin Macchiato, Gruvbox, Dracula, Rosé Pine, GitHub Dark, One Dark, Solarized Dark, Everforest, Kanagawa, Monokai Pro. Les couleurs officielles trop sombres pour être lues sont légèrement éclaircies.
- Les thèmes clairs (Tokyo Night Day, Catppuccin Latte) et le mode « Système » sont retirés : un thème enregistré qui n'existe plus revient à Tokyo Night.
- Emploi du temps des personnes suivies : dans Règles, « Emplois du temps visibles » permet de cocher qui ; dans Semaine, « Planning de … » affiche ses activités (semaine, 2 semaines ou mois), avec « avec toi » sur celles que vous partagez. L'intranet refuse le planning d'un autre étudiant et les inscrits des autres cursus (403) : il est reconstitué à partir des listes d'inscrits de ton cursus et semestre. Comme les listes d'inscrits, il reste dans l'app : jamais enregistré, ni écrit dans rules.md, ni envoyé à l'agent.
- Promotions suivies : dans Règles, ajoute une promotion (« 2029 », ou « MSC:2027 » pour un autre cursus) ; dans Semaine, « Promotion 2029 » affiche toutes les activités des modules de cette promotion (filtre `promotions` de l'intranet), avec « avec toi » sur celles que tu partages. Qui y est inscrit n'est pas lisible hors de ton cursus (403).
- Test de contraste : tous les thèmes sont vérifiés automatiquement (texte à 4,5:1 minimum sur chaque fond).

## 0.2.3 — 2026-11-01

- Chaque personne suivie a sa propre couleur, la même partout (grille, listes, fiche, Règles).
- Grille : les blocs assez hauts affichent les prénoms (« Prénom, Prénom et Prénom »), les petits gardent les pastilles.
- Fiche d'activité : « Personnes que tu suis » en grandes cartes avec leur heure de passage, puis « Autres inscrits ». Bouton « Suivre » / « Ne plus suivre » sur chaque nom.
- Créneaux remplis dans l'ordre (soutenances…) : seuls les créneaux du premier horaire encore libre sont proposés, les suivants apparaissent en pointillés. La vérification le détecte avant l'inscription, au lieu de l'erreur « HTTP 409: You must fill the current slot block… ».
- Barre latérale : liste des personnes suivies et nombre d'activités communes sur 4 semaines. Un clic filtre la semaine sur cette personne, un second clic retire le filtre.
- Règles : les noms gardent leur écriture (plus de mise en minuscules), sans doublon quelle que soit l'orthographe.
- Plus rapide : ouvrir une fiche ou s'inscrire n'attend plus le chargement des personnes suivies, chaque activité n'est demandée qu'une fois par actualisation, et la même semaine n'est plus téléchargée plusieurs fois de suite (cache de 30 s, vidé par `Ctrl R` et après chaque inscription).
- Changer de page, revenir à une semaine déjà vue ou rouvrir une activité ne recharge plus rien jusqu'à la prochaine actualisation. Après une actualisation, l'ancien affichage reste visible pendant le chargement.
- Semaine : la période d'avant et celle d'après se chargent en arrière-plan, `←` / `→` sont instantanés (jusqu'à « Mois »).
- Le dernier planning, les propositions et les modules sont gardés sur le disque : ils s'affichent dès le lancement, puis se mettent à jour. Hors ligne, ils restent affichés avec « Pas à jour (chargé à 14:32) ». Les listes d'inscrits ne sont jamais enregistrées.
- Propositions : « S'inscrire » sur une activité qui chevauche une de tes inscriptions (ex. Bootstrap et Kick-off de my_sudo) ouvre la fiche avec la question « T'inscrire quand même ? », au lieu de refuser.
- Requêtes en parallèle : les personnes suivies se chargent 6 activités à la fois (40 activités : 3,2 s → environ 1 s), une semaine envoie ses 2 requêtes ensemble, et ouvrir une fiche n'attend plus qu'une autre page ait fini de charger. Un jeton expiré n'est renouvelé qu'une fois, même si plusieurs requêtes le découvrent en même temps.
- Binaire release 2 fois plus petit (24 → 11 Mo).
- Plus solide : une erreur inattendue dans une commande ne bloque plus toutes les suivantes jusqu'au redémarrage.
- Tests des inscriptions et désinscriptions (simulation, interrupteur, budget, journal, refus, créneaux, chevauchements) sans réseau et sans toucher à `~/.config` : 65 tests au total.

## 0.2.2 — 2026-11-01

- Fiche d'activité : liste des inscrits, les personnes suivies en tête et surlignées, ton créneau et celui des autres pour les activités à créneaux, recherche par nom.
- Personnes suivies visibles partout : contour et initiales dans la grille, « avec Prénom et Prénom » dans la liste, filtre « Avec des personnes que je suis ».
- Propositions : les activités ouvertes où une personne suivie est inscrite sont proposées, même sans mot-clé.
- Ces noms restent dans l'app : ils ne sont jamais envoyés au serveur MCP ni à l'agent.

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
