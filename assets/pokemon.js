(async function () {
  const COUNT = 386;
  const root = document.getElementById("detail");
  const pad = (n) => String(n).padStart(3, "0");
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const fmt = (n) => n.toLocaleString("en-US");

  const id = Number(new URLSearchParams(location.search).get("id"));
  if (!Number.isInteger(id) || id < 1 || id > COUNT) {
    root.innerHTML = `<p class="empty">No Pokémon with that number. <a href="./">Back to the Pokédex</a>.</p>`;
    return;
  }

  const [p, list, matchups, moves] = await Promise.all([
    Dex.json(`data/pokemon/${pad(id)}.json`),
    Dex.json("data/pokemon.json"),
    Dex.json("data/matchups.json"),
    Dex.json("data/moves.json"),
  ]);

  document.title = `#${pad(p.id)} ${p.name} · FireRed & LeafGreen Pokédex`;

  // Prev / next, wrapping around the National Dex.
  const neighbour = (n) => list[(n - 1 + COUNT) % COUNT];
  const prev = neighbour(id - 1), next = neighbour(id + 1);
  const prevEl = document.getElementById("prev"), nextEl = document.getElementById("next");
  prevEl.href = `pokemon.html?id=${prev.id}`;
  prevEl.textContent = `← #${pad(prev.id)} ${prev.name}`;
  nextEl.href = `pokemon.html?id=${next.id}`;
  nextEl.textContent = `#${pad(next.id)} ${next.name} →`;

  // "All Pokémon" returns to the grid as it was left, when we came from it.
  document.querySelector(".back").addEventListener("click", (e) => {
    const ref = document.referrer && new URL(document.referrer);
    if (ref && ref.origin === location.origin && !ref.pathname.endsWith("pokemon.html") && history.length > 1) {
      e.preventDefault();
      history.back();
    }
  });

  const types = p.types.map((t) => Dex.typeLink(t)).join("");

  const statColor = (v) => (v < 50 ? "#f08030" : v < 80 ? "#f8d030" : v < 100 ? "#a0d040" : v < 120 ? "#48b858" : "#20a0b0");
  const total = Object.values(p.stats).reduce((a, b) => a + b, 0);
  const stats = Object.entries(p.stats).map(([label, v]) => `
      <tr>
        <th scope="row">${label}</th>
        <td class="stat-num">${v}</td>
        <td class="stat-bar"><span style="width:${(v / 255) * 100}%;background:${statColor(v)}"></span></td>
      </tr>`).join("");

  let gender;
  if (p.femalePercent === null) {
    gender = "Genderless";
  } else {
    const f = p.femalePercent, m = 100 - f;
    gender = `
      <div class="gender-bar" aria-hidden="true"><span class="m" style="width:${m}%"></span><span class="f" style="width:${f}%"></span></div>
      <div class="gender-text">${m ? `<span class="male">♂ ${m}%</span>` : ""}${m && f ? " · " : ""}${f ? `<span class="female">♀ ${f}%</span>` : ""}</div>`;
  }

  const abilities = p.abilities.map((a) => `
      <div class="ability"><strong>${esc(a.name)}</strong><span>${esc(a.description)}</span></div>`).join("");

  const held = p.heldItems.length
    ? p.heldItems.map((h) => `${esc(h.item)} <span class="muted">(${h.chance}%)</span>`).join("<br>")
    : "None";

  const ev = Object.entries(p.evYield).map(([k, v]) => `${v} ${k}`).join(", ");

  const row = (label, value) => `<tr><th scope="row">${label}</th><td>${value}</td></tr>`;

  const st = Dex.saveDex(p.id);
  const saveLine = st ? `<div class="save-state save-${st}">${{ owned: "Caught in your save", seen: "Seen in your save", unseen: "Not seen in your save" }[st]}</div>` : "";
  root.innerHTML = `
    <section class="hero">
      <figure class="hero-sprite">
        <img id="sprite" src="sprites/front/${pad(p.id)}.png" alt="${esc(p.name)}" width="128" height="128">
        <button id="shiny" type="button" class="shiny-toggle" aria-pressed="false">✦ Shiny</button>
      </figure>
      <div class="hero-text">
        <div class="num">#${pad(p.id)}</div>
        <h1>${esc(p.name)}</h1>
        <div class="category">${esc(p.category)} Pokémon</div>
        ${saveLine}
        <div class="pills">${types}</div>
      </div>
    </section>

    <section class="entries">
      <blockquote class="entry fr"><span class="game">FireRed</span><p>${esc(p.flavor.firered)}</p></blockquote>
      <blockquote class="entry lg"><span class="game">LeafGreen</span><p>${esc(p.flavor.leafgreen)}</p></blockquote>
    </section>

    <section class="panel evo">
      <h2>Evolution</h2>
      ${evolution(p)}
    </section>

    <div class="panels">
      <section class="panel">
        <h2>Profile</h2>
        <table class="facts">
          ${row("Height", `${p.height.imperial} <span class="muted">(${p.height.m} m)</span>`)}
          ${row("Weight", `${p.weight.imperial} <span class="muted">(${p.weight.kg} kg)</span>`)}
          ${row("Gender", gender)}
          ${row("Wild held items", held)}
        </table>
        <h3>${p.abilities.length > 1 ? "Abilities" : "Ability"}</h3>
        ${abilities}
      </section>

      <section class="panel">
        <h2>Base stats</h2>
        <table class="stats">
          ${stats}
          <tr class="total"><th scope="row">Total</th><td class="stat-num">${total}</td><td></td></tr>
        </table>
      </section>

    </div>

    <section class="panel matchups">
      <h2>Weaknesses</h2>
      <div id="type-matchups"></div>
      <div class="threats-head">
        <h3 id="threats-title">Pokémon that can hit it super-effectively</h3>
        <div class="threats-controls">
          <button type="button" class="save-switch tm-switch" aria-pressed="false"
            title="List Pokémon that can use a TM or HM move it's weak to first, with that move"><span class="sw"></span><span class="sw-label">TM/HM first</span></button>
          <div class="dex-toggle small" role="group" aria-label="Which Pokémon to list">
            <button type="button" data-dex="kanto">Kanto</button>
            <button type="button" data-dex="national">National</button>
          </div>
        </div>
      </div>
      <p class="muted note" id="threats-note">Strongest first: move power × weakness × the attacker's Attack or Sp. Atk (Gen III splits these by move type), with a ×1.5 same-type bonus. Two-turn moves and Focus Punch count at half power. Counts moves learned by level-up, TM/HM or tutor. <b>TM/HM first</b> lists the Pokémon that can use a TM or HM it's weak to first, with that move.</p>
      <ul id="threats" class="threats"></ul>
      <button id="threats-more" type="button" class="more" hidden></button>
    </section>

    <div class="panels">
      <section class="panel">
        <h2>Training</h2>
        <table class="facts">
          ${row("EV yield", ev)}
          ${row("Catch rate", p.catchRate)}
          ${row("Base exp.", p.expYield)}
          ${row("Base friendship", p.friendship)}
          ${row("Growth rate", `${p.growthRate.name} <span class="muted">(${fmt(p.growthRate.expAt100)} exp. to Lv. 100)</span>`)}
          ${p.safariFleeRate ? row("Safari Zone flee rate", p.safariFleeRate) : ""}
        </table>
      </section>

      <section class="panel">
        <h2>Breeding</h2>
        <table class="facts">
          ${row(p.eggGroups.length > 1 ? "Egg groups" : "Egg group", p.eggGroups.join(", "))}
          ${row("Egg cycles", p.eggCycles)}
        </table>
      </section>
    </div>

    <section class="panel where">
      <h2>Where to find</h2>
      ${whereToFind(p.where)}
    </section>

    <section class="panel moves-panel">
      <h2>Moves</h2>
      ${moveTables(p.moves)}
    </section>`;

  renderMatchups(p, list, matchups, moves);

  const moreWild = document.getElementById("wild-more");
  if (moreWild) moreWild.addEventListener("click", () => {
    document.querySelectorAll("#wild tr[hidden]").forEach((tr) => (tr.hidden = false));
    moreWild.remove();
  });

  const sprite = document.getElementById("sprite");
  const shiny = document.getElementById("shiny");
  new Image().src = `sprites/shiny/${pad(p.id)}.png`; // preload
  shiny.addEventListener("click", () => {
    const on = shiny.getAttribute("aria-pressed") !== "true";
    shiny.setAttribute("aria-pressed", String(on));
    sprite.src = `sprites/${on ? "shiny" : "front"}/${pad(p.id)}.png`;
  });

  function evolution(p) {
    const mons = Object.fromEntries(list.map((s) => [s.id, s]));
    const tree = p.evolution;
    if (!tree.next.length) return `<div class="evo-tree">${evoCard(mons[tree.id])}</div><p class="muted note">It doesn't evolve.</p>`;

    // Notes are shown once below the chain, marked with * on the arrows that need them.
    const notes = new Map();
    const node = (n) => `
      <div class="evo-node">
        ${evoCard(mons[n.id])}
        ${n.next.length ? `<div class="evo-branches${n.next.length > 3 && n.next.every((c) => !c.next.length) ? " many" : ""}">${n.next.map((c) => {
          if (c.note) notes.set(c.note, [...(notes.get(c.note) || []), mons[c.id].name]);
          return `<div class="evo-branch">
            <div class="evo-arrow"><span class="arr" aria-hidden="true"></span><span class="evo-how">${esc(c.how)}${c.note ? "*" : ""}</span></div>
            ${node(c)}
          </div>`;
        }).join("")}</div>` : ""}
      </div>`;
    const html = `<div class="evo-tree">${node(tree)}</div>`;
    const footnotes = [...notes].map(([note, names]) => `<p class="note evo-note">* ${esc(names.join(", "))}: ${esc(note)}.</p>`).join("");
    return html + footnotes;
  }

  function whereToFind(w) {
    const SHOWN = 8;
    const mons = Object.fromEntries(list.map((s) => [s.id, s]));
    const { ver, levels } = Dex;
    const place = (r) => r.area ? `<a href="area.html?id=${r.area}">${esc(r.place)}</a>` : esc(r.place);
    const link = (id) => `<a href="pokemon.html?id=${id}">${esc(mons[id].name)}</a>`;
    let html = "";

    if (w.wild.length) {
      const rows = w.wild.map((r, i) => `
        <tr${i >= SHOWN ? " hidden" : ""}>
          <td>${place(r)}${r.areas.length ? ` <span class="muted">${esc(r.areas.join(", "))}</span>` : ""}${ver(r.versions)}</td>
          <td>${esc(r.method)}</td>
          <td class="num">${levels(...r.levels)}</td>
          <td class="num">${r.chance}%</td>
        </tr>`).join("");
      html += `
        <h3>In the wild</h3>
        <div class="scroll"><table class="where-table" id="wild">
          <thead><tr><th>Location</th><th>Method</th><th class="num">Lv.</th><th class="num">Chance</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
        ${w.wild.length > SHOWN ? `<button id="wild-more" type="button" class="more">Show all ${w.wild.length} places</button>` : ""}
        <p class="muted note">Chance is the share of encounters with that method in that area.</p>`;
    }

    if (w.special.length) {
      const rows = w.special.map((r) => `
        <tr>
          <td><span class="kind kind-${r.kind.toLowerCase()}">${esc(r.kind)}</span></td>
          <td>${place(r)}${ver(r.versions)}${r.note ? `<div class="muted small">${esc(r.note)}</div>` : ""}</td>
          <td class="num">${r.level ?? (r.kind === "Trade" ? "Same as yours" : "")}</td>
        </tr>`).join("");
      html += `
        <h3>${w.wild.length ? "Also" : "How to get it"}</h3>
        <div class="scroll"><table class="where-table">
          <thead><tr><th>How</th><th>Where</th><th class="num">Lv.</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>`;
    }

    if (!html) {
      if (w.evolve) {
        html = `<p>Not found in the wild. Evolve ${link(w.evolve.from)}: ${esc(w.evolve.via)}.</p>`;
      } else if (w.breed) {
        const parents = w.breed.map(link);
        const who = parents.length > 1 ? parents.slice(0, -1).join(", ") + " or " + parents.at(-1) : parents[0];
        html = `<p>Not found in the wild. Leave ${who} at the Day Care (Route 5 or Four Island); the Egg hatches into ${esc(p.name)}.</p>`;
      } else {
        html = `<p>Can't be obtained in FireRed or LeafGreen. It has to be traded in from Ruby, Sapphire, Emerald, Colosseum or XD, which needs the National Pokédex.</p>`;
      }
    }
    return html;
  }

  function evoCard(m) {
    const types = m.types.map((t) => `<span class="type-${t.toLowerCase()}">${t}</span>`).join('<span class="sep">·</span>');
    return `<a class="evo-mon${m.id === p.id ? " current" : ""}" href="pokemon.html?id=${m.id}"${m.id === p.id ? ' aria-current="page"' : ""}>
      <img src="sprites/front/${pad(m.id)}.png" alt="" width="64" height="64" loading="lazy">
      <span class="num">#${pad(m.id)}</span>
      <span class="t-name">${esc(m.name)}</span>
      <span class="types">${types}</span>
    </a>`;
  }

  function moveTables(learn) {
    const table = (title, lead, rows, note = "") => !rows.length ? "" : `
      <h3>${title}</h3>${note}
      <div class="scroll"><table class="moves-table">${Dex.moveHead(lead)}<tbody>${rows.join("")}</tbody></table></div>`;
    const tutorNote = learn.tutor.some(([, n]) => n)
      ? `<p class="muted note">Cape Brink tutor: only for a fully evolved Kanto starter with maximum friendship.</p>` : "";
    const html =
      table("By level up", "Lv.", learn.levelUp.map(([lv, mv]) => Dex.moveRow(moves[mv], lv))) +
      table("By TM/HM", "TM", learn.tmhm.map(([label, mv]) => Dex.moveRow(moves[mv], label))) +
      table("By move tutor", undefined, learn.tutor.map(([mv]) => Dex.moveRow(moves[mv])), tutorNote) +
      table("Egg moves", undefined, learn.egg.map((mv) => Dex.moveRow(moves[mv])),
        `<p class="muted note">Passed down by breeding at the Four Island Day Care.</p>`);
    return html || `<p class="muted">It can't learn any moves.</p>`;
  }

  async function renderMatchups(p, list, { typeChart, species }, moves) {
    const TYPES = ["Normal", "Fire", "Water", "Grass", "Electric", "Ice", "Fighting", "Poison", "Ground",
      "Flying", "Psychic", "Bug", "Rock", "Ghost", "Dragon", "Dark", "Steel"];
    const PHYSICAL = new Set(["Normal", "Fighting", "Flying", "Poison", "Ground", "Rock", "Bug", "Ghost", "Steel"]);
    // Gen III abilities that change what hurts this Pokémon.
    const ABILITY_EFFECTS = {
      "Levitate": { note: "is immune to Ground", apply: (t, m) => (t === "Ground" ? 0 : m) },
      "Flash Fire": { note: "is immune to Fire", apply: (t, m) => (t === "Fire" ? 0 : m) },
      "Volt Absorb": { note: "is immune to Electric", apply: (t, m) => (t === "Electric" ? 0 : m) },
      "Water Absorb": { note: "is immune to Water", apply: (t, m) => (t === "Water" ? 0 : m) },
      "Thick Fat": { note: "takes half damage from Fire and Ice", apply: (t, m) => (t === "Fire" || t === "Ice" ? m / 2 : m) },
      "Wonder Guard": { note: "can only be hurt by super-effective moves", apply: (t, m) => (m > 1 ? m : 0) },
    };

    const byType = {};
    for (const t of TYPES) byType[t] = p.types.reduce((m, d) => m * (typeChart[t]?.[d] ?? 1), 1);

    // Apply an ability only if it's the Pokémon's only ability; otherwise mention it.
    const abilityNotes = [];
    for (const a of p.abilities) {
      const fx = ABILITY_EFFECTS[a.name];
      if (!fx) continue;
      if (p.abilities.length === 1) {
        for (const t of TYPES) byType[t] = fx.apply(t, byType[t]);
        abilityNotes.push(`<strong>${esc(a.name)}</strong>: it ${fx.note} (included above).`);
      } else {
        abilityNotes.push(`If it has <strong>${esc(a.name)}</strong>, it ${fx.note}.`);
      }
    }

    const label = (m) => ({ 4: "×4", 2: "×2", 0.5: "×½", 0.25: "×¼", 0: "×0" })[m] ?? `×${m}`;
    const group = (title, test) => {
      const ts = TYPES.filter((t) => test(byType[t])).sort((a, b) => byType[b] - byType[a]);
      if (!ts.length) return "";
      return `<div class="mu-row"><div class="mu-label">${title}</div><div class="mu-chips">${ts
        .map((t) => `<span class="chip">${Dex.typeLink(t)}<b>${label(byType[t])}</b></span>`)
        .join("")}</div></div>`;
    };
    document.getElementById("type-matchups").innerHTML =
      group("Weak to", (m) => m > 1) +
      group("Resists", (m) => m > 0 && m < 1) +
      group("Immune to", (m) => m === 0) +
      abilityNotes.map((n) => `<p class="note">${n}</p>`).join("");

    const weak = TYPES.filter((t) => byType[t] > 1);
    const names = Object.fromEntries(list.map((s) => [s.id, s]));
    const threats = species
      .map((s) => {
        const attacker = names[s.id];
        let best = null;
        for (const t of weak) {
          const mv = s.moves[t];
          if (!mv) continue;
          const stab = attacker.types.includes(t) ? 1.5 : 1;
          const stat = PHYSICAL.has(t) ? s.atk : s.spa;
          const score = mv[1] * stab * byType[t] * stat;
          if (!best || score > best.score) best = { score, type: t, move: mv[0], how: mv[2], mult: byType[t] };
        }
        return best && { ...best, ...attacker };
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score || a.id - b.id);

    // Every species' moves by how they're learned (loaded when needed).
    let learnersP = null;
    const loadLearners = () => (learnersP ??= Dex.json("data/move-learners.json"));
    const isTm = (how) => /^(Your )?(TM|HM)\d\d/.test(how);

    // Each species' best TM/HM move it's weak to: species id -> {score, type, move, how, mult}.
    let tmBest = null;
    async function loadTmBest() {
      if (tmBest) return tmBest;
      const learners = await loadLearners(), stats = Object.fromEntries(species.map((x) => [x.id, x]));
      tmBest = new Map();
      for (const [mv, l] of Object.entries(learners)) {
        const m = moves[mv];
        if (!m?.rank || !(byType[m.type] > 1)) continue;
        for (const [id, label] of l.tmhm) {
          const a = names[id], st = stats[id];
          if (!a || !st) continue;
          const score = m.rank * (a.types.includes(m.type) ? 1.5 : 1) * byType[m.type] * (PHYSICAL.has(m.type) ? st.atk : st.spa);
          if (!tmBest.has(id) || score > tmBest.get(id).score) tmBest.set(id, { score, type: m.type, move: m.name, how: label, mult: byType[m.type] });
        }
      }
      return tmBest;
    }

    // TM/HM first: Pokémon that can use a TM/HM move it's weak to come first, shown with that move,
    // then the rest with their best move. list entries may carry .tm (their best TM/HM option).
    let tmFirst = false;
    try { tmFirst = localStorage.getItem("dexTmFirst") === "1"; } catch {}
    const ordered = (list) => {
      if (!tmFirst) return list;
      const withTm = list.filter((t) => t.tm).map((t) => ({ ...t, ...t.tm })).sort((a, b) => b.score - a.score || a.id - b.id);
      return [...withTm, ...list.filter((t) => !t.tm)];
    };

    // With save progress on: only your own Pokémon, with moves you can use now.
    const mine = Dex.save ? await saveThreats() : null;
    if (mine) {
      document.getElementById("threats-title").textContent = "Your Pokémon that can hit it super-effectively";
      document.querySelector(".matchups .dex-toggle").style.display = "none"; // your own Pokémon: no Kanto/National
      document.getElementById("threats-note").innerHTML = `From your save: your party and PC boxes, each with the strongest
        move it can use now: one it knows, a level-up move up to its level (the Move Maniac on Two Island teaches those again for a Big Mushroom or
        two Tiny Mushrooms), or a TM/HM
        you have. Ranked by move power × weakness × its Attack or Sp. Atk at its level, with the ×1.5 same-type bonus.
        <b>TM/HM first</b> lists the ones that can use one of your TMs/HMs first, with that move.
        Turn off <b>Save progress</b> to see every Pokémon that could.`;
    }
    async function saveThreats() {
      const learners = await loadLearners();
      // Species -> [[move, level]] by level-up and [[move, "TM26"]] by TM/HM.
      const byLevel = {}, byTm = {};
      for (const [mv, l] of Object.entries(learners)) {
        for (const [id, lv] of l.levelUp) (byLevel[id] ??= []).push([mv, lv]);
        for (const [id, label] of l.tmhm) (byTm[id] ??= []).push([mv, label]);
      }
      // TMs and HMs in the bag or the PC ("TM26 Earthquake" -> "TM26").
      const s = Dex.save;
      const have = new Set([...(s.bag.tms || []), ...(s.pcItems || [])].map(([n]) => /^(TM|HM)\d\d/.exec(n)?.[0]).filter(Boolean));
      const stats = Object.fromEntries(species.map((x) => [x.id, x]));
      const best = new Map(); // species -> its best-scoring individual
      const bestTm = new Map(); // species -> its best option using one of your TMs/HMs
      for (const { mon, where } of Dex.saveMons()) {
        const attacker = names[mon.species], base = stats[mon.species];
        if (mon.egg || !attacker || !base) continue;
        const L = mon.level || 1;
        // What it can use: moves it knows, level-up moves up to its level (the Move Maniac on
        // Two Island teaches those again), and TMs/HMs you have.
        const options = [
          ...mon.moves.map((mv) => [mv, "Knows it"]),
          ...(byLevel[mon.species] || []).filter(([, lv]) => lv <= L).map(([mv, lv]) => [mv, `Relearn (Lv. ${lv})`]),
          ...(byTm[mon.species] || []).filter(([, label]) => have.has(label)).map(([mv, label]) => [mv, `Your ${label}`]),
        ];
        for (const [mv, how] of options) {
          const m = moves[mv];
          if (!m?.rank || !(byType[m.type] > 1)) continue;
          const stab = attacker.types.includes(m.type) ? 1.5 : 1;
          const stat = (2 * (PHYSICAL.has(m.type) ? base.atk : base.spa) * L) / 100 + 5; // its stat at this level, roughly
          const score = m.rank * stab * byType[m.type] * stat * ((2 * L) / 5 + 2);
          const entry = { score, type: m.type, move: m.name, mult: byType[m.type], how: `${how} · Lv. ${L} · ${where}`, nickname: mon.nickname };
          if (isTm(how) && !(bestTm.get(mon.species)?.score >= score)) bestTm.set(mon.species, entry);
          const cur = best.get(mon.species);
          if (!cur || score > cur.score) {
            best.set(mon.species, { ...attacker, score, type: m.type, move: m.name, mult: byType[m.type],
              how: `${how} · Lv. ${L} · ${where}`, nickname: mon.nickname });
          }
        }
      }
      for (const [id, tm] of bestTm) best.get(id).tm = tm;
      return [...best.values()].sort((a, b) => b.score - a.score || a.id - b.id);
    }

    const ul = document.getElementById("threats");
    const more = document.getElementById("threats-more");
    const buttons = document.querySelectorAll(".matchups .dex-toggle button");
    const SHOW = 12;
    let dex, expanded = false;
    try { dex = JSON.parse(sessionStorage.getItem("grid") || "{}").dex; } catch {}
    dex = dex === "national" ? "national" : "kanto";

    function draw() {
      buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.dex === dex)));
      const shown = ordered(mine ?? general.filter((t) => dex === "national" || t.kanto));
      if (!weak.length) {
        ul.innerHTML = `<li class="none">It has no weaknesses.</li>`;
      } else if (!shown.length) {
        ul.innerHTML = mine
          ? `<li class="none">None of your Pokémon can hit it super-effectively with the moves they have now.</li>`
          : `<li class="none">No ${dex === "kanto" ? "Kanto " : ""}Pokémon learn a move it's weak to.</li>`;
      } else {
        ul.innerHTML = (expanded ? shown : shown.slice(0, SHOW)).map((t) => `
          <li><a href="pokemon.html?id=${t.id}">
            <span class="t-sprite">
              <img src="sprites/front/${pad(t.id)}.png" alt="" width="64" height="64" loading="lazy">
              <b class="t-mult">${label(t.mult)}</b>
            </span>
            <span class="t-name">${esc(t.name)}</span>
            <span class="t-move type-${t.type.toLowerCase()}">${esc(t.move)}</span>
            <span class="pill t-type type-bg-${t.type.toLowerCase()}">${t.type}</span>
            <span class="t-how muted">${esc(t.how)}</span>
          </a></li>`).join("");
      }
      more.hidden = shown.length <= SHOW;
      more.textContent = expanded ? "Show fewer" : `Show all ${shown.length}`;
    }
    buttons.forEach((b) => b.addEventListener("click", () => { dex = b.dataset.dex; Dex.setDex(dex); draw(); }));
    // The general list gets each Pokémon's best TM/HM option once the switch is first turned on.
    let general = threats;
    async function withTm() {
      if (mine || general !== threats) return;
      const tb = await loadTmBest();
      general = threats.map((t) => (tb.has(t.id) ? { ...t, tm: tb.get(t.id) } : t));
    }
    const tmSwitch = document.querySelector(".matchups .tm-switch");
    tmSwitch.setAttribute("aria-pressed", String(tmFirst));
    tmSwitch.addEventListener("click", async () => {
      tmFirst = !tmFirst;
      try { localStorage.setItem("dexTmFirst", tmFirst ? "1" : "0"); } catch {}
      tmSwitch.setAttribute("aria-pressed", String(tmFirst));
      if (tmFirst) await withTm();
      draw();
    });
    if (tmFirst) await withTm();
    more.addEventListener("click", () => { expanded = !expanded; draw(); });
    draw();
  }

  // Arrow keys step through the dex.
  addEventListener("keydown", (e) => {
    if (e.target.closest("input, textarea") || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowLeft") location.href = prevEl.href;
    if (e.key === "ArrowRight") location.href = nextEl.href;
  });
})();
