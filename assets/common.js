// Shared helpers for all pages.
const Dex = {
  pad: (n) => String(n).padStart(3, "0"),
  esc: (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`),
  // Data files carry the data's version, so a browser fetches them again after an update
  // (the deploy workflow sets DATA_VERSION with scripts/stamp_assets.py; empty in the repo).
  DATA_VERSION: "",
  json: (url) => fetch(Dex.DATA_VERSION ? `${url}?v=${Dex.DATA_VERSION}` : url).then((r) => r.json()),

  // Kanto/National choice, shared by the pages that have the toggle.
  getDex() {
    try { return JSON.parse(sessionStorage.getItem("grid") || "{}").dex === "national" ? "national" : "kanto"; }
    catch { return "kanto"; }
  },
  setDex(dex) {
    try {
      const g = JSON.parse(sessionStorage.getItem("grid") || "{}");
      sessionStorage.setItem("grid", JSON.stringify({ ...g, dex }));
    } catch {}
  },

  // The 17 types, in the usual chart order.
  TYPES: ["Normal", "Fire", "Water", "Electric", "Grass", "Ice", "Fighting", "Poison", "Ground", "Flying",
    "Psychic", "Bug", "Rock", "Ghost", "Dragon", "Dark", "Steel"],
  // Gen III: a damaging move is physical or special by its type.
  PHYSICAL_TYPES: new Set(["Normal", "Fighting", "Flying", "Poison", "Ground", "Rock", "Bug", "Ghost", "Steel"]),
  typeUrl: (t) => `type.html?id=${t.toLowerCase()}`,
  // A type pill that links to the type's page (`label` to show something shorter).
  typeLink: (t, label = t) => `<a class="pill type-bg-${t.toLowerCase()}" href="${Dex.typeUrl(t)}" title="${t} type">${label}</a>`,
  // How much `attack` does to a Pokémon of the `defend` types (a type or a list), from matchups.json's typeChart.
  effectiveness: (chart, attack, defend) => [].concat(defend).reduce((m, d) => m * (chart[attack]?.[d] ?? 1), 1),
  // Gen III abilities that change what hurts a Pokémon.
  ABILITY_DEFENSE: {
    "Levitate": (t, m) => (t === "Ground" ? 0 : m),
    "Flash Fire": (t, m) => (t === "Fire" ? 0 : m),
    "Volt Absorb": (t, m) => (t === "Electric" ? 0 : m),
    "Water Absorb": (t, m) => (t === "Water" ? 0 : m),
    "Thick Fat": (t, m) => (t === "Fire" || t === "Ice" ? m / 2 : m),
    "Wonder Guard": (t, m) => (m > 1 ? m : 0),
  },
  // Damage a species takes from each attacking type: {type: multiplier}. `abilities` are names; one counts only when
  // it's the species' only ability.
  typeDefense(chart, types, abilities) {
    const fx = abilities.length === 1 ? Dex.ABILITY_DEFENSE[abilities[0]] : null;
    return Object.fromEntries(Dex.TYPES.map((t) => {
      const m = Dex.effectiveness(chart, t, types);
      return [t, fx ? fx(t, m) : m];
    }));
  },
  multText: (m) => ({ 4: "×4", 2: "×2", 1: "×1", 0.5: "×½", 0.25: "×¼", 0: "×0" })[m] ?? `×${m}`,

  // The full type chart: attacking types as rows and defending types as columns, or the other way round when
  // `flipped`; types link to their pages.
  typeChartTable(chart, flipped = false) {
    const T = Dex.TYPES;
    const cls = (v) => v === 1 ? "" : v === 0 ? "x0" : v > 1 ? "x2" : "xh";
    const cell = (v) => v === 1 ? "" : v === 0 ? "0" : v === 2 ? "2" : "½";
    const [down, across] = flipped ? ["Defend", "Attack"] : ["Attack", "Defend"];
    return `<table class="type-chart">
      <thead><tr><th class="corner"><span>${down} ↓</span><span>${across} →</span></th>${T.map((t) =>
        `<th scope="col">${Dex.typeLink(t, t.slice(0, 3))}</th>`).join("")}</tr></thead>
      <tbody>${T.map((r) => `<tr><th scope="row">${Dex.typeLink(r)}</th>${T.map((c) => {
        const [a, d] = flipped ? [c, r] : [r, c];
        const v = Dex.effectiveness(chart, a, d);
        return `<td class="${cls(v)}" title="${a} → ${d}: ${Dex.multText(v)}">${cell(v)}</td>`;
      }).join("")}</tr>`).join("")}</tbody>
    </table>`;
  },

  typeText: (t) => `<span class="type-${t.toLowerCase()}">${t}</span>`,
  typePill: (t) => Dex.typeLink(t),
  category: (c) => `<span class="cat cat-${c.toLowerCase()}">${c}</span>`,
  power: (m) => (m.power > 1 ? m.power : m.power === 1 ? `<span class="muted" title="Varies or fixed damage">—</span>` : "—"),
  accuracy: (m) => (m.accuracy ? `${m.accuracy}%` : "—"),

  // A table row for a move; `lead` is an optional first cell (level, TM number…).
  moveRow(m, lead, extra = "") {
    return `<tr>
      ${lead === undefined ? "" : `<td class="lead">${lead}</td>`}
      <td class="mv-name"><a href="move.html?id=${m.id}">${Dex.esc(m.name)}</a>${extra}</td>
      <td>${Dex.typePill(m.type)}</td>
      <td>${Dex.category(m.category)}</td>
      <td class="num">${Dex.power(m)}</td>
      <td class="num">${Dex.accuracy(m)}</td>
      <td class="num">${m.pp}</td>
    </tr>`;
  },
  moveHead(lead) {
    return `<thead><tr>${lead ? `<th class="lead">${lead}</th>` : ""}<th>Move</th><th>Type</th><th>Cat.</th>
      <th class="num">Power</th><th class="num">Acc.</th><th class="num">PP</th></tr></thead>`;
  },

  // Every way to get a Pokémon (`from` in data/pokemon.json), in one version ("FR"/"LG") or, with none, in any.
  // Its keys are the versions that have it, or "other" when neither does.
  monFrom: (p, version) => version ? p.from?.[version] || [] : Object.values(p.from || {}).flat(),
  // The FireRed/LeafGreen tag of a Pokémon only one version has.
  monVer: (p) => p.from && !p.from.other ? Dex.ver(Object.keys(p.from)) : "",
  // A FireRed/LeafGreen tag for things only in one version; nothing when in both.
  ver: (v) => v.length === 2 ? "" : v[0] === "FR"
    ? ' <span class="ver fr" title="FireRed only">FireRed</span>'
    : ' <span class="ver lg" title="LeafGreen only">LeafGreen</span>',
  levels: (lo, hi) => (lo === hi ? String(lo) : `${lo}–${hi}`),

  // Small Pokémon cards (sprite, name, a note line) linking to their pages.
  monCard(p, note = "") {
    return `<li><a href="pokemon.html?id=${p.id}">
      <img src="sprites/front/${Dex.pad(p.id)}.png" alt="" width="64" height="64" loading="lazy">
      <span class="t-name">${Dex.esc(p.name)}</span>
      ${note ? `<span class="t-how muted">${note}</span>` : ""}
    </a></li>`;
  },

  // A Pokémon in the big grid (the Pokémon tab and Advanced search): sprite, number, name, types, and its state in the
  // save; `note` is an extra line, like the value the list is sorted by.
  dexCard(p, note = "") {
    const li = document.createElement("li");
    li.className = "card";
    const st = Dex.saveDex(p.id); // from the imported save, if any
    if (st) li.classList.add(`save-${st}`);
    li.innerHTML = `
      <a href="pokemon.html?id=${p.id}">
        <img src="sprites/front/${Dex.pad(p.id)}.png" alt="" width="64" height="64" loading="lazy">
        <div class="num">#${Dex.pad(p.id)}${Dex.saveTag(p.id)}</div>
        <span class="name">${p.name}</span>
      </a>
      <div class="types">${p.types.map(Dex.typeText).join('<span class="sep">·</span>')}</div>${Dex.monVer(p)}${note}`;
    return li;
  },

  // The in-game region map (images/maps/<key>.png, 192×144) with clickable places.
  // Grid cells are 8px and start at (8, 16) on the image. `places` are
  // {name, cells, href?}, in the game's order: towns, then routes, then caves and buildings.
  // Several places can share a cell (Safari Zone sits on Fuchsia City's dot, Mt. Moon on
  // Route 4). Each cell opens one page: the first place there that has a page or is `current`,
  // so a dot always opens its town and a route cell its route. A cell is highlighted when
  // `current` is any of the places on it.
  regionMap({ key, places, current }) {
    const cell = ([x, y]) =>
      `left:${((8 + 8 * x) / 192) * 100}%;top:${((16 + 8 * y) / 144) * 100}%;width:${(8 / 192) * 100}%;height:${(8 / 144) * 100}%`;
    const at = new Map();
    for (const pl of places) for (const c of pl.cells) {
      const k = c.join(",");
      if (!at.has(k)) at.set(k, { c, here: [] });
      if (!at.get(k).here.includes(pl)) at.get(k).here.push(pl);
    }
    const cells = [...at.values()].map(({ c, here }) => {
      const pl = here.find((p) => p.href || p.name === current) || here[0];
      const cls = `rm-cell${here.some((p) => p.name === current) ? " current" : ""}`;
      const also = here.filter((p) => p !== pl).map((p) => p.name).join("|");
      const attrs = `class="${cls}" style="${cell(c)}" data-place="${Dex.esc(pl.name)}"${also ? ` data-also="${Dex.esc(also)}"` : ""} title="${Dex.esc(pl.name)}"`;
      return pl.href && pl.name !== current
        ? `<a ${attrs} href="${pl.href}" aria-label="${Dex.esc(pl.name)}"></a>`
        : `<span ${attrs}></span>`;
    }).join("");
    return `<div class="rmap"><img src="images/maps/${key}.png" alt="" width="192" height="144">${cells}</div>`;
  },

  // Hovering or focusing a place lights up all of its cells, and names it in `label`.
  wireRegionMap(root, label) {
    const set = (name) => {
      root.querySelectorAll(".rm-cell.hover").forEach((c) => c.classList.remove("hover"));
      if (name) root.querySelectorAll(`.rm-cell[data-place="${CSS.escape(name)}"]`).forEach((c) => c.classList.add("hover"));
      if (label) label.textContent = name || label.dataset.default || "";
    };
    root.addEventListener("pointerover", (e) => set(e.target.closest(".rm-cell")?.dataset.place));
    root.addEventListener("pointerleave", () => set(null));
    root.addEventListener("focusin", (e) => set(e.target.closest(".rm-cell")?.dataset.place));
    root.addEventListener("focusout", () => set(null));
  },

  // Site-wide search in the header. Each tab adds a source: a label and a loader that
  // returns [{name, url, sub?, img?, keys?: extra strings to match}].
  searchSources: [
    {
      label: "Pokémon",
      load: () => Dex.json("data/pokemon.json").then((list) => list.map((p) => ({
        name: p.name, url: `pokemon.html?id=${p.id}`, img: `sprites/front/${Dex.pad(p.id)}.png`,
        sub: `#${Dex.pad(p.id)} · ${p.types.join(" · ")}`, keys: [String(p.id), Dex.pad(p.id), `#${Dex.pad(p.id)}`],
      }))),
    },
    {
      label: "Moves",
      load: () => Dex.json("data/moves.json").then((moves) => Object.values(moves)
        .filter((m) => m.id !== "struggle")
        .map((m) => ({ name: m.name, url: `move.html?id=${m.id}`, sub: `${m.type} · ${m.category}` }))),
    },
    {
      label: "Items",
      load: () => Dex.items().then((list) => list.filter((it) => it.obtainable).map((it) => ({
        name: it.name, url: Dex.itemUrl(it.id), img: Dex.itemIcon(it.id),
        sub: it.move ? `${it.category} · ${it.moveName}` : it.category, keys: it.key ? [it.key] : [],
      }))),
    },
    {
      label: "Types",
      load: () => Promise.resolve(Dex.TYPES.map((t) => ({ name: t, url: Dex.typeUrl(t), sub: `${t} type` }))),
    },
    {
      label: "Status",
      load: () => Dex.statuses().then((list) => list.map((s) => ({
        name: s.name, url: Dex.statusUrl(s.id), sub: s.kind === "major" ? `Status condition${s.abbr ? ` · ${s.abbr}` : ""}` : "Battle condition",
      }))),
    },
    {
      label: "Areas",
      load: () => Dex.json("data/areas.json").then((d) => d.areas.map((a) => ({
        name: a.name, url: `area.html?id=${a.id}`, sub: a.island || a.region,
      }))),
    },
    {
      label: "Achievements",
      load: () => Dex.json("data/achievements.json").then((d) => d.achievements.map((a) => ({
        name: a.name, url: `achievements.html#${a.id}`, img: Dex.itemIcon(`${a.ball}-ball`), sub: a.how,
      }))),
    },
  ],
  // Status conditions (data/statuses.json, a list), loaded once.
  statuses: () => (Dex._statuses ??= Dex.json("data/statuses.json")),
  statusUrl: (id) => `status.html#${id}`,
  // A status chip linking to its section of the Status tab; tapping it opens the status popover.
  // `extra` is shown after the name (a chance, for example).
  statusChip: (s, extra = "") => `<a class="st st-${s.id}${s.kind === "major" ? " st-major" : ""}" href="${Dex.statusUrl(s.id)}"
    title="${Dex.esc(s.summary)}">${Dex.esc(s.name)}${extra ? ` <span class="st-extra">${extra}</span>` : ""}</a>`,
  // Items (data/items.json, a list in the game's order), loaded once. TMs and HMs get their move's name (moveName).
  items: () => (Dex._itemsP ??= Promise.all([Dex.json("data/items.json"), Dex.json("data/moves.json")]).then(([list, moves]) => {
    list.forEach((it) => { if (it.move && moves[it.move]) it.moveName = moves[it.move].name; });
    return list;
  })),
  // name -> item, by its shown name and by the name the areas and saves use ("TM26 Earthquake", "Hp Up").
  itemsByName: () => (Dex._itemsByName ??= Dex.items().then((list) =>
    new Map(list.flatMap((it) => [[it.name, it], ...(it.key ? [[it.key, it]] : [])])))),
  // Kinds of item, in roughly the order of the bag's pockets.
  ITEM_KINDS: ["Medicine", "Poké Balls", "Hold items", "Battle items", "Evolution", "Berries", "TM", "HM",
    "Key Items", "Field items", "Mail", "Other"],
  itemUrl: (id) => `item.html?id=${id}`,
  itemIcon: (id) => `images/items/${id}.png`,
  // An item's name linking to its page (tapping it opens the item popover); `label` to show other text.
  itemLink: (it, label = it.name) => `<a class="item-link" href="${Dex.itemUrl(it.id)}">${Dex.esc(label)}</a>`,
  money: (n) => `₽${n.toLocaleString("en-US")}`,
  // Short lines on how to get an item: ["Marts: Celadon City, …", …].
  itemWays(it) {
    const places = (list) => {
      const names = [...new Set(list.map((x) => x.place))];
      return names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(", ");
    };
    const out = [];
    if (it.shops) out.push(["Buy", places(it.shops)]);
    if (it.found) out.push(["Find", places(it.found)]);
    if (it.gifts) out.push(["Gift", places(it.gifts)]);
    if (it.prizes) out.push(["Prize", it.prizes.map((p) => `${p.place} Game Corner, ${p.coins.toLocaleString("en-US")} coins`).join("; ")]);
    if (it.wild) out.push(["Wild", `held by ${it.wild.length} Pokémon`]);
    if (it.pickup) out.push(["Pickup", `${it.pickup}% of Pickup finds`]);
    if (it.note) out.push(["How", it.note]);
    return out;
  },
  // Where to get an item, as [title, html] sections ("Buy", "Find", "Gift"…) with tables linking to areas.
  // `mons` (id -> Pokémon) is only needed for items held by wild Pokémon.
  itemWhere(it, mons = {}) {
    const esc = Dex.esc;
    const place = (x) => `<a href="area.html?id=${x.area}${x.map ? `#map-${x.map}` : ""}">${esc(x.place)}</a>${x.floor ? ` <span class="muted">${esc(x.floor)}</span>` : ""}`;
    const table = (head, rows) => `<div class="scroll"><table class="moves-table item-where">
      <thead><tr>${head.map((h) => `<th${h.startsWith("#") ? ' class="num"' : ""}>${h.replace("#", "")}</th>`).join("")}</tr></thead>
      <tbody>${rows.join("")}</tbody></table></div>`;
    const out = [];
    if (it.shops) out.push(["Buy", table(["Where", "#Price"], it.shops.map((s) =>
      `<tr><td>${place(s)}${s.vending ? ' <span class="muted small">(vending machine)</span>' : ""}</td><td class="num">${Dex.money(s.vending || it.price)}</td></tr>`))]);
    if (it.found) out.push(["Find", table(["Where", "How"], it.found.map((x) =>
      `<tr><td>${place(x)}</td><td>${x.hidden ? "Hidden" : "Item ball"}${x.underfoot ? ` <span class="muted small">(stand on it and use the ${Dex.itemLink({ id: "itemfinder", name: "Itemfinder" })})</span>` : ""}${x.qty > 1 ? ` ×${x.qty}` : ""}${x.renew ? ` <span class="muted small">(comes back, ${x.renew}%)</span>` : ""}</td></tr>`))]);
    if (it.gifts) out.push(["Gift", table(["Where", "From"], it.gifts.map((g) =>
      `<tr><td>${place(g)}</td><td>${g.who ? esc(g.who) : '<span class="muted">Story event</span>'}${g.for ? ` <span class="muted small">for ${esc(g.for)}</span>` : ""}</td></tr>`))]);
    if (it.prizes) out.push(["Game Corner prize", table(["Where", "#Coins"], it.prizes.map((p) =>
      `<tr><td>${place(p)}</td><td class="num">${p.coins.toLocaleString("en-US")}</td></tr>`))]);
    if (it.wild) out.push(["Held by wild Pokémon", `<ul class="threats">${it.wild.filter((w) => mons[w.id]).map((w) => Dex.monCard(mons[w.id], `${w.chance}% held`)).join("")}</ul>`]);
    if (it.pickup) out.push(["Pickup", `<p class="note">After each battle, a party Pokémon with the Pickup ability that holds nothing
      has a 10% chance to find an item; ${it.pickup}% of those finds are ${esc(it.name)}.</p>
      <ul class="threats">${(it.pickupBy || []).filter((id) => mons[id]).map((id) => Dex.monCard(mons[id], "Pickup")).join("")}</ul>`]);
    return out;
  },
  // The TMs/HMs that teach a move (usually none or one).
  movesTMs: (id) => Dex.items().then((list) => list.filter((it) => it.move === id && (it.category === "TM" || it.category === "HM"))),
  // Which statuses a move can cause: [{status, chance, note}].
  async movesStatuses(id) {
    const list = await Dex.statuses();
    return list.flatMap((s) => s.moves.filter((m) => m.id === id).map((m) => ({ status: s, chance: m.chance, note: m.note })));
  },
  chanceText: (c) => (c >= 100 ? "" : `${c}%`),

  norm: (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9#]+/g, " ").trim(),

  // What the save pickers offer: save files, then save states (Delta's .svs, VisualBoyAdvance-M's .sgm).
  SAVE_TYPES: ".sav,.srm,.dmsync,.dsv,.svs,.sgm,application/octet-stream",
  // The imported save (see save.html), kept in this browser only; null if none.
  storedSave: (() => {
    try { return JSON.parse(localStorage.getItem("dexSave") || "null"); } catch { return null; }
  })(),
  // Whether the save's progress is hidden for now (the save is kept; the toggle in the header).
  saveHidden: (() => { try { return localStorage.getItem("dexSaveHidden") === "1"; } catch { return false; } })(),
  // The save whose progress pages show: null if there's none or it's hidden.
  get save() { return Dex.saveHidden ? null : Dex.storedSave; },
  setSaveHidden(hidden) {
    if (hidden) localStorage.setItem("dexSaveHidden", "1"); else localStorage.removeItem("dexSaveHidden");
    location.reload();
  },
  // Forget the save entirely: every page goes back to showing no progress.
  clearSave() {
    localStorage.removeItem("dexSave");
    localStorage.removeItem("dexSaveFile");
    localStorage.removeItem("dexSaveHidden");
    location.reload();
  },
  // The imported save file itself, for the Save editor: its bytes, or null (a save state, or imported before it was kept).
  storedSaveFile() {
    try {
      const data = localStorage.getItem("dexSaveFile");
      return data ? Uint8Array.from(atob(data), (c) => c.charCodeAt(0)) : null;
    } catch { return null; }
  },
  // Whether an event flag is set in the imported save (item picked up, trainer beaten…).
  saveFlag(n) {
    const s = Dex.save;
    return !!s && n != null && (parseInt(s.flags.substr((n >> 3) * 2, 2), 16) & (1 << (n & 7))) !== 0;
  },
  // A species' state in the save: "owned", "seen" or "unseen" (null without a save).
  saveDex(id) {
    const s = Dex.save;
    if (!s) return null;
    Dex._owned ??= new Set(s.owned);
    Dex._seen ??= new Set(s.seen);
    return Dex._owned.has(id) ? "owned" : Dex._seen.has(id) ? "seen" : "unseen";
  },
  // A Caught or Seen tag for a species, from the save (nothing without a save or if unseen).
  saveTag(id) {
    const st = Dex.saveDex(id);
    return st === "owned" ? '<span class="save-tag">Caught</span>' : st === "seen" ? '<span class="save-tag seen">Seen</span>' : "";
  },
  // How many of these species the save has caught: [caught, total] (distinct species).
  saveCaught(ids) {
    const all = [...new Set(ids)];
    return [all.filter((id) => Dex.saveDex(id) === "owned").length, all.length];
  },
  // "3/14 caught · 2/5 items found"-style progress, leaving out counts with nothing to count.
  // parts: [[done, total, words], …]
  saveCounts: (parts) => parts.filter(([, total]) => total).map(([done, total, w]) => `${done}/${total} ${w}`).join(" · "),
  // ----- Pokémon stats, worked out the game's way (Gen III) -----
  STAT_NAMES: ["HP", "Atk", "Def", "SpA", "SpD", "Spe"],
  // A nature raises one of Atk, Def, Spe, SpA, SpD (row) and lowers another (column); index in STAT_NAMES.
  natureEffect(name) {
    const NATURES = ["Hardy", "Lonely", "Brave", "Adamant", "Naughty", "Bold", "Docile", "Relaxed", "Impish", "Lax",
      "Timid", "Hasty", "Serious", "Jolly", "Naive", "Modest", "Mild", "Quiet", "Bashful", "Rash",
      "Calm", "Gentle", "Sassy", "Careful", "Quirky"];
    const NATURE_STATS = [1, 2, 5, 3, 4];
    const i = NATURES.indexOf(name);
    if (i < 0 || i % 6 === 0) return { up: -1, down: -1 }; // the five neutral natures
    return { up: NATURE_STATS[Math.floor(i / 5)], down: NATURE_STATS[i % 5] };
  },
  // A save Pokémon's stats [HP, Atk, Def, SpA, SpD, Spe] from its species' base stats (base-stats.json),
  // IVs, EVs, level and nature (CalculateMonStats). null without IVs.
  calcStats(m, b) {
    const nat = Dex.natureEffect(m.nature);
    if (!b || !m.ivs) return null;
    return b.map((bs, i) => {
      const core = Math.floor(((2 * bs + m.ivs[i] + Math.floor(m.evs[i] / 4)) * m.level) / 100);
      if (i === 0) return m.species === 292 ? 1 : core + m.level + 10; // Shedinja always has 1 HP
      const v = core + 5;
      return i === nat.up ? Math.floor((v * 110) / 100) : i === nat.down ? Math.floor((v * 90) / 100) : v;
    });
  },
  // Every Pokémon the save holds, party then boxes: [{mon, where}].
  saveMons() {
    const s = Dex.save;
    if (!s) return [];
    return [...s.party.map((mon) => ({ mon, where: "Party" })),
      ...s.boxes.flatMap((b) => b.mons.filter(Boolean).map((mon) => ({ mon, where: b.name })))];
  },
  // The rival's battles come in three versions, one per starter; only one is fought.
  trainerKey: (id) => id.replace(/_(SQUIRTLE|BULBASAUR|CHARMANDER)$/, ""),
  // What's been done in an area by the imported save: {items: [done, total], trainers: [done, total]}.
  areaProgress(a, trainers) {
    // Renewable hidden items come and go, so they never count as found or left.
    const items = a.areas.flatMap((f) => f.items).filter((i) => i.flag != null && !i.renew);
    const groups = new Map();
    for (const t of a.areas.flatMap((f) => f.trainers)) {
      const k = Dex.trainerKey(t.id);
      groups.set(k, groups.get(k) || Dex.saveFlag(trainers[t.id].flag));
    }
    return {
      items: [items.filter((i) => Dex.saveFlag(i.flag)).length, items.length],
      trainers: [[...groups.values()].filter(Boolean).length, groups.size],
    };
  },
  // A renewable hidden item's state in the save (null without one): "here" (on the ground now),
  // "gone" (hidden, on the map the save stands on: you've already walked in, so it's really not there)
  // or "chance" (hidden elsewhere; walking in may bring it back). Shane: ignore the game's 1,500-step
  // counter (VAR_RENEWABLE_ITEM_STEP_COUNTER) and assume a reroll whenever you walk in.
  renewState(it, map) {
    if (!Dex.save || !it.renew || it.flag == null) return null;
    if (!Dex.saveFlag(it.flag)) return "here";
    return map && Dex.save.map === map ? "gone" : "chance";
  },
  // A map pin for "you're here" lines.
  hereIcon: `<svg class="here-pin" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z" fill="currentColor"/><circle cx="12" cy="10" r="2.6" fill="#fff"/></svg>`,
  // Where the save stands, from its map folder name (null without a save or for link-cable rooms):
  // {area, floor, place, href}. A map with no page of its own (a house, a Pokémon Center) falls back
  // to the area it belongs to by name prefix ("ViridianCity_PokemonCenter_1F" -> Viridian City);
  // `place` names the spot inside the area, `floor` is set only when that map has its own section.
  saveWhere(areas) {
    const map = Dex.save?.map;
    if (!map) return null;
    const floors = areas.flatMap((a) => a.areas.map((f) => ({ a, f })));
    let hit = floors.find((x) => x.f.map === map);
    let floor = hit?.f || null;
    if (!hit) {
      hit = floors.filter((x) => map.startsWith(x.f.map + "_")).sort((p, q) => q.f.map.length - p.f.map.length)[0]
        || floors.find((x) => x.f.map.split("_")[0] === map.split("_")[0]);
    }
    if (!hit) return null;
    const a = hit.a;
    const words = (s) => s.replace(/_/g, " ").replace(/([a-z])([A-Z0-9])/g, "$1 $2").replace(/\bPokemon\b/g, "Pokémon").trim();
    const rest = floor ? floor.name : words(map.startsWith(hit.f.map + "_") ? map.slice(hit.f.map.length + 1) : map.split("_").slice(1).join("_"));
    return { area: a, floor, place: rest && rest !== a.name ? rest : "",
      href: `area.html?id=${a.id}${floor && a.areas.length > 1 ? `#map-${floor.map}` : ""}` };
  },
  // Whether the save's bag or PC holds an item (by its shown name).
  saveHasItem(name) {
    const s = Dex.save;
    return !!s && [...Object.values(s.bag).flat(), ...s.pcItems].some(([n]) => n === name);
  },
  // How many of an item the save has: { bag, pc, held, total } (held: by party or boxed Pokémon).
  saveItemCount(it) {
    const s = Dex.save;
    const is = (n) => !!n && (n === it.name || n === it.key);
    const sum = (list) => list.reduce((n, [name, qty]) => n + (is(name) ? qty : 0), 0);
    const bag = s ? sum(Object.values(s.bag).flat()) : 0, pc = s ? sum(s.pcItems) : 0;
    const held = s ? [...s.party, ...s.boxes.flatMap((b) => b.mons)].filter((m) => is(m?.item)).length : 0;
    return { bag, pc, held, total: bag + pc + held };
  },
  // A tag for an item your party or boxed Pokémon hold: "Held by Pikachu", or "Held by 3 Pokémon" with
  // the names on hover ("" if none do). `mons` maps id -> Pokémon.
  saveHeldTag(it, mons) {
    const s = Dex.save;
    const names = !s ? [] : [...s.party, ...s.boxes.flatMap((b) => b.mons)]
      .filter((m) => m?.item && (m.item === it.name || m.item === it.key))
      .map((m) => (m.egg ? "an Egg" : mons[m.species]?.name || m.nickname));
    if (!names.length) return "";
    return `<span class="save-tag held" title="Held by ${Dex.esc(names.join(", "))}">Held by ${names.length > 1 ? `${names.length} Pokémon` : Dex.esc(names[0])}</span>`;
  },
};

// A floating "back to top" button (bottom right, above the Save progress switch), shown once the page is scrolled.
(function toTop() {
  if (!document.querySelector("header.site")) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "to-top";
  b.title = b.ariaLabel = "Back to top";
  b.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 5l-7 7m7-7l7 7M12 5v14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  b.addEventListener("click", () => window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  const update = () => b.classList.toggle("shown", window.scrollY > window.innerHeight * 0.6);
  window.addEventListener("scroll", update, { passive: true });
  update();
  document.body.append(b);
  document.body.classList.add("has-to-top");
})();

// On long reading pages (Info, Status, a Pokémon, an area with several maps), a floating "On this page" button (bottom right,
// under Back to top) opens an outline of the page's sections to jump to. Built from the page's headings when opened, so it
// covers sections that scripts render later and works with any version of the page's HTML.
(function outline() {
  const main = document.querySelector("main.info-page, main.status-page, main.mon-page, main.compare-page, main.area-page");
  if (!document.querySelector("header.site") || !main) return;
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "outline-btn";
  b.title = "On this page";
  b.setAttribute("aria-label", "On this page");
  b.setAttribute("aria-expanded", "false");
  b.setAttribute("aria-controls", "outline-panel");
  b.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="4.5" cy="6" r="1.5" fill="currentColor"/><circle cx="4.5" cy="12" r="1.5" fill="currentColor"/><circle cx="4.5" cy="18" r="1.5" fill="currentColor"/></svg>`;
  const panel = document.createElement("nav");
  panel.className = "outline-panel";
  panel.id = "outline-panel";
  panel.setAttribute("aria-label", "On this page");
  panel.hidden = true;

  // Sections are <section id> elements holding an h2; an h2 outside one (like Status's group titles) is a label.
  const entries = () => [...main.querySelectorAll("h2")].filter((h) => !h.closest("[hidden]")).map((h) => {
    const sec = h.closest("section[id]");
    const c = h.cloneNode(true);
    c.querySelectorAll(".st, .here-tag").forEach((x) => x.remove()); // Status's abbreviation badges (BRN, PSN…), an area's "You're here"
    const text = c.textContent.replace(/\s+/g, " ").trim();
    return sec && main.contains(sec) && sec !== main ? { id: sec.id, el: sec, text } : { text };
  }).filter((e) => e.text);
  const current = (list) => {
    let cur = null;
    for (const e of list) if (e.el && e.el.getBoundingClientRect().top <= 80) cur = e;
    return cur || list.find((e) => e.el);
  };
  const close = (focus) => {
    if (panel.hidden) return;
    panel.hidden = true;
    b.setAttribute("aria-expanded", "false");
    if (focus) b.focus();
  };
  const open = () => {
    const list = entries();
    const cur = current(list);
    panel.innerHTML = `<div class="outline-title">On this page</div>` + list.map((e) => e.el
      ? `<a href="#${Dex.esc(e.id)}"${e === cur ? ` aria-current="true"` : ""}>${Dex.esc(e.text)}</a>`
      : `<div class="outline-group">${Dex.esc(e.text)}</div>`).join("");
    panel.hidden = false;
    b.setAttribute("aria-expanded", "true");
    panel.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
  };
  b.addEventListener("click", (ev) => { ev.stopPropagation(); panel.hidden ? open() : close(); });
  panel.addEventListener("click", (ev) => {
    const a = ev.target.closest("a[href^='#']");
    if (!a) return;
    const el = document.getElementById(decodeURIComponent(a.hash.slice(1)));
    if (!el) return;
    ev.preventDefault();
    close();
    history.replaceState(null, "", a.hash);
    el.scrollIntoView({ block: "start", behavior: reduce() ? "auto" : "smooth" });
  });
  document.addEventListener("click", (ev) => { if (!panel.contains(ev.target)) close(); });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && !panel.hidden) close(true); });
  document.body.append(b, panel);
  document.body.classList.add("has-outline");
  // A page that turns out to have nothing to jump between (an area with one map) takes the button away.
  Dex.hideOutline = () => { b.remove(); panel.remove(); document.body.classList.remove("has-outline"); };
})();

// With an imported save, a floating switch (bottom right, always in view) shows or hides its progress on every page.
(function saveSwitch() {
  if (!document.querySelector("header.site") || !Dex.storedSave) return;
  const on = !Dex.saveHidden;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "save-switch";
  b.setAttribute("aria-pressed", String(on));
  b.title = on ? "Hide your save's progress on every page (the save is kept)" : "Show your save's progress on every page";
  b.setAttribute("aria-label", "Save progress");
  b.innerHTML = `<span class="sw" aria-hidden="true"></span><span class="sw-label">Save progress</span>`;
  b.addEventListener("click", () => Dex.setSaveHidden(on));
  // Right under the switch: pick a newer copy of the save file, from any page.
  const up = document.createElement("label");
  up.className = "save-upload";
  up.title = "Import a newer save file or save state";
  up.innerHTML = `<input type="file" accept="${Dex.SAVE_TYPES}">
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M12 16V4m0 0-5 5m5-5 5 5M5 20h14"
      fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
    <span>Re-upload save</span>`;
  const input = up.querySelector("input");
  input.addEventListener("change", async () => {
    const file = input.files[0];
    if (!file) return;
    try { await Dex.importSave(file); }
    catch (e) {
      input.value = "";
      Dex.popover?.(up, "Save file", `<div class="mp-head"><b class="mp-name">Couldn't read that save</b>
        <button type="button" class="mp-close" aria-label="Close">×</button></div>
        <p class="mp-desc save-error">${Dex.esc(e.message || String(e))}</p>`);
    }
  });
  document.body.append(b, up);
  document.body.classList.add("has-save-switch"); // leaves room at the page's end so it covers nothing
})();

// Reads a FireRed/LeafGreen save file or save state, stores what's in it and reloads the page. Throws with a readable message.
Dex.importSave = async (file) => {
  const [buf, meta] = await Promise.all([file.arrayBuffer().then(DexSaveFile.unpack), Dex.json("data/save-meta.json")]);
  if (buf.byteLength < 0x1C000) throw new Error("This file is too small to be a FireRed or LeafGreen save (they are 128 KB).");
  const parsed = DexSaveFile.parse(buf, meta);
  parsed.file = file.name;
  parsed.imported = new Date().toISOString();
  // The file goes first and is dropped if it can't be kept, so the editor never opens an older file than the site shows.
  localStorage.removeItem("dexSaveFile");
  const plain = DexSaveFile.plainSave(buf, meta);
  localStorage.setItem("dexSave", JSON.stringify(parsed));
  try {
    if (plain) localStorage.setItem("dexSaveFile", btoa(Array.from(plain, (b) => String.fromCharCode(b)).join("")));
  } catch (e) { console.warn("Save file not kept for editing", e); }
  // Note the achievements it has earned; if that fails, the pages that show them try again.
  try { await Dex.achievements.record(parsed, { upload: true }); } catch (e) { console.warn("Achievements not checked", e); }
  location.reload();
};

(function siteSearch() {
  const header = document.querySelector("header.site");
  if (!header) return;
  const PER_GROUP = 5;
  const form = document.createElement("form");
  form.className = "site-search";
  form.setAttribute("role", "search");
  form.innerHTML = `
    <input type="search" placeholder="Search Pokémon, moves, items" aria-label="Search Pokémon, moves, items and areas"
      autocomplete="off" role="combobox" aria-expanded="false" aria-controls="site-search-results" aria-autocomplete="list">
    <div class="ss-results" id="site-search-results" role="listbox" hidden></div>`;
  header.querySelector(".site-nav").before(form);
  const input = form.querySelector("input"), box = form.querySelector(".ss-results");
  // The full placeholder when it fits, otherwise just "Search" (the header is tight on some widths).
  const FULL = input.placeholder;
  if (window.ResizeObserver) {
    const ctx = document.createElement("canvas").getContext("2d");
    new ResizeObserver(() => {
      const st = getComputedStyle(input);
      ctx.font = st.font;
      const room = input.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
      input.placeholder = ctx.measureText(FULL).width <= room ? FULL : "Search";
    }).observe(input);
  }

  let index = null;
  const load = () => (index ??= Promise.all(Dex.searchSources.map((src) => src.load().then((items) =>
    ({ label: src.label, items: items.map((it) => ({ ...it, _keys: [it.name, ...(it.keys || [])].map(Dex.norm) })) })))));

  // Best first: exact, then starts with, then a word starts with, then contains.
  const score = (keys, q) => {
    let best = 0;
    for (const k of keys) {
      if (k === q) return 4;
      if (k.startsWith(q)) best = Math.max(best, 3);
      else if (k.split(" ").some((w) => w.startsWith(q))) best = Math.max(best, 2);
      else if (k.includes(q)) best = Math.max(best, 1);
    }
    return best;
  };

  let active = -1, links = [];
  const setActive = (i) => {
    links.forEach((a, j) => a.setAttribute("aria-selected", String(j === i)));
    active = i;
    if (links[i]) { links[i].scrollIntoView({ block: "nearest" }); input.setAttribute("aria-activedescendant", links[i].id); }
    else input.removeAttribute("aria-activedescendant");
  };
  const close = () => { box.hidden = true; input.setAttribute("aria-expanded", "false"); setActive(-1); };

  async function update() {
    const q = Dex.norm(input.value);
    if (!q) return close();
    const groups = await load();
    if (Dex.norm(input.value) !== q) return; // typed on meanwhile
    let n = 0;
    const html = groups.map((g) => {
      const hits = g.items.map((it) => [score(it._keys, q), it]).filter(([s]) => s)
        .sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name));
      if (!hits.length) return "";
      const more = hits.length > PER_GROUP ? `<span class="muted">${hits.length}</span>` : "";
      return `<div class="ss-group"><div class="ss-label">${g.label}${more}</div>${hits.slice(0, PER_GROUP).map(([, it]) => `
        <a id="ss-${n++}" role="option" href="${it.url}">
          ${it.img ? `<img src="${it.img}" alt="" width="32" height="32">` : `<span class="ss-dot"></span>`}
          <span><span class="ss-name">${Dex.esc(it.name)}</span>${it.sub ? `<span class="ss-sub muted">${Dex.esc(it.sub)}</span>` : ""}</span>
        </a>`).join("")}</div>`;
    }).join("");
    box.innerHTML = html || `<p class="ss-none muted">Nothing found.</p>`;
    links = [...box.querySelectorAll("a")];
    box.hidden = false;
    input.setAttribute("aria-expanded", "true");
    setActive(links.length ? 0 : -1);
  }

  input.addEventListener("input", update);
  input.addEventListener("focus", () => { load(); if (input.value) update(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!links.length) return;
      setActive((active + (e.key === "ArrowDown" ? 1 : -1) + links.length) % links.length);
    } else if (e.key === "Escape") {
      close();
    }
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (links[active]) location.href = links[active].href;
  });
  document.addEventListener("pointerdown", (e) => { if (!form.contains(e.target)) close(); });
  // "/" focuses the search from anywhere.
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !e.target.closest("input, select, textarea")) { e.preventDefault(); input.focus(); input.select(); }
  });
})();

// Footer button: forget this site's remembered choices (filters, Kanto/National, searches, the
// Save progress switch). The imported save itself is kept. Only this site's own keys are removed,
// since other sites on the same domain share the browser's storage.
(function resetPrefs() {
  const foot = document.querySelector(".foot");
  if (!foot) return;
  const LOCAL = ["dexThreatFilters", "dexSaveHidden", "dexTmFirst", "dexLvOnly", "dexItemsSplit"];
  const SESSION = ["grid", "gridScroll", "searchFilters", "searchScroll", "areasMap", "areasQ", "movesFilters", "itemsFilters", "achievementsFilter", "leaguePicks"];
  const b = document.createElement("button");
  b.type = "button";
  b.className = "link-btn foot-reset";
  b.textContent = "Reset preferences";
  b.title = "Forget filters, Kanto/National, searches and the Save progress switch. Your imported save is kept.";
  b.addEventListener("click", () => {
    if (!confirm("Reset preferences? Filters, Kanto/National, searches and the Save progress switch go back to their defaults. Your imported save is kept.")) return;
    try { LOCAL.forEach((k) => localStorage.removeItem(k)); SESSION.forEach((k) => sessionStorage.removeItem(k)); } catch {}
    Dex.onReset?.(); // Advanced search also keeps its filters in the address
    location.reload();
  });
  foot.append(" · ", b);
})();

// Tapping a move anywhere (a link to its page, or anything with data-move="<slug>") opens a
// popover with its basic info and a link to its page. Status conditions work the same way
// (a link to status.html#<id>, or data-status="<id>"). Ctrl/Cmd/Shift-click still opens the page.
(function movePopover() {
  if (!document.querySelector("header.site")) return;
  let pop = null, anchor = null, moves = null;
  const slugOf = (el) => el.dataset.move || new URL(el.href, location.href).searchParams.get("id");
  const itemOf = (el) => el.dataset.item || (el.matches('a[href^="item.html?id="]') ? new URL(el.href, location.href).searchParams.get("id") : null);
  const statusOf = (el) => el.dataset.status || (el.matches('a[href^="status.html#"]') ? new URL(el.href, location.href).hash.slice(1) : null);

  const close = (refocus) => {
    if (!pop) return;
    pop.remove();
    pop = null;
    anchor?.removeAttribute("aria-expanded");
    if (refocus) anchor?.focus();
    anchor = null;
  };

  function place() {
    if (!pop || !anchor) return;
    const r = anchor.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight, vw = document.documentElement.clientWidth;
    const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), vw - w - 8);
    const below = r.bottom + 8 + h <= window.innerHeight || r.top - 8 - h < 0;
    pop.style.left = `${left + window.scrollX}px`;
    pop.style.top = `${(below ? r.bottom + 8 : r.top - 8 - h) + window.scrollY}px`;
    pop.classList.toggle("above", !below);
    pop.style.setProperty("--arrow", `${Math.min(Math.max(16, r.left + r.width / 2 - left), w - 16)}px`);
  }

  function show(el, label, html) {
    anchor = el;
    el.setAttribute("aria-expanded", "true");
    pop = document.createElement("div");
    pop.className = "move-pop";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", label);
    pop.innerHTML = html;
    document.body.append(pop);
    pop.querySelector(".mp-close").addEventListener("click", () => close(true));
    place();
    pop.querySelector(".mp-link")?.focus({ preventScroll: true });
  }
  // Any page can show its own card in the same popover (e.g. where a map's exit leads).
  Dex.popover = (el, label, html) => {
    if (pop && anchor === el) return close(true);
    close();
    show(el, label, html);
  };

  async function openStatus(el, id) {
    const s = (await Dex.statuses()).find((x) => x.id === id);
    if (!s) { location.href = Dex.statusUrl(id); return; }
    const immune = s.immune.length ? `<p class="mp-desc small"><b>Can't get it:</b> ${Dex.esc(s.immune.join(", "))}</p>` : "";
    show(el, s.name, `
      <div class="mp-head"><b class="mp-name">${Dex.esc(s.name)}</b>
        <button type="button" class="mp-close" aria-label="Close">×</button></div>
      <div class="mp-pills"><span class="st st-${s.id}${s.kind === "major" ? " st-major" : ""}">${s.abbr || Dex.esc(s.name)}</span>
        <span class="muted small">${s.kind === "major" ? "Stays after battle" : "Ends when it switches out"}</span></div>
      <p class="mp-desc">${Dex.esc(s.summary)}</p>${immune}
      <a class="mp-link" href="${Dex.statusUrl(s.id)}">Status details →</a>`);
  }

  async function openItem(el, id) {
    const it = (await Dex.items()).find((x) => x.id === id);
    if (!it) { location.href = Dex.itemUrl(id); return; }
    const stat = (label, v) => `<div><dt>${label}</dt><dd>${v}</dd></div>`;
    const ways = Dex.itemWays(it);
    let evo = "";
    if (it.evolves) {
      const mons = Object.fromEntries((await Dex.json("data/pokemon.json")).map((p) => [p.id, p.name]));
      evo = `<p class="mp-desc small"><b>Evolves:</b> ${it.evolves.map((e) => `${Dex.esc(mons[e.from])} → ${Dex.esc(mons[e.to])}${e.trade ? " (trade)" : ""}`).join(", ")}</p>`;
    }
    show(el, it.name, `
      <div class="mp-head"><b class="mp-name"><img class="item-icon" src="${Dex.itemIcon(it.id)}" alt="" width="24" height="24"> ${Dex.esc(it.name)}</b>
        <button type="button" class="mp-close" aria-label="Close">×</button></div>
      <div class="mp-pills"><span class="item-kind">${Dex.esc(it.category)}</span>
        ${it.move ? `<a class="item-move" href="move.html?id=${it.move}">${Dex.esc(it.moveName || it.move)}</a>` : ""}</div>
      ${it.price ? `<dl class="mp-stats">${stat("Price", Dex.money(it.price))}${stat("Sells for", Dex.money(it.price / 2))}</dl>` : ""}
      <p class="mp-desc">${Dex.esc(it.description)}</p>
      ${it.hold ? `<p class="mp-desc small"><b>Held:</b> ${Dex.esc(it.hold)}</p>` : ""}${evo}
      ${ways.length ? `<p class="mp-desc small item-ways">${ways.map(([k, v]) => `<b>${k}:</b> ${Dex.esc(v)}`).join("<br>")}</p>`
        : `<p class="mp-desc small muted">No way to get it in FireRed or LeafGreen.</p>`}
      <a class="mp-link" href="${Dex.itemUrl(it.id)}">Item details →</a>`);
  }

  async function open(el) {
    if (pop && anchor === el) return close(true);
    const iid = itemOf(el);
    if (iid) {
      if (pop?.contains(el)) el = anchor;
      close();
      return openItem(el, iid);
    }
    const sid = statusOf(el);
    // A chip inside an open popover opens its own popover in the same place.
    if (pop?.contains(el)) el = anchor;
    close();
    if (sid) return openStatus(el, sid);
    const id = slugOf(el);
    moves ??= await Dex.json("data/moves.json");
    const m = moves[id];
    if (!m) { location.href = `move.html?id=${id}`; return; }
    const [inflicts, tms] = await Promise.all([Dex.movesStatuses(id), Dex.movesTMs(id)]);
    const stat = (label, v) => `<div><dt>${label}</dt><dd>${v}</dd></div>`;
    const prio = m.priority ? stat("Priority", m.priority > 0 ? `+${m.priority}` : m.priority) : "";
    show(el, m.name, `
      <div class="mp-head"><b class="mp-name">${Dex.esc(m.name)}</b>
        <button type="button" class="mp-close" aria-label="Close">×</button></div>
      <div class="mp-pills">${Dex.typePill(m.type)} ${Dex.category(m.category)}</div>
      <dl class="mp-stats">
        ${stat("Power", m.power > 1 ? m.power : m.power === 1 ? "Varies" : "—")}
        ${stat("Acc.", Dex.accuracy(m))}
        ${stat("PP", m.pp)}
        ${m.effectChance ? stat("Effect", `${m.effectChance}%`) : ""}${prio}
      </dl>
      <p class="mp-desc">${Dex.esc(m.description)}</p>
      ${inflicts.length ? `<div class="mp-status">${inflicts.map((x) => Dex.statusChip(x.status, Dex.chanceText(x.chance))).join("")}</div>` : ""}
      ${tms.map((it) => { const ways = Dex.itemWays(it); return `<p class="mp-desc small item-ways"><b>${Dex.itemLink(it)}</b>${ways.length
        ? ` · ${ways.map(([k, v]) => `${k}: ${Dex.esc(v)}`).join(" · ")}` : ' <span class="muted">· not in FR/LG</span>'}</p>`; }).join("")}
      <a class="mp-link" href="move.html?id=${m.id}">Move details →</a>`);
  }

  const target = (e) => {
    const el = e.target.closest?.('a[href^="move.html?id="], [data-move], a[href^="status.html#"], [data-status], a[href^="item.html?id="], [data-item]');
    if (!el || el.matches(".mp-link") || el.closest(".ss-results")) return null;
    return el;
  };
  document.addEventListener("click", (e) => {
    const el = target(e);
    if (!el || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    open(el);
  }, true);
  // data-move elements inside other links act as buttons for the keyboard.
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && pop) return close(true);
    const el = e.target.closest?.("[data-move], [data-status], [data-item]");
    if (el && (e.key === "Enter" || e.key === " ") && target(e)) { e.preventDefault(); e.stopPropagation(); open(el); }
  }, true);
  document.addEventListener("pointerdown", (e) => {
    if (pop && !pop.contains(e.target) && !anchor?.contains(e.target)) close();
  });
  window.addEventListener("resize", () => close());
})();
