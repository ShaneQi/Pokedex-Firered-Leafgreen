// Compare page: two Pokémon side by side (compare.html?a=6&b=9). Each side has a picker; the page shows types,
// base stats, how they fare against each other, weaknesses, profile and training facts, where to find them,
// and which moves both, or only one of them, can learn.
(async function () {
  const COUNT = 386;
  const root = document.getElementById("detail");
  const { pad, esc } = Dex;
  const fmt = (n) => n.toLocaleString("en-US");

  const [list, { typeChart }, moves] = await Promise.all([
    Dex.json("data/pokemon.json"),
    Dex.json("data/matchups.json"),
    Dex.json("data/moves.json"),
  ]);
  const mons = Object.fromEntries(list.map((s) => [s.id, s]));
  const valid = (n) => Number.isInteger(n) && n >= 1 && n <= COUNT;
  const cache = {};
  const load = (n) => (cache[n] ??= Dex.json(`data/pokemon/${pad(n)}.json`));

  // Which two: from the URL, else the most recently viewed Pokémon (pokemon.js keeps them in `recentPokemon`).
  const q = new URLSearchParams(location.search);
  let recent = [];
  try { recent = (JSON.parse(localStorage.getItem("recentPokemon")) || []).filter(valid); } catch (e) {}
  let a = Number(q.get("a")), b = Number(q.get("b"));
  if (!valid(a)) a = recent.find((n) => n !== b) || 1;
  if (!valid(b)) b = recent.find((n) => n !== a) || (a === 4 ? 7 : 4);

  const TYPES = ["Normal", "Fire", "Water", "Grass", "Electric", "Ice", "Fighting", "Poison", "Ground",
    "Flying", "Psychic", "Bug", "Rock", "Ghost", "Dragon", "Dark", "Steel"];
  const PHYSICAL = new Set(["Normal", "Fighting", "Flying", "Poison", "Ground", "Rock", "Bug", "Ghost", "Steel"]);
  // Gen III abilities that change what hurts a Pokémon (same as the Pokémon page's Weaknesses).
  const ABILITY_EFFECTS = {
    "Levitate": (t, m) => (t === "Ground" ? 0 : m),
    "Flash Fire": (t, m) => (t === "Fire" ? 0 : m),
    "Volt Absorb": (t, m) => (t === "Electric" ? 0 : m),
    "Water Absorb": (t, m) => (t === "Water" ? 0 : m),
    "Thick Fat": (t, m) => (t === "Fire" || t === "Ice" ? m / 2 : m),
    "Wonder Guard": (t, m) => (m > 1 ? m : 0),
  };
  // Damage taken from each attacking type; an ability counts only when it's the species' only one.
  const defense = (p) => {
    const by = {};
    for (const t of TYPES) by[t] = p.types.reduce((m, d) => m * (typeChart[t]?.[d] ?? 1), 1);
    const fx = p.abilities.length === 1 && ABILITY_EFFECTS[p.abilities[0].name];
    if (fx) for (const t of TYPES) by[t] = fx(t, by[t]);
    return by;
  };
  const mult = (m) => ({ 4: "×4", 2: "×2", 1: "×1", 0.5: "×½", 0.25: "×¼", 0: "×0" })[m] ?? `×${m}`;
  const multCls = (m) => (m === 0 ? "m-0" : m >= 4 ? "m-4" : m > 1 ? "m-2" : m <= 0.25 ? "m-q" : m < 1 ? "m-h" : "m-1");

  // Tapping outside a picker closes its list (one listener for every render).
  document.addEventListener("pointerdown", (e) => root.querySelectorAll(".cmp-pick").forEach((w) => {
    if (!w.contains(e.target)) w.querySelector(".ss-results").hidden = true;
  }));
  render();

  async function render() {
    const [A, B] = await Promise.all([load(a), load(b)]);
    document.title = `${A.name} vs ${B.name} · FireRed & LeafGreen Pokédex`;
    history.replaceState(null, "", `compare.html?a=${a}&b=${b}${location.hash}`);

    root.innerHTML = `
      <h1 class="cmp-title">Compare Pokémon</h1>
      <section class="cmp-heads">
        ${head(A, "a")}
        <button type="button" class="cmp-swap" title="Swap sides" aria-label="Swap sides">⇄</button>
        ${head(B, "b")}
      </section>
      <section class="panel" id="stats"><h2>Base stats</h2>${statsTable(A, B)}</section>
      <section class="panel" id="versus"><h2>Against each other</h2>${versus(A, B)}</section>
      <section class="panel" id="weaknesses"><h2>Weaknesses</h2>${weaknesses(A, B)}</section>
      <section class="panel" id="profile"><h2>Profile and training</h2>${facts(A, B)}</section>
      <section class="panel" id="where"><h2>Where to find</h2>${where(A, B)}</section>
      <section class="panel" id="moves"><h2>Moves</h2>${movesSection(A, B)}</section>`;

    root.querySelector(".cmp-swap").addEventListener("click", () => { [a, b] = [b, a]; render(); });
    root.querySelectorAll(".cmp-pick").forEach(picker);
    wireMoves(A, B);
  }

  function head(p, side) {
    const st = Dex.saveDex(p.id);
    const save = st ? `<div class="save-state save-${st}">${{ owned: "Caught", seen: "Seen", unseen: "Not seen" }[st]}</div>` : "";
    return `<div class="cmp-head side-${side}">
      <div class="cmp-pick">
        <input type="search" placeholder="Change…" aria-label="Pokémon ${side === "a" ? "on the left" : "on the right"}"
          autocomplete="off" data-side="${side}" role="combobox" aria-expanded="false" aria-autocomplete="list">
        <div class="ss-results" role="listbox" hidden></div>
      </div>
      <a class="cmp-mon" href="pokemon.html?id=${p.id}">
        <img src="sprites/front/${pad(p.id)}.png" alt="" width="96" height="96">
        <span class="num">#${pad(p.id)}</span>
        <span class="cmp-name">${esc(p.name)}</span>
      </a>
      ${save}
      <div class="pills">${p.types.map((t) => Dex.typeLink(t)).join("")}</div>
    </div>`;
  }

  // A search box over all 386 that swaps this side's Pokémon.
  function picker(wrap) {
    const input = wrap.querySelector("input"), box = wrap.querySelector(".ss-results");
    const side = input.dataset.side;
    let links = [], active = -1;
    const setActive = (i) => {
      links.forEach((l, j) => l.setAttribute("aria-selected", String(j === i)));
      active = i;
      links[i]?.scrollIntoView({ block: "nearest" });
    };
    const close = () => { box.hidden = true; input.setAttribute("aria-expanded", "false"); };
    const pick = (n) => { if (side === "a") a = n; else b = n; render(); };
    const update = () => {
      const qn = Dex.norm(input.value);
      if (!qn) return close();
      const num = Number(qn.replace("#", ""));
      const hits = list.map((m) => {
        const k = Dex.norm(m.name);
        const s = num && m.id === num ? 5 : k === qn ? 4 : k.startsWith(qn) ? 3 : k.includes(qn) ? 1 : 0;
        return [s, m];
      }).filter(([s]) => s).sort((x, y) => y[0] - x[0] || x[1].id - y[1].id).slice(0, 8);
      box.innerHTML = hits.length ? hits.map(([, m]) => `
        <a role="option" href="#" data-id="${m.id}">
          <img src="sprites/front/${pad(m.id)}.png" alt="" width="32" height="32">
          <span><span class="ss-name">${esc(m.name)}</span><span class="ss-sub muted">#${pad(m.id)} · ${m.types.join(" · ")}</span></span>
        </a>`).join("") : `<p class="ss-none muted">Nothing found.</p>`;
      links = [...box.querySelectorAll("a")];
      box.hidden = false;
      input.setAttribute("aria-expanded", "true");
      setActive(links.length ? 0 : -1);
    };
    input.addEventListener("input", update);
    input.addEventListener("keydown", (e) => {
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && links.length) {
        e.preventDefault();
        setActive((active + (e.key === "ArrowDown" ? 1 : -1) + links.length) % links.length);
      } else if (e.key === "Enter" && links[active]) {
        e.preventDefault();
        pick(Number(links[active].dataset.id));
      } else if (e.key === "Escape") close();
    });
    box.addEventListener("click", (e) => {
      const l = e.target.closest("a[data-id]");
      if (!l) return;
      e.preventDefault();
      pick(Number(l.dataset.id));
    });
  }

  // Mirrored bars: the left Pokémon's grow to the left, the right one's to the right; the higher value is bold.
  function statsTable(A, B) {
    const color = (v) => (v < 50 ? "#f08030" : v < 80 ? "#f8d030" : v < 100 ? "#a0d040" : v < 120 ? "#48b858" : "#20a0b0");
    const SHORT = { "HP": "HP", "Attack": "Atk", "Defense": "Def", "Sp. Atk": "SpA", "Sp. Def": "SpD", "Speed": "Spe" };
    const sum = (p) => Object.values(p.stats).reduce((x, y) => x + y, 0);
    const row = (label, x, y, max, total) => {
      const win = (v, o) => (v > o ? " win" : "");
      const bar = (v) => total ? "" : `<span style="width:${(v / max) * 100}%;background:${color(v)}"></span>`;
      return `<tr${total ? ' class="total"' : ""}>
        <td class="cs-num${win(x, y)}">${x}</td>
        <td class="cs-bar left">${bar(x)}</td>
        <th scope="row"><span class="long">${label}</span><span class="short">${SHORT[label] || label}</span>${x !== y
          ? `<span class="cs-diff">${x > y ? "◀" : ""} +${Math.abs(x - y)} ${x < y ? "▶" : ""}</span>` : `<span class="cs-diff">=</span>`}</th>
        <td class="cs-bar right">${bar(y)}</td>
        <td class="cs-num${win(y, x)}">${y}</td>
      </tr>`;
    };
    return `<table class="cmp-stats">
      <tbody>${Object.keys(A.stats).map((k) => row(k, A.stats[k], B.stats[k], 255)).join("")}
      ${row("Total", sum(A), sum(B), 0, true)}</tbody>
    </table>
    <p class="muted note">${speedNote(A, B)}</p>`;
  }
  const speedNote = (A, B) => {
    const s1 = A.stats.Speed, s2 = B.stats.Speed;
    if (s1 === s2) return "Same base Speed: at the same level, EVs, IVs and nature, which moves first is a coin flip.";
    const [f, s] = s1 > s2 ? [A, B] : [B, A];
    return `At the same level, EVs, IVs and nature, ${esc(f.name)} moves before ${esc(s.name)} (higher base Speed).`;
  };

  // Each one's strongest move against the other, scored like the Pokémon page's Weaknesses list:
  // power × hits × base Atk or Sp. Atk ÷ the target's base Def or Sp. Def × effectiveness × STAB.
  function best(att, def) {
    const by = defense(def);
    const kg = def.weight.kg;
    const lowKick = kg < 10 ? 20 : kg < 25 ? 40 : kg < 50 ? 60 : kg < 100 ? 80 : kg < 200 ? 100 : 120;
    const VARIES = { "low-kick": lowKick, "magnitude": 71, "reversal": 56, "flail": 56, "present": 52, "return": 102, "frustration": 102 };
    const ways = [
      ...att.moves.levelUp.map(([lv, mv]) => [mv, lv ? `Lv. ${lv}` : "Start"]),
      ...att.moves.tmhm.map(([tm, mv]) => [mv, tm]),
      ...att.moves.tutor.map(([mv]) => [mv, "Tutor"]),
    ];
    let top = null;
    for (const [mv, how] of ways) {
      const m = moves[mv];
      const power = m && (VARIES[mv] ?? m.rank);
      if (!power) continue;
      const eff = by[m.type];
      if (!eff) continue;
      const phys = PHYSICAL.has(m.type);
      const stab = att.types.includes(m.type) ? 1.5 : 1;
      const score = (power * (phys ? att.stats.Attack : att.stats["Sp. Atk"]) * eff * stab) / (phys ? def.stats.Defense : def.stats["Sp. Def"]);
      if (!top || score > top.score) top = { m, how, eff, stab, score };
    }
    return top;
  }
  function versus(A, B) {
    const side = (att, def) => {
      const by = defense(def);
      const stabs = att.types.map((t) => `<span class="chip">${Dex.typeLink(t)}<b class="${multCls(by[t])}">${mult(by[t])}</b></span>`).join("");
      const t = best(att, def);
      const move = t ? `<div class="vs-move"><a href="move.html?id=${t.m.id}">${esc(t.m.name)}</a> ${Dex.typePill(t.m.type)}
          <b class="${multCls(t.eff)}">${mult(t.eff)}${t.stab > 1 ? " STAB" : ""}</b>
          <span class="muted small">${esc(t.how)} · score ${Math.round(t.score)}</span></div>`
        : `<div class="muted">No damaging move that hurts it.</div>`;
      return `<div class="vs-side">
        <div class="vs-title"><b>${esc(att.name)}</b> → ${esc(def.name)}</div>
        <div class="vs-row"><span class="mu-label">Its types</span><span class="mu-chips">${stabs}</span></div>
        <div class="vs-row"><span class="mu-label">Best move</span>${move}</div>
      </div>`;
    };
    return `<div class="vs-grid">${side(A, B)}${side(B, A)}</div>
      <p class="muted note">Best move: the strongest one it can learn by level up, TM/HM or tutor, scored as on the Pokémon page's Weaknesses list (power × base Attack or Sp. Atk ÷ the other's base Defense or Sp. Def × type effectiveness × STAB).</p>`;
  }

  // Every attacking type, what it does to each of them; rows where both take ×1 are folded away.
  function weaknesses(A, B) {
    const da = defense(A), db = defense(B);
    const cell = (m, o) => `<td class="num"><b class="${multCls(m)}">${mult(m)}</b>${m < o ? '<span class="better" title="Takes less">✓</span>' : ""}</td>`;
    const rows = TYPES.map((t) => [t, da[t], db[t]]).filter(([, x, y]) => x !== 1 || y !== 1)
      .sort((x, y) => Math.max(y[1], y[2]) - Math.max(x[1], x[2]) || TYPES.indexOf(x[0]) - TYPES.indexOf(y[0]));
    const count = (by, test) => TYPES.filter((t) => test(by[t])).length;
    const sum = (by) => `${count(by, (m) => m > 1)} weak · ${count(by, (m) => m > 0 && m < 1)} resist · ${count(by, (m) => m === 0)} immune`;
    const notes = [A, B].flatMap((p) => p.abilities.filter((ab) => ABILITY_EFFECTS[ab.name]).map((ab) => p.abilities.length === 1
      ? `${esc(p.name)}'s <b>${esc(ab.name)}</b> is included.` : `${esc(p.name)} may have <b>${esc(ab.name)}</b> (not included).`));
    return `<div class="scroll"><table class="cmp-table cmp-weak">
      <thead><tr><th>Attack type</th><th class="num">${esc(A.name)}</th><th class="num">${esc(B.name)}</th></tr></thead>
      <tbody>${rows.map(([t, x, y]) => `<tr><td>${Dex.typeLink(t)}</td>${cell(x, y)}${cell(y, x)}</tr>`).join("")}</tbody>
      <tfoot><tr><td class="muted">Summary</td><td class="num small">${sum(da)}</td><td class="num small">${sum(db)}</td></tr></tfoot>
    </table></div>
    <p class="muted note">Types that hit both for ×1 are left out. ✓ marks the one that takes less.${notes.length ? " " + notes.join(" ") : ""}</p>`;
  }

  function evoText(p) {
    // Find the parent and children of p in its family tree.
    let from = null, into = [];
    const walk = (n, parent) => {
      if (n.id === p.id) { from = parent; into = n.next; }
      n.next.forEach((c) => walk(c, { id: n.id, how: c.how }));
    };
    walk(p.evolution, null);
    const link = (id) => `<a href="pokemon.html?id=${id}">${esc(mons[id].name)}</a>`;
    const parts = [];
    if (from) parts.push(`From ${link(from.id)} <span class="muted">(${esc(from.how)})</span>`);
    if (into.length) parts.push(`Into ${into.map((c) => `${link(c.id)} <span class="muted">(${esc(c.how)})</span>`).join(", ")}`);
    return parts.join("<br>") || `<span class="muted">Doesn't evolve</span>`;
  }

  function facts(A, B) {
    const gender = (p) => p.femalePercent === null ? "Genderless"
      : `<span class="male">♂ ${100 - p.femalePercent}%</span> <span class="female">♀ ${p.femalePercent}%</span>`;
    const abil = (p) => p.abilities.map((ab) => `<span class="cmp-ab" title="${esc(ab.description)}"><b>${esc(ab.name)}</b><span class="muted small">${esc(ab.description)}</span></span>`).join("");
    const ev = (p) => Object.entries(p.evYield).map(([k, v]) => `${v} ${k}`).join(", ");
    // hi: which way is "better" for a number row (1 = higher, -1 = lower), to mark the winner.
    const rows = [
      ["Evolution", evoText],
      ["Abilities", abil],
      ["Height", (p) => `${p.height.imperial} <span class="muted">(${p.height.m} m)</span>`],
      ["Weight", (p) => `${p.weight.imperial} <span class="muted">(${p.weight.kg} kg)</span>`],
      ["Gender", gender],
      ["EV yield", ev],
      ["Catch rate", (p) => p.catchRate, (p) => p.catchRate, 1, "Higher is easier to catch"],
      ["Base exp.", (p) => p.expYield, (p) => p.expYield, 1, "Exp. it gives when defeated"],
      ["Growth rate", (p) => `${esc(p.growthRate.name)} <span class="muted">(${fmt(p.growthRate.expAt100)})</span>`, (p) => p.growthRate.expAt100, -1, "Exp. to Lv. 100; less is faster"],
      ["Base friendship", (p) => p.friendship],
      ["Egg groups", (p) => esc(p.eggGroups.join(", "))],
      ["Egg cycles", (p) => p.eggCycles, (p) => p.eggCycles, -1, "Fewer hatch sooner"],
    ];
    return `<div class="scroll"><table class="cmp-table cmp-facts">
      <thead><tr><th></th><th>${esc(A.name)}</th><th>${esc(B.name)}</th></tr></thead>
      <tbody>${rows.map(([label, show, val, hi, tip]) => {
        const win = (p, o) => val && val(p) !== val(o) && (val(p) - val(o)) * hi > 0 ? ' class="win"' : "";
        return `<tr><th scope="row"${tip ? ` title="${tip}"` : ""}>${label}</th><td${win(A, B)}>${show(A)}</td><td${win(B, A)}>${show(B)}</td></tr>`;
      }).join("")}</tbody>
    </table></div>`;
  }

  // Short version of the Pokémon page's Where to find: places (deduped) with methods and levels.
  function where(A, B) {
    const SHOWN = 6;
    const one = (p) => {
      const w = p.where;
      const place = (r) => r.area ? `<a href="area.html?id=${r.area}">${esc(r.place)}</a>` : esc(r.place);
      const items = [];
      const seen = new Map();
      for (const r of w.wild) {
        const k = r.place + Dex.ver(r.versions);
        if (!seen.has(k)) { seen.set(k, { r, methods: new Set(), lo: r.levels[0], hi: r.levels[1] }); }
        const e = seen.get(k);
        e.methods.add(r.method); e.lo = Math.min(e.lo, r.levels[0]); e.hi = Math.max(e.hi, r.levels[1]);
      }
      for (const e of seen.values()) items.push(`<li>${place(e.r)}${Dex.ver(e.r.versions)} <span class="muted small">${esc([...e.methods].join(", "))}, Lv. ${Dex.levels(e.lo, e.hi)}</span></li>`);
      for (const r of w.special) items.push(`<li><span class="kind kind-${r.kind.toLowerCase()}">${esc(r.kind)}</span> ${place(r)}${Dex.ver(r.versions)}${r.level ? ` <span class="muted small">Lv. ${r.level}</span>` : ""}</li>`);
      const link = (id) => `<a href="pokemon.html?id=${id}">${esc(mons[id].name)}</a>`;
      let body;
      if (items.length) {
        body = `<ul class="cmp-where">${items.slice(0, SHOWN).join("")}</ul>${items.length > SHOWN
          ? `<a class="small" href="pokemon.html?id=${p.id}#where">All ${items.length} places →</a>` : ""}`;
      } else if (w.evolve) body = `<p>Evolve ${link(w.evolve.from)}: ${esc(w.evolve.via)}.</p>`;
      else if (w.breed) body = `<p>Breed ${w.breed.map(link).join(" or ")} at the Day Care.</p>`;
      else body = `<p class="muted">Not obtainable in FireRed or LeafGreen; trade it in from another game.</p>`;
      return `<div class="cmp-col"><h3>${esc(p.name)}</h3>${body}</div>`;
    };
    return `<div class="cmp-cols">${one(A)}${one(B)}</div>`;
  }

  // Moves by how they're learned. Each method is compared on its own: "Both" under Level up means both learn it by
  // level up. Per method: slug -> what to show (levels for level up, the TM/HM number, nothing for tutor and egg).
  const METHODS = [
    ["level", "By level up", (p) => p.moves.levelUp.map(([lv, mv]) => [mv, lv])],
    ["tm", "By TM/HM", (p) => p.moves.tmhm.map(([tm, mv]) => [mv, tm])],
    ["tutor", "By move tutor", (p) => p.moves.tutor.map(([mv]) => [mv, ""])],
    ["egg", "Egg moves", (p) => p.moves.egg.map((mv) => [mv, ""])],
  ];
  const byMethod = (p) => Object.fromEntries(METHODS.map(([k, , get]) => {
    const m = new Map();
    for (const [mv, v] of get(p)) m.set(mv, [...(m.get(mv) || []), v]);
    return [k, m];
  }));
  const pickKeys = (ma, mb, tab) => tab === "all" ? [...new Set([...ma.keys(), ...mb.keys()])]
    : tab === "both" ? [...ma.keys()].filter((k) => mb.has(k))
    : tab === "a" ? [...ma.keys()].filter((k) => !mb.has(k)) : [...mb.keys()].filter((k) => !ma.has(k));

  let moveTab = sessionStorage.getItem("compareMovesTab") || "all";
  function movesSection(A, B) {
    const ma = byMethod(A), mb = byMethod(B);
    const n = (tab) => METHODS.reduce((s, [k]) => s + pickKeys(ma[k], mb[k], tab).length, 0);
    const btn = (k, label) => `<button type="button" data-tab="${k}" aria-pressed="${moveTab === k}">${label} <span class="cnt">${n(k)}</span></button>`;
    return `<div class="dex-toggle small cmp-move-tabs" role="group" aria-label="Which moves">
        ${btn("all", "All")}${btn("both", "Both learn")}${btn("a", `Only ${esc(A.name)}`)}${btn("b", `Only ${esc(B.name)}`)}
      </div>
      <div id="cmp-moves"></div>
      <p class="muted note">Each way of learning is compared on its own: a move both learn by TM but only one by level up counts as Both under TM/HM and Only under Level up. — means that Pokémon can't learn it that way.</p>`;
  }
  function wireMoves(A, B) {
    const ma = byMethod(A), mb = byMethod(B);
    const box = document.getElementById("cmp-moves");
    const lvText = (v) => v ? [...new Set(v)].map((x) => x || "Start").join(", ") : "";
    const draw = () => {
      const html = METHODS.map(([k, title]) => {
        const keys = pickKeys(ma[k], mb[k], moveTab).filter((mv) => moves[mv]);
        if (!keys.length) return "";
        const first = (mv) => Math.min(...(ma[k].get(mv) || [999]), ...(mb[k].get(mv) || [999]));
        const no = `<span class="cm-no">—</span>`;
        const byPower = (x, y) => TYPES.indexOf(moves[x].type) - TYPES.indexOf(moves[y].type) || (moves[y].power || 0) - (moves[x].power || 0);
        const tmOf = (mv) => (ma[k].get(mv) || mb[k].get(mv))[0];
        if (k === "level") keys.sort((x, y) => first(x) - first(y) || moves[x].name.localeCompare(moves[y].name));
        else if (k === "tm") keys.sort((x, y) => (tmOf(x)[0] === "H") - (tmOf(y)[0] === "H") || tmOf(x).localeCompare(tmOf(y)));
        else keys.sort(byPower);
        // One column per Pokémon: its levels for level up, a check for the rest, — when it can't learn it this way.
        const side = (m, mv) => `<td class="lv">${m.has(mv) ? (k === "level" ? lvText(m.get(mv)) : `<span class="cm-yes">✓</span>`) : no}</td>`;
        const lead = (k === "tm" ? `<th class="lv">TM</th>` : "") + [[A, "a"], [B, "b"]].map(([p, sd]) => `<th class="lv side-${sd}" title="${esc(p.name)}"><img src="sprites/front/${pad(p.id)}.png" alt="${esc(p.name)}" width="28" height="28"><span class="nm">${esc(p.name)}</span></th>`).join("");
        const rows = keys.map((mv) => [(k === "tm" ? `<td class="lv">${tmOf(mv)}</td>` : "") + side(ma[k], mv) + side(mb[k], mv), mv]);
        return `<h3>${title} <span class="muted small">${keys.length}</span></h3>
          <div class="scroll"><table class="moves-table cmp-moves">
          <thead><tr>${lead}<th>Move</th><th>Type</th><th class="cm-cat">Cat.</th><th class="num">Power</th><th class="num cm-acc">Acc.</th><th class="num cm-pp">PP</th></tr></thead>
          <tbody>${rows.map(([cells, mv]) => { const m = moves[mv]; return `<tr>${cells}
            <td class="mv-name"><a href="move.html?id=${m.id}">${esc(m.name)}</a></td>
            <td>${Dex.typePill(m.type)}</td><td class="cm-cat">${Dex.category(m.category)}</td>
            <td class="num">${Dex.power(m)}</td><td class="num cm-acc">${Dex.accuracy(m)}</td><td class="num cm-pp">${m.pp}</td></tr>`; }).join("")}</tbody>
          </table></div>`;
      }).join("");
      box.innerHTML = html || `<p class="muted">None.</p>`;
    };
    document.querySelectorAll(".cmp-move-tabs button").forEach((bt) => bt.addEventListener("click", () => {
      moveTab = bt.dataset.tab;
      try { sessionStorage.setItem("compareMovesTab", moveTab); } catch (e) {}
      document.querySelectorAll(".cmp-move-tabs button").forEach((x) => x.setAttribute("aria-pressed", String(x === bt)));
      draw();
    }));
    draw();
  }
})();
