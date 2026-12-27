import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL ||= 'silent';
process.env.SESSION_SECRET ||= '0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.MFA_KEY ||= 'abcdef0123456789abcdef0123456789abcdef0123456789';

/**
 * Games left running go on their own after 30 days without a change, in the real database: a game
 * older than that when the rule came in still gets its 10 days; a recent game, a finished one and a
 * match of a tournament stay.
 */

let mongod;
let db;
let jobs;
const DAY = 24 * 60 * 60 * 1000;

beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    db = (await import('../../src/models/db.model.js')).default;
    await db.mongoose.connect(mongod.getUri());
    jobs = await import('../../src/utils/abandoned.games.js');
}, 180000);

afterAll(async () => {
    await db?.mongoose.disconnect();
    await mongod?.stop();
});

const insertGame = async (fields) => {
    const { insertedId } = await db.x01.collection.insertOne({ players: [], gameIsRunning: true, hasWinner: false, createdAt: fields.updatedAt, ...fields });
    return insertedId;
};
const exists = async (id) => Boolean(await db.x01.collection.findOne({ _id: id }));
const models = [{ type: 'x01', model: () => db.x01 }];

describe('games left running', () => {
    it('go 30 days after their last change, at least 10 days after the rule came in', async () => {
        const start = new Date('2026-12-27T08:00:00Z');
        const old = await insertGame({ updatedAt: new Date(start - 53 * DAY) });
        const recent = await insertGame({ updatedAt: new Date(start - 5 * DAY) });
        const finished = await insertGame({ updatedAt: new Date(start - 90 * DAY), gameIsRunning: false, hasWinner: true });
        const match = await insertGame({ updatedAt: new Date(start - 90 * DAY), tournament: { id: new db.mongoose.Types.ObjectId(), match: 'm1' } });

        // the first run notes when the rule came in: nothing goes yet, the old game has its 10 days
        expect(await jobs.deleteAbandonedGames(models, start)).toBe(0);
        expect(await exists(old)).toBe(true);
        expect((await jobs.deletionSince()).toISOString()).toBe(start.toISOString());

        // 10 days later the old game goes, the others stay
        expect(await jobs.deleteAbandonedGames(models, new Date(start.getTime() + 10 * DAY + 1000))).toBe(1);
        expect(await exists(old)).toBe(false);
        expect(await exists(recent)).toBe(true);
        expect(await exists(finished)).toBe(true);
        expect(await exists(match)).toBe(true);

        // the recent one 30 days after its last change
        expect(await jobs.deleteAbandonedGames(models, new Date(start.getTime() + 24 * DAY))).toBe(0);
        expect(await jobs.deleteAbandonedGames(models, new Date(start.getTime() + 25 * DAY + 1000))).toBe(1);
        expect(await exists(recent)).toBe(false);
        expect(await exists(match)).toBe(true);
    });
});
