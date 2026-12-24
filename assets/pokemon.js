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

  const [p, list, matchups, moves, allTrades, sayAll] = await Promise.all([
    Dex.json(`data/pokemon/${pad(id)}.json`),
    Dex.json("data/pokemon.json"),
    Dex.json("data/matchups.json"),
    Dex.json("data/moves.json"),
    Dex.json("data/trades.json"),
    Dex.json("data/pronunciations.json").catch(() => ({})),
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

  // In-game trades where you give or get this Pokémon (data/trades.json).
  const trades = allTrades.filter((t) => t.give === p.id || t.get === p.id);
  const tradeItems = trades.some((t) => t.held) ? await Dex.itemsByName() : new Map();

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
        ${sayAll[p.id] ? `<div class="say" title="How to say it, from the official Pokémon Essential Handbooks"><span class="say-label">Say it</span> ${esc(sayAll[p.id])}</div>` : ""}
        <div class="category">${esc(p.category)} Pokémon</div>
        ${saveLine}
        <div class="pills">${types}</div>
        <a class="cmp-link" href="compare.html?a=${p.id}">⇄ Compare with…</a>
      </div>
    </section>

    <section class="entries">
      <blockquote class="entry fr"><span class="game">FireRed</span><p>${esc(p.flavor.firered)}</p></blockquote>
      <blockquote class="entry lg"><span class="game">LeafGreen</span><p>${esc(p.flavor.leafgreen)}</p></blockquote>
    </section>

    <section class="panel evo" id="evolution">
      <h2>Evolution</h2>
      ${evolution(p)}
    </section>
${trades.length ? `
    <section class="panel trade" id="trade">
      <h2>Trade</h2>
      ${tradeSection(trades, tradeItems)}
    </section>` : ""}

    <div class="panels">
      <section class="panel" id="profile">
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

      <section class="panel" id="stats">
        <h2>Base stats</h2>
        <table class="stats">
          ${stats}
          <tr class="total"><th scope="row">Total</th><td class="stat-num">${total}</td><td></td></tr>
        </table>
      </section>

    </div>

    <section class="panel matchups" id="weaknesses">
      <h2>Weaknesses</h2>
      <div id="type-matchups"></div>
      <div class="threats-head">
        <h3><span id="threats-title">Pokémon that hit it hardest</span> <button type="button" class="info-tip" data-tip="threats-note" aria-label="How this list works">i</button></h3>
        <div class="dex-toggle small" role="group" aria-label="Which Pokémon to list">
          <button type="button" data-dex="kanto">Kanto</button>
          <button type="button" data-dex="national">National</button>
        </div>
      </div>
      <p class="muted note" id="threats-note" hidden>Every Pokémon, ranked by its strongest move against this one that it can learn by level-up, TM/HM or tutor (on a tie, the easiest to learn). Any move it isn't immune to counts, not only super-effective ones: a strong ×1 move can out-damage a weak ×2 one. The badge shows effectiveness, including the ×1.5 <b>STAB</b> (same-type attack bonus) when the move is the attacker's own type: ×6 is ×4 with STAB, ×3 is ×2 with STAB. Multi-hit moves count their average hits (25×3); moves whose power <b>varies</b> count at their average (~): Magnitude 71, Reversal 56, and Low Kick by this Pokémon's weight. Moves that cost a turn (Hyper Beam and the other recharge moves, Solar Beam and the other charge moves, Dig, Fly, Dive and Bounce) and Focus Punch count at half power (150÷2).</p>
      <div id="threat-filters" class="threat-filters"></div>
      <p class="threats-formula"><b>Score = move power × hits × base Attack or Sp. Atk ÷ the target's base Defense or Sp. Def × type effectiveness × STAB (1.5)</b></p>
      <p id="formula-note" hidden></p>
      <div id="party-threats" hidden></div>
      <h4 id="pc-title" class="threats-sub" hidden>Your PC</h4>
      <ul id="threats" class="threats"></ul>
      <button id="threats-more" type="button" class="more" hidden></button>
    </section>

    <div class="panels">
      <section class="panel" id="training">
        <h2>Training</h2>
        <table class="facts">
          ${row("EV yield", ev)}
          ${row("Catch rate", `${p.catchRate} <a class="small" href="catching.html?id=${p.id}">Catch chances</a>`)}
          ${row("Base exp.", p.expYield)}
          ${row("Base friendship", p.friendship)}
          ${row("Growth rate", `${p.growthRate.name} <span class="muted">(${fmt(p.growthRate.expAt100)} exp. to Lv. 100)</span>`)}
          ${p.safariFleeRate ? row("Safari Zone flee rate", p.safariFleeRate) : ""}
        </table>
      </section>

      <section class="panel" id="breeding">
        <h2>Breeding</h2>
        <table class="facts">
          ${row(p.eggGroups.length > 1 ? "Egg groups" : "Egg group", p.eggGroups.join(", "))}
          ${row("Egg cycles", p.eggCycles)}
        </table>
      </section>
    </div>

    <section class="panel where" id="where">
      <h2>Where to find</h2>
      ${obtainableIn(list.find((s) => s.id === p.id))}
      ${whereToFind(p.where)}
    </section>

    <section class="panel moves-panel" id="moves">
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

  // Info buttons (i) open their long explanation (a hidden element named by data-tip) in the shared popover.
  document.addEventListener("click", (e) => {
    const b = e.target.closest(".info-tip[data-tip]");
    if (!b) return;
    const label = b.getAttribute("aria-label");
    Dex.popover(b, label, `<div class="mp-head"><b class="mp-name">${Dex.esc(label)}</b>
      <button type="button" class="mp-close" aria-label="Close">×</button></div>
      <div class="mp-desc tip-body">${document.getElementById(b.dataset.tip).innerHTML}</div>`);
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
        ${n.id === p.id ? evoCard(mons[n.id]) : `<div class="evo-slot">${evoCard(mons[n.id])}<a class="evo-cmp" href="compare.html?a=${p.id}&b=${n.id}" title="Compare ${esc(p.name)} with ${esc(mons[n.id].name)}">⇄ Compare</a></div>`}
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

  function tradeSection(trades, itemsByName) {
    const mons = Object.fromEntries(list.map((s) => [s.id, s]));
    const rows = trades.map((t) => {
      const extra = [`Nicknamed <b>${esc(t.nickname)}</b>`, `OT ${esc(t.ot)}`];
      if (t.held) extra.push(`holds ${itemsByName.has(t.held) ? Dex.itemLink(itemsByName.get(t.held)) : esc(t.held)}`);
      return `
      <div class="trade-row">
        <div class="trade-swap">
          <div class="trade-side"><span class="trade-label">You give</span>${evoCard(mons[t.give])}</div>
          <span class="trade-arrow" aria-hidden="true">⇄</span>
          <div class="trade-side"><span class="trade-label">You get</span>${evoCard(mons[t.get])}</div>
        </div>
        <div class="trade-info">
          <div class="trade-where"><a href="area.html?id=${t.area}">${esc(t.place)}</a>${Dex.ver(t.versions)}</div>
          <div class="muted small">${extra.join(" · ")}</div>
        </div>
      </div>`;
    }).join("");
    return `<div class="trade-list">${rows}</div>
      <p class="muted note">Trades with people in the game. The Pokémon you get keeps its nickname and its original trainer (OT), so it gets 1.5× Exp. but may not obey you at high levels without enough badges.</p>`;
  }

  // Whether both versions have it, or just one (nothing for Pokémon from other games: the section says so).
  function obtainableIn(s) {
    if (!s.from || s.from.other) return "";
    const v = Object.keys(s.from);
    return `<p class="obtain-in"><b>Obtainable in:</b> ${v.length === 2 ? "both FireRed and LeafGreen"
      : v[0] === "FR" ? "FireRed only. In LeafGreen it has to be traded in." : "LeafGreen only. In FireRed it has to be traded in."}</p>`;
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
        html = `<p>Not found in the wild. Leave ${who} at the Four Island Day Care; the Egg hatches into ${esc(p.name)}.</p>`;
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
    // Every way each move is learned, so a row can name the other tables it's also in.
    const ways = {};
    const add = (mv, src, label) => {
      const w = ((ways[mv] ??= {})[src] ??= []);
      if (label && !w.includes(label)) w.push(label);
    };
    learn.levelUp.forEach(([lv, mv]) => add(mv, "level", lv));
    learn.tmhm.forEach(([label, mv]) => add(mv, "tm", label));
    learn.tutor.forEach(([mv]) => add(mv, "tutor"));
    learn.egg.forEach((mv) => add(mv, "egg"));
    const NAMES = { level: (l) => `Lv. ${l.join(", ")}`, tm: (l) => l.join(", "), tutor: () => "tutor", egg: () => "egg" };
    const also = (mv, self) => {
      const others = Object.entries(ways[mv]).filter(([src]) => src !== self);
      return others.length ? ` <span class="also" title="Also learned another way">also ${others.map(([src, l]) => NAMES[src](l)).join(" · ")}</span>` : "";
    };
    const html =
      table("By level up", "Lv.", learn.levelUp.map(([lv, mv]) => Dex.moveRow(moves[mv], lv, also(mv, "level")))) +
      table("By TM/HM", "TM", learn.tmhm.map(([label, mv]) => Dex.moveRow(moves[mv], label, also(mv, "tm")))) +
      table("By move tutor", undefined, learn.tutor.map(([mv]) => Dex.moveRow(moves[mv], undefined, also(mv, "tutor"))), tutorNote) +
      table("Egg moves", undefined, learn.egg.map((mv) => Dex.moveRow(moves[mv], undefined, also(mv, "egg"))),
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
      "dig": "it digs underground for a turn first", "fly": "it flies up for a turn first",
      "dive": "it dives underwater for a turn first", "bounce": "it springs up for a turn first",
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

    // ---- Real damage (save on): pret/pokefirered CalculateBaseDamage (src/pokemon.c), then damagecalc,
    // typecalc and adjustnormaldamage (src/battle_script_commands.c), with every integer division in place.
    // No critical hit, weather, screens, stat stages or status. Random factor fixed at 90 (it's 85–100).
    // This Pokémon is the target, treated as wild: neutral nature, all IVs 15, no EVs, no held item.
    // The game's type table (gTypeEffectiveness), in its order: each matching entry rounds down in turn.
    const TYPE_TABLE = ("Normal>Rock5 Normal>Steel5 Fire>Fire5 Fire>Water5 Fire>Grass20 Fire>Ice20 Fire>Bug20 Fire>Rock5 Fire>Dragon5 Fire>Steel20 " +
      "Water>Fire20 Water>Water5 Water>Grass5 Water>Ground20 Water>Rock20 Water>Dragon5 Electric>Water20 Electric>Electric5 Electric>Grass5 " +
      "Electric>Ground0 Electric>Flying20 Electric>Dragon5 Grass>Fire5 Grass>Water20 Grass>Grass5 Grass>Poison5 Grass>Ground20 Grass>Flying5 " +
      "Grass>Bug5 Grass>Rock20 Grass>Dragon5 Grass>Steel5 Ice>Water5 Ice>Grass20 Ice>Ice5 Ice>Ground20 Ice>Flying20 Ice>Dragon20 Ice>Steel5 " +
      "Ice>Fire5 Fighting>Normal20 Fighting>Ice20 Fighting>Poison5 Fighting>Flying5 Fighting>Psychic5 Fighting>Bug5 Fighting>Rock20 " +
      "Fighting>Dark20 Fighting>Steel20 Poison>Grass20 Poison>Poison5 Poison>Ground5 Poison>Rock5 Poison>Ghost5 Poison>Steel0 Ground>Fire20 " +
      "Ground>Electric20 Ground>Grass5 Ground>Poison20 Ground>Flying0 Ground>Bug5 Ground>Rock20 Ground>Steel20 Flying>Electric5 Flying>Grass20 " +
      "Flying>Fighting20 Flying>Bug20 Flying>Rock5 Flying>Steel5 Psychic>Fighting20 Psychic>Poison20 Psychic>Psychic5 Psychic>Dark0 " +
      "Psychic>Steel5 Bug>Fire5 Bug>Grass20 Bug>Fighting5 Bug>Poison5 Bug>Flying5 Bug>Psychic20 Bug>Ghost5 Bug>Dark20 Bug>Steel5 Rock>Fire20 " +
      "Rock>Ice20 Rock>Fighting5 Rock>Ground5 Rock>Flying20 Rock>Bug20 Rock>Steel5 Ghost>Normal0 Ghost>Psychic20 Ghost>Dark5 Ghost>Steel5 " +
      "Ghost>Ghost20 Dragon>Dragon20 Dragon>Steel5 Dark>Fighting5 Dark>Psychic20 Dark>Ghost20 Dark>Dark5 Dark>Steel5 Steel>Fire5 Steel>Water5 " +
      "Steel>Electric5 Steel>Ice20 Steel>Rock20 Steel>Steel5 Normal>Ghost0 Fighting>Ghost0")
      .split(" ").map((e) => { const [, a, d, m] = /^(\w+)>(\w+?)(\d+)$/.exec(e); return [a, d, +m]; });
    // Held items that raise the user's stat for one move type by 10% (Sea Incense 5%): name -> [type, %].
    const TYPE_ITEMS = { "SilverPowder": ["Bug", 10], "Metal Coat": ["Steel", 10], "Soft Sand": ["Ground", 10], "Hard Stone": ["Rock", 10],
      "Miracle Seed": ["Grass", 10], "BlackGlasses": ["Dark", 10], "Black Belt": ["Fighting", 10], "Magnet": ["Electric", 10],
      "Mystic Water": ["Water", 10], "Sharp Beak": ["Flying", 10], "Poison Barb": ["Poison", 10], "NeverMeltIce": ["Ice", 10],
      "Spell Tag": ["Ghost", 10], "TwistedSpoon": ["Psychic", 10], "Charcoal": ["Fire", 10], "Dragon Fang": ["Dragon", 10],
      "Silk Scarf": ["Normal", 10], "Sea Incense": ["Water", 5] };
    const ff = Math.floor;
    const thickFat = p.abilities.length === 1 && p.abilities[0].name === "Thick Fat";
    // The target's level: remembered per Pokémon; by default your party's highest level.
    const wildLvs = (p.where?.wild || []).flatMap((r) => r.levels);
    const partyLvs = Dex.save ? Dex.save.party.filter((m) => !m.egg).map((m) => m.level) : [];
    let enemyLvs = {};
    try { enemyLvs = JSON.parse(localStorage.getItem("enemyLevels") || "{}"); } catch {}
    let enemyLv = +enemyLvs[p.id] || (partyLvs.length ? Math.max(...partyLvs) : 50);
    const targetStats = () => Dex.calcStats({ species: p.id, level: enemyLv, ivs: [15, 15, 15, 15, 15, 15], evs: [0, 0, 0, 0, 0, 0], nature: "Hardy" },
      baseStats[p.id].stats);
    let tgt = Dex.save ? targetStats() : null;
    // One hit's damage (and the modifiers used, for the tooltip).
    function hitDamage(mon, o, power) {
      const sv = Dex.save, type = o.type, phys = PHYSICAL.has(type), notes = [];
      let atk = mon.atk, spa = mon.spa, def = tgt[2], spd = tgt[4];
      if (mon.ability === "Huge Power" || mon.ability === "Pure Power") { atk *= 2; if (phys) notes.push(`${mon.ability} ×2 Atk`); }
      if (sv.badges?.[0]) { atk = ff((110 * atk) / 100); if (phys) notes.push("Boulder Badge ×1.1 Atk"); }
      if (sv.badges?.[6]) { spa = ff((110 * spa) / 100); if (!phys) notes.push("Volcano Badge ×1.1 Sp. Atk"); }
      const ti = TYPE_ITEMS[mon.item];
      if (ti && ti[0] === type) {
        if (phys) atk = ff((atk * (ti[1] + 100)) / 100); else spa = ff((spa * (ti[1] + 100)) / 100);
        notes.push(`${mon.item} ×${1 + ti[1] / 100}`);
      }
      if (mon.item === "Choice Band") { atk = ff((150 * atk) / 100); if (phys) notes.push("Choice Band ×1.5 Atk"); }
      if (mon.item === "Soul Dew" && (mon.species === 380 || mon.species === 381)) { spa = ff((150 * spa) / 100); if (!phys) notes.push("Soul Dew ×1.5 Sp. Atk"); }
      if (mon.item === "DeepSeaTooth" && mon.species === 366) { spa *= 2; if (!phys) notes.push("DeepSeaTooth ×2 Sp. Atk"); }
      if (mon.item === "Light Ball" && mon.species === 25) { spa *= 2; if (!phys) notes.push("Light Ball ×2 Sp. Atk"); }
      if (mon.item === "Thick Club" && (mon.species === 104 || mon.species === 105)) { atk *= 2; if (phys) notes.push("Thick Club ×2 Atk"); }
      if (thickFat && (type === "Fire" || type === "Ice")) { spa = ff(spa / 2); notes.push("its Thick Fat ×½"); }
      if (mon.ability === "Hustle") { atk = ff((150 * atk) / 100); if (phys) notes.push("Hustle ×1.5 Atk"); }
      if (o.moveId === "explosion" || o.moveId === "self-destruct") { def = ff(def / 2); notes.push("halves its Defense"); }
      const lvf = ff((2 * mon.level) / 5) + 2;
      let d;
      if (phys) { d = ff(ff((atk * power * lvf) / def) / 50); if (d === 0) d = 1; }
      else d = ff(ff((spa * power * lvf) / spd) / 50);
      d += 2;
      if (o.stab) d = ff((d * 15) / 10);
      if (byType[type] === 0) return { d: 0, notes }; // immune (by type or its ability)
      for (const [a, df, m] of TYPE_TABLE) {
        if (a !== type || !p.types.includes(df)) continue;
        d = ff((d * m) / 10);
        if (d === 0 && m !== 0) d = 1;
      }
      d = ff((d * 90) / 100); // the random factor, fixed at 90%
      return { d: Math.max(d, 1), notes };
    }
    // Damage per use: multi-hit moves count their average hits (Triple Kick: 10, 20 and 30 power).
    function damageOf(mon, o) {
      const hp = tgt[0];
      const powers = o.hits === 6 ? [o.power, 2 * o.power, 3 * o.power] : Array(o.hits || 1).fill(o.power);
      let notes = [], per = 0;
      for (const pw of powers) { const h = hitDamage(mon, o, pw); per += h.d; notes = h.notes; }
      const one = o.hits && o.hits !== 6 ? per / powers.length : null;
      return { dmg: per, perHit: one, hp, pct: (100 * per) / hp, toKo: per ? Math.ceil(hp / per) : Infinity, dmgNotes: notes,
        // Ranking: moves that cost an extra turn count at half, as in the score.
        score: o.half ? per / 2 : per };
    }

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
        out.push({ ...attacker, slot, level: L, nickname: mon.nickname, party: where === "Party", opts,
          atk, spa, item: mon.item, ability, species: mon.species });
      }
      return out;
    }
    // With a save: one card for each damaging move each of your Pokémon can use against this one
    // (any effectiveness; each move once), all ranked by score. A Pokémon with none gets one card.
    const withMoves = ({ opts, ...mon }) => {
      for (const o of opts) Object.assign(o, damageOf(mon, o));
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
        strongest first by the damage below (the first 12, then Show all) (the badge is effectiveness × STAB, the ×1.5 same-type attack bonus). Moves: ones it knows, could relearn (a level-up move up to its current level: the Move Maniac on Two Island teaches those again for a Big Mushroom or two Tiny Mushrooms), or could learn from a TM/HM you have. Moves whose power <b>varies</b> count at their average (~); charge and recharge moves (including Dig, Fly, Dive and Bounce) and Focus Punch at half (÷2).
        Each card shows the <b>real damage</b> one use does, worked out with the game's own formula: your Pokémon's level and real Attack or Sp. Atk (with its IVs, EVs and nature), its held item, its ability and your badges.
        Turn off <b>Save progress</b> to see every Pokémon that could.`;
      document.querySelector(".threats-formula").innerHTML = `<b>Damage = ((Attack × power × (2 × level ÷ 5 + 2) ÷ Defense) ÷ 50 + 2) × STAB 1.5 × type effectiveness × 90%</b>
        <button type="button" class="info-tip" data-tip="formula-note" aria-label="About this formula">i</button>`;
      document.getElementById("formula-note").innerHTML = `Rounded down after each step as in the game.
        Attack or Sp. Atk includes Huge Power/Pure Power ×2, Hustle ×1.5, the Boulder Badge (Attack) and Volcano Badge (Sp. Atk) ×1.1, a type item like Charcoal ×1.1, Choice Band ×1.5, and Light Ball or Thick Club ×2.
        The target is treated as a wild ${esc(p.name)}: neutral nature, every IV 15, no EVs. The 90% is the random roll (85–100%) fixed; no critical hits, weather, screens or stat changes.
        Charge and recharge moves (including Dig, Fly, Dive and Bounce) and Focus Punch show their full damage but rank at half.`;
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
        ${mine ? `<div class="frow"><span class="flabel">Target</span>
          <label class="flv tgt-lv">Wild ${esc(p.name)} Lv. <input type="number" min="1" max="100" inputmode="numeric" data-key="enemyLv" value="${enemyLv}"></label>
          <span class="muted small" id="tgt-info"></span>
        </div>` : ""}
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
      if (k === "enemyLv") {
        const v = +e.target.value;
        if (!(v >= 1 && v <= 100)) return;
        enemyLv = v; enemyLvs[p.id] = v; tgt = targetStats();
        try { localStorage.setItem("enemyLevels", JSON.stringify(enemyLvs)); } catch {}
        draw(); return;
      }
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
            ${t.dmg != null ? dmgLine(t) : `<span class="t-score muted" title="Score (see the formula above)">Score ${Math.round(t.score).toLocaleString()}</span>`}
          </a></li>`;
    // Real damage on a card: HP taken, share of its HP, and how many uses to knock it out.
    const dmgLine = (t) => {
      const ko = t.toKo === 1, title = [`${t.dmg} of its ${t.hp} HP at Lv. ${enemyLv}${t.perHit != null ? ` (${t.perHit} per hit × ${t.hits === 2 ? 2 : 3} hits)` : t.hits === 6 ? " (all three kicks)" : ""}`,
        ...t.dmgNotes, ...(t.half ? [`${HALF[t.moveId]}: ranked at half`] : []), "Random factor 90% (it rolls 85–100%), no critical hit"].join(" · ");
      return `<span class="t-dmg${ko ? " ko" : ""}" title="${esc(title)}"><b>${t.dmg}</b> dmg · ${Math.min(100, Math.round(t.pct))}%${
        !t.dmg ? "" : ko ? ` · <b>KO</b>` : ` · ${t.toKo} hits`}</span>`;
    };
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
      if (mine) {
        const info = document.getElementById("tgt-info");
        if (info) info.textContent = `${tgt[0]} HP · Def ${tgt[2]} · Sp. Def ${tgt[4]}${wildLvs.length ? ` · wild at Lv. ${Math.min(...wildLvs)}–${Math.max(...wildLvs)}` : ""}`;
        drawParty();
      }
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
