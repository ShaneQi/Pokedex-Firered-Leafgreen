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

// Badges: the eight Gym badges, their leaders and what each badge does (data/badges.json from scripts/badge_data.py).
(async function () {
  const { esc } = Dex;
  const [badges, moves, mons, items] = await Promise.all([Dex.json("data/badges.json"), Dex.json("data/moves.json"),
    Dex.json("data/pokemon.json"), Dex.items()]);
  const name = Object.fromEntries(mons.map((p) => [p.id, p.name]));
  const types = Object.fromEntries(mons.map((p) => [p.id, p.types]));
  const item = Object.fromEntries(items.map((it) => [it.id, it]));
  const s = Dex.save;
  const got = (b) => !!s?.badges?.[b.n - 1];
  const moveLink = (id) => `<a href="move.html?id=${id}">${esc(moves[id]?.name ?? id)}</a>`;
  const itemLink = (id) => item[id] ? Dex.itemLink(item[id]) : esc(id);
  const hmItem = (move) => items.find((it) => it.category === "HM" && it.move === move);
  const gymUrl = (b) => `area.html?id=${b.area}#map-${b.gym}`;
  const tag = (b) => got(b) ? ' <span class="save-tag">Got it</span>' : "";

  if (s) {
    const n = badges.filter(got).length;
    const obey = [...badges].reverse().find((b) => got(b) && b.obey)?.obey ?? 10;
    const el = document.getElementById("badge-progress");
    el.hidden = false;
    el.innerHTML = `You have <b>${n} of 8</b> badges. Traded Pokémon obey you ${obey >= 100 ? "at any level" : `up to level ${obey}`}.`;
  }

  document.getElementById("badge-table").innerHTML = `
    <thead><tr><th>Badge</th><th>Gym</th><th>Outside battle</th><th>In battle</th><th>Traded Pokémon obey</th></tr></thead>
    <tbody>${badges.map((b) => {
      const hm = b.hm && hmItem(b.hm);
      return `<tr${got(b) ? ' class="picked"' : ""}>
        <th scope="row"><a href="#badge-${b.id}"><span class="badge-num">${b.n}</span>${esc(b.name)}</a>${tag(b)}</th>
        <td data-label="Gym">${esc(b.leaderName)} · ${Dex.typePill(b.type)}<div class="muted small">${esc(b.city)}</div></td>
        <td data-label="Outside battle">${hm ? `Use ${moveLink(b.hm)} <span class="muted small">(${Dex.itemLink(hm)})</span>` : '<span class="muted">—</span>'}</td>
        <td data-label="In battle">${b.boost.length ? b.boost.map((x) => `<span class="nat-up">▲ ${x}</span>`).join(" ") + ' <span class="muted small">×1.1</span>' : '<span class="muted">—</span>'}</td>
        <td data-label="Traded Pokémon obey">${b.obey ? (b.obey >= 100 ? "<b>All levels</b>" : `Up to Lv. <b>${b.obey}</b>`) : '<span class="muted">—</span>'}</td></tr>`;
    }).join("")}</tbody>`;

  document.getElementById("badge-gyms").innerHTML = badges.map((b) => {
    const beaten = s && Dex.saveFlag(b.flag);
    return `<section class="panel badge-gym${got(b) ? " got" : ""}" id="badge-${b.id}">
      <h2><span class="badge-num">${b.n}</span>${esc(b.name)}${tag(b)}</h2>
      <div class="gym-head">
        <img class="npc" src="images/npcs/${b.gfx}.png" alt="" loading="lazy">
        <div>
          <div><b>${esc(b.leaderName)}</b>, ${Dex.typePill(b.type)} Gym in <a href="${gymUrl(b)}">${esc(b.city)}</a>${beaten ? ' <span class="save-tag">Beaten</span>' : ""}</div>
          <div class="muted small">Prize ₽${(b.money ?? 0).toLocaleString()} · Gives ${itemLink(b.tm)}${item[b.tm]?.move ? ` (${moveLink(item[b.tm].move)})` : ""}${b.items.length ? ` · Uses ${b.items.map(itemLink).join(", ")}` : ""}</div>
        </div>
      </div>
      <ul class="gym-party">${b.party.map((m) => `<li>
        <a href="pokemon.html?id=${m.species}"><img src="sprites/front/${Dex.pad(m.species)}.png" alt="" width="64" height="64" loading="lazy"></a>
        <div><a class="name" href="pokemon.html?id=${m.species}">${esc(name[m.species])}</a> <span class="muted">Lv. ${m.level}</span>
          <div class="mon-types">${(types[m.species] || []).map(Dex.typePill).join("")}</div>
          ${m.item ? `<div class="muted small">Holds ${itemLink(m.item)}</div>` : ""}
          <ul class="small mon-moves">${m.moves.map((id) => `<li>${moveLink(id)}</li>`).join("")}</ul></div></li>`).join("")}</ul>
    </section>`;
  }).join("");
  // The hash may point into the cards drawn just now.
  const t = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (t && t.closest("#badge-gyms")) t.scrollIntoView({ block: "start" });
})();

// Sub tabs: the pane holding the URL hash's target is shown (Battle rules by default).
(function () {
  const panes = [...document.querySelectorAll(".subpane")];
  const tabs = [...document.querySelectorAll(".subtabs a")];
  const show = (fromNav) => {
    const id = decodeURIComponent(location.hash.slice(1));
    const target = id ? document.getElementById(id) : null;
    const pane = target?.closest(".subpane") || (id.startsWith("badge-") && document.getElementById("badges")) || panes[0];
    for (const p of panes) p.hidden = p !== pane;
    for (const t of tabs) t.toggleAttribute("aria-current", t.dataset.pane === pane.id);
    const title = pane === panes[0] ? "How battles work" : tabs.find((t) => t.dataset.pane === pane.id).textContent;
    document.querySelector("main h1").textContent = title;
    document.title = `${title} · FireRed & LeafGreen Pokédex`;
    if (target === pane) {
      // A tab: stay at the top, or bring the tab bar back into view if it was scrolled past.
      const bar = document.querySelector(".subtabs");
      if (!fromNav) {
        // The browser jumps to the pane's anchor on load; keep the page at the top so the tabs show.
        window.scrollTo(0, 0);
        addEventListener("load", () => setTimeout(() => window.scrollTo(0, 0)), { once: true });
      }
      else if (bar.getBoundingClientRect().top < 0) bar.scrollIntoView({ block: "start" });
    } else if (target) target.scrollIntoView({ block: "start" });
  };
  addEventListener("hashchange", () => show(true));
  show(false);
})();
