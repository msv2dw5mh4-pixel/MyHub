# V36.2 — Fiabilité des sauvegardes
À la première ouverture, le délai est réglé à 3 jours calendaires (heure de Paris) et le rappel Sauvegardes activé. Ensuite, le délai et l’activation restent modifiables. Rappel quotidien à 09:00 par défaut, heure configurable dans Notifications. Après un export, confirmer l’enregistrement réel du fichier pour remettre le compteur à zéro ; synchronisation Cloudflare nécessaire.
Le Worker V36.2 accepte les rappels sauvegarde sans expiration ; sans lui, le rappel reste compatible mais expire après 30 jours sans synchronisation. Remplacer le code Worker sans modifier D1, secrets ni cron. Les sauvegardes restent locales.
Réglages : vérifier un fichier sans restaurer, diagnostic sans écriture, historique jusqu’à 50 exports confirmés. Export cohérent dans une transaction IndexedDB ; vérification des identifiants et des compteurs. Le cache ne remplace plus un script manquant par index.html.
---
# MyHub V36.1 — Tracker 2027

- Tracker > Configuration : mettre une ligne en pause, l’archiver comme acquise ou la réactiver. Les réponses déjà enregistrées ne sont pas supprimées. Les changements de statut sont datés ; les jours hors période active ne créent pas de nouvelles attentes.
- Tracker > Semaine : grille de suivi du lundi au dimanche, navigation entre semaines et accès au jour choisi.
- Option « Inclure dans le score » indépendante du statut. Les paramètres de score et de planning continuent à s’appliquer aux anciennes réponses si on les modifie.
- Suggestions d’acquisition après 30 jours de suivi, au moins 20 réponses Oui/Non, 90 % de réussite et 90 % de couverture. Archivage uniquement sur décision manuelle.
- Bilans Construction Arc et statistiques tiennent compte de l’historique et des acquisitions. Les lignes en pause/archivées ne déclenchent plus de remplissage automatique.
- Aucune migration obligatoire ni modification du Worker Cloudflare V36.0. Exporter une sauvegarde avant déploiement. Garder la même URL GitHub Pages et vérifier la version dans Réglages.

---

# MyHub V35.2 — Fluidité

Mettre à jour à la même adresse GitHub Pages après export d'une sauvegarde JSON. Aucun changement de schéma IndexedDB, de Worker Cloudflare, de logo ni de grille des widgets. Le réglage des raccourcis est stocké dans settings (dashboard.shortcuts.v1), inclus dans les sauvegardes. Les raccourcis existants sont conservés par défaut.

- Sur un widget, utiliser le petit bouton en haut à droite pour son action dédiée. Le reste de la carte ouvre le module comme avant.
- Accueil > Modifier > Personnaliser les raccourcis, ou bouton + > Favoris > Modifier : choisir et ordonner 12 favoris au maximum. Le widget en affiche 2, 4 ou 6 selon sa taille. Les favoris des modules désactivés sont masqués sans être supprimés.
- Tracker : les habitudes manuelles planifiées aujourd'hui sont disponibles avec Oui, Non, N/A ; les autres types et habitudes automatiques restent dans le module complet. Chaque réponse est enregistrée immédiatement.
- Badgeuse : arrivée, pause, reprise et fin de journée via une fenêtre de pointage. Une journée terminée ne peut plus être écrasée ; utiliser une période manuelle pour la compléter. Le nom de temps est obligatoire et prérempli comme auparavant.
- Sport : reprendre la séance en cours ou choisir un programme. Tâches : modifier une tâche personnelle depuis le widget, créer une tâche et choisir aujourd'hui/demain/sans date. Les tâches automatiques restent gérées par leurs modules. Un lien non chargé ou hors liste active est conservé.
- Les autres boutons ouvrent les formulaires existants. Le nouvel événement depuis les raccourcis est prérempli à la date du jour ; les relations fournies au formulaire Planning sont conservées.

Le design V35.1 a été validé par Louis. Les nouveaux contrôles nécessitent une vérification sur iPhone.

--- 

# MyHub V35.1 — Minimal

