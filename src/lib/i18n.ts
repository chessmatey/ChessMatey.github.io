/**
 * Small, honest i18n: the navigation, the "More" hub and the new settings sections are translated
 * into Spanish, French and German. The rest of the site is English only for now, and falls back to
 * English for any key that is missing. Translations are written by hand, not machine-checked by a
 * native speaker; corrections are welcome.
 */
import { useSettings, type Lang } from './settings'

type Dict = Record<string, string>

const en: Dict = {
  'nav.play': 'Play', 'nav.computer': 'Computer', 'nav.puzzles': 'Puzzles', 'nav.learn': 'Learn',
  'nav.ranks': 'Ranks', 'nav.friends': 'Friends', 'nav.more': 'More',
  'more.title': 'Everything else', 'more.subtitle': 'Tools, challenges and ways to get better.',
  'more.missions': 'Daily missions', 'more.missions.d': 'Three small goals a day for bonus XP.',
  'more.clubs': 'Clubs', 'more.clubs.d': 'Join or start a club with its own member leaderboard.',
  'more.tournaments': 'Tournaments', 'more.tournaments.d': 'Knockout brackets for 4, 8 or 16 players.',
  'more.battle': 'Puzzle battle', 'more.battle.d': 'Same puzzles, three minutes, higher score wins.',
  'more.archive': 'Game archive', 'more.archive.d': 'Search, filter and bookmark your games.',
  'more.stats': 'Statistics', 'more.stats.d': 'Results by colour, time control and how you win.',
  'more.practice': 'Practise mistakes', 'more.practice.d': 'Replay positions where you went wrong.',
  'more.editor': 'Board editor', 'more.editor.d': 'Set up any position and play it against the computer.',
  'more.openings': 'Opening explorer', 'more.openings.d': 'Browse lines and the ideas behind them.',
  'more.trainer': 'Opening trainer', 'more.trainer.d': 'Repeat well-known lines from memory; they come back when due.',
  'more.analysis': 'Game analysis', 'more.analysis.d': 'Quick engine evaluation of any game.',
  'more.review': 'Game review', 'more.review.d': 'Move-by-move coach: brilliant moves, mistakes and accuracy.',
  'more.clock': 'Chess clock', 'more.clock.d': 'A tap clock for over-the-board games.',
  'more.moderation': 'Moderation', 'more.moderation.d': 'Reports and suspensions (admins only).',
  'settings.language': 'Language', 'settings.language.hint': 'Applies to menus and the More page; the rest is still English.',
  'settings.privacy': 'Privacy', 'settings.notifications': 'Notifications',
  'settings.show_online': 'Show when I am online', 'settings.show_stats': 'Show my statistics on my profile',
  'settings.allow_challenges': 'Who can challenge me', 'settings.allow_messages': 'Who can message me',
  'settings.everyone': 'Everyone', 'settings.friends': 'Friends only', 'settings.nobody': 'Nobody',
  'settings.notify_friend_requests': 'Friend requests', 'settings.notify_challenges': 'Game challenges',
  'settings.notify_messages': 'Messages', 'settings.notify_achievements': 'Achievements',
}

