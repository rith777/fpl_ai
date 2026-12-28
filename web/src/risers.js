// Fast risers: players whose projection has climbed most over the last few
// deadlines, from history.json (every player's projection as it stood at each
// past deadline). "Underlying" is his expected points per GW averaged over the
// three gameweeks each snapshot looked ahead, so one easy fixture can't make a
// riser; the rise is split into "now starting" (his chance of playing jumped)
// and "more per game" (points if he plays went up).

const LOOK = 3;           // gameweeks each snapshot's average covers (all it holds)
const STARTS = 0.2;       // a jump in chance of playing this big counts as "now starting"
const REGULAR = 0.6;      // "per game only" keeps players this likely to play at both ends
const HELD = 0.1;         // a price change this small (or a fall) counts as price held
const PRICE_WEIGHT = 0.5; // pts/GW a £1m rise takes off his ranking: growth at the same price ranks first

const avg = (xs) => xs.slice(0, LOOK).reduce((t, v) => t + v, 0) / Math.max(1, Math.min(LOOK, xs.length));

// Index history.json: fields by name and each deadline's rows by player.
export function indexHistory(hist) {
  if (!hist?.gws) return null;
  const f = Object.fromEntries(hist.fields.map((k, i) => [k, i]));
  const gws = Object.keys(hist.gws).map(Number).sort((a, b) => a - b);
  const at = {};
  for (const gw of gws) at[gw] = new Map(hist.gws[gw].map((r) => [r[f.player_id], r]));
  return { f, gws, at, latest: gws.at(-1) };
}

// Every player who's fit now, with his rise over `window` deadlines, best first.
// `perGame`: only players who were already playing (the rise is quality, not minutes).
// `falling`: the reverse, players losing value (sell candidates): any status
// (an injury is a fall), but only players who were regulars at the start.
export function risers(ix, players, { window = 4, perGame = false, held = false, falling = false, only = null } = {}) {
  if (!ix || ix.gws.length < 2) return [];
  const { f, at, latest } = ix;
  const fromGw = ix.gws.filter((g) => g <= latest - window).at(-1) ?? ix.gws[0];
  const out = [];
  for (const p of players) {
    if (only && !only.has(p.player_id)) continue;
    const out_ = p.status && !["a", "d"].includes(p.status);
    if (!falling && (out_ || (p.start_prob ?? 0) < 0.5)) continue; // injured, suspended or gone: not a buy, whatever his trend
    const a = at[fromGw].get(p.player_id), b = at[latest].get(p.player_id);
    if (!a || !b) continue;
    if (falling && a[f.start_prob] < 0.5) continue;
    if (falling) {
      // Today's news counts: a player ruled out since the last deadline has fallen to nothing.
      const then = avg(a[f.xp_gw]), now = out_ ? 0 : avg(b[f.xp_gw]);
      const dStart = (out_ ? 0 : b[f.start_prob]) - a[f.start_prob];
      if (perGame && (out_ || b[f.start_prob] < REGULAR)) continue;
      const dPrice = Math.round((p.price - a[f.price]) * 10) / 10;
      out.push({ p, fromGw, toGw: latest, then, now, rise: now - then, dPrice, dStart, dIfPlay: b[f.pts_if_play] - a[f.pts_if_play],
        reason: out_ ? (p.status === "s" ? "suspended" : "out") : dStart <= -STARTS ? "dropped" : "per-game",
        rank: then - now, row: a });
      continue;
    }
    if ((p.start_prob ?? 0) < 0.5) continue;
    const then = avg(a[f.xp_gw]), now = avg(b[f.xp_gw]);
    const dStart = b[f.start_prob] - a[f.start_prob];
    const dIfPlay = b[f.pts_if_play] - a[f.pts_if_play];
    if (perGame && (a[f.start_prob] < REGULAR || b[f.start_prob] < REGULAR)) continue;
    const dPrice = Math.round((p.price - a[f.price]) * 10) / 10; // to today's price
    if (held && dPrice > HELD) continue;
    const rise = now - then;
    out.push({
      p, fromGw, toGw: latest, then, now, rise, dPrice, dStart, dIfPlay,
      reason: dStart >= STARTS ? "starting" : "per-game",
      rank: rise - PRICE_WEIGHT * Math.max(0, dPrice),
      row: a,
    });
  }
  return out.filter((r) => (falling ? r.rise < 0 : r.rise > 0)).sort((x, y) => y.rank - x.rank);
}

export const RISER_WINDOWS = [2, 4, 6];
export { HELD as PRICE_HELD };