Refonte graphique globale des 21 modules, de l’accueil, de la recherche et des réglages. Palette dédiée par module, affichage compact, couleurs de statut distinctes, mode clair et sombre. Aucun changement de schéma IndexedDB, de serveur Cloudflare ni de disposition de widgets enregistrée. Sauvegarder avant le déploiement et conserver la même URL.

- Sport : par défaut, un exercice à la fois, sélection directe et navigation précédente/suivante. Le mode Tous les exercices reste disponible. Le remplacement garde sa position.
- Badgeuse : temps travaillé affiché en heures, minutes et secondes.
- Notifications : les options par catégorie et la connexion Cloudflare sont accessibles dans des panneaux dépliables ; le test et la programmation restent disponibles.
- Vérification automatisée : scripts JavaScript, disposition des widgets, calculs Construction Arc, remplacement des exercices, flux Cloudflare simulé, ressources hors ligne et contraste des boutons. Rendu Safari/iPhone réel non testé.

# MyHub V35.0 — Construction Arc

Mise à jour complète depuis V34.1 : conserver le dépôt et son URL. Faire une sauvegarde JSON avant le déploiement. Remplacer les fichiers, commit/push et vérifier Réglages > Version. Activer Construction Arc dans Modules > Progression. La disposition des widgets existants reste inchangée ; ajouter le widget via Modifier sur l'accueil.

- Vision : cap annuel et huit domaines, liens vers objectifs, objectifs sportifs et projets existants.
- Équilibre : évaluation mensuelle de 0 à 10, roue de vie et réflexion personnelle.
- Régularité : calendrier Tracker, Sport et Tâches ; aucune donnée future comptée.
- Bilans : semaine ou mois, temps pointé, apprentissage et objectifs terminés.
- Stockage local dans moduleData (aucune migration IndexedDB). Les nouvelles données sont incluses dans les sauvegardes existantes. Les notifications Cloudflare et le logo Genesis sont inchangés.
- Le Tracker réutilise la configuration actuelle des habitudes pour calculer l'historique ; les réponses manquantes sont exclues du score. Les tâches du planning sportif ne sont pas comptées deux fois.
- Aucun envoi de vision, de notes ou de bilans à un service d'IA.

---

# MyHub V34.1 — Accueil personnalisable

Sur l’accueil, appuyer sur Modifier, Ajouter un widget, choisir Petit (1 colonne et 1 ligne), Long (2 colonnes et 1 ligne) ou Grand (2 colonnes et 2 lignes). Glisser la poignée sur un autre widget ou utiliser les flèches pour modifier l’ordre. Le placement s’aligne automatiquement sur la grille. Les flèches changent l’ordre de lecture, pas une position libre en pixels. Chaque modification est enregistrée localement dans IndexedDB, clé dashboard.widgets.v1. Les widgets des modules inactifs sont suspendus sans effacer leur configuration ; on peut les retirer du catalogue. Retirer un widget ne désactive pas le module correspondant. Réinitialiser ne touche qu’à la disposition.

Les cartes ouvrent leur module, les raccourcis permettent notamment de créer une tâche et d’ouvrir directement la badgeuse, le Tracker ou le sport. Les listes sont des aperçus ; pour modifier une donnée ouvrir le module dédié. La disposition initiale comprend Badgeuse, Tracker, Tâches, Sport, Raccourcis et Sauvegardes. Les autres cartes sont disponibles via le catalogue des widgets. Le logo Genesis et les notifications Cloudflare sont conservés sans changement. Aucun changement de version de base (21).

# MyHub V34.0.1 — Identité Genesis

Nouvelle icône de l’écran d’accueil, en vert futuriste. Aucun changement de données, de modules ou de configuration Cloudflare. iOS peut conserver l’ancienne icône sur les installations existantes. Ne pas supprimer l’application sans sauvegarde vérifiée.

# MyHub V34.0 — Centre de notifications

Le Worker Cloudflare V34 doit être déjà installé (table notification_rules et déclencheur planifié). Aucun changement du Worker n'est nécessaire si le test Cloudflare fonctionne et le Worker V34 a été déployé. Aucun changement de schéma IndexedDB (version 21) ; le rappel général et le jeton local sont conservés.