const es: Dict = {
  'nav.play': 'Jugar', 'nav.computer': 'Ordenador', 'nav.puzzles': 'Problemas', 'nav.learn': 'Aprender',
  'nav.ranks': 'Clasificación', 'nav.friends': 'Amigos', 'nav.more': 'Más',
  'more.title': 'Todo lo demás', 'more.subtitle': 'Herramientas, retos y formas de mejorar.',
  'more.missions': 'Misiones diarias', 'more.missions.d': 'Tres metas pequeñas al día para ganar XP.',
  'more.clubs': 'Clubes', 'more.clubs.d': 'Únete o crea un club con su propio ranking de miembros.',
  'more.tournaments': 'Torneos', 'more.tournaments.d': 'Eliminatorias de 4, 8 o 16 jugadores.',
  'more.battle': 'Batalla de problemas', 'more.battle.d': 'Mismos problemas, tres minutos, gana la mayor puntuación.',
  'more.archive': 'Archivo de partidas', 'more.archive.d': 'Busca, filtra y marca tus partidas.',
  'more.stats': 'Estadísticas', 'more.stats.d': 'Resultados por color, ritmo y forma de ganar.',
  'more.practice': 'Practicar errores', 'more.practice.d': 'Vuelve a jugar las posiciones donde fallaste.',
  'more.editor': 'Editor de tablero', 'more.editor.d': 'Crea cualquier posición y juégala contra el ordenador.',
  'more.openings': 'Explorador de aperturas', 'more.openings.d': 'Variantes e ideas detrás de ellas.',
  'more.trainer': 'Entrenador de aperturas', 'more.trainer.d': 'Repite variantes conocidas de memoria; vuelven cuando toca.',
  'more.analysis': 'Análisis de partidas', 'more.analysis.d': 'Revisión con Stockfish de cualquier partida.',
  'more.review': 'Revisión de partida', 'more.review.d': 'Entrenador jugada a jugada: brillantes, errores y precisión.',
  'more.clock': 'Reloj de ajedrez', 'more.clock.d': 'Un reloj táctil para partidas con tablero real.',
  'more.moderation': 'Moderación', 'more.moderation.d': 'Denuncias y suspensiones (solo administradores).',
  'settings.language': 'Idioma', 'settings.language.hint': 'Se aplica a los menús y a la página Más; el resto sigue en inglés.',
  'settings.privacy': 'Privacidad', 'settings.notifications': 'Notificaciones',
  'settings.show_online': 'Mostrar cuándo estoy en línea', 'settings.show_stats': 'Mostrar mis estadísticas en mi perfil',
  'settings.allow_challenges': 'Quién puede retarme', 'settings.allow_messages': 'Quién puede escribirme',
  'settings.everyone': 'Todos', 'settings.friends': 'Solo amigos', 'settings.nobody': 'Nadie',
  'settings.notify_friend_requests': 'Solicitudes de amistad', 'settings.notify_challenges': 'Retos de partida',
  'settings.notify_messages': 'Mensajes', 'settings.notify_achievements': 'Logros',
}

const fr: Dict = {
  'nav.play': 'Jouer', 'nav.computer': 'Ordinateur', 'nav.puzzles': 'Problèmes', 'nav.learn': 'Apprendre',
  'nav.ranks': 'Classement', 'nav.friends': 'Amis', 'nav.more': 'Plus',
  'more.title': 'Tout le reste', 'more.subtitle': 'Outils, défis et moyens de progresser.',
  'more.missions': 'Missions du jour', 'more.missions.d': 'Trois petits objectifs par jour pour gagner de l’XP.',
  'more.clubs': 'Clubs', 'more.clubs.d': 'Rejoignez ou créez un club avec son propre classement des membres.',
  'more.tournaments': 'Tournois', 'more.tournaments.d': 'Tableaux à élimination de 4, 8 ou 16 joueurs.',
  'more.battle': 'Bataille de problèmes', 'more.battle.d': 'Mêmes problèmes, trois minutes, le meilleur score gagne.',
  'more.archive': 'Archives des parties', 'more.archive.d': 'Cherchez, filtrez et mettez vos parties en favori.',
  'more.stats': 'Statistiques', 'more.stats.d': 'Résultats par couleur, cadence et manière de gagner.',
  'more.practice': 'Revoir ses erreurs', 'more.practice.d': 'Rejouez les positions où vous vous êtes trompé.',
  'more.editor': 'Éditeur d’échiquier', 'more.editor.d': 'Créez une position et jouez-la contre l’ordinateur.',
  'more.openings': 'Explorateur d’ouvertures', 'more.openings.d': 'Parcourez les lignes et leurs idées.',
  'more.trainer': 'Entraîneur d’ouvertures', 'more.trainer.d': 'Répétez de mémoire des lignes classiques; elles reviennent au bon moment.',
  'more.analysis': 'Analyse de parties', 'more.analysis.d': 'Revue Stockfish de n’importe quelle partie.',
  'more.review': 'Revue de partie', 'more.review.d': 'Coach coup par coup : coups brillants, erreurs et précision.',
  'more.clock': 'Pendule d’échecs', 'more.clock.d': 'Une pendule tactile pour les parties sur échiquier.',
  'more.moderation': 'Modération', 'more.moderation.d': 'Signalements et suspensions (administrateurs).',
  'settings.language': 'Langue', 'settings.language.hint': 'S’applique aux menus et à la page Plus ; le reste est encore en anglais.',
  'settings.privacy': 'Confidentialité', 'settings.notifications': 'Notifications',
  'settings.show_online': 'Afficher quand je suis en ligne', 'settings.show_stats': 'Afficher mes statistiques sur mon profil',
  'settings.allow_challenges': 'Qui peut me défier', 'settings.allow_messages': 'Qui peut m’écrire',
  'settings.everyone': 'Tout le monde', 'settings.friends': 'Amis uniquement', 'settings.nobody': 'Personne',
  'settings.notify_friend_requests': 'Demandes d’amis', 'settings.notify_challenges': 'Défis de partie',
  'settings.notify_messages': 'Messages', 'settings.notify_achievements': 'Succès',
}

