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

  const types = Dex.TYPES;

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

  // Natures: the row raises a stat, the column lowers one (pret gNatureStatTable order).
  const NATURES = ["Hardy", "Lonely", "Brave", "Adamant", "Naughty", "Bold", "Docile", "Relaxed", "Impish", "Lax",
    "Timid", "Hasty", "Serious", "Jolly", "Naive", "Modest", "Mild", "Quiet", "Bashful", "Rash",
    "Calm", "Gentle", "Sassy", "Careful", "Quirky"];
  const STATS = ["Attack", "Defense", "Speed", "Sp. Atk", "Sp. Def"];
  // Flavor of each stat, and the berry that confuses a nature disliking it (pret sPokeblockFlavorCompatibilityTable).
  const FLAVOR = ["Spicy", "Sour", "Sweet", "Dry", "Bitter"];
  const BERRY = [["figy-berry", "Figy Berry"], ["iapapa-berry", "Iapapa Berry"], ["mago-berry", "Mago Berry"],
    ["wiki-berry", "Wiki Berry"], ["aguav-berry", "Aguav Berry"]];
  const berry = (j) => `<a class="item-link" href="${Dex.itemUrl(BERRY[j][0])}">${BERRY[j][1]}</a>`;
  const up = (i) => `<span class="nat-up">▲ ${STATS[i]}</span>`;
  const down = (j) => `<span class="nat-down">▼ ${STATS[j]}</span>`;

  document.getElementById("nature-grid").innerHTML = `
    <thead><tr><th class="corner"><span>+10% ↓</span><span>−10% →</span></th>${STATS.map((s) => `<th>${s}</th>`).join("")}</tr></thead>
    <tbody>${STATS.map((u, i) => `<tr><th scope="row">${u}</th>${STATS.map((d, j) =>
      `<td class="${i === j ? "muted" : ""}" title="${i === j ? "No change" : `+${u}, −${d}`}">${NATURES[i * 5 + j]}</td>`).join("")}</tr>`).join("")}</tbody>`;

  document.getElementById("nature-berry-table").innerHTML = `
    <thead><tr><th>Berry</th><th>Flavor</th><th>Confuses natures that lower</th><th>Those natures</th></tr></thead>
    <tbody>${STATS.map((st, j) => `<tr><td>${berry(j)}</td><td>${FLAVOR[j]}</td><td>${down(j)}</td>
      <td>${STATS.map((_, i) => i).filter((i) => i !== j).map((i) => NATURES[i * 5 + j]).join(", ")}</td></tr>`).join("")}</tbody>`;

  // The save's Pokémon, grouped by nature (party first, then boxes).
  const own = {};
  const saved = Dex.saveMons().filter(({ mon }) => !mon.egg && mon.species);
  let names = {};
  if (saved.length) {
    names = Object.fromEntries((await Dex.json("data/pokemon.json")).map((p) => [p.id, p.name]));
    for (const x of saved) (own[x.mon.nature] ??= []).push(x);
    const note = document.getElementById("nature-save-note");
    note.hidden = false;
    note.textContent = `Your Pokémon column: the ${saved.length} Pokémon in your save's party and boxes.`;
  }
  const mine = (n) => (own[n] || []).map(({ mon, where }) => {
    const name = names[mon.species] || "";
    const label = `${mon.nickname || name}${mon.nickname && mon.nickname.toLowerCase() !== name.toLowerCase() ? ` (${name})` : ""}, Lv. ${mon.level} · ${where}`;
    return `<a href="pokemon.html?id=${mon.species}" title="${esc(label)}"${where === "Party" ? ' class="in-party"' : ""}><img src="sprites/front/${Dex.pad(mon.species)}.png" alt="${esc(label)}" width="40" height="40" loading="lazy"></a>`;
  }).join("") || '<span class="muted">—</span>';

  const order = NATURES.map((n, k) => k).sort((a, b) => NATURES[a].localeCompare(NATURES[b]));
  document.getElementById("nature-list-table").innerHTML = `
    <thead><tr><th>Nature</th><th>Raises</th><th>Lowers</th><th>Confused by</th>${saved.length ? "<th>Your Pokémon</th>" : ""}</tr></thead>
    <tbody>${order.map((k) => {
      const i = Math.floor(k / 5), j = k % 5, neutral = i === j;
      return `<tr${neutral ? ' class="nat-neutral"' : ""}><th scope="row">${NATURES[k]}</th>
        <td>${neutral ? '<span class="muted">Nothing</span>' : up(i)}</td>
        <td>${neutral ? '<span class="muted">Nothing</span>' : down(j)}</td>
        <td>${neutral ? '<span class="muted">No berry</span>' : berry(j)}</td>
        ${saved.length ? `<td class="nat-mine">${mine(NATURES[k])}</td>` : ""}</tr>`;
    }).join("")}</tbody>`;
})();

// Sub tabs: the pane holding the URL hash's target is shown (Battle rules by default).
(function () {
  const panes = [...document.querySelectorAll(".subpane")];
  const tabs = [...document.querySelectorAll(".subtabs a")];
  const show = (fromNav) => {
    const id = decodeURIComponent(location.hash.slice(1));
    const target = id ? document.getElementById(id) : null;
    const pane = target?.closest(".subpane") || panes[0];
    for (const p of panes) p.hidden = p !== pane;
    for (const t of tabs) t.toggleAttribute("aria-current", t.dataset.pane === pane.id);
    const title = pane === panes[0] ? "How battles work" : tabs.find((t) => t.dataset.pane === pane.id).textContent;
    document.querySelector("main h1").textContent = title;
    document.title = `${title} · FireRed & LeafGreen Pokédex`;
    if (target === pane) {
      // A tab: stay at the top, or bring the tab bar back into view if it was scrolled past.
      const bar = document.querySelector(".subtabs");
      if (!fromNav) window.scrollTo(0, 0);
      else if (bar.getBoundingClientRect().top < 0) bar.scrollIntoView({ block: "start" });
    } else if (target) target.scrollIntoView({ block: "start" });
  };
  addEventListener("hashchange", () => show(true));
  show(false);
})();
