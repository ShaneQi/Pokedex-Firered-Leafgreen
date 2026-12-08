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

  // Statuses an ability causes, prevents or changes (data/statuses.json), as chips that open the status popover.
  const abilityStatus = {};
  for (const s of await Dex.statuses()) for (const a of s.abilities) (abilityStatus[a.name] ??= []).push([s, a.text]);
  const abilities = p.abilities.map((a) => `
      <div class="ability"><strong>${esc(a.name)}</strong><span>${esc(a.description)}</span>${abilityStatus[a.name]
        ? `<div class="ability-status">${abilityStatus[a.name].map(([s, text]) => Dex.statusChip(s).replace(/title="[^"]*"/, `title="${esc(text)}"`)).join("")}</div>` : ""}</div>`).join("");

  const itemsByName = p.heldItems.length ? await Dex.itemsByName() : new Map();
  const held = p.heldItems.length
    ? p.heldItems.map((h) => `${itemsByName.has(h.item) ? Dex.itemLink(itemsByName.get(h.item)) : esc(h.item)} <span class="muted">(${h.chance}%)</span>`).join("<br>")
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
        <h3 id="threats-title">Pokémon that hit it hardest</h3>
        <div class="dex-toggle small" role="group" aria-label="Which Pokémon to list">
          <button type="button" data-dex="kanto">Kanto</button>
          <button type="button" data-dex="national">National</button>
        </div>
      </div>
      <p class="muted note" id="threats-note">Every Pokémon, ranked by its strongest move against this one that it can learn by level-up, TM/HM or tutor (on a tie, the easiest to learn). Any move it isn't immune to counts, not only super-effective ones: a strong ×1 move can out-damage a weak ×2 one. The badge shows effectiveness, including the ×1.5 <b>STAB</b> (same-type attack bonus) when the move is the attacker's own type: ×6 is ×4 with STAB, ×3 is ×2 with STAB. Multi-hit moves count their average hits (25×3); moves whose power <b>varies</b> count at their average (~): Magnitude 71, Reversal 56, and Low Kick by this Pokémon's weight. Moves that cost a turn (Hyper Beam and the other recharge moves, Solar Beam and the other charge moves) and Focus Punch count at half power (150÷2).</p>
      <div id="threat-filters" class="threat-filters"></div>
      <p class="threats-formula"><b>Score = move power × hits × base Attack or Sp. Atk ÷ the target's base Defense or Sp. Def × type effectiveness × STAB (1.5)</b></p>
      <div id="party-threats" hidden></div>
      <h4 id="pc-title" class="threats-sub" hidden>Your PC</h4>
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
    if (badge) badge.querySelector("img").src = sprite.src;
  });

  // A small floating badge (bottom left) with this Pokémon's icon, number and name, shown once the hero scrolls out of
  // view so long sections like Weaknesses still say whose page this is. Tapping it goes back to the top.
  const hero = root.querySelector(".hero");
  const badge = hero && "IntersectionObserver" in window ? document.createElement("button") : null;
  if (badge) {
    badge.type = "button";
    badge.className = "mon-badge";
    badge.title = "Back to top";
    badge.setAttribute("aria-label", `${p.name}, #${pad(p.id)}. Back to top`);
    badge.innerHTML = `<img src="${sprite.src}" alt="" width="64" height="64"><span class="mb-text"><span class="mb-num">#${pad(p.id)}</span><span class="mb-name">${esc(p.name)}</span></span>`;
    badge.addEventListener("click", () => window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
    document.body.append(badge);
    new IntersectionObserver(([e]) => {
      const shown = !e.isIntersecting && e.boundingClientRect.top < 0;
      badge.classList.toggle("shown", shown);
      document.body.classList.toggle("mon-badge-up", shown);
    }).observe(hero);
  }

  recentDrawer();

  // Recently visited Pokémon: kept in localStorage (most recent first, no repeats, capped), listed in a drawer that
  // opens from a round button at the bottom left, stacked above the badge. The current Pokémon is left out of the list.
  function recentDrawer() {
    const KEY = "recentPokemon", CAP = 12, SHOWN = 10;
    let ids = [];
    try { ids = JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) {}
    ids = [p.id, ...ids.filter((n) => Number.isInteger(n) && n >= 1 && n <= COUNT && n !== p.id)].slice(0, CAP);
    try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch (e) {}
    const others = ids.filter((n) => n !== p.id).slice(0, SHOWN);
    if (!others.length) return;
    const mons = Object.fromEntries(list.map((s) => [s.id, s]));

    const b = document.createElement("button");
    b.type = "button";
    b.className = "recent-btn";
    b.title = "Recently viewed";
    b.setAttribute("aria-label", "Recently viewed Pokémon");
    b.setAttribute("aria-expanded", "false");
    b.setAttribute("aria-controls", "recent-panel");
    b.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6M3.5 4v4.5H8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const panel = document.createElement("nav");
    panel.className = "recent-panel";
    panel.id = "recent-panel";
    panel.setAttribute("aria-label", "Recently viewed Pokémon");
    panel.hidden = true;
    panel.innerHTML = `<div class="recent-title">Recently viewed</div>` + others.map((n) => `
      <a href="pokemon.html?id=${n}"><img src="sprites/front/${pad(n)}.png" alt="" width="64" height="64" loading="lazy"><span class="mb-num">#${pad(n)}</span><span class="rp-name">${esc(mons[n].name)}</span></a>`).join("");
    const close = (focus) => {
      if (panel.hidden) return;
      panel.hidden = true;
      b.setAttribute("aria-expanded", "false");
      if (focus) b.focus();
    };
    b.addEventListener("click", (ev) => {
      ev.stopPropagation();
      panel.hidden = !panel.hidden;
      b.setAttribute("aria-expanded", String(!panel.hidden));
    });
    document.addEventListener("click", (ev) => { if (!panel.contains(ev.target)) close(); });
    document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && !panel.hidden) close(true); });
    document.body.append(b, panel);
    document.body.classList.add("has-recent");
  }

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

    const label = (m) => ({ 4: "×4", 2: "×2", 0.5: "×½", 0.25: "×¼", 0.75: "×¾", 0.375: "×⅜", 0: "×0" })[m] ?? `×${m}`;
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

    // Move types that can hurt it (anything it isn't immune to), most effective first.
    const hurt = TYPES.filter((t) => byType[t] > 0).sort((a, b) => byType[b] - byType[a]);
    const names = Object.fromEntries(list.map((s) => [s.id, s]));
    const stats = Object.fromEntries(species.map((x) => [x.id, x]));
    const learners = await Dex.json("data/move-learners.json");

    // Every way each Pokémon can hurt it (any effectiveness above ×0): species id -> [{m, src, lv, label}].
    // src is "level", "tm" or "tutor" (egg moves aren't counted).
    // Damaging moves whose damage depends on type: ranked ones plus variable-power ones (fixed-damage
    // moves like Seismic Toss ignore type; Hidden Power's type varies).
    const VARIABLE = new Set(["low-kick", "reversal", "flail", "magnitude", "return", "frustration", "present"]);
    const damaging = (mv) => moves[mv] && (moves[mv].rank || VARIABLE.has(mv));
    const hits = (mv) => damaging(mv) && byType[moves[mv].type] > 0;
    const SRC_ORDER = { level: 0, tm: 1, tutor: 2, other: 3 };
    // total: effectiveness × 1.5 if the move is the attacker's own type (STAB, same-type attack bonus).
    const total = (attacker, t) => byType[t] * (attacker.types.includes(t) ? 1.5 : 1);
    // Multi-hit moves count their average hits: 2–5 hits average 3; Triple Kick hits for 10, 20 and 30.
    const hitsNote = (t) => t.hits === 6 ? `${t.power}, ${2 * t.power} and ${3 * t.power} power: ${6 * t.power} if all three hit`
      : t.hits === 2 ? `${t.power} power, hits twice` : `${t.power} power, hits 2–5 times: 3 on average`;
    // The ranking score: move power (× average hits; the average power if it varies, like
    // Magnitude) × the attacker's base Attack or Sp. Atk × STAB × effectiveness (total).
    // ÷ this Pokémon's base Defense (physical) or Sp. Def (special), as in the game's damage formula,
    // so physical and special attackers compare fairly.
    const defOf = (t) => (PHYSICAL.has(t) ? p.stats.Defense : p.stats["Sp. Def"]);
    const score = (power, hits, base, total, type) => (power * (hits || 1) * base * total) / defOf(type);
    // Moves whose power varies, at their average (Low Kick: exact, from this Pokémon's weight).
    const kg = p.weight.kg;
    const lowKick = kg < 10 ? 20 : kg < 25 ? 40 : kg < 50 ? 60 : kg < 100 ? 80 : kg < 200 ? 100 : 120;
    const VARIES = {
      "low-kick": [lowKick, `${lowKick} power against ${p.name} (${kg} kg): it depends on the target's weight`],
      "magnitude": [71, "Average power: Magnitude 4–10 is random, 10 to 150 power (70 is the most common)"],
      "reversal": [56, "Average power over the user's HP: 20 at full HP, up to 200 below about 4% HP"],
      "flail": [56, "Average power over the user's HP: 20 at full HP, up to 200 below about 4% HP"],
      "present": [52, "Average power: 40, 80 or 120 at random, or it heals the target"],
      "return": [102, "Power at full friendship (it's lower with less)"],
      "frustration": [102, "Power at zero friendship (it's lower with more)"],
    };
    // Moves that cost an extra turn count at half power (moves.json's rank): eff is the power the score uses.
    const HALF = {
      "hyper-beam": "the user must recharge next turn", "blast-burn": "the user must recharge next turn",
      "hydro-cannon": "the user must recharge next turn", "frenzy-plant": "the user must recharge next turn",
      "solar-beam": "it charges for a turn first (not in sunshine)", "razor-wind": "it charges for a turn first",
      "skull-bash": "it charges for a turn first", "sky-attack": "it charges for a turn first",
      "focus-punch": "it moves last and fails if the user is hit first",
    };
    const powerOf = (m) => VARIES[m.id] ? { power: VARIES[m.id][0], eff: VARIES[m.id][0], varies: VARIES[m.id][1] }
      : HALF[m.id] ? { power: m.power, eff: m.power / 2, half: `${m.power} power, counted at half (${m.power / 2}): ${HALF[m.id]}` }
      : { power: m.power, eff: m.power };
    const cmp = (x, y) => (x === y ? 0 : x > y ? 1 : -1);
    // Order of two entries, best first: higher score, then easier to get (level-up earliest, TM, tutor).
    const order = (a, b) => cmp(b.score, a.score) || a.rank - b.rank || (a.lv ?? 0) - (b.lv ?? 0);
    const better = (a, b) => !b || order(a, b) < 0;
    const ways = {};
    for (const [mv, l] of Object.entries(learners)) {
      const m = moves[mv];
      if (!hits(mv)) continue;
      for (const [id, lv] of l.levelUp) (ways[id] ??= []).push({ m, src: "level", lv, label: lv ? `Lv. ${lv}` : "Start" });
      for (const [id, tm] of l.tmhm) (ways[id] ??= []).push({ m, src: "tm", label: tm });
      for (const id of l.tutor) (ways[id] ??= []).push({ m, src: "tutor", label: "Tutor" });
    }

    // Filters, kept between pages.
    const DEFAULTS = { src: ["level", "tm", "tutor"], maxLv: "",
      pool: ["unobtainable"], show: ["party", "pc"], have: ["known", "relearn", "tm"] };
    let f;
    try {
      const saved = JSON.parse(localStorage.getItem("dexThreatFilters") || "{}");
      delete saved.final; delete saved.evolving; // retired evolution filters
      delete saved.types; delete saved.cat; // old move-type and physical/special filters, since removed
      if (saved.unobtainable === false) saved.pool = []; // was a checkbox
      delete saved.legend; delete saved.unobtainable; // retired checkboxes
      f = { ...DEFAULTS, ...saved };
    } catch { f = { ...DEFAULTS }; }
    const saveF = () => { try { localStorage.setItem("dexThreatFilters", JSON.stringify(f)); } catch {} };
    const moveOk = (type, src, lv) => f.src.includes(src) &&
      !(src === "level" && f.maxLv && lv > +f.maxLv);

    // With save progress on: only your own Pokémon, with moves you can use now.
    // Abilities that always multiply Attack (CalculateBaseDamage): [multiplier, note].
    const ATK_ABILITY = {
      "Huge Power": [2, "doubles its Attack"], "Pure Power": [2, "doubles its Attack"],
      "Hustle": [1.5, "raises its Attack by half (its physical moves are 20% less accurate)"],
    };
    // Base stats with all six values, to work out a save Pokémon's real stats.
    const baseStats = Dex.save ? await Dex.json("data/base-stats.json") : null;
    const mine = Dex.save ? saveOptions() : null;

    function generalList() {
      const out = [];
      // Every species: one with no usable damaging move still shows, at score 0.
      for (const id of Object.keys(names)) {
        const a = names[id], st = stats[id], opts = ways[id] || [];
        if (!a || !st) continue;
        if (dex === "kanto" && !a.kanto) continue;
        if (!f.pool.includes("unobtainable") && !st.obtainable) continue;
        let best = null;
        for (const o of opts) {
          const t = o.m.type;
          if (!moveOk(t, o.src, o.lv)) continue;
          const c = { ...a, mult: byType[t], total: total(a, t), stab: a.types.includes(t), rank: SRC_ORDER[o.src], lv: o.lv, type: t, move: o.m.name, moveId: o.m.id, how: o.label,
            ...powerOf(o.m), hits: o.m.hits, base: PHYSICAL.has(t) ? st.atk : st.spa };
          c.score = score(c.eff, c.hits, c.base, c.total, t);
          if (better(c, best)) best = c;
        }
        out.push(best || { ...a, none: true, score: 0 });
      }
      return out.sort((x, y) => cmp(y.score, x.score) || x.id - y.id);
    }

    // Your Pokémon, each with every move it can use now: [{...pokemon, party, opts: [{mult, src, ...}]}].
    function saveOptions() {
      const byLevel = {}, byTm = {};
      for (const [mv, l] of Object.entries(learners)) {
        for (const [id, lv] of l.levelUp) (byLevel[id] ??= []).push([mv, lv]);
        for (const [id, label] of l.tmhm) (byTm[id] ??= []).push([mv, label]);
      }
      // TMs and HMs in the bag or the PC ("TM26 Earthquake" -> "TM26").
      const sv = Dex.save;
      const have = new Set([...(sv.bag.tms || []), ...(sv.pcItems || [])].map(([n]) => /^(TM|HM)\d\d/.exec(n)?.[0]).filter(Boolean));
      const out = [];
      for (const [slot, { mon, where }] of Dex.saveMons().entries()) {
        const attacker = names[mon.species], base = stats[mon.species];
        if (mon.egg || !attacker || !base) continue;
        const L = mon.level || 1;
        // Its real Attack and Sp. Atk: stored for party Pokémon, worked out for boxed ones (base
        // stats if the save predates IVs). The level factor (2 × level ÷ 5 + 2) is the game's.
        const real = mon.stats || Dex.calcStats(mon, baseStats[mon.species]?.stats);
        const atk = real ? real[1] : base.atk, spa = real ? real[3] : base.spa;
        const lvFactor = Math.floor((2 * L) / 5) + 2;
        // Abilities that always boost its Attack (the save says which of its species' abilities it has).
        const ability = baseStats[mon.species]?.abilities[mon.abilitySlot ?? 0] ?? baseStats[mon.species]?.abilities[0];
        const boost = ATK_ABILITY[ability];
        // The moves it knows, level-up moves up to its level it could relearn (the Move Maniac
        // on Two Island teaches those again for a Big Mushroom or two Tiny Mushrooms), and TMs/HMs you have.
        const options = [
          ...mon.moves.map((mv) => [mv, "known", "Knows it"]),
          ...(byLevel[mon.species] || []).filter(([mv, lv]) => lv <= L && !mon.moves.includes(mv))
            .map(([mv, lv]) => [mv, "relearn", `Relearn (Lv. ${lv})`, lv]),
          ...(byTm[mon.species] || []).filter(([mv, label]) => have.has(label) && !mon.moves.includes(mv))
            .map(([mv, label]) => [mv, "tm", `Your ${label}`]),
        ];
        const opts = [];
        for (const [mv, src, how, lv] of options) {
          if (!damaging(mv)) continue;
          const m = moves[mv], phys = PHYSICAL.has(m.type), b = phys ? atk : spa, ab = phys && boost ? boost : null;
          opts.push({ src, lv, short: src === "known" ? "" : src === "relearn" ? "Relearn" : how.replace(/^Your /, ""), rank: { known: 0, relearn: 1, tm: 2 }[src], type: m.type, move: m.name, moveId: m.id, total: total(attacker, m.type),
            stab: attacker.types.includes(m.type), ...powerOf(m), hits: m.hits, base: b, real: !!real, level: L,
            score: lvFactor * (ab ? ab[0] : 1) * score(powerOf(m).eff, m.hits, b, total(attacker, m.type), m.type),
            abMult: ab ? ab[0] : null, abilityNote: ab ? `${ability}: ${ab[1]}` : null, mult: byType[m.type], how: `${how} · Lv. ${L} · ${where}` });
        }
        out.push({ ...attacker, slot, level: L, nickname: mon.nickname, party: where === "Party", opts });
      }
      return out;
    }
    // With a save: one card for each damaging move each of your Pokémon can use against this one
    // (any effectiveness; each move once), all ranked by score. A Pokémon with none gets one card.
    const withMoves = ({ opts, ...mon }) => {
      const seen = new Set(), all = opts.filter((o) => f.have.includes(o.src)).sort(order).filter((o) => !seen.has(o.moveId) && seen.add(o.moveId));
      return all.length ? all.map((o) => ({ ...mon, ...o })) : [{ ...mon, none: true }];
    };
    const byScore = (a, b) => cmp(b.score ?? -1, a.score ?? -1) || a.slot - b.slot;
    const partyList = () => mine.filter((m) => m.party).flatMap(withMoves).sort(byScore);
    const saveList = () => mine.filter((m) => !m.party).flatMap(withMoves).sort(byScore);

    if (mine) {
      document.getElementById("threats-title").textContent = "Your Pokémon against it";
      document.getElementById("party-threats").hidden = document.getElementById("pc-title").hidden = false;
      document.querySelector(".matchups .dex-toggle").style.display = "none"; // your own Pokémon: no Kanto/National
      document.getElementById("threats-note").innerHTML = `From your save: every damaging move each Pokémon in your party and PC can use against it, one card per move,
        strongest first by the score below (the first 12, then Show all) (the badge is effectiveness × STAB, the ×1.5 same-type attack bonus). Moves: ones it knows, could relearn (a level-up move up to its current level: the Move Maniac on Two Island teaches those again for a Big Mushroom or two Tiny Mushrooms), or could learn from a TM/HM you have. Moves whose power <b>varies</b> count at their average (~); charge and recharge moves and Focus Punch at half (÷2).
        It uses each Pokémon's level and its real Attack or Sp. Atk (with its IVs, EVs and nature), as the game does.
        Turn off <b>Save progress</b> to see every Pokémon that could.`;
      document.querySelector(".threats-formula").innerHTML = `<b>Score = move power × hits × (2 × level ÷ 5 + 2) × its Attack (× 2 for Huge Power or Pure Power, × 1.5 for Hustle) or Sp. Atk ÷ the target's base Defense or Sp. Def × type effectiveness × STAB (1.5)</b>`;
    }

    // The filter bar.
    const chip = (group, value, text, on, cls = "") =>
      `<button type="button" class="fchip ${cls}" data-group="${group}" data-value="${value}" aria-pressed="${on}">${text}</button>`;
    const filters = document.getElementById("threat-filters");
    function drawFilters() {
      filters.innerHTML = `
        ${mine ? `<div class="frow"><span class="flabel">Show</span>
          ${chip("show", "party", "Party", f.show.includes("party"))}${chip("show", "pc", "PC", f.show.includes("pc"))}
        </div>
        <div class="frow"><span class="flabel">Moves</span>
          ${chip("have", "known", "Knows it", f.have.includes("known"))}${chip("have", "relearn", "Relearn", f.have.includes("relearn"))}${chip("have", "tm", "Your TMs/HMs", f.have.includes("tm"))}
        </div>` : `<div class="frow"><span class="flabel">Learned by</span>
          ${chip("src", "level", "Level-up", f.src.includes("level"))}${chip("src", "tm", mine ? "Your TMs/HMs" : "TM/HM", f.src.includes("tm"))}${mine ? "" : chip("src", "tutor", "Tutor", f.src.includes("tutor"))}
          ${mine ? "" : `<label class="flv" title="Only count level-up moves learned by this level">by Lv. <input type="number" min="1" max="100" inputmode="numeric" placeholder="any" data-key="maxLv" value="${esc(f.maxLv)}"></label>`}
        </div>
        <div class="frow"><span class="flabel">Pokémon</span>
          ${chip("pool", "unobtainable", "Not obtainable in FR/LG", f.pool.includes("unobtainable"))}
        </div>`}
        <div class="frow fcount"><span id="threats-count" class="muted"></span>
          <button type="button" class="link-btn" id="threats-reset">Reset filters</button></div>`;
    }
    const changed = () => {
      // Only the filters shown count: with a save, Party/PC and where its moves come from.
      const relevant = (o) => mine ? { show: o.show, have: o.have }
        : { ...o, show: [], have: [] };
      return JSON.stringify(relevant(f)) !== JSON.stringify(relevant(DEFAULTS));
    };
    filters.addEventListener("click", (e) => {
      const b = e.target.closest(".fchip");
      if (b) {
        const { group, value } = b.dataset;
        f[group] = f[group].includes(value) ? f[group].filter((v) => v !== value) : [...f[group], value];
        b.setAttribute("aria-pressed", String(f[group].includes(value)));
      } else if (e.target.id === "threats-reset") {
        f = { ...DEFAULTS };
        drawFilters();
      } else return;
      saveF(); expanded = partyExpanded = false; draw();
    });
    const onField = (e) => {
      const k = e.target.dataset.key;
      if (!k) return;
      f[k] = e.target.type === "checkbox" ? e.target.checked : e.target.value.replace(/\D/g, "");
      saveF(); expanded = false; draw();
    };
    filters.addEventListener("change", onField);
    filters.addEventListener("input", (e) => { if (e.target.type === "number") onField(e); });

    const ul = document.getElementById("threats");
    const more = document.getElementById("threats-more");
    const buttons = document.querySelectorAll(".matchups .dex-toggle button");
    const SHOW = 12;
    let dex, expanded = false, partyExpanded = false;
    try { dex = JSON.parse(sessionStorage.getItem("grid") || "{}").dex; } catch {}
    dex = dex === "national" ? "national" : "kanto";

    // A nickname that isn't just the species name.
    const nick = (t) => t.nickname && Dex.norm(t.nickname) !== Dex.norm(t.name) ? ` <span class="t-nick">“${esc(t.nickname)}”</span>` : "";
    const card = (t) => t.none ? `
          <li><a href="pokemon.html?id=${t.id}" class="t-none">
            <span class="t-sprite"><img src="sprites/front/${pad(t.id)}.png" alt="" width="64" height="64" loading="lazy"></span>
            <span class="t-name">${esc(t.name)}${nick(t)}</span>
            <span class="t-how muted">No damaging move${changed() ? " with these filters" : ""}${t.level ? ` · Lv. ${t.level}` : ""}</span>
          </a></li>` : `
          <li><a href="pokemon.html?id=${t.id}">
            <span class="t-sprite">
              <img src="sprites/front/${pad(t.id)}.png" alt="" width="64" height="64" loading="lazy">
              <b class="t-mult${t.stab ? " stab" : ""}" title="${label(t.mult)} effectiveness${t.stab ? " × 1.5 same-type bonus (STAB)" : ""}">${label(t.total)}</b>
            </span>
            <span class="t-name">${esc(t.name)}${nick(t)}</span>
            <span class="t-move type-${t.type.toLowerCase()}" data-move="${t.moveId}" role="button" tabindex="0" title="About ${esc(t.move)}">${esc(t.move)}</span>
            <span class="t-tags"><span class="pill t-type type-bg-${t.type.toLowerCase()}">${t.type}</span></span>
            <span class="t-stats" title="Move power · ${t.real ? `its ${PHYSICAL.has(t.type) ? "Attack" : "Sp. Atk"} stat at Lv. ${t.level}` : `the attacker's base ${PHYSICAL.has(t.type) ? "Attack" : "Sp. Atk"}`} (Gen III: physical or special by move type)">
              ${t.half ? `<span class="t-varies" title="${esc(t.half)}"><b>${t.power}÷2</b> Pow</span>`
                : t.varies ? `<span class="t-varies" title="${esc(t.varies)}"><b>${t.varies.startsWith("Average") ? "~" : ""}${t.power}</b> Pow</span>`
                : `<span${t.hits ? ` title="${hitsNote(t)}"` : ""}><b>${t.power}${t.hits ? `×${t.hits}` : ""}</b> Pow</span>`}${t.abMult ? `<span class="t-varies" title="${esc(t.abilityNote)}"><b>${t.base}×${t.abMult}</b> Atk</span>` : `<span><b>${t.base}</b> ${PHYSICAL.has(t.type) ? "Atk" : "Sp. Atk"}</span>`}</span>
            <span class="t-how muted">${esc(t.how)}</span>
            <span class="t-score muted" title="Score (see the formula above)">Score ${Math.round(t.score).toLocaleString()}</span>
          </a></li>`;
    function drawParty() {
      const box = document.getElementById("party-threats"), party = partyList();
      const on = (k) => f.show.includes(k);
      box.innerHTML = !on("party") ? "" : `<h4 class="threats-sub">Your party</h4>
        ${party.length ? `<ul class="threats">${(partyExpanded ? party : party.slice(0, SHOW)).map(card).join("")}</ul>
          ${party.length > SHOW ? `<button type="button" class="more" id="party-more">${partyExpanded ? "Show fewer" : `Show all ${party.length}`}</button>` : ""}`
          : `<p class="muted">Your party is empty.</p>`}`;
      document.getElementById("party-more")?.addEventListener("click", () => { partyExpanded = !partyExpanded; draw(); });
      document.getElementById("pc-title").hidden = ul.hidden = !on("pc");
    }
    function draw() {
      if (mine) drawParty();
      buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.dex === dex)));
      if (!hurt.length && !mine) {
        ul.innerHTML = `<li class="none">No move can hurt it.</li>`;
        filters.hidden = more.hidden = true;
        document.querySelector(".threats-formula").hidden = true;
        return;
      }
      const shown = mine ? saveList() : generalList();
      document.getElementById("threats-count").textContent = mine ? `${mine.filter((m) => m.party).length} in your party · ${mine.length - mine.filter((m) => m.party).length} in your PC` : `${shown.length} Pokémon`;
      document.getElementById("threats-reset").hidden = !changed();
      if (!shown.length) {
        ul.innerHTML = changed()
          ? `<li class="none">Nothing matches these filters.</li>`
          : mine
            ? `<li class="none">Your PC is empty.</li>`
            : `<li class="none">No ${dex === "kanto" ? "Kanto " : ""}Pokémon learn a damaging move that can hurt it.</li>`;
      } else {
        ul.innerHTML = (expanded ? shown : shown.slice(0, SHOW)).map(card).join("");
      }
      more.hidden = shown.length <= SHOW || ul.hidden;
      more.textContent = expanded ? "Show fewer" : `Show all ${shown.length}`;
    }
    buttons.forEach((b) => b.addEventListener("click", () => { dex = b.dataset.dex; Dex.setDex(dex); expanded = false; draw(); }));
    more.addEventListener("click", () => { expanded = !expanded; draw(); });
    drawFilters();
    draw();
  }

  // Arrow keys step through the dex.
  addEventListener("keydown", (e) => {
    if (e.target.closest("input, textarea") || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowLeft") location.href = prevEl.href;
    if (e.key === "ArrowRight") location.href = nextEl.href;
  });
})();
