// mongosh: spreads the finished demo games over the club evenings (Tuesday
// and Thursday from 7.30 pm) of the weeks before, newest last
const evenings = [];
for (let day = new Date(); evenings.length < 40; day = new Date(day.getTime() - 864e5)) {
    if ([2, 4].includes(day.getDay())) evenings.push(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 19, 30));
}
evenings.shift();
for (const name of ['x01', 'crickets', 'eliminations', 'clocks', 'rulesgames', 'rulestrainings']) {
    // the trainings are only saved once they are over
    const games = db.getCollection(name).find(name === 'rulestrainings' ? {} : { hasWinner: true }).sort({ createdAt: -1 }).toArray();
    games.forEach((game, index) => {
        const evening = evenings[Math.floor(index / 2)];
        const start = new Date(evening.getTime() + (index % 2) * 40 * 60 * 1000);
        const end = new Date(start.getTime() + 25 * 60 * 1000);
        // a training is saved when it is over and timed from its start (Fair play checks that time)
        const times = name === 'rulestrainings' ? { startedAt: start, createdAt: end, updatedAt: end } : { createdAt: start, updatedAt: end };
        db.getCollection(name).updateOne({ _id: game._id }, { $set: times });
    });
    print(`${name}: ${games.length} games spread`);
}

// the club, its players and the account from before the first of those evenings
const founded = new Date(evenings.at(-1).getTime() - 14 * 864e5);
for (const name of ['clubs', 'players', 'users']) {
    db.getCollection(name).updateMany({}, { $set: { createdAt: founded } });
}
print(`club founded ${founded.toISOString().slice(0, 10)}`);
