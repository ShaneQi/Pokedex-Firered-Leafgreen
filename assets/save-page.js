(async function () {
  const { esc, pad } = Dex;
  const root = document.getElementById("save");
  // This page always shows the save, even while its progress is hidden on the other pages.
  const stored = Dex.storedSave;
  Object.defineProperty(Dex, "save", { get: () => stored });
  const BADGES = ["Boulder", "Cascade", "Thunder", "Rainbow", "Soul", "Marsh", "Volcano", "Earth"];

  function importer(message = "") {
    return `
      <section class="panel save-import">
        <h2>${Dex.save ? "Import a different save" : "Import your save"}</h2>
        <p>Pick your FireRed or LeafGreen save file (<code>.sav</code>, a cartridge backup, or an NX2Apple
          <code>.dmsync</code>), or a save state from Delta or VisualBoyAdvance-M (<code>.svs</code> or
          <code>.sgm</code>). The whole site then shows your progress: which Pokémon you've caught, the items you've
          picked up and the trainers you've beaten.</p>
        <label class="drop" id="drop">
          <input type="file" id="file" accept="${Dex.SAVE_TYPES}">
          <span><b>Choose a save file or save state</b> or drop it here</span>
        </label>
        <p class="muted small">A save file has your progress as of your last in-game save. A save state has it as of the
          moment you made the state, saved or not.</p>
        <p class="muted small">The file is read in your browser and never uploaded. What's read from it is kept in
          this browser only, until you remove it.</p>
        ${message ? `<p class="save-error" role="alert">${esc(message)}</p>` : ""}
      </section>`;
  }

  async function load(file) {
    try {
      await Dex.importSave(file);
    } catch (e) {
      const msg = e.message || String(e);
      if (Dex.save) render(msg);
      else { root.innerHTML = `<h1>My save</h1>${importer(msg)}`; wire(); }
    }
  }

  function wire() {
    const input = document.getElementById("file"), drop = document.getElementById("drop");
    input.addEventListener("change", () => input.files[0] && load(input.files[0]));
    drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", (e) => {
      e.preventDefault(); drop.classList.remove("over");
      if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]);
    });
    document.getElementById("show-progress")?.addEventListener("change", (e) => Dex.setSaveHidden(!e.target.checked));
    document.getElementById("forget")?.addEventListener("click", () => {
      if (confirm("Remove this save from this browser? Every page goes back to showing no progress. Your save file itself isn't touched.")) Dex.clearSave();
    });
  }

  const s = Dex.save;
  if (!s) {
    root.innerHTML = `<h1>My save</h1>${importer()}`;
    wire();
    return;
  }

  const [areasData, list] = await Promise.all([Dex.json("data/areas.json"), Dex.json("data/pokemon.json")]);
  const mons = Object.fromEntries(list.map((p) => [p.id, p]));
  const [moves, base] = await Promise.all([Dex.json("data/moves.json"), Dex.json("data/base-stats.json")]);

  // A line on achievements, which have their own tab; left out if they can't be checked.
  let achLine = "";
  try {
    const [ach, { earned }] = await Promise.all([Dex.achievements.load(), Dex.achievements.record(s)]);
    const n = ach.achievements.filter((a) => a.id in earned).length;
    achLine = `<p class="ach-line"><a href="achievements.html">Achievements</a> ${n}/${ach.achievements.length} · ${s.version >= 4
      ? esc(Dex.achievements.rank(ach, n).now.name) : "upload this save again to check them all"}</p>`;
  } catch (e) { console.warn("Achievements not checked", e); }

  // ----- Pokémon stats: worked out the game's way (Gen III), in common.js -----
  const STAT_NAMES = Dex.STAT_NAMES, natureEffect = Dex.natureEffect;
  const calcStats = (m) => Dex.calcStats(m, base[m.species]?.stats);
  // Hidden Power's type and power come from the IVs' lowest two bits (HP, Atk, Def, Spe, SpA, SpD).
  const HP_TYPES = ["Fighting", "Flying", "Poison", "Ground", "Rock", "Bug", "Ghost", "Steel",
    "Fire", "Water", "Grass", "Electric", "Psychic", "Ice", "Dragon", "Dark"];
  const hiddenPower = (ivs) => {
    const order = [0, 1, 2, 5, 3, 4]; // HP, Atk, Def, Spe, SpA, SpD
    const bits = (k) => order.reduce((n, i, j) => n + (((ivs[i] >> k) & 1) << j), 0);
    return { type: HP_TYPES[Math.floor((bits(0) * 15) / 63)], power: Math.floor((bits(1) * 40) / 63) + 30 };
  };
  const statRows = () => Dex.saveMons().filter(({ mon }) => !mon.egg && mons[mon.species]).map(({ mon, where }, n) => {
    const computed = calcStats(mon);
    return { mon, where, n, p: mons[mon.species], nat: natureEffect(mon.nature),
      stats: mon.stats || computed, statsComputed: !mon.stats,
      ability: mon.abilitySlot != null ? (base[mon.species]?.abilities[mon.abilitySlot] ?? base[mon.species]?.abilities[0]) : null,
      hp: mon.ivs ? hiddenPower(mon.ivs) : null };
  });
  // Friendship (pret pokemon.c / battle_script_commands.c): friendship evolutions need 220+ on a level up;
  // Return's power is 10 × friendship ÷ 25, Frustration's 10 × (255 − friendship) ÷ 25, at least 1.
  const FRIEND_EVOS = { 42: 169, 113: 242, 172: 25, 173: 35, 174: 39, 175: 176, 298: 183 };
  const returnPower = (f) => Math.max(1, Math.floor((10 * f) / 25));
  const friendTier = (f) => f >= 255 ? "Max" : f >= 220 ? "Very high" : f >= 150 ? "High" : f >= 70 ? "Average" : f >= 1 ? "Low" : "None";
  const friendBlock = (m) => {
    if (m.egg) return "";
    if (m.friendship == null) return `<div class="muted small">Friendship: import the save again to see it</div>`;
    const f = m.friendship, evo = FRIEND_EVOS[m.species], into = evo && mons[evo]?.name;
    const evoLine = !into ? "" : f >= 220
      ? `<div class="small friend-ready">Evolves into ${esc(into)} on its next level up</div>`
      : `<div class="muted small">Evolves into ${esc(into)} at 220 (${220 - f} to go)</div>`;
    return `<div class="friend" title="Friendship ${f} of 255 (${friendTier(f)}) · Return ${returnPower(f)} power, Frustration ${returnPower(255 - f)}">
        <span class="small"><span class="friend-heart" aria-hidden="true">♥</span> Friendship <b>${f}</b></span>
        <span class="friend-bar${f >= 220 ? " high" : ""}" role="img" aria-label="${f} of 255"><span style="width:${(f / 255) * 100}%"></span></span>
      </div>${evoLine}`;
  };
  let statView = "stats", statSort = null; // statSort: {key, dir}
  function statsTable() {
    const rows = statRows();
    if (!rows.length) return `<p class="muted">No Pokémon in this save.</p>`;
    if (!rows[0].mon.ivs && statView !== "base") return `<p class="muted">This save was imported before IVs and EVs were read.
      <b>Import it again</b> below to see them.</p>`;
    const vals = (r) => statView === "ivs" ? r.mon.ivs : statView === "evs" ? r.mon.evs
      : statView === "base" ? base[r.mon.species].stats : r.stats;
    const total = (r) => vals(r).reduce((a, b) => a + b, 0);
    const key = (r, k) => k === "dex" ? r.p.id : k === "name" ? r.p.name : k === "level" ? r.mon.level : k === "total" ? total(r)
      : k === "friend" ? (r.mon.friendship ?? -1) : vals(r)[k];
    if (statSort) {
      const { key: k, dir } = statSort;
      rows.sort((a, b) => (k === "name" ? key(a, k).localeCompare(key(b, k)) : key(a, k) - key(b, k)) * dir || a.n - b.n);
    }
    const head = (k, label, cls = "num") => {
      const on = statSort?.key === k;
      return `<th class="${cls}" aria-sort="${on ? (statSort.dir > 0 ? "ascending" : "descending") : "none"}">
        <button type="button" data-sort="${k}">${label}${on ? (statSort.dir > 0 ? " ▲" : " ▼") : ""}</button></th>`;
    };
    const cell = (r, i) => {
      const v = vals(r)[i];
      const mark = statView === "base" ? "" // base stats belong to the species: no nature
        : i === r.nat.up ? '<span class="nat up" title="Raised by its nature">↑</span>'
        : i === r.nat.down ? '<span class="nat down" title="Lowered by its nature">↓</span>' : "";
      const cls = statView === "ivs" ? (v === 31 ? "iv-best" : v >= 26 ? "iv-good" : v <= 5 ? "iv-low" : "")
        : statView === "evs" ? (v ? "ev-some" : "muted")
        : statView === "base" ? (v >= 100 ? "iv-best" : v < 50 ? "iv-low" : "") : "";
      return `<td class="num ${cls}">${v}${mark}</td>`;
    };
    return `<div class="scroll"><table class="where-table stat-table">
      <thead><tr>${head("dex", "#", "num dex-col")}${head("name", "Pokémon", "")}${head("level", "Lv.")}<th>Nature</th>
        ${STAT_NAMES.map((nm, i) => head(i, nm)).join("")}${head("total", "Total")}
        ${statView === "ivs" ? "<th>Hidden Power</th>" : statView === "stats" ? `<th>Ability</th>${head("friend", "Friendship")}` : ""}</tr></thead>
      <tbody>${rows.map((r) => `<tr>
        <td class="num dex-col muted">${pad(r.p.id)}</td>
        <td><a class="stat-mon" href="pokemon.html?id=${r.p.id}"><img src="sprites/${r.mon.shiny ? "shiny" : "front"}/${pad(r.p.id)}.png" alt="" width="32" height="32" loading="lazy">
          <span><b>${esc(r.mon.nickname || r.p.name)}</b>${r.mon.nickname && r.mon.nickname.toLowerCase() !== r.p.name.toLowerCase() ? ` <span class="muted small">${esc(r.p.name)}</span>` : ""}
          <span class="muted small">${esc(r.where)}</span></span></a></td>
        <td class="num">${r.mon.level}</td>
        <td>${esc(r.mon.nature)}</td>
        ${STAT_NAMES.map((_, i) => cell(r, i)).join("")}
        <td class="num"><b>${total(r)}</b>${statView === "ivs" ? '<span class="muted small">/186</span>' : statView === "evs" ? '<span class="muted small">/510</span>' : ""}</td>
        ${statView === "ivs" ? `<td>${Dex.typeLink(r.hp.type)} <span class="muted small">${r.hp.power}</span></td>`
          : statView === "stats" ? `<td class="small">${esc(r.ability ?? "")}</td><td class="num${r.mon.friendship >= 220 ? " iv-best" : ""}">${r.mon.friendship ?? '<span class="muted">?</span>'}</td>` : ""}
      </tr>`).join("")}</tbody></table></div>`;
  }
  function drawStats() {
    const box = document.getElementById("stat-box");
    if (!box) return;
    box.innerHTML = statsTable();
    document.querySelectorAll("#stat-view button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === statView)));
    document.getElementById("stat-note").innerHTML = {
      stats: "Party Pokémon show the stats stored in the save; boxed ones are worked out the game's way from base stats, IVs, EVs, level and nature. Friendship is 0–255; <span class=\"iv-best\">220</span> or more evolves friendship evolvers.",
      base: "The species' base stats, the same for every Pokémon of that species. <span class=\"iv-best\">100</span> or more is high, <span class=\"iv-low\">under 50</span> low.",
      ivs: "IVs (0–31 per stat) are fixed when you get the Pokémon. <span class=\"iv-best\">31</span> is the best. Hidden Power's type and power come from them.",
      evs: "EVs come from battles and vitamins: up to 255 in a stat and 510 in all; every 4 is +1 to the stat at level 100.",
    }[statView] + (statView === "base" ? "" : ' <span class="nat up">↑</span><span class="nat down">↓</span> mark the stats its nature raises and lowers.');
  }
  root.addEventListener("click", (e) => {
    const v = e.target.closest("#stat-view button");
    if (v) { statView = v.dataset.view; drawStats(); return; }
    const sb = e.target.closest(".stat-table th button");
    if (sb) {
      const k = /^\d$/.test(sb.dataset.sort) ? +sb.dataset.sort : sb.dataset.sort;
      statSort = statSort?.key === k ? (statSort.dir < 0 ? { key: k, dir: 1 } : null) : { key: k, dir: k === "name" || k === "dex" ? 1 : -1 };
      drawStats();
    }
  });

  function render(message = "") {
    const time = `${s.playTime.h}:${String(s.playTime.m).padStart(2, "0")}`;
    const kantoIds = new Set(list.filter((p) => p.kanto).map((p) => p.id));
    const kanto = (arr) => arr.filter((id) => kantoIds.has(id)).length;

    // Progress over every area, in story order.
    const rows = areasData.areas.map((a) => ({ a, p: Dex.areaProgress(a, areasData.trainers) }));
    const sum = (k, i) => rows.reduce((n, r) => n + r.p[k][i], 0);
    const left = rows.filter((r) => r.p.items[0] < r.p.items[1] || r.p.trainers[0] < r.p.trainers[1]);

    const monCard = (m) => {
      const p = mons[m.species];
      if (!p) return "";
      const img = m.egg ? "" : `<img src="sprites/${m.shiny ? "shiny" : "front"}/${pad(p.id)}.png" alt="" width="64" height="64">`;
      return `<li class="save-mon">
        <a href="pokemon.html?id=${p.id}">${img}</a>
        <div>
          <div><a class="name" href="pokemon.html?id=${p.id}">${m.egg ? "Egg" : esc(m.nickname || p.name)}</a>
            ${m.shiny ? '<span class="kind" title="Shiny">★ Shiny</span>' : ""}</div>
          <div class="muted small">${m.egg ? `${esc(p.name)} egg` : `${m.nickname && m.nickname.toLowerCase() !== p.name.toLowerCase() ? `${esc(p.name)} · ` : ""}Lv. ${m.level} · ${m.nature}`}</div>
          ${m.egg ? "" : `<div class="mon-types">${p.types.map(Dex.typePill).join("")}</div>`}
          ${m.item ? `<div class="muted small">Holds ${esc(m.item)}</div>` : ""}
          ${friendBlock(m)}
          ${m.egg ? "" : `<ul class="small mon-moves">${m.moves.map((id) => `<li><a href="move.html?id=${id}">${esc(moves[id]?.name ?? id)}</a></li>`).join("")}</ul>`}
        </div>
      </li>`;
    };

    // Slots per pocket, from pret/pokefirered include/constants/global.h. A slot holds up to 999 of one item.
    const fill = (arr, cap) => { const free = cap - arr.length; return { free, level: free <= 0 ? " full" : free <= Math.max(2, Math.round(cap / 10)) ? " tight" : "" }; };
    const POCKETS = [["Items", s.bag.items, 42], ["Poké Balls", s.bag.balls, 13], ["Key items", s.bag.keyItems, 30],
      ["TMs & HMs", s.bag.tms, 58], ["Berries", s.bag.berries, 43], ["PC", s.pcItems, 30]];
    const pocketSummary = `<div class="pocket-summary">${POCKETS.map(([label, arr, cap]) => {
      const { free, level } = fill(arr, cap);
      return `<div class="pocket-tile${level}"><span>${label}</span><b>${free > 0 ? `${free}<small> free</small>` : "Full"}</b><span class="muted small">${arr.length}/${cap} used</span></div>`;
    }).join("")}</div>`;
    const pocket = (label, arr, cap) => {
      const { free, level } = fill(arr, cap);
      return `
      <div class="list"><h3>${label} <span class="pocket-count${level}">${arr.length}/${cap} · ${free ? `${free} free` : "Full"}</span></h3>
        <div class="pocket-bar${level}" role="img" aria-label="${arr.length} of ${cap} slots used"><span style="width:${(arr.length / cap) * 100}%"></span></div>
        ${arr.length ? `<div class="scroll"><table class="where-table area-table floor-table">
          <tbody>${arr.map(([n, q]) => `<tr><td>${esc(n)}</td><td class="num">${label === "Key items" ? "" : `×${q}`}</td></tr>`).join("")}</tbody>
        </table></div>` : `<p class="muted small">Empty</p>`}</div>`;
    };

    root.innerHTML = `
      <section class="save-hero">
        <div>
          <h1>${esc(s.name)}</h1>
          <div class="muted">ID ${String(s.tid).padStart(5, "0")} · Played ${time} · ₽${s.money.toLocaleString("en-US")}${s.coins ? ` · ${s.coins} coins` : ""}${s.rival ? ` · Rival ${esc(s.rival)}` : ""}</div>
          <div class="muted small">From ${s.state ? "save state " : ""}${esc(s.file || "save file")}, imported ${new Date(s.imported).toLocaleString()}</div>
        </div>
        <div class="badges" aria-label="Badges">${BADGES.map((b, i) =>
          `<span class="badge${s.badges[i] ? " got" : ""}" title="${b} Badge${s.badges[i] ? "" : " (not yet)"}">${b}</span>`).join("")}</div>
      </section>

      <section class="panel save-stats">
        <div class="stat"><b>${kanto(s.owned)}<span class="muted">/151</span></b><span>Kanto Pokédex caught</span><span class="muted small">${kanto(s.seen)} seen</span></div>
        <div class="stat"><b>${s.owned.length}<span class="muted">/386</span></b><span>National Pokédex caught</span><span class="muted small">${s.seen.length} seen${s.nationalDex ? "" : " · National Dex not unlocked"}</span></div>
        <div class="stat"><b>${sum("items", 0)}<span class="muted">/${sum("items", 1)}</span></b><span>Items found</span><span class="muted small">On the ground and hidden</span></div>
        <div class="stat"><b>${sum("trainers", 0)}<span class="muted">/${sum("trainers", 1)}</span></b><span>Trainers beaten</span><span class="muted small">${s.badges.filter(Boolean).length} of 8 badges</span></div>
      </section>
      ${achLine}

      <section class="panel area-part">
        <h2>Party</h2>
        <ul class="save-mons">${s.party.map(monCard).join("")}</ul>
      </section>

      ${s.boxes.some((b) => b.mons.some(Boolean)) ? `
      <section class="panel area-part">
        <h2>PC boxes</h2>
        ${s.boxes.filter((b) => b.mons.some(Boolean)).map((b) => `
          <h3>${esc(b.name)} <span class="muted small">${b.mons.filter(Boolean).length}</span></h3>
          <div class="box-grid">${b.mons.map((m) => {
            const p = m && mons[m.species];
            return p ? `<a href="pokemon.html?id=${p.id}" title="${esc(m.egg ? `${p.name} egg` : `${m.nickname || p.name} (${p.name}) Lv. ${m.level}`)}${m.shiny ? " ★" : ""}">
              ${m.egg ? '<span class="egg">Egg</span>' : `<img src="sprites/${m.shiny ? "shiny" : "front"}/${pad(p.id)}.png" alt="${esc(p.name)}" width="48" height="48" loading="lazy">`}<span>${m.egg ? "" : m.level}</span></a>` : "<span></span>";
          }).join("")}</div>`).join("")}
      </section>` : ""}

      <section class="panel area-part" id="stats">
        <div class="threats-head">
          <h2>Pokémon stats</h2>
          <div class="dex-toggle small" role="group" aria-label="Show" id="stat-view">
            <button type="button" data-view="stats">Stats</button>
            <button type="button" data-view="base">Base</button>
            <button type="button" data-view="ivs">IVs</button>
            <button type="button" data-view="evs">EVs</button>
          </div>
        </div>
        <p class="muted small" id="stat-note"></p>
        <div id="stat-box"></div>
      </section>

      <section class="panel area-part">
        <details class="method-fold todo-fold">
          <summary><h2 class="method-h">Still to do <span class="method-count muted small">${left.length ? `${left.length} area${left.length === 1 ? "" : "s"}` : "All done"}</span></h2></summary>
        ${left.length ? `<p class="muted small">Areas with items not yet found or trainers not yet beaten, in story order.</p>
        <div class="scroll"><table class="where-table area-table floor-table todo-table">
          <thead><tr><th>Area</th><th class="num">Items left</th><th class="num">Trainers left</th></tr></thead>
          <tbody>${left.map(({ a, p }) => `<tr>
            <td><a href="area.html?id=${a.id}">${esc(a.name)}</a> <span class="muted small">${esc(a.chapter)}</span></td>
            <td class="num">${p.items[1] - p.items[0] || ""}</td>
            <td class="num">${p.trainers[1] - p.trainers[0] || ""}</td></tr>`).join("")}</tbody>
        </table></div>` : `<p>Every item found and every trainer beaten.</p>`}
        </details>
      </section>

      <section class="panel area-part">
        <h2>Bag</h2>
        <p class="muted small">Each pocket has a fixed number of slots. A slot holds one kind of item, up to 999 of it,
          so only a new kind of item needs a free slot. Items that don't fit can go in the PC.</p>
        ${pocketSummary}
        <div class="floor-lists">
          ${POCKETS.map(([label, arr, cap]) => pocket(label, arr, cap)).join("")}
        </div>
      </section>

      <section class="panel save-controls">
        <h2>Progress on the other pages</h2>
        <label class="check"><input type="checkbox" id="show-progress"${Dex.saveHidden ? "" : " checked"}>
          Show this save's progress across the site (Caught/Seen tags, items picked up, trainers beaten)</label>
        <p class="muted small">Turn it off to browse without your progress for a while; the save stays here and you can
          turn it back on any time, here or with the <b>Save progress</b> switch at the top of every page.</p>
        <p><button type="button" class="button danger" id="forget">Reset: remove this save</button>
          <span class="muted small">Clears all progress from every page. Your save file itself isn't touched, and
            achievements you've earned come back when you upload it again.</span></p>
      </section>

      ${importer(message)}`;
    wire();
    drawStats();
  }
  render();
})();
