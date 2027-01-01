import { LEAGUE_STATUSES, MEETINGS } from '../rules/leagues.js';
import { EVENT_GAMES } from '../rules/tournaments.js';

// A league of a club, or between connected clubs (see rules/leagues.js and utils/leagues.js): its players,
// how often they meet, the rules of every match, the matchdays with their
// dates and every match (played as an X01 game, or decided by an admin).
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
      name:        { type: String, required: true, trim: true },
      description: { type: String, default: '', trim: true },
      // the game every match is played in (one game a match, X01 in legs and sets), chosen once
      game:        { type: String, enum: EVENT_GAMES, default: 'x01' },
      status:      { type: String, enum: LEAGUE_STATUSES, default: 'draft', index: true },
      players:     { type: [String], default: [] },
      // a league between clubs: the connected clubs the host invited, and the club each
      // of their players plays for (the host's own players are not listed here)
      invitedClubs: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'club' }], default: [], index: true },
      entries:     { type: [{ _id: false, player: String, club: { type: mongoose.Schema.Types.ObjectId, ref: 'club' } }], default: [] },
      meetings:    { type: Number, enum: MEETINGS, default: 1 },
      rules,
      // the first matchday and how many days from one to the next
      firstDay:    { type: Date, required: true },
      everyDays:   { type: Number, default: 7 },
      // the matchdays of the season: their number and day (an admin may move one)
      matchdays:   { type: [{ _id: false, day: Number, date: Date }], default: [] },
      // every match: "d3-1" the second of the third matchday; its own date when moved
      matches: {
        type: [{
          _id: false,
          id:        { type: String, required: true },
          day:       Number,
          index:     Number,
          players:   { type: [String], default: [] },
          date:      { type: Date, default: null },
          status:    { type: String, enum: ['ready', 'running', 'done', 'walkover'], default: 'ready' },
          winner:    { type: String, default: null },
          game:      { type: mongoose.Schema.Types.ObjectId, ref: 'x01', default: null },
          score:     { type: mongoose.Schema.Types.Mixed, default: null },
          decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'user', default: null },
          decidedAt: { type: Date, default: null },
        }],
        default: [],
      },
      startedAt:  { type: Date, default: null },
      finishedAt: { type: Date, default: null },
      winner:     { type: String, default: null },
      createdBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'user', default: null },
      // what the admins were told about, so each goes out once
      reminded:   { type: [String], default: [] },
    },
    { timestamps: true, minimize: false }
  );

  schema.method('toJSON', function () {
    // eslint-disable-next-line no-unused-vars
    const { __v, _id, reminded, ...object } = this.toObject();
    object.id = _id;
    return object;
  });

  return mongoose.model('league', schema);
};