const de: Dict = {
  'nav.play': 'Spielen', 'nav.computer': 'Computer', 'nav.puzzles': 'Aufgaben', 'nav.learn': 'Lernen',
  'nav.ranks': 'Rangliste', 'nav.friends': 'Freunde', 'nav.more': 'Mehr',
  'more.title': 'Alles andere', 'more.subtitle': 'Werkzeuge, Herausforderungen und Wege, besser zu werden.',
  'more.missions': 'Tagesmissionen', 'more.missions.d': 'Drei kleine Ziele pro Tag für Bonus-XP.',
  'more.clubs': 'Vereine', 'more.clubs.d': 'Tritt einem Verein bei oder gründe einen, mit eigener Mitgliederrangliste.',
  'more.tournaments': 'Turniere', 'more.tournaments.d': 'K.-o.-Turniere mit 4, 8 oder 16 Spielern.',
  'more.battle': 'Aufgaben-Duell', 'more.battle.d': 'Gleiche Aufgaben, drei Minuten, die höhere Punktzahl gewinnt.',
  'more.archive': 'Partiearchiv', 'more.archive.d': 'Eigene Partien suchen, filtern und merken.',
  'more.stats': 'Statistiken', 'more.stats.d': 'Ergebnisse nach Farbe, Bedenkzeit und Gewinnart.',
  'more.practice': 'Fehler üben', 'more.practice.d': 'Stellungen wiederholen, in denen du danebenlagst.',
  'more.editor': 'Brett-Editor', 'more.editor.d': 'Beliebige Stellung aufbauen und gegen den Computer spielen.',
  'more.openings': 'Eröffnungs-Explorer', 'more.openings.d': 'Varianten und ihre Ideen entdecken.',
  'more.trainer': 'Eröffnungstrainer', 'more.trainer.d': 'Bekannte Varianten aus dem Gedächtnis wiederholen; sie kehren zur richtigen Zeit zurück.',
  'more.analysis': 'Partieanalyse', 'more.analysis.d': 'Stockfish-Auswertung jeder Partie.',
  'more.review': 'Partie-Review', 'more.review.d': 'Zug-für-Zug-Coach: Glanzzüge, Fehler und Genauigkeit.',
  'more.clock': 'Schachuhr', 'more.clock.d': 'Eine Tipp-Uhr für Partien am echten Brett.',
  'more.moderation': 'Moderation', 'more.moderation.d': 'Meldungen und Sperren (nur Admins).',
  'settings.language': 'Sprache', 'settings.language.hint': 'Gilt für Menüs und die Mehr-Seite; der Rest ist noch Englisch.',
  'settings.privacy': 'Datenschutz', 'settings.notifications': 'Benachrichtigungen',
  'settings.show_online': 'Zeigen, wann ich online bin', 'settings.show_stats': 'Meine Statistiken im Profil zeigen',
  'settings.allow_challenges': 'Wer mich herausfordern darf', 'settings.allow_messages': 'Wer mir schreiben darf',
  'settings.everyone': 'Alle', 'settings.friends': 'Nur Freunde', 'settings.nobody': 'Niemand',
  'settings.notify_friend_requests': 'Freundschaftsanfragen', 'settings.notify_challenges': 'Spielherausforderungen',
  'settings.notify_messages': 'Nachrichten', 'settings.notify_achievements': 'Erfolge',
}

export const DICTS: Record<Lang, Dict> = { en, es, fr, de }

/** Looks a key up in a language, falling back to English, then to the key itself. */
export function translate(lang: Lang, key: string): string {
  return DICTS[lang][key] ?? en[key] ?? key
}

export function useT(): (key: string) => string {
  const { settings } = useSettings()
  return (key) => translate(settings.language, key)
}
