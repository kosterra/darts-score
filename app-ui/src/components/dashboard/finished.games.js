// the games of Recent games: the finished ones (running games wait in Up next and in Running games)
export const finishedGames = (stats) => (stats?.recentGames ?? []).filter(game => !game.running);
