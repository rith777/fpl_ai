// Fixture-first scoring for a single gameweek (the Free Hit's "who plays the
// weakest side this week" view), from this season's results only: how many
// the opponent concedes and scores, at the venue and overall, and what the
// player has scored per match so far. No model projection beyond his chance
// of playing.

const PRIOR = 3; // matches of league-average record mixed into each club's, so 8 games can't swing it too far
const APPEARANCE = 2; // points for playing 60', the same whoever the opponent
// Share of a player's points beyond appearance that comes from attacking
// (goals, assists, bonus); the rest is clean sheets, saves and DefCon.
const ATTACK_SHARE = { GK: 0.05, DEF: 0.35, MID: 0.75, FWD: 0.95 };
const BASE_PRIOR = 3; // matches of the position average mixed into his points per match

// League averages per club per match, and each club's rates (shrunk to them).
export function opponentTable(clubs) {
  const teams = clubs.teams.filter((t) => t.record);
  if (!teams.length) return null;
  const sum = (side, k) => teams.reduce((t, c) => t + c.record[side][k], 0);
  const games = sum("h", "p") + sum("a", "p");
  if (!games) return null;
  const avg = (sum("h", "gf") + sum("a", "gf")) / games; // goals per club per match
  const rate = (r, k) => (r[k] + PRIOR * avg) / (r.p + PRIOR);
  const byShort = {};
  for (const c of teams) {
    const all = { p: c.record.h.p + c.record.a.p, gf: c.record.h.gf + c.record.a.gf, ga: c.record.h.ga + c.record.a.ga };
    // Venue: half its home (or away) record, half its overall one.
    const at = (side, k) => (rate(c.record[side], k) + rate(all, k)) / 2;
    byShort[c.short_name] = { club: c, conceded: rate(all, "ga"), scored: rate(all, "gf"), at };
  }
  return { avg, byShort };
}

// Each of `gw`'s fixtures, from the side of the club that plays it: how soft
// the opponent is in attack (goals it concedes, venue-adjusted, vs average)
// and in defence (goals it scores, inverted).
export function weekFixtures(clubs, table, gw) {
  const out = [];
  for (const c of clubs.teams) {
    for (const f of c.fixtures ?? []) {
      if (f.gw !== gw) continue;
      const o = table.byShort[f.opp];
      if (!o) continue;
      const oppSide = f.home ? "a" : "h"; // the opponent plays away when we're at home
      const conceded = o.at(oppSide, "ga"), scored = o.at(oppSide, "gf");
      out.push({ club: c, opp: o.club, home: f.home, conceded, scored,
        attack: conceded / table.avg, defence: table.avg / Math.max(scored, 0.2) });
    }
  }
  return out;
}

// Points for `gw` from fixtures alone: appearance points, then his season
// points per match beyond them, scaled by how soft this week's opponents are
// (attack and defence weighted by his position), times his chance of playing.
// `recency` blends in FPL's form (points per match over the last 30 days).
export function fixtureScorer(players, clubs, gw, gwIndex, recency) {
  const table = opponentTable(clubs);
  if (!table) return null;
  const fixtures = weekFixtures(clubs, table, gw);
  const byClub = {};
  for (const f of fixtures) (byClub[f.club.id] ??= []).push(f);
  const posMean = {};
  for (const pos of Object.keys(ATTACK_SHARE)) {
    const regs = players.filter((p) => p.position === pos && (p.starts ?? 0) >= 3);
    posMean[pos] = regs.reduce((t, p) => t + (p.points_per_game ?? 0), 0) / Math.max(regs.length, 1);
  }
  const base = (p) => {
    const apps = p.starts ?? 0;
    const season = ((p.points_per_game ?? 0) * apps + posMean[p.position] * BASE_PRIOR) / (apps + BASE_PRIOR);
    return season * (1 - recency) + (p.form ?? season) * recency;
  };
  const score = (p) => {
    const fx = byClub[p.team_id];
    if (!fx) return 0; // blank week
    const play = p.play_gw?.[gwIndex] ?? p.start_prob ?? 0;
    const share = ATTACK_SHARE[p.position] ?? 0.5;
    const extra = Math.max(0, base(p) - APPEARANCE);
    return play * fx.reduce((t, f) => t + APPEARANCE + extra * (share * f.attack + (1 - share) * f.defence), 0);
  };
  score.play = (p) => (byClub[p.team_id] ? p.play_gw?.[gwIndex] ?? p.start_prob ?? 0 : 0);
  return { score, fixtures, table };
}
