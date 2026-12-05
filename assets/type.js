// A type's page: how it matches up, its Pokémon and its moves.
(async function () {
  const { esc } = Dex;
  const root = document.getElementById("detail");
  const raw = (new URLSearchParams(location.search).get("id") || "").toLowerCase();
  const t = Dex.TYPES.find((x) => x.toLowerCase() === raw);
  if (!t) {
    root.innerHTML = `<p class="empty">No type with that name. <a href="types.html">See all types</a>.</p>`;
    return;
  }
  document.title = `${t} type · FireRed & LeafGreen Pokédex`;
  const [list, moves, { typeChart }] = await Promise.all([
    Dex.json("data/pokemon.json"), Dex.json("data/moves.json"), Dex.json("data/matchups.json"),
  ]);
  const T = Dex.TYPES, i = T.indexOf(t);
  const prev = T[(i - 1 + T.length) % T.length], next = T[(i + 1) % T.length];
  const physical = Dex.PHYSICAL_TYPES.has(t);

  // Matchups: its moves against each type, and each type's moves against it.
  const row = (title, entries, empty) => `<div class="mu-row"><div class="mu-label">${title}</div><div class="mu-chips">${
    entries.length ? entries.map((x) => Dex.typeLink(x)).join(" ") : `<span class="muted">${empty}</span>`}</div></div>`;
  const att = T.map((d) => [d, Dex.effectiveness(typeChart, t, d)]);
  const def = T.map((a) => [a, Dex.effectiveness(typeChart, a, t)]);
  const pick = (pairs, test) => pairs.filter(([, m]) => test(m)).map(([x]) => x);

  const mons = list.filter((p) => p.types.includes(t));
  const typeMoves = Object.values(moves).filter((m) => m.type === t && m.id !== "struggle")
    .sort((a, b) => (b.power > 1) - (a.power > 1) || b.power - a.power || a.name.localeCompare(b.name));

  root.innerHTML = `
    <nav class="type-nav">
      <a class="back-link" href="types.html">← All types</a>
      <span class="pn"><a href="${Dex.typeUrl(prev)}">← ${prev}</a> <a href="${Dex.typeUrl(next)}">${next} →</a></span>
    </nav>
    <section class="type-hero">
      <h1><span class="pill big type-bg-${t.toLowerCase()}">${t}</span></h1>
      <p class="muted">${mons.length} Pokémon · ${typeMoves.length} moves · ${physical ? "Physical" : "Special"}: every damaging
        ${t}-type move uses ${physical ? "Attack and Defense" : "Sp. Atk and Sp. Def"} in these games.</p>
    </section>
    <div class="panels">
      <section class="panel">
        <h2>${t} moves against…</h2>
        ${row("Super effective ×2", pick(att, (m) => m > 1), "Nothing")}
        ${row("Not very effective ×½", pick(att, (m) => m > 0 && m < 1), "Nothing")}
        ${row("No effect ×0", pick(att, (m) => m === 0), "Nothing")}
        <p class="muted note">Everything else takes normal damage (×1).</p>
      </section>
      <section class="panel">
        <h2>${t} Pokémon against…</h2>
        ${row("Weak to ×2", pick(def, (m) => m > 1), "Nothing")}
        ${row("Resists ×½", pick(def, (m) => m > 0 && m < 1), "Nothing")}
        ${row("Immune to ×0", pick(def, (m) => m === 0), "Nothing")}
        <p class="muted note">For a Pokémon that's only ${t}. A second type multiplies in: each Pokémon's page shows its own.</p>
      </section>
    </div>
    <section class="panel">
      <div class="threats-head">
        <h2>${t} Pokémon <span class="muted" id="mon-count"></span></h2>
        <div class="dex-toggle small" role="group" aria-label="Which Pokémon to list">
          <button type="button" data-dex="kanto">Kanto</button>
          <button type="button" data-dex="national">National</button>
        </div>
      </div>
      <div id="mon-groups"></div>
    </section>
    <section class="panel">
      <h2>${t} moves <span class="muted">(${typeMoves.length})</span></h2>
      <div class="scroll"><table class="moves-table">${Dex.moveHead()}
        <tbody>${typeMoves.map((m) => Dex.moveRow(m)).join("")}</tbody></table></div>
      <p class="muted note">Strongest first. A Pokémon using a move of its own type gets ×1.5 (same-type attack bonus).</p>
    </section>`;

  // Pokémon, split into only this type and this type with another; with the save's Caught/Seen tags.
  const box = document.getElementById("mon-groups"), buttons = root.querySelectorAll(".dex-toggle button");
  let dex = Dex.getDex();
  const card = (p) => {
    const other = p.types.filter((x) => x !== t);
    return Dex.monCard(p, `${other.length ? `and ${esc(other[0])}` : ""}${Dex.saveTag(p.id)}`);
  };
  function draw() {
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.dex === dex)));
    const shown = mons.filter((p) => dex === "national" || p.kanto);
    const pure = shown.filter((p) => p.types.length === 1), dual = shown.filter((p) => p.types.length > 1);
    document.getElementById("mon-count").textContent = `(${shown.length})`;
    box.innerHTML = [[`Only ${t}`, pure], [`${t} and another type`, dual]].filter(([, a]) => a.length)
      .map(([h, a]) => `<h3>${h} <span class="muted">(${a.length})</span></h3><ul class="threats">${a.map(card).join("")}</ul>`).join("")
      || `<p class="muted">No ${dex === "kanto" ? "Kanto " : ""}Pokémon have this type.</p>`;
  }
  buttons.forEach((b) => b.addEventListener("click", () => { dex = b.dataset.dex; Dex.setDex(dex); draw(); }));
  draw();
})();
