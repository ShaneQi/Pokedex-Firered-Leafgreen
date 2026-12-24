// Advanced search (search.html): every Pokémon, narrowed by any mix of filters. A Pokémon is shown when it passes every
// filter in use; inside one row of chips, any picked chip will do. The filters in use are kept in the address (so a search
// can be bookmarked, shared and come back to) and, for the visit, in sessionStorage.
(async function () {
  const { esc, pad, norm, TYPES } = Dex;
  const $ = (id) => document.getElementById(id);
  const form = $("filters");

  const [pokemon, base, facts, learners, moves, { typeChart }, statuses] = await Promise.all([
    Dex.json("data/pokemon.json"), Dex.json("data/base-stats.json"), Dex.json("data/search.json"),
    Dex.json("data/move-learners.json"), Dex.json("data/moves.json"), Dex.json("data/matchups.json"), Dex.statuses()]);

  // ----- What can be picked -----
  const STATS = ["HP", "Attack", "Defense", "Sp. Atk", "Sp. Def", "Speed"];
  const uniq = (list) => [...new Set(list)];
  const names = (list) => uniq(list).sort((a, b) => a.localeCompare(b)).map((v) => [v, v]);
  const allFacts = Object.values(facts.mons);
  // Rows where several can be picked: [value, label].
  const LISTS = {
    t: TYPES.map((t) => [t, t]),
    nt: TYPES.map((t) => [t, t]),
    ab: names(Object.values(base).flatMap((b) => b.abilities)),
    from: [["kanto", "Catch in Kanto"], ["sevii", "Catch on the Sevii Islands"], ["gift", "Gift, in-game trade or prize"],
      ["evolve", "Evolve"], ["tradeevo", "Evolve by trading"], ["breed", "Breed"], ["legendary", "Legendary encounter"],
      ["rse", "Trade from Ruby, Sapphire or Emerald"], ["event", "Event only"]],
    place: facts.places,
    how: [["walk", "Walking"], ["surf", "Surfing"], ["old", "Old Rod"], ["good", "Good Rod"], ["super", "Super Rod"], ["rock", "Rock Smash"],
      ["gift", "Gift"], ["trade", "In-game trade"], ["prize", "Game Corner prize"], ["battle", "One-off battle"]],
    held: names(allFacts.flatMap((f) => f.held)),
    stage: [["first", "First stage"], ["middle", "Middle stage"], ["final", "Final stage"], ["single", "Doesn't evolve"]],
    evo: [["level", "Level up"], ["item", "Stone"], ["friendship", "High friendship"], ["trade", "Trade"]],
    egg: names(allFacts.flatMap((f) => f.eggGroups)).map(([v]) => [v, v === "Undiscovered" ? "Can't breed" : v]),
    sex: [["m", "Always male"], ["mm", "Mostly male"], ["eq", "Half and half"], ["ff", "Mostly female"], ["f", "Always female"], ["n", "No gender"]],
    ev: STATS.map((s) => [s, s]),
    grow: ["Erratic", "Fast", "Medium Fast", "Medium Slow", "Slow", "Fluctuating"].map((v) => [v, v]),
    save: [["owned", "Caught"], ["seen", "Seen, not caught"], ["unseen", "Unknown"]],
  };
  // Rows where one is picked; the first is "no filter".
  const ONE = {
    dex: [["", "All 386"], ["kanto", "Kanto"], ["johto", "Johto"], ["hoenn", "Hoenn"]],
    tm: [["", "Any"], ["all", "All"]],
    tn: [["", "One or two"], ["1", "One type"], ["2", "Two types"]],
    top: [["", "Any"], ...STATS.map((s, i) => [String(i), s])],
    mm: [["", "All"], ["any", "Any"]],
    ver: [["", "Both"], ["FR", "FireRed"], ["LG", "LeafGreen"]],
    only: [["", ""], ["1", "Only"]],
    mine: [["", ""], ["1", "In my party or boxes"]],
  };
  // Lowest and highest: key -> [label, value of a Pokémon, unit].
  const RANGES = {
    ...Object.fromEntries(STATS.map((s, i) => [`s${i}`, [s, (m) => m.stats[i]]])),
    total: ["Total", (m) => m.total],
    evolv: ["Evolves at level", (m) => m.f.evolves.flatMap(([, lv]) => lv ?? [])],
    catch: ["Catch rate", (m) => m.f.catch],
    exp: ["EXP yield", (m) => m.f.exp],
    friend: ["Base friendship", (m) => m.f.friendship],
    cycles: ["Egg cycles", (m) => m.f.eggCycles],
    height: ["Height", (m) => m.f.height, "m"],
    weight: ["Weight", (m) => m.f.weight, "kg"],
  };
  // How much an attacking type does to it.
  const DEFENSE = {
    weak: ["Weak to", (x) => x > 1],
    weak4: ["×4 weak to", (x) => x >= 4],
    notweak: ["Not weak to", (x) => x <= 1],
    resist: ["Resists or immune to", (x) => x < 1],
    immune: ["Immune to", (x) => x === 0],
  };
  const WAYS = { any: "Any way", level: "By level up", tm: "By TM or HM", tutor: "By move tutor", egg: "As an egg move" };
  // What to look for in a Pokémon's moves: one move, any damaging move of a type, or any move that causes a status.
  const realMoves = Object.values(moves).filter((m) => m.id !== "struggle");
  const MOVE_OPTS = new Map([
    ...TYPES.map((t) => [`type:${t}`, { label: `Any damaging ${t} move`, sub: "Type", ids: realMoves.filter((m) => m.type === t && m.power > 0).map((m) => m.id) }]),
    ...statuses.filter((s) => s.moves.length > 1).map((s) => [`status:${s.id}`, { label: `Any move that causes ${s.name}`, sub: "Status", ids: s.moves.map((m) => m.id) }]),
    ...realMoves.sort((a, b) => a.name.localeCompare(b.name)).map((m) => [m.id, { label: m.name, sub: `${m.type} · ${m.category}`, ids: [m.id] }]),
  ]);

  // ----- The Pokémon -----
  const mine = new Set(Dex.saveMons().filter(({ mon }) => !mon.egg).map(({ mon }) => mon.species));
  const sexOf = (f) => (f === null ? "n" : f === 0 ? "m" : f === 100 ? "f" : f < 50 ? "mm" : f > 50 ? "ff" : "eq");
  const mons = pokemon.map((p) => {
    const f = facts.mons[p.id], { stats, abilities } = base[p.id];
    return {
      p, f, stats, abilities, total: stats.reduce((a, b) => a + b, 0), top: Math.max(...stats), sex: sexOf(f.female),
      region: p.id <= 151 ? "kanto" : p.id <= 251 ? "johto" : "hoenn", defense: Dex.typeDefense(typeChart, p.types, abilities),
      learn: {}, // move -> { level: lowest level, tm, tutor, egg }
      key: `${p.name.toLowerCase()} ${norm(p.name)} ${p.id} ${pad(p.id)}`,
    };
  });
  const byId = new Map(mons.map((m) => [m.p.id, m]));
  for (const [id, by] of Object.entries(learners)) {
    const at = (mon) => (byId.get(mon).learn[id] ??= {});
    by.levelUp.forEach(([mon, lv]) => { const l = at(mon); l.level = Math.min(l.level ?? 101, lv); });
    by.tmhm.forEach(([mon]) => { at(mon).tm = true; });
    by.tutor.forEach((mon) => { at(mon).tutor = true; });
    by.egg.forEach((mon) => { at(mon).egg = true; });
  }

  // ----- The filters in use -----
  // Picks (LISTS) are arrays, ONE keys strings, ranges [lowest, highest] with null for open ends;
  // def: [[how, type]], mv: [[MOVE_OPTS key, way, highest level or null]].
  const blank = () => ({
    q: "", def: [], mv: [],
    ...Object.fromEntries(Object.keys(LISTS).map((k) => [k, []])),
    ...Object.fromEntries(Object.keys(ONE).map((k) => [k, ""])),
    ...Object.fromEntries(Object.keys(RANGES).map((k) => [k, [null, null]])),
  });
  const number = (v) => (String(v ?? "").trim() !== "" && Number(v) >= 0 ? Number(v) : null);
  const OUTSIDE = ["rse", "event"]; // from neither version, so left out while one is picked

  // Anything in the address that isn't a real choice is dropped.
  function read(query) {
    const u = new URLSearchParams(query), s = blank();
    s.q = u.get("q") || "";
    for (const k in LISTS) s[k] = uniq((u.get(k) || "").split("~")).filter((v) => LISTS[k].some(([x]) => x === v));
    for (const k in ONE) s[k] = ONE[k].some(([x]) => x === u.get(k)) ? u.get(k) : "";
    for (const k in RANGES) { const [lo, hi] = (u.get(k) || "").split("~"); s[k] = [number(lo), number(hi)]; }
    s.def = (u.get("def") || "").split("~").map((r) => r.split(".")).filter(([how, t]) => DEFENSE[how] && TYPES.includes(t));
    s.mv = (u.get("mv") || "").split("~").map((r) => r.split(".")).filter(([id]) => MOVE_OPTS.has(id))
      .map(([id, way, lv]) => [id, WAYS[way] ? way : "any", way === "level" ? number(lv) : null]);
    if (!Dex.save) { s.save = []; s.mine = ""; }
    if (s.ver) s.from = s.from.filter((k) => !OUTSIDE.includes(k));
    return s;
  }
  function write(s) {
    const u = new URLSearchParams();
    if (s.q.trim()) u.set("q", s.q.trim());
    for (const k in LISTS) if (s[k].length) u.set(k, s[k].join("~"));
    for (const k in ONE) if (s[k]) u.set(k, s[k]);
    for (const k in RANGES) if (s[k].some((v) => v !== null)) u.set(k, s[k].map((v) => v ?? "").join("~"));
    if (s.def.length) u.set("def", s.def.map((r) => r.join(".")).join("~"));
    if (s.mv.length) u.set("mv", s.mv.map((r) => r.filter((v) => v !== null).join(".")).join("~"));
    return u.toString();
  }
  let S = read(location.search || sessionStorage.getItem("searchFilters") || "");

  // ----- Matching -----
  // Whether it learns the move (or one of them) that way, by that level.
  const learns = (m, [id, way, lv]) => MOVE_OPTS.get(id).ids.some((mv) => {
    const l = m.learn[mv];
    if (!l) return false;
    if (way === "any") return true;
    return way === "level" ? l.level !== undefined && (lv === null || l.level <= lv) : !!l[way];
  });
  // Each filter in use as a test.
  function tests(s) {
    const out = [];
    const q = s.q.trim().toLowerCase().replace(/^#/, "").trim(), nq = norm(q);
    // The category ("Mouse Pokémon") counts from its start, so a few letters of a name don't bring in others.
    if (q) out.push((m) => m.key.includes(q) || (nq && m.key.includes(nq)) || (nq.length > 2 && norm(m.f.category).startsWith(nq.replace(/ pokemon$/, ""))));
    if (s.dex) out.push((m) => m.region === s.dex);
    if (s.t.length) out.push((m) => (s.tm ? s.t.every((t) => m.p.types.includes(t)) : s.t.some((t) => m.p.types.includes(t))));
    if (s.nt.length) out.push((m) => !s.nt.some((t) => m.p.types.includes(t)));
    if (s.tn) out.push((m) => m.p.types.length === Number(s.tn));
    for (const [how, t] of s.def) out.push((m) => DEFENSE[how][1](m.defense[t]));
    if (s.mv.length) out.push((m) => (s.mm ? s.mv.some((r) => learns(m, r)) : s.mv.every((r) => learns(m, r))));
    if (s.ab.length) out.push((m) => s.ab.some((a) => m.abilities.includes(a)));
    for (const k in RANGES) {
      const [lo, hi] = s[k];
      if (lo !== null || hi !== null) out.push((m) => [].concat(RANGES[k][1](m)).some((v) => (lo === null || v >= lo) && (hi === null || v <= hi)));
    }
    if (s.top) out.push((m) => m.stats[s.top] === m.top);
    if (s.ver) out.push((m) => Dex.monFrom(m.p, s.ver).length > 0);
    if (s.from.length) out.push((m) => {
      const ways = Dex.monFrom(m.p, s.ver);
      return s.from.some((k) => ways.includes(k)) && (!s.only || ways.every((k) => s.from.includes(k)));
    });
    // The same spot has to fit the place, the way and the version together.
    if (s.place.length || s.how.length) out.push((m) => m.f.found.some(([place, how, ver]) =>
      (!s.place.length || s.place.includes(place)) && (!s.how.length || s.how.includes(how)) && (!s.ver || !ver || ver === s.ver)));
    if (s.held.length) out.push((m) => s.held.some((h) => m.f.held.includes(h)));
    if (s.stage.length) out.push((m) => s.stage.includes(m.f.stage));
    if (s.evo.length) out.push((m) => m.f.evolves.some(([how]) => s.evo.includes(how)));
    if (s.egg.length) out.push((m) => s.egg.some((g) => m.f.eggGroups.includes(g)));
    if (s.sex.length) out.push((m) => s.sex.includes(m.sex));
    if (s.ev.length) out.push((m) => s.ev.some((e) => m.f.ev[e]));
    if (s.grow.length) out.push((m) => s.grow.includes(m.f.growth));
    if (s.save.length) out.push((m) => s.save.includes(Dex.saveDex(m.p.id)));
    if (s.mine) out.push((m) => mine.has(m.p.id));
    return out;
  }

  // ----- The form -----
  const row = (label, html, extra = "") => `<div class="frow" role="group" aria-label="${label}"><span class="flabel">${label}${extra}</span>${html}</div>`;
  const chips = (k) => LISTS[k].map(([v, text]) => {
    const type = k === "t" ? v.toLowerCase() : "";
    return `<button type="button" class="fchip${type ? ` ftype type-bg-${type}` : ""}"${type ? ` style="--c: var(--type-${type})"` : ""} data-list="${k}" data-v="${esc(v)}" aria-pressed="false">${esc(text)}</button>`;
  }).join("");
  const seg = (k, label, small = "") => `<span class="dex-toggle${small}" role="group" aria-label="${label}">${ONE[k].map(([v, text]) =>
    `<button type="button" data-one="${k}" data-v="${v}" aria-pressed="false">${text}</button>`).join("")}</span>`;
  const toggle = (k) => `<button type="button" class="only-switch" data-switch="${k}" aria-pressed="false"><span class="sw" aria-hidden="true"></span>${ONE[k][1][1]}</button>`;
  const ranges = (keys) => `<div class="as-ranges">${keys.map((k) => {
    const [label, , unit] = RANGES[k];
    const input = (i, word) => `<input type="number" min="0" step="any" inputmode="${unit ? "decimal" : "numeric"}" data-range="${k}" data-end="${i}" placeholder="${word}" aria-label="${label}, ${i ? "highest" : "lowest"}">`;
    return `<div class="as-range"><span>${label}${unit ? ` (${unit})` : ""}</span>${input(0, "Min")}<span>–</span>${input(1, "Max")}</div>`;
  }).join("")}</div>`;
  const picked = (k) => `<div class="as-tags" data-tags="${k}"></div>`;
  const combo = (k, placeholder) => `<div class="as-combo" data-combo="${k}"><input type="search" placeholder="${placeholder}" aria-label="${placeholder}" role="combobox"
      aria-expanded="false" aria-autocomplete="list" aria-controls="opts-${k}"><div class="as-opts" id="opts-${k}" role="listbox" hidden></div></div>`;
  const options = (list, first = "") => (first ? `<option value="">${first}</option>` : "") + list.map(([v, text]) => `<option value="${v}">${text}</option>`).join("");

  // [title, the filters in it, html]
  const SECTIONS = [
    ["Type", ["t", "nt", "tn"], row("Type", chips("t"), ` <span>Match ${seg("tm", "Match any or all of the types", " small")}</span>`)
      + row("Number of types", seg("tn", "Number of types"))
      + row("Leave out", `${picked("nt")}<select data-add="nt" aria-label="Leave out a type">${options(LISTS.nt, "Choose a type…")}</select>`)],
    ["Weaknesses and resistances", ["def"], row("Damage it takes", `<div class="as-tags" id="def-rules"></div>
        <div class="as-pair"><select id="def-how" aria-label="How it takes the type">${options(Object.entries(DEFENSE).map(([k, [text]]) => [k, text]))}</select>
        <select id="def-type" aria-label="Attacking type">${options(LISTS.t, "Type…")}</select></div>`)
      + `<p class="as-hint">Add as many as you like; all have to hold. Abilities such as Levitate count when it's the Pokémon's only one.</p>`],
    ["Moves", ["mv"], row("Can learn", `<div id="mv-rules" class="as-ranges"></div>${combo("mv", "Add a move, a type or a status")}`,
        ` <span id="mv-match">Match ${seg("mm", "Match all or any of the moves", " small")}</span>`)
      + `<p class="as-hint">Try a move (Surf), a type (Ice) or a status (Sleep).</p>`],
    ["Ability", ["ab"], row("Has any of", picked("ab") + combo("ab", "Add an ability"))],
    ["Base stats", [...STATS.map((_, i) => `s${i}`), "total", "top"], ranges([...STATS.map((_, i) => `s${i}`), "total"])
      + row("Highest stat", `<select data-pick="top" aria-label="Highest stat">${options(ONE.top)}</select>`)],
    ["Where to get it", ["ver", "from", "place", "how", "held"], row("Version", seg("ver", "Version"))
      + row("Comes from", chips("from") + toggle("only"))
      + row("Place", picked("place") + combo("place", "Add a place"))
      + row("How you find it", chips("how"))
      + row("Wild ones can hold", picked("held") + combo("held", "Add an item"))],
    ["Evolution", ["stage", "evo", "evolv"], row("Stage", chips("stage")) + row("Evolves by", chips("evo")) + ranges(["evolv"])],
    ["Breeding", ["egg", "sex", "cycles"], row("Egg group", chips("egg")) + row("Gender", chips("sex")) + ranges(["cycles"])],
    ["Training and size", ["ev", "grow", "catch", "exp", "friend", "height", "weight"], row("Gives EVs in", chips("ev"))
      + row("Growth rate", chips("grow")) + ranges(["catch", "exp", "friend", "height", "weight"])],
    ...(Dex.save ? [["My save", ["save", "mine"], row("Pokédex", chips("save")) + `<div class="frow">${toggle("mine")}</div>`]] : []),
  ];
  form.innerHTML = `<div class="as-top">
      <input type="search" id="q" placeholder="Name, number or category" aria-label="Name, number or category">
      ${seg("dex", "Region")}
    </div>
    ${SECTIONS.map(([title, , html], i) => `<details class="as-sec" data-sec="${i}"><summary>${title}<span class="as-n" hidden></span></summary><div class="as-body">${html}</div></details>`).join("")}`;
  const q = $("q");

  // ----- Filters in use, as removable tags -----
  const labelOf = (k, v) => (LISTS[k] || ONE[k]).find(([x]) => x === v)[1];
  function active(s) {
    const out = []; // [filter, text, how to drop it]
    const list = (k, before = "", and = "or") => {
      if (s[k].length) out.push([k, before + s[k].map((v) => labelOf(k, v)).join(` ${and} `), () => { s[k] = []; }]);
    };
    const one = (k, text) => { if (s[k]) out.push([k, text, () => { s[k] = ""; }]); };
    if (s.q.trim()) out.push(["q", `“${s.q.trim()}”`, () => { s.q = ""; }]);
    one("dex", s.dex && labelOf("dex", s.dex));
    list("t", "", s.tm ? "and" : "or");
    list("nt", "Not ");
    one("tn", s.tn && labelOf("tn", s.tn));
    s.def.forEach((r) => out.push(["def", `${DEFENSE[r[0]][0]} ${r[1]}`, () => { s.def = s.def.filter((x) => x !== r); }]));
    s.mv.forEach((r) => {
      const [id, way, lv] = r;
      const how = way === "any" ? "" : way === "level" ? (lv === null ? " by level up" : ` by Lv. ${lv}`) : ` ${WAYS[way][0].toLowerCase()}${WAYS[way].slice(1)}`;
      out.push(["mv", `${/^(type|status):/.test(id) ? "" : "Learns "}${MOVE_OPTS.get(id).label}${how}`, () => { s.mv = s.mv.filter((x) => x !== r); }]);
    });
    list("ab");
    for (const k in RANGES) {
      const [lo, hi] = s[k], [label, , unit] = RANGES[k];
      if (lo === null && hi === null) continue;
      const u = unit ? ` ${unit}` : "";
      const text = lo === null ? `up to ${hi}${u}` : hi === null ? `${lo}${u} or more` : lo === hi ? `${lo}${u}` : `${lo}–${hi}${u}`;
      out.push([k, `${k === "total" ? "Stat total" : label} ${text}`, () => { s[k] = [null, null]; }]);
    }
    one("top", s.top && `Highest stat: ${labelOf("top", s.top)}`);
    one("ver", s.ver && `In ${labelOf("ver", s.ver)}`);
    list("from", s.only ? "Only: " : "");
    list("place", "At ");
    list("how");
    list("held", "Holds ");
    list("stage");
    list("evo", "Evolves by ");
    list("egg", "Egg group: ");
    list("sex");
    list("ev", "EVs in ");
    list("grow", "Growth: ");
    list("save");
    one("mine", "In my party or boxes");
    return out;
  }

  // ----- Results -----
  const SORTS = {
    id: ["Number", (m) => m.p.id], name: ["Name", (m) => m.p.name], total: ["Stat total", (m) => m.total],
    ...Object.fromEntries(STATS.map((s, i) => [`s${i}`, [s, (m) => m.stats[i]]])),
    height: ["Height", (m) => m.f.height, "m"], weight: ["Weight", (m) => m.f.weight, "kg"],
    catch: ["Catch rate", (m) => m.f.catch], exp: ["EXP yield", (m) => m.f.exp],
  };
  // Grid or stats list, and the sort, are a lasting preference.
  const pref = (() => { try { return JSON.parse(localStorage.getItem("dexView") || "{}"); } catch { return {}; } })();
  let view = pref.view === "list" ? "list" : "grid";
  let sortKey = SORTS[pref.sortKey] ? pref.sortKey : "id", sortDir = pref.sortDir === -1 ? -1 : 1;
  const grid = $("grid"), listWrap = $("list-wrap"), tbody = document.querySelector("#list tbody"), sortSelect = $("sort"), dirButton = $("dir");
  const sortHeaders = document.querySelectorAll("#list th[data-sort]");
  sortSelect.innerHTML = options(Object.entries(SORTS).map(([k, [text]]) => [k, text]));

  // Same colour bands as the bars on a Pokémon's own page.
  const statColor = (v) => (v < 50 ? "#f08030" : v < 80 ? "#f8d030" : v < 100 ? "#a0d040" : v < 120 ? "#48b858" : "#20a0b0");
  function statRow({ p, stats, total }) {
    const tr = document.createElement("tr");
    const st = Dex.saveDex(p.id);
    if (st) tr.classList.add(`save-${st}`);
    const types = p.types.map(Dex.typeText).join('<span class="sep">·</span>');
    tr.innerHTML = `
      <td class="num lead">${pad(p.id)}</td>
      <td class="mon-col"><a href="pokemon.html?id=${p.id}">
        <img src="sprites/front/${pad(p.id)}.png" alt="" width="40" height="40" loading="lazy">
        <span class="mon-text"><span class="name">${p.name}</span>${Dex.monVer(p)}${Dex.saveTag(p.id)}<span class="types mobile-types"><span class="muted">#${pad(p.id)}</span> ${types}</span></span>
      </a></td>
      <td class="types types-col">${types}</td>
      ${stats.map((v) => `<td class="num stat"><span class="sv">${v}</span><span class="sb" style="width:${Math.min(100, (v / 180) * 100)}%;background:${statColor(v)}"></span></td>`).join("")}
      <td class="num total">${total}</td>`;
    return tr;
  }
  for (const m of mons) {
    m.card = Dex.dexCard(m.p, '<div class="as-val muted"></div>');
    m.val = m.card.querySelector(".as-val");
    m.tr = statRow(m);
  }

  // Put the results in order; only needed when the sort changes.
  function sortAll() {
    const [label, get, unit] = SORTS[sortKey];
    const sorted = [...mons].sort((a, b) => {
      const x = get(a), y = get(b);
      return (typeof x === "string" ? x.localeCompare(y) : x - y) * sortDir || a.p.id - b.p.id;
    });
    // In the grid, a card says what it's sorted by (its number and name are already there).
    const shown = sortKey !== "id" && sortKey !== "name";
    mons.forEach((m) => { m.val.textContent = shown ? `${label} ${get(m)}${unit ? ` ${unit}` : ""}` : ""; });
    grid.append(...sorted.map((m) => m.card));
    tbody.append(...sorted.map((m) => m.tr));
    sortHeaders.forEach((h) => h.setAttribute("aria-sort", h.dataset.sort === sortKey ? (sortDir > 0 ? "ascending" : "descending") : "none"));
    sortSelect.value = sortKey;
    dirButton.textContent = sortKey === "name" ? (sortDir > 0 ? "A to Z" : "Z to A") : sortDir > 0 ? "Low to high" : "High to low";
    dirButton.title = "Reverse the order";
  }
  // Stats sort highest first on the first tap; number and name sort upwards.
  function sortBy(k) {
    sortDir = k === sortKey ? -sortDir : k === "id" || k === "name" ? 1 : -1;
    sortKey = k;
    sortAll();
    savePref();
  }
  const savePref = () => { try { localStorage.setItem("dexView", JSON.stringify({ view, sortKey, sortDir })); } catch {} };
  function drawView() {
    const none = !mons.some((m) => !m.card.hidden);
    grid.hidden = view !== "grid";
    listWrap.hidden = view !== "list" || none;
    $("empty").hidden = !none;
    document.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
  }

  // Apply the filters: results, count, tags in use, and the address.
  let tags = [];
  function run() {
    const all = tests(S);
    let n = 0;
    for (const m of mons) {
      const ok = all.every((t) => t(m));
      m.card.hidden = m.tr.hidden = !ok;
      if (ok) n++;
    }
    $("count").textContent = `${n} of ${mons.length} Pokémon`;
    drawView();
    tags = active(S);
    $("active").innerHTML = tags.map(([, text], i) => `<button type="button" class="as-tag" data-tag="${i}" title="Remove this filter">${esc(text)}</button>`).join("");
    $("active").hidden = $("clear").hidden = !tags.length;
    SECTIONS.forEach(([, keys], i) => {
      const badge = form.querySelector(`[data-sec="${i}"] .as-n`), used = tags.filter(([k]) => keys.includes(k)).length;
      badge.hidden = !used;
      badge.textContent = used;
    });
    const query = write(S);
    history.replaceState(null, "", query ? `search.html?${query}` : "search.html");
    try { sessionStorage.setItem("searchFilters", query); } catch {}
  }

  // Show S in the form's controls.
  function sync() {
    if (S.ver) S.from = S.from.filter((k) => !OUTSIDE.includes(k));
    if (q !== document.activeElement) q.value = S.q;
    form.querySelectorAll("[data-list]").forEach((b) => {
      const { list, v } = b.dataset;
      b.setAttribute("aria-pressed", String(S[list].includes(v)));
      b.closest(".frow").classList.toggle("picking", S[list].length > 0);
      if (list === "from") b.hidden = !!S.ver && OUTSIDE.includes(v);
    });
    form.querySelectorAll("[data-one]").forEach((b) => b.setAttribute("aria-pressed", String(S[b.dataset.one] === b.dataset.v)));
    form.querySelectorAll("[data-switch]").forEach((b) => b.setAttribute("aria-pressed", String(!!S[b.dataset.switch])));
    const only = form.querySelector('[data-switch="only"]');
    only.disabled = !S.from.length;
    only.title = S.from.length ? "Leave out Pokémon that also come from a way you haven't picked" : "Pick a way first";
    form.querySelectorAll("[data-pick]").forEach((el) => { el.value = S[el.dataset.pick]; });
    form.querySelectorAll("[data-range]").forEach((el) => {
      if (el !== document.activeElement) el.value = S[el.dataset.range][el.dataset.end] ?? "";
    });
    form.querySelectorAll("[data-tags]").forEach((el) => {
      const k = el.dataset.tags;
      el.innerHTML = S[k].map((v) => `<button type="button" class="as-tag" data-drop="${k}" data-v="${esc(v)}" title="Remove">${esc(labelOf(k, v))}</button>`).join("");
    });
    $("def-rules").innerHTML = S.def.map(([how, t], i) => `<button type="button" class="as-tag" data-drop="def" data-i="${i}" title="Remove">${DEFENSE[how][0]} ${t}</button>`).join("");
    $("mv-match").hidden = S.mv.length < 2;
    $("mv-rules").innerHTML = S.mv.map(([id, way, lv], i) => {
      const { label } = MOVE_OPTS.get(id);
      return `<div class="as-rule"><b>${esc(label)}</b>
        <select data-way="${i}" aria-label="How it learns ${esc(label)}">${options(Object.entries(WAYS))}</select>
        <label${way === "level" ? "" : " hidden"}>by Lv. <input type="number" min="1" max="100" inputmode="numeric" data-lv="${i}" value="${lv ?? ""}" placeholder="100" aria-label="Highest level"></label>
        <button type="button" class="as-x" data-drop="mv" data-i="${i}" aria-label="Remove ${esc(label)}">×</button></div>`;
    }).join("");
    S.mv.forEach(([, way], i) => { form.querySelector(`[data-way="${i}"]`).value = way; });
  }
  const update = () => { sync(); run(); };

  // ----- Controls -----
  form.addEventListener("submit", (e) => e.preventDefault());
  form.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const { list, one, switch: sw, drop, v, i } = b.dataset;
    if (list) S[list] = S[list].includes(v) ? S[list].filter((x) => x !== v) : [...S[list], v];
    else if (one) S[one] = v;
    else if (sw) S[sw] = S[sw] ? "" : "1";
    else if (drop) S[drop] = i !== undefined ? S[drop].filter((_, j) => j !== Number(i)) : S[drop].filter((x) => x !== v);
    else return;
    if (!S.from.length) S.only = "";
    update();
  });
  form.addEventListener("input", (e) => {
    const { range, end, lv } = e.target.dataset;
    if (e.target === q) S.q = q.value;
    else if (range) S[range][end] = number(e.target.value);
    else if (lv) S.mv[lv][2] = number(e.target.value);
    else return;
    run();
  });
  form.addEventListener("change", (e) => {
    const el = e.target, { add, pick, way } = el.dataset;
    if (add && el.value) { S[add] = uniq([...S[add], el.value]); el.value = ""; }
    else if (pick) S[pick] = el.value;
    else if (way) { S.mv[way][1] = el.value; if (el.value !== "level") S.mv[way][2] = null; }
    else if (el.id === "def-type" && el.value) {
      const how = $("def-how").value, t = el.value;
      if (!S.def.some((r) => r[0] === how && r[1] === t)) S.def = [...S.def, [how, t]];
      el.value = "";
    } else return;
    update();
  });
  $("active").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tag]");
    if (!b) return;
    tags[b.dataset.tag][2]();
    if (!S.from.length) S.only = "";
    update();
  });
  $("clear").addEventListener("click", () => { S = blank(); update(); });
  sortSelect.addEventListener("change", () => sortBy(sortSelect.value));
  dirButton.addEventListener("click", () => sortBy(sortKey));
  sortHeaders.forEach((h) => h.addEventListener("click", () => sortBy(h.dataset.sort)));
  document.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => { view = b.dataset.view; drawView(); savePref(); }));

  // A box that suggests as you type; picking adds it to its filter.
  form.querySelectorAll("[data-combo]").forEach((el) => {
    const k = el.dataset.combo, input = el.querySelector("input"), box = el.querySelector(".as-opts");
    const all = k === "mv" ? [...MOVE_OPTS].map(([v, o]) => ({ v, label: o.label, sub: o.sub })) : LISTS[k].map(([v, label]) => ({ v, label, sub: "" }));
    all.forEach((o) => { o.key = norm(o.label); });
    let at = -1;
    const taken = (v) => (k === "mv" ? S.mv.some((r) => r[0] === v) : S[k].includes(v));
    const close = () => { box.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); at = -1; };
    const mark = (i) => {
      const opts = box.querySelectorAll(".as-opt");
      opts.forEach((o, j) => o.setAttribute("aria-selected", String(j === i)));
      at = i;
      if (opts[i]) { opts[i].scrollIntoView({ block: "nearest" }); input.setAttribute("aria-activedescendant", opts[i].id); }
    };
    const open = () => {
      const t = norm(input.value);
      // Names that start with what's typed first, then names with a word that does, then the rest.
      const rank = (o) => (o.key.startsWith(t) ? 0 : ` ${o.key}`.includes(` ${t}`) ? 1 : o.key.includes(t) ? 2 : 3);
      const hits = all.filter((o) => !taken(o.v) && (!t || rank(o) < 3));
      if (t) hits.sort((a, b) => rank(a) - rank(b));
      box.innerHTML = hits.map((o, i) => `<div class="as-opt" role="option" id="opt-${k}-${i}" data-v="${esc(o.v)}" aria-selected="false"><span>${esc(o.label)}</span>${o.sub ? `<span class="muted">${esc(o.sub)}</span>` : ""}</div>`).join("")
        || `<p class="ss-none muted">Nothing found.</p>`;
      box.hidden = false;
      box.scrollTop = 0;
      input.setAttribute("aria-expanded", "true");
      at = -1;
      if (t && hits.length) mark(0);
    };
    const pick = (v) => {
      if (k === "mv") S.mv = [...S.mv, [v, "any", null]]; else S[k] = [...S[k], v];
      input.value = "";
      close();
      update();
    };
    input.addEventListener("focus", open);
    input.addEventListener("click", () => { if (box.hidden) open(); });
    input.addEventListener("input", open);
    input.addEventListener("blur", close);
    input.addEventListener("keydown", (e) => {
      const opts = box.querySelectorAll(".as-opt");
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (box.hidden) return open();
        if (opts.length) mark((at + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length);
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (!box.hidden && opts[at]) pick(opts[at].dataset.v);
      } else if (e.key === "Escape") close();
    });
    // Keep the focus in the box while tapping or scrolling the list, so it doesn't close first.
    box.addEventListener("mousedown", (e) => e.preventDefault());
    box.addEventListener("click", (e) => { const o = e.target.closest(".as-opt"); if (o) pick(o.dataset.v); });
  });

  // On a phone the bar's button jumps to the results, or back up to the filters once you're there.
  const jump = $("jump"), results = $("results");
  const atResults = () => results.getBoundingClientRect().top < window.innerHeight * 0.5;
  const drawJump = () => { jump.textContent = atResults() ? "Filters ↑" : "Results ↓"; };
  jump.addEventListener("click", () => (atResults() ? form : results).scrollIntoView({
    block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  addEventListener("scroll", drawJump, { passive: true });
  addEventListener("resize", drawJump);

  // "Reset preferences" reloads the page: without this, the address would bring the filters back.
  Dex.onReset = () => history.replaceState(null, "", "search.html");

  sortAll();
  update();
  // Type is open to start with, and so is any section with a filter in use.
  form.querySelectorAll(".as-sec").forEach((d, i) => { d.open = i === 0 || tags.some(([k]) => SECTIONS[i][1].includes(k)); });
  drawJump();

  // Coming back from a Pokémon's page (or reloading) returns to the same spot.
  const nav = performance.getEntriesByType("navigation")[0]?.type;
  const y = Number(sessionStorage.getItem("searchScroll"));
  if (y && nav !== "navigate") window.scrollTo(0, y);
  addEventListener("pagehide", () => { try { sessionStorage.setItem("searchScroll", String(scrollY)); } catch {} });
})();
