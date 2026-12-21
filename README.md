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