Dans Notifications, activer les catégories souhaitées puis enregistrer. Elles sont désactivées par défaut. Les horaires sont en heure de Paris. Les tâches ouvertes à échéance datée reçoivent un rappel par tâche : préavis, jour même, puis chaque jour de retard, selon les options. Les modules masqués (hors centre lui-même) sont suspendus. Une tâche générée par un autre module peut recevoir à la fois un rappel de tâche et un rappel spécialisé. Le sport concerne les séances des programmes planifiés ; la badgeuse rappelle uniquement les journées ouvertes à l’heure choisie ; les anniversaires suivent le préavis de la fiche. Le Tracker permet deux horaires distincts quotidiens. La sauvegarde suit le délai dans Réglages, 14 jours par défaut.

Le planning des échéances est recalculé en ouverture, après les écritures locales, en retour de connexion et une fois par minute en premier plan. Cloudflare conserve les messages, dates, horaires, identifiants pseudonymisés et abonnements nécessaires, dont les noms complets de tâches si activés, et les noms d’autres modules si explicitement sélectionnés. Les fichiers de sauvegarde et le reste de la base ne sont pas envoyés. Les règles datées expirent après 30 jours sans synchronisation ; celles du Tracker persistent. Toute modification hors ligne nécessite une nouvelle synchronisation avant effet. Masquer le centre ne désactive pas les rappels. Le serveur déduplique chaque règle par date et limite le débit ; il ne garantit pas la livraison iOS.

Tests automatisés : construction des huit catégories, annulation et changements de date, confidentialité, identifiants stables, ancien flux de connexion et test, compatibilité du Worker. Essai iPhone réel à effectuer.

# MyHub V33.10.1 — Validation du jeton

Feedback directement sous le bouton, format complet ou valeur seule acceptés, progression visible, touche Entrée. Aucune modification du schéma IndexedDB ou du Worker.

# MyHub V33.10 — Notifications Cloudflare & sauvegardes

Activer le module Rappel MyHub, ouvrir depuis l’icône iPhone, saisir uniquement MYHUB_ACCESS_TOKEN, vérifier le jeton, choisir l’heure et les jours, activer les notifications, puis lancer un test Cloudflare. Le rappel automatique nécessite un interrupteur actif et un enregistrement confirmé. Le jeton reste dans localStorage de l’appareil et n’est pas inclus dans les exports IndexedDB. Toutes les autres données restent locales. Cloudflare conserve uniquement les abonnements Web Push et leur programmation. L’ancien minuteur local est supprimé. Masquer le module ne coupe pas un rappel serveur : désactiver et enregistrer avant de le masquer. La base IndexedDB et son schéma ne changent pas. Les sauvegardes manuelles utilisent le nom Save My Hub - JJ-MM-AAAA.json ; les sauvegardes de sécurité avant restauration gardent leur nom distinct.

# MyHub V33.9.3 — Sport : remplacement à la même position

Pendant une séance de musculation, le nouvel exercice remplace l’ancien à son emplacement exact, sans déplacer les autres exercices. Un ajout simple continue de s’insérer à la fin. Une confirmation protège les séries et notes déjà renseignées sur l’exercice à remplacer. Le programme d’origine et les autres données ne sont pas modifiés. Le design V33.9.2 et le schéma IndexedDB sont conservés.

# MyHub V33.9.2 — Stabilisation des thèmes

Correction des feuilles de style et palette commune chargée en dernier. Aucun changement de schéma IndexedDB.

# MyHub V33.9 — Tâches, Dashboard et Modules

Cette version termine l’harmonisation des trois écrans centraux autour du langage visuel sombre, multicolore et sans violet dominant.

# MyHub V33.8 — Langage visuel commun des modules

Cette version harmonise Badgeuse, Sport, Tracker et Réglages autour d’une base sombre commune. Le cyan devient l’identité générale de MyHub, tandis que chaque module conserve une couleur propre et que les statuts restent multicolores.

# MyHub V33.6 — Modules progressifs

MyHub fonctionne désormais avec un noyau réduit et une bibliothèque de modules activables à la demande. Désactiver un module ne supprime aucune donnée.

# MyHub V33.5 — Badgeuse rétroactive

La Badgeuse accepte maintenant jusqu’à trois périodes de travail par jour. Une journée passée peut être créée depuis l’historique et une journée déjà terminée peut recevoir une période supplémentaire. Les noms sont obligatoires et les chevauchements sont bloqués.

