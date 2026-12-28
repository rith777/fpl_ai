import React, { useEffect, useMemo, useState } from "react";
import { ChipPlanner } from "./TransfersPanel.jsx";
import { POSITIONS, POS_COLOR, POS_NAME } from "../lib.js";
import { bestXI as squadXI, model } from "../transfers.js";
import { blueprints, formationName } from "../blueprint.js";
import { CHIP_NAMES, chipsLeft } from "../rules.js";
import { fixtureScorer } from "../fixturepick.js";
import { Badge, Segmented } from "./ui.jsx";

// One gameweek's expected points (the model's, blended with form by the
// slider). A blank week stays 0 whatever his form.
const weekScore = (i, recency) => (p) => {
  const m = p.xp_gw?.[i] ?? 0;
  return m > 0 ? m * (1 - recency) + (p.form ?? m) * recency : 0;
};
const xiTotal = (xi, pts) => xi.reduce((t, p) => t + pts(p), 0) + Math.max(0, ...xi.map(pts));

// The model by default: tested on GW6-17 it ranked players better than the
// fixture-only view in 10 of 12 weeks (rank correlation 0.39 vs 0.32).
const MODES = [
  { value: "model", label: "Model projection" },
  { value: "fixture", label: "This week's opponent only" },
];

// The best Free Hit squad for each of the next gameweeks, against the best XI
// the manager's own squad can field that week. "fixture" scores on the
// opponent's season record and the player's own; "model" on the projection.
function useWeeks(players, recency, budget, squad, clubs, mode) {
  const gws = model().gws ?? [];
  const [weeks, setWeeks] = useState(null);
  useEffect(() => {
    if (!players.length || !gws.length) return undefined;
    setWeeks(null);
    const out = [];
    let i = 0;
    let t;
    // One gameweek per tick so the page stays responsive.
    const step = () => {
      const fx = mode === "fixture" ? fixtureScorer(players, clubs, gws[i], i, recency) : null;
      const pts = fx?.score ?? weekScore(i, recency);
      const best = blueprints({ players, recency, budget, minPlay: 0.25, score: pts }).filter((b) => b.xi)[0];
      const mine = squad.length === 15 ? [...squadXI(squad, pts)] : null;
      out.push({ gw: gws[i], i, best, pts, fixtures: fx?.fixtures ?? null, mine, yours: mine ? xiTotal(mine, pts) : null });
      i += 1;
      if (i < gws.length) t = setTimeout(step, 0); else setWeeks([...out]);
    };
    t = setTimeout(step, 40);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [players, recency, budget, squad, clubs, mode, gws.join()]);
  return weeks;
}

const Mini = ({ p, pts, cap, kept }) => (
  <li className={kept ? "kept" : ""}>
    <Badge teamId={p.team_id} size={16} />
    <span className="fm-pn">{p.player_name}{cap && <em>C</em>}</span>
    <small>£{p.price.toFixed(1)}m</small>
    <b>{pts(p).toFixed(1)}</b>
  </li>
);

// This week's fixtures from the attacking side, softest opponent first.
function Opponents({ fixtures, gw }) {
  const [all, setAll] = useState(false);
  const sorted = [...fixtures].sort((a, b) => b.attack - a.attack);
  const list = all ? sorted : sorted.slice(0, 8);
  const top = sorted[0]?.attack ?? 1;
  return (
    <section className="card">
      <div className="card-head wrap">
        <div>
          <h2>Easiest opponents · GW{gw}</h2>
          <p className="hint">Each club's opponent this week, by goals it concedes per match this season (at that venue, mixed with overall). The top of the list is where attackers score; a low "scores" figure is where defenders keep clean sheets.</p>
        </div>
      </div>
      <ol className="fh-opps">
        {list.map((f, i) => (
          <li key={`${f.club.id}-${f.opp.id}-${i}`} style={{ "--w": `${(f.attack / top) * 100}%` }}>
            <span className="fh-pair"><Badge teamId={f.club.id} size={18} /><b>{f.club.short_name}</b><small>{f.home ? "v" : "@"}</small><Badge teamId={f.opp.id} size={18} />{f.opp.short_name}</span>
            <span className="fh-bar"><i /></span>
            <span className="fh-num" title="Goals the opponent concedes per match"><b>{f.conceded.toFixed(1)}</b><small>concedes</small></span>
            <span className="fh-num" title="Goals the opponent scores per match"><b>{f.scored.toFixed(1)}</b><small>scores</small></span>
          </li>
        ))}
      </ol>
      {sorted.length > 8 && <button type="button" className="btn sm ghost fh-more" onClick={() => setAll(!all)}>{all ? "Show the easiest 8" : `Show all ${sorted.length}`}</button>}
    </section>
  );
}

export default function FreeHit({ players, recency, budget, squad, team, nextGw, clubs, bank, priceOf, freeTransfers }) {
  const hasRecords = clubs.teams.some((t) => t.record);
  const [mode, setMode] = useState("model");
  const use = hasRecords ? mode : "model";
  const weeks = useWeeks(players, recency, budget, squad, clubs, use);
  const [pick, setPick] = useState(null);
  const left = team ? chipsLeft(team.chipsUsed, nextGw).filter((c) => c.name === "freehit") : [];
  const openFh = left.find((c) => nextGw >= c.start);
  const played = team?.chipsUsed.filter((c) => c.name === "freehit") ?? [];

  const ranked = useMemo(() => (weeks ?? []).filter((w) => w.best && w.yours != null).sort((a, b) => (b.best.score - b.yours) - (a.best.score - a.yours)), [weeks]);
  const bestGw = ranked[0]?.gw;
  const shown = weeks?.find((w) => w.gw === (pick ?? bestGw ?? weeks?.[0]?.gw));
  const ownIds = new Set(squad.map((p) => p.player_id));

  return (
    <div className="fh-page">
      {team && squad.length === 15 && <ChipPlanner squad={squad} used={team.chipsUsed} nextGw={team.gw + 1} players={players}
        bank={bank} priceOf={priceOf} recency={recency} freeTransfers={freeTransfers} />}
      <section className="card">
        <div className="card-head wrap">
          <div>
            <h2>Which week to Free Hit</h2>
            <p className="hint">For each of the next gameweeks: the best squad your £{budget.toFixed(1)}m can buy for that week alone, against the best XI your own squad fields.
              The bigger the gap, the more the chip is worth that week.</p>
            {use === "fixture"
              ? <p className="hint">Ranked by this week's opponent: how many goals it has conceded and scored this season (at that venue and overall), and each player's points per match so far. The model only supplies his chance of playing.</p>
              : <p className="hint">Ranked by the model's projection for that gameweek, which already weighs the opponent, the venue and the betting odds. Tested on past weeks it picked better than ranking by this week's opponent alone (better in 10 of 12 gameweeks).</p>}
          </div>
          {hasRecords && <div className="fm-ctrl"><span className="w-label">Rank players by</span><Segmented value={mode} onChange={setMode} options={MODES} /></div>}
          {team && <span className={`hx-verdict ${openFh ? "ok" : "neutral"}`}>
            {openFh ? `Free Hit open until GW${openFh.stop}` : left.length ? `Next Free Hit from GW${left[0].start}` : "No Free Hit left"}
          </span>}
        </div>
        {team?.freeHitWeek && <p className="fh-note">You played your Free Hit in GW{team.freeHitWeek}. Your squad from before it is back for GW{team.freeHitWeek + 1}, and that's the squad shown everywhere else.</p>}
        {!team?.freeHitWeek && played.length > 0 && <p className="fh-note">Played: {played.map((c) => `${CHIP_NAMES.freehit} GW${c.event}`).join(", ")}.</p>}
        {team && <p className="hint">A chip you set for the coming deadline only shows here once that deadline passes: FPL doesn't publish chips before then.</p>}
        {!weeks ? <div className="loading"><span className="spinner" aria-hidden />Building the best squad for each gameweek…</div> : (
          <ol className="fh-weeks">
            {weeks.map((w) => {
              const gain = w.best && w.yours != null ? w.best.score - w.yours : null;
              const on = shown?.gw === w.gw;
              return (
                <li key={w.gw}>
                  <button type="button" className={`fh-week ${on ? "on" : ""} ${w.gw === bestGw ? "best" : ""}`} onClick={() => setPick(w.gw)} aria-pressed={on}>
                    <span className="fh-gw">GW{w.gw}{w.gw === bestGw && <em>best</em>}</span>
                    <b className="fh-score">{w.best ? w.best.score.toFixed(1) : "—"}</b>
                    <small>{gain != null ? <>yours {w.yours.toFixed(1)} · <strong className={gain >= 0 ? "up" : ""}>{gain >= 0 ? "+" : ""}{gain.toFixed(1)}</strong></> : "pts with the captain doubled"}</small>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
        {ranked.length > 1 && <p className="fm-say">GW{ranked[0].gw} gains most (+{(ranked[0].best.score - ranked[0].yours).toFixed(1)} pts){
          ranked[0].best.score - ranked[0].yours - (ranked[1].best.score - ranked[1].yours) < 2
            ? `, but GW${ranked[1].gw} is within 2 pts: close enough that team news should decide.` : "."}</p>}
      </section>

      {shown?.fixtures && <Opponents fixtures={shown.fixtures} gw={shown.gw} />}

      {shown?.best && (
        <section className="card">
          <div className="card-head wrap">
            <div>
              <h2>Best Free Hit squad · GW{shown.gw}</h2>
              <p className="hint">{formationName(shown.best.shape)}, XI £{shown.best.xiCost.toFixed(1)}m, bench £{shown.best.benchCost.toFixed(1)}m{shown.best.left >= 0.05 ? `, £${shown.best.left.toFixed(1)}m spare` : ""}.{" "}
                {use === "fixture" ? "Points for this fixture from season records" : "Expected points"} for GW{shown.gw} only; players you already own are marked.</p>
            </div>
            <span className="hx-verdict good">{shown.best.score.toFixed(1)} pts</span>
          </div>
          <div className="fm-detail">
            <div className="fm-xi">
              {POSITIONS.map((pos) => {
                const list = shown.best.xi.filter((p) => p.position === pos);
                return (
                  <div key={pos}>
                    <h4 style={{ color: POS_COLOR[pos] }}>{POS_NAME[pos]} · {list.length}</h4>
                    <ul>{list.map((p) => <Mini key={p.player_id} p={p} pts={shown.pts} cap={p === shown.best.captain} kept={ownIds.has(p.player_id)} />)}</ul>
                  </div>
                );
              })}
            </div>
            <div className="fm-bench">
              <h4>Bench · £{shown.best.benchCost.toFixed(1)}m</h4>
              <ul>{shown.best.bench.map((p) => <Mini key={p.player_id} p={p} pts={shown.pts} kept={ownIds.has(p.player_id)} />)}</ul>
              <p className="hint">Only the XI scores on a Free Hit, so the bench is the cheapest that still plays now and then.</p>
              {shown.mine && <p className="hint">Your own best XI that week: {shown.yours.toFixed(1)} pts, captain {[...shown.mine].sort((a, b) => shown.pts(b) - shown.pts(a))[0]?.player_name}.</p>}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
