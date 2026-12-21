# RADAR WATCH — V1.0

Catalogue personnel des annonces de montres Seiko vintage collectées par RADAR (Dot ChatGPT).

## Accès et utilisation

1. Dans les réglages GitHub du dépôt, **Pages → Deploy from a branch → main / (root)**.
2. Ouvrir la page GitHub Pages en HTTPS.
3. Se connecter avec le même compte e-mail/mot de passe que FOLIO (Supabase Auth).
4. Demander à RADAR une actualisation ; quand il a enregistré ses résultats, cliquer sur **Actualiser** dans la PWA.

L'application ne lance pas de recherches sur Internet, ne contacte pas les vendeurs, n'effectue pas d'achats et n'envoie pas de notifications. Le bouton « ? » fournit une commande à copier dans le Dot RADAR.

## Fonctions

- Six familles et plafonds stricts hors frais : Sportsmatic < 150 €, Lord Matic < 170 €, King Quartz < 130 €, 7005 et 7006 < 60 €, QZ < 80 €.
- Grille de photos originales des annonces lorsque disponibles, recherche et filtres, lien direct, état et contrôles, historique des prix.
- Favoris, exclusions réversibles, nouvelles annonces (non vues), baisses de prix et archives (vendues ou supprimées explicitement).
- Catalogue privé et choix synchronisés avec Supabase. L'état « À vérifier » ne garantit pas la disponibilité. Une annonce hors budget reste visible dans les favoris si elle y avait été placée.
- PWA installable depuis le navigateur sur Android et macOS. Le service worker met en cache uniquement les fichiers de l'interface, pas les réponses d'API ni les photos privées. La connexion Internet est requise pour le catalogue et les choix.

## Données

Le code utilise les trois tables déjà préparées dans le projet Supabase principal : `radar_watch_listings`, `radar_watch_choices`, `radar_watch_price_history`. Le catalogue et l'historique sont en lecture seule pour le client. Seuls les choix de l'utilisateur authentifié sont modifiables depuis l'interface. RADAR écrit le catalogue via sa connexion Supabase distincte. La clé incluse dans le client est celle de type **publishable**, et ne remplace jamais RLS. Aucun mot de passe ni aucune annonce réelle n'est dans le dépôt.

Les photos distantes peuvent ne pas être accessibles (protection anti-hotlink, expiration des URL) : l'application affiche alors « Photo indisponible » plutôt que d'inventer une image.

## Développement

Aucune dépendance externe JavaScript. Pour tester localement, lancer `python3 -m http.server 8765` depuis le dépôt et ouvrir http://localhost:8765. La connexion nécessite le compte autorisé et Internet.

## V1.1 — Assistant d'achat

- Le catalogue affiche uniquement Vinted, eBay et Leboncoin. Les annonces et choix précédemment enregistrés sur les autres plateformes ne sont pas supprimés.
- Sur Android, installer la PWA via Chrome. La cible de partage du système peut nécessiter une réinstallation de l'application après cette mise à jour. Vinted → Partager → RADAR WATCH ouvre un formulaire de demande prérempli avec le lien et/ou le texte que Vinted fournit. La cible de partage ne lit ni l'écran ni la session Vinted, et ne déclenche aucune requête vers Vinted.
- L'enregistrement de la demande exige une validation explicite. Le contenu partagé est conservé temporairement sur l'appareil par le service worker puis effacé après lecture ; le texte de la demande validée est stocké dans la table privée `radar_watch_reviews`.
- Depuis l'application, l'Assistant ou le bouton « Demander une analyse » d'une annonce permet d'ajouter un dossier. Pour une conversation, copier seulement le texte pertinent du vendeur dans le champ dédié.
- Dans « Mes dossiers », copier la commande RADAR et l'envoyer au Dot. RADAR traite les demandes non archivées en attente via sa connexion Supabase. Chaque analyse doit aussi fournir un brouillon prêt à envoyer au vendeur (questions ciblées ou offre justifiée), même si des informations manquent. Cliquer sur « Actualiser les réponses » après son retour. L'application n'invoque pas un modèle d'IA directement et n'envoie aucun message à Vinted.
- Si l'annonce n'est pas accessible avec le lien, compléter manuellement les informations. Cette version ne transmet pas les captures d'écran automatiquement.

### V1.2 — analyses dans le catalogue
Les analyses et brouillons privés sont chargés à chaque actualisation, liés à la fiche par listing_id ou par URL d’annonce sans ambiguïté (identifiant de l’article sur les plateformes reconnues). Le repère « Analyse RADAR » ouvre la fiche enrichie ; le filtre « Analysées » retrouve les annonces analysées. Les réponses et échanges précédents sont conservés dans le détail ; les dossiers archivés ne s’affichent plus dans la fiche. Une demande partagée dont l’annonce n'est pas dans le catalogue reste dans Mes dossiers.

### V1.3 — Mes trouvailles
Tout partage ou enregistrement manuel d'une demande accompagnée d'un lien hors association explicite au catalogue crée une trouvaille privée. L'onglet « Mes trouvailles » regroupe les demandes non archivées par identifiant de l'annonce ou lien exact, indépendamment des familles, budgets et plateformes de recherche. Si l'annonce existe déjà dans le catalogue, elle conserve sa fiche, ses choix et toutes ses analyses. Sinon elle possède une fiche de suivi propre, avec lien original, analyse, brouillons et messages reçus ; aucun prix, cliché ou état n'est inventé. Un bouton « Ajouter une montre » ouvre le formulaire de partage manuel. Le lien est obligatoire pour regrouper les échanges, et aucun contenu n'est envoyé automatiquement. Aucune nouvelle table ni modification des données du catalogue.

### V1.4 — discussions ChatGPT privées
Partage Android et « Ajouter une montre » enregistrent une fiche personnelle autonome dans radar_watch_dossiers, sans créer de demande RADAR. Une même clé d'annonce relie la fiche catalogue et la trouvaille personnelle. Dans toute fiche, on peut associer l'adresse privée de sa conversation ChatGPT (chatgpt.com/c/UUID ou /g/…/c/UUID, jamais /share/) et choisir une photo de couverture facultative, compressée côté client en JPEG de 512 px maximum. Les liens et les vignettes sont privés, soumis aux politiques RLS du propriétaire. La conversation elle-même et les captures de messages restent dans ChatGPT. La création d'une conversation n'est pas automatisée ; associer son URL une fois suffit. Les analyses RADAR précédentes restent disponibles.
