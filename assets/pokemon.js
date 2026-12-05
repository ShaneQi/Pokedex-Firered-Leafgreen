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

  const [p, list] = await Promise.all([
    fetch(`data/pokemon/${pad(id)}.json`).then((r) => r.json()),
    fetch("data/pokemon.json").then((r) => r.json()),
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

  const types = p.types.map((t) => `<span class="pill type-bg-${t.toLowerCase()}">${t}</span>`).join("");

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
        <div class="pills">${types}</div>
      </div>
    </section>

    <section class="entries">
      <blockquote class="entry fr"><span class="game">FireRed</span><p>${esc(p.flavor.firered)}</p></blockquote>
      <blockquote class="entry lg"><span class="game">LeafGreen</span><p>${esc(p.flavor.leafgreen)}</p></blockquote>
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
    </div>`;

  const sprite = document.getElementById("sprite");
  const shiny = document.getElementById("shiny");
  new Image().src = `sprites/shiny/${pad(p.id)}.png`; // preload
  shiny.addEventListener("click", () => {
    const on = shiny.getAttribute("aria-pressed") !== "true";
    shiny.setAttribute("aria-pressed", String(on));
    sprite.src = `sprites/${on ? "shiny" : "front"}/${pad(p.id)}.png`;
  });

  // Arrow keys step through the dex.
  addEventListener("keydown", (e) => {
    if (e.target.closest("input, textarea") || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowLeft") location.href = prevEl.href;
    if (e.key === "ArrowRight") location.href = nextEl.href;
  });
})();
