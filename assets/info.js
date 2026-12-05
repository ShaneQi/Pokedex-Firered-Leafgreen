// The How battles work page: its tables come from the site's own data where the game has it.
(async function () {
  const { esc } = Dex;
  const [moves, matchups] = await Promise.all([Dex.json("data/moves.json"), Dex.json("data/matchups.json")]);
  const all = Object.values(moves).filter((m) => m.id !== "struggle");

  // Moves with priority, highest first.
  const byPri = new Map();
  for (const m of all.filter((m) => m.priority)) byPri.set(m.priority, [...(byPri.get(m.priority) || []), m]);
  const pri = [...new Set([...byPri.keys(), 0])].sort((a, b) => b - a);
  const moveLinks = (p) => byPri.get(p).sort((a, b) => a.name.localeCompare(b.name))
    .map((m) => `<a href="move.html?id=${m.id}">${esc(m.name)}</a>`).join(", ");
  document.getElementById("priority").innerHTML = `
    <thead><tr><th class="num">Priority</th><th>Moves</th></tr></thead>
    <tbody>${pri.map((p) => p === 0
      ? `<tr><td class="num">0</td><td class="muted">Every other move</td></tr>`
      : `<tr><td class="num"><b>${p > 0 ? `+${p}` : `−${-p}`}</b></td><td>${moveLinks(p)}</td></tr>`).join("")}</tbody>`;

  // Type chart: attacking type (rows) against defending type (columns).
  const chart = matchups.typeChart;
  const types = Object.keys(chart);
  const eff = (a, d) => chart[a][d] ?? 1;
  const cell = (v) => v === 1 ? "" : v === 0 ? "0" : v === 2 ? "2" : "½";
  const cls = (v) => v === 1 ? "" : v === 0 ? "x0" : v > 1 ? "x2" : "xh";
  const abbr = (t) => t.slice(0, 3);
  document.getElementById("type-chart").innerHTML = `
    <thead><tr><th class="corner"><span>Attack ↓</span><span>Defend →</span></th>${types.map((t) =>
      `<th scope="col" title="${t}"><span class="pill type-bg-${t.toLowerCase()}">${abbr(t)}</span></th>`).join("")}</tr></thead>
    <tbody>${types.map((a) => `<tr><th scope="row"><span class="pill type-bg-${a.toLowerCase()}">${a}</span></th>${types.map((d) => {
      const v = eff(a, d);
      return `<td class="${cls(v)}" title="${a} → ${d}: ×${v === 0.5 ? "½" : v}">${cell(v)}</td>`;
    }).join("")}</tr>`).join("")}</tbody>`;

  // Physical and special types, from the moves themselves.
  const cat = {};
  for (const m of all) if (m.category !== "Status") (cat[m.type] ??= new Set()).add(m.category);
  const side = (c) => types.filter((t) => cat[t]?.has(c));
  document.getElementById("split-types").innerHTML = ["Physical", "Special"].map((c) => `
    <div><h3>${Dex.category(c)}</h3><div class="pills wrap">${side(c).map(Dex.typePill).join("")}</div></div>`).join("");

  // Stat stage multipliers.
  const stages = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6];
  const frac = (n, d) => { const g = (a, b) => b ? g(b, a % b) : a; const k = g(n, d); return d / k === 1 ? `×${n / k}` : `×${n / k}/${d / k}`; };
  const stat = (s) => s >= 0 ? frac(2 + s, 2) : frac(2, 2 - s);
  const ACC = { "-6": 33, "-5": 36, "-4": 43, "-3": 50, "-2": 60, "-1": 75, 0: 100, 1: 133, 2: 166, 3: 200, 4: 233, 5: 266, 6: 300 };
  document.getElementById("stage-table").innerHTML = `
    <thead><tr><th>Stage</th>${stages.map((s) => `<th class="num">${s > 0 ? `+${s}` : s < 0 ? `−${-s}` : "0"}</th>`).join("")}</tr></thead>
    <tbody>
      <tr><th scope="row">Attack, Defense, Sp. Atk, Sp. Def, Speed</th>${stages.map((s) => `<td class="num">${stat(s)}</td>`).join("")}</tr>
      <tr><th scope="row">Same, as a percentage</th>${stages.map((s) => `<td class="num">${Math.floor((s >= 0 ? (2 + s) / 2 : 2 / (2 - s)) * 100)}%</td>`).join("")}</tr>
      <tr><th scope="row">Accuracy − evasion</th>${stages.map((s) => `<td class="num">${ACC[s]}%</td>`).join("")}</tr>
    </tbody>`;

  // Natures: the row raises a stat, the column lowers one.
  const NATURES = ["Hardy", "Lonely", "Brave", "Adamant", "Naughty", "Bold", "Docile", "Relaxed", "Impish", "Lax",
    "Timid", "Hasty", "Serious", "Jolly", "Naive", "Modest", "Mild", "Quiet", "Bashful", "Rash",
    "Calm", "Gentle", "Sassy", "Careful", "Quirky"];
  const STATS = ["Attack", "Defense", "Speed", "Sp. Atk", "Sp. Def"];
  document.getElementById("natures").innerHTML = `
    <thead><tr><th class="corner"><span>+10% ↓</span><span>−10% →</span></th>${STATS.map((s) => `<th>${s}</th>`).join("")}</tr></thead>
    <tbody>${STATS.map((up, i) => `<tr><th scope="row">${up}</th>${STATS.map((down, j) =>
      `<td class="${i === j ? "muted" : ""}" title="${i === j ? "No change" : `+${up}, −${down}`}">${NATURES[i * 5 + j]}</td>`).join("")}</tr>`).join("")}</tbody>`;
})();
