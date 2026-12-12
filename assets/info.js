// The How battles work page: its tables come from the site's own data where the game has it.
(async function () {
  const { esc } = Dex;
  const moves = await Dex.json("data/moves.json");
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
})();
