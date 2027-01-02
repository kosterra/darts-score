import { EVENT_GAMES, FORMATS, INVITE_CHANNELS, MAX_PLAYERS_CHOICES, SEEDINGS, STATUSES } from '../rules/tournaments.js';

// A knockout tournament of a club (see rules/tournaments.js and
// utils/tournaments.js): set up by its admins, the members invited to enter,
// the draw, and the matches played as X01 games until the final. The host
// club and the club of every entry are kept, for tournaments between clubs
// later on.
export default (mongoose) => {
  const rules = {
    _id: false,
    startingScore: Number, legInMode: String, legOutMode: String,
    setMode: String, numberOfSets: Number, legMode: String, numberOfLegs: Number,
    // X01: the deciding set (without sets, the match) won by two clear legs, sudden death two legs past the target
    twoClearLegs: Boolean,
    // the other games: Cricket's variant, Elimination's target and modes, Around the Clock's ring
    variant: String, targetScore: Number, gameInMode: String, gameOutMode: String, mode: String,
  };
  const schema = mongoose.Schema(
    {
      club:        { type: mongoose.Schema.Types.ObjectId, ref: 'club', required: true, index: true },
      // a shared tournament: the connected clubs invited to play alongside the host.
      // Their admins enter their own players; every club keeps its own results
      // (see utils/tournaments.js and utils/club.links.js)
      invitedClubs: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'club' }], default: [], index: true },
      name:        { type: String, required: true, trim: true },
      description: { type: String, default: '', trim: true },
      // the game every match is played in (one game a match, X01 in legs and sets), chosen once
      game:        { type: String, enum: EVENT_GAMES, default: 'x01' },
      status:      { type: String, enum: STATUSES, default: 'draft', index: true },
      // knockout, or groups first and then a knockout bracket of the best of each group
      format:      { type: String, enum: FORMATS, default: 'knockout' },
      preset:      { type: String, default: null },
      maxPlayers:  { type: Number, enum: MAX_PLAYERS_CHOICES, default: 16 },
      // the registration: until when the members can answer, and how they hear of it
      closesAt:    { type: Date, required: true },
      invite:      { type: String, enum: INVITE_CHANNELS, default: 'mail' },
      // each round by how many players are left in it (16, 8, 4, 2; 0 the group stage): its day and rules;
      // a round the field is too small for is left out at the draw
      rounds: {
        type: [{ _id: false, size: Number, date: Date, rules, skipped: { type: Boolean, default: false } }],
        default: [],
      },
      // who was asked, and what they answered: 'invited' (no answer yet), 'in', 'out'
      entries: {
        type: [{
          _id: false,
          player:     { type: mongoose.Schema.Types.ObjectId, ref: 'player', required: true },
          club:       { type: mongoose.Schema.Types.ObjectId, ref: 'club' },
          status:     { type: String, enum: ['invited', 'in', 'out'], default: 'invited' },
          answeredAt: { type: Date, default: null },
          // added by an admin rather than answering themselves
          byAdmin:    { type: Boolean, default: false },
          seed:       { type: Number, default: null },
        }],
        default: [],
      },
      draw: {
        at:      { type: Date, default: null },
        by:      { type: mongoose.Schema.Types.ObjectId, ref: 'user', default: null },
        seeding: { type: String, enum: [...SEEDINGS, null], default: null },
        size:    { type: Number, default: null },
        // groups + knockout: the groups (player ids in the order of the draw), how large they were
        // made, how many of each go on, and when the bracket was filled from them
        groups:    { type: [[String]], default: undefined },
        groupSize: { type: Number, default: null },
        advance:   { type: Number, default: null },
        knockoutAt: { type: Date, default: null },
      },
      // every match of the bracket: "8-0" the first quarter-final; players by id, the game
      // that decides it, and how it was decided ('done' played, 'walkover', 'bye')
      matches: {
        type: [{
          _id: false,
          id:       { type: String, required: true },
          size:     Number,
          index:    Number,
          // a match of the group stage: the number of its group (0 the first)
          group:    { type: Number, default: undefined },
          players:  { type: [String], default: [null, null] },
          status:   { type: String, enum: ['waiting', 'ready', 'running', 'done', 'walkover', 'bye'], default: 'waiting' },
          winner:   { type: String, default: null },
          bye:      { type: Boolean, default: false },
          game:     { type: mongoose.Schema.Types.ObjectId, ref: 'x01', default: null },
          // the result as the bracket shows it: sets (when played in sets) and legs per player
          score:    { type: mongoose.Schema.Types.Mixed, default: null },
          decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'user', default: null },
          decidedAt: { type: Date, default: null },
          // on boards (see rules/boards.js): the board it is called to, held back (a player not there),
          // since when both players are known, and when the players heard their board (once only)
          board:    { type: Number, default: null },
          held:     { type: Boolean, default: false },
          readyAt:  { type: Date, default: null },
          calledAt: { type: Date, default: null },
        }],
        default: [],
      },
      // played on boards side by side: how many (0 = off) and those taken out; each match called to a free one
      boards: {
        count: { type: Number, min: 0, max: 16, default: 0 },
        out:   { type: [Number], default: [] },
      },
      winner:     { type: String, default: null },
      finishedAt: { type: Date, default: null },
      createdBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'user', default: null },
      // what the reminders were sent about, so each goes out once
      reminded:   { type: [String], default: [] },
    },
    // two games finishing at once both save the matches: the second retries (see utils/tournaments.js)
    { timestamps: true, minimize: false, optimisticConcurrency: true }
  );

  schema.method('toJSON', function () {
    // eslint-disable-next-line no-unused-vars
    const { __v, _id, reminded, ...object } = this.toObject();
    object.id = _id;
    return object;
  });

  return mongoose.model('tournament', schema);
};
