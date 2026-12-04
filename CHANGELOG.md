# Changelog

All notable changes to this project are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.2.1] - 2026-12-02

### Changed

- Sur les messages suivants, le modèle conserve désormais le titre exact (`KEEP`) par défaut. Il ne propose un remplacement (`TITLE: ...`) qu'en cas de changement clair du sujet principal ; une réponse mal formée conserve le titre.
- Les follow-ups, sous-tâches et détails d'implémentation ne sont plus considérés comme un changement de sujet.

## [1.2.0] - 2026-12-02

### Changed

- Le titrage raisonne sur la conversation, pas sur le dernier échange : le modèle reçoit jusqu'à 8 messages utilisateur (300 caractères chacun), la dernière réponse de l'agent (1200 caractères) et le titre courant.
- Consigne renforcée contre le détail : nommer le sujet d'ensemble, pas l'étape en cours, sans nom de fichier, identifiant ni code d'erreur.
- Le modèle est invité à conserver le titre courant quand il décrit encore la conversation, ce qui évite un renommage à chaque tour.

## [1.1.0] - 2026-12-02

### Added

- Le titre est régénéré à chaque nouveau message utilisateur, à partir de la dernière réponse de l'agent et du nouveau message, pour rester cohérent avec la conversation.
- Le titre écrit est persisté dans une entrée de session dédiée : après `/reload` ou `/resume`, l'extension distingue encore son titre d'un nom choisi à la main.
- Un nom défini via `/name` ou `--name` n'est jamais écrasé. Vider le nom relance l'auto-titrage.
- Un échec de titrage (modèle indisponible, réponse vide) affiche un avertissement une fois par session au lieu de rester silencieux.

### Changed

- Seule la dernière requête de titrage en cours peut renommer la session ; les réponses obsolètes sont ignorées.
- L'aperçu envoyé au modèle est borné (800 caractères par message utilisateur, 2000 pour la réponse de l'agent).
- Titres visés à 35 caractères : la consigne reste une limite dure dans le prompt système, mais un titre un peu plus long n'est plus tronqué. Seul un titre dépassant 80 caractères est ramené à une frontière de mot.

### Notes

- Une session nommée par la 1.0.x n'a pas d'entrée d'état : son titre est considéré comme choisi à la main et n'est plus rafraîchi.

## [1.0.1] - 2026-07-21

### Changed

- Suppression des marqueurs ANSI de couleur dans la notification de nom de session.

## [1.0.0] - 2026-07-21

### Added

- MIT license file.
- npm version and license badges in README.

## [0.1.0] - 2026-07-21

### Added

- Extension that automatically names a Pi session from its first user prompt.
- Automatic selection of the cheapest available model.
- Non-blocking title generation (fire-and-forget).
- Language-aware titling: the title is generated in the same language as the prompt.
- Customizable extra guidance via `PI_AUTO_TITLE_PROMPT` environment variable.
- Notification on rename with title, model name, and elapsed time.
- Notification on rename showing title, model name, and duration.