# MyHub V33.4 — Mises à jour intégrées

MyHub dispose maintenant de son propre mécanisme de détection et d’installation des nouvelles versions. `version.json` sert de source de vérité distante et est toujours demandé sans cache. Les Réglages affichent la version installée et la dernière version disponible, avec un bouton de mise à jour lorsque nécessaire.

# MyHub V33.3.1 — Badgeuse : période manuelle

Ajout de la possibilité d’insérer manuellement une période de travail oubliée, sur la journée en cours ou sur une journée passée. La période rejoint automatiquement les cumuls de la Badgeuse.

# MyHub V33.3 — Badgeuse

Ajout d’un module professionnel indépendant pour pointer l’arrivée, les pauses, les reprises et le départ. La Badgeuse calcule le temps travaillé quotidien, hebdomadaire et mensuel, permet de nommer chaque temps et de corriger l’historique.

# MyHub V33.2.1 — Mise à jour PWA renforcée

Cette version reprend intégralement V33.2 et ajoute un mécanisme plus robuste de mise à jour sur iPhone : cache-busting du fichier principal, Service Worker enregistré avec `updateViaCache: "none"`, vérification explicite des mises à jour et rechargement automatique unique lors du changement de contrôleur.

# MyHub V33.2 — Tâches cliquables & dossiers

Cette version améliore le module Tâches : les cartes de tâches personnelles sont directement cliquables pour les modifier et les tâches peuvent être organisées dans des dossiers persistants, avec création, filtrage, renommage et suppression sécurisée.

# MyHub V33.1 — Version dans les Réglages

Cette mise à jour ajoute une source unique de version (`js/core/version.js`) afin que le numéro affiché dans les Réglages et celui inscrit dans les sauvegardes restent cohérents.

Dernier changement : ajout de l'encart « Version de MyHub », de la date de mise à jour, du résumé du dernier push et d'une fenêtre « Voir les nouveautés ».

# MyHub V33 — Fiabilité & Notifications

Version de consolidation basée sur l’audit de la sauvegarde réelle MyHub.

## Changements
- nouveau module 🔔 Rappel MyHub : activation, heure, jours, tous les jours et bouton de test ;
- socle Service Worker prêt pour un futur Web Push ;
- réparation automatique des dates incohérentes Objectifs / Projets ;
- normalisation des distances Sport et nettoyage de références cassées ;
- détection des séances de musculation restées ouvertes plus de 12 h ;
- tâches récurrentes Objectifs et Sport générées seulement à 7 jours ;
- nouvelle vue Tâches « Automatiques » et séparation des tâches personnelles à venir ;
- actions récurrentes Objectifs avec durée estimée pour alimenter automatiquement les objectifs en heures lorsqu’ils ne sont pas déjà pilotés par Apprentissage ;
- Tracker ouvert par défaut sur ⭐ Essentiel et audit des lignes peu utilisées ;
- Repas ouvre désormais directement la Bibliothèque.

### Notifications iPhone
Le bouton de test utilise une vraie notification système. Le rappel horaire local fonctionne lorsque MyHub reste actif/en arrière-plan. Pour garantir un déclenchement avec l’app complètement fermée, un petit backend Web Push reste nécessaire ; le Service Worker V33 contient déjà les handlers `push` et `notificationclick`.

# MyHub V32 — Organisation, Tâches & Objectifs

Cette version remet de l'ordre dans la page Modules et consolide le lien Objectif → Tâches.

Principaux changements :
- modules regroupés par grandes familles d'usage ;
- vues Tâches simplifiées : À traiter, À venir, Sans date, Liées, Terminées ;
- priorités Haute / Normale / Basse ;
- filtre des tâches par source et par objectif ;
- création d'une tâche directement depuis un objectif ;
- prochaines tâches visibles dans la fiche Objectif ;
- le module Cadeaux reste prévu pour une version ultérieure.

# MyHub V31 — Location

Nouveau module de gestion des 3 tonneaux en location : planning, réservations, locataires, prix, cautions, photos avant/après, pièce d'identité et tableau de bord annuel.

La base IndexedDB passe en version 21 avec les stores `rentalBarrels` et `rentalBookings`.

# MyHub V30.5 — Correctif records Course à pied

