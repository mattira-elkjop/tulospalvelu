// Lagregistret: vilka lag som spelar i vilka serier (tabellen teams bakom Workern), till sökrutan när man lägger
// till ett lag i appen. Bara lag, föreningar, serier och orter, inga spelare. Körs av det nattliga jobbet.
//
// Ett lag är [lag-ID, namn i serien, föreningens namn, ort]. Orten är ishallen där laget spelar flest
// hemmamatcher ("Seinäjoki 2" → "Seinäjoki"), eftersom föreningens namn ofta saknar den (S-Kiekko).

const S = v => String(v ?? "").trim().replace(/\s+/g, " ");
/* Hallens namn utan hallnummer och förkortningar: "Vaasa hh 2" → "Vaasa", "JKL hh2" → "JKL", "Matinkylä III" → "Matinkylä" */
export function rinkTown(r) {
  const w = S(r).split(" ");
  while (w.length > 1 && /^(hh\d*|tj\d*|jj|[ivx]+|\d+|[a-zåäö])$/i.test(w[w.length - 1])) w.pop();
  return w.join(" ").replace(/\d+$/, "");
}
/* Lagen i en serie ur dess matcher (helpers/getgames), i ordning efter lag-ID */
export function teamsOf(games) {
  const T = new Map();
  for (const g of games) for (const [id, n, club, home] of [[g.HomeTeam, g.HomeTeamAbbrv, g.HomeAssociation, 1], [g.AwayTeam, g.AwayTeamAbbrv, g.AwayAssociation, 0]]) {
    if (!(Number(id) > 0) || !S(n)) continue;
    if (!T.has(id)) T.set(id, { n: S(n), club: S(club), r: new Map() });
    const x = T.get(id), t = home && rinkTown(g.RinkName);
    if (t) x.r.set(t, (x.r.get(t) || 0) + 1);
  }
  return [...T].sort((a, b) => a[0] - b[0]).map(([id, x]) => [id, x.n, x.club, ([...x.r].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0] || [""])[0]]);
}
/* Nivåer som kan sökas men som inte finns i matchregistret (U9–U10, vuxna). Inte träningsmatcher, landslag och läger. */
export const otherLevel = name => !/^\s*harj|national|maajoukku|pohjola|rullakiekko|soveltava/i.test(name || "");
export const WEEK = 6.5 * 864e5;

/* have = lagregistret som det är sparat (GET teams). Skriver bara serier som ändrats. */
export function teamStore({ season, have, fill }) {
  const old = new Map(((have && have.series) || []).map(x => [x[0], JSON.stringify([x[1], x[2], x[3]])])), st = { n: 0, saved: 0 };
  return {
    st, known: id => old.has(id),
    async seen(sub, games) {
      const t = teamsOf(games.filter(g => !g.SubSerieID || g.SubSerieID === sub.id)), lv = S(sub.level), sn = S(sub.name);
      if (!t.length) return;
      st.n++;
      const k = JSON.stringify([lv, sn, t]);
      if (old.get(sub.id) === k) return;
      await fill({ season, teams: { ssid: sub.id, lv, sn, t } });
      old.set(sub.id, k); st.saved++;
    },
  };
}