- Les records relisent désormais correctement les anciennes et nouvelles structures de distance.
- Toute activité libre Course à pied terminée peut alimenter les records.
- Ajout de Meilleure allure et Plus longue sortie, calculées sur toutes les courses.
- Les records 1 km, 5 km, 10 km et semi restent des records de distance de référence.
- Les objectifs Course utilisent aussi la distance normalisée.

# MyHub V30.4 — Correctifs Tâches liées

- Modification des tâches existantes via la modale robuste.
- Les tâches terminées restent modifiables.
- Création d'une tâche depuis un bien Entretien corrigée.
- Le bien est prélié automatiquement à la nouvelle tâche.

# MyHub V30.3 — Correctif modification des tâches

- Le bouton Modifier ouvre maintenant la modale robuste utilisée depuis V28.2.
- Les tâches terminées non-système restent modifiables.
- Le bouton Demain reste masqué pour une tâche terminée.

# MyHub V30.2 — Correctif recherche Repas

# MyHub V30.1 — Correctif recherche Repas + Plat aléatoire

# MyHub V30 — Sport unifié

# MyHub V29 — Refonte visuelle Repas & Courses

# MyHub V28 — Repas & Courses

MyHub est une PWA locale : l'application est servie comme site statique, tandis que les données personnelles restent dans IndexedDB sur l'appareil.

## V28

### Repas
- bibliothèque initiale de 100 repas modifiables ;
- cuisines italienne, asiatique et classique ;
- nombreux plats à base de poulet, bœuf haché, crevettes et pâtes ;
- recherche et filtres ;
- favoris ;
- modification directe des recettes de la bibliothèque ;
- bouton de réinitialisation pour les 100 recettes d'origine ;
- ajout de nouveaux repas ;
- planning hebdomadaire midi / soir ;
- génération automatique de la liste de courses à partir des repas planifiés.

### Courses
- ajout manuel d'articles ;
- quantités, unités, rayons et notes ;
- regroupement par rayon ;
- cases à cocher ;
- filtres À acheter / Pris / Tout ;
- suppression des articles terminés ;
- liste générée depuis Repas sans supprimer les articles ajoutés manuellement.

### Intégrations
- Dashboard ;
- recherche globale ;
- ajout rapide ;
- sauvegarde/restauration MyHub.

## Données

IndexedDB : version 20.

Nouveaux stores :
- `meals`
- `mealPlans`
- `shoppingItems`

Les données ne sont pas stockées dans le dépôt GitHub.


## V28.1 — Hotfix Tâches

- création de tâche rendue indépendante des modules liés ;
- lecture tolérante des objectifs, projets, biens, personnes, aquariums et plantes ;
- retour visuel pendant l'enregistrement ;
- message d'erreur explicite si IndexedDB refuse l'écriture ;
- meilleure gestion des changements de version IndexedDB ;
- aucun changement de schéma : DB version 20 conservée.

## V36.0 — Progression
- Construction Arc > Bilans : dernière semaine terminée, mois ou année, indicateurs par module actif et comparaison sur durée comparable. Les N/A comptent comme saisie, pas comme réussite. Les habitudes manuelles sans date de création ne sont pas assimilées à des oublis.
- Conseils fondés sur les données locales : tâches en retard, saisies Tracker manquantes, planning sportif à vérifier, échéances et jalons d'objectifs. Les échéances d'objectifs liées à des tâches, actions ou jalons ne sont pas modifiées automatiquement. Les changements proposés restent modifiables avant validation. Historique local et annulation protégée si la donnée n'a pas changé.
- Notifications : catégorie Bilan hebdomadaire, lundi 08:00 Paris par défaut lorsque Construction Arc est actif. Horaire et jour personnalisables. Test dédié. Rapport agrégé optionnel ; si l'app n'a pas synchronisé récemment, un rappel générique reste programmé.
- Mise à jour : sauvegarder MyHub, déployer d'abord le Worker V36 dans le Worker Cloudflare existant (conserver D1, secrets, Cron et domaine), puis remplacer les fichiers du site GitHub Pages par le ZIP complet. Pas de changement de schéma SQLite/IndexedDB. Ouvrir MyHub, vérifier V36.0, activer Construction Arc, synchroniser puis tester le rappel weekly depuis Notifications.
