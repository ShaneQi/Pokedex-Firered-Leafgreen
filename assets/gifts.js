// Trades & gifts tab: every Pokémon you can get without catching it (data/gifts.json, data/trades.json),
// in story order, with save marks (the event flag each one sets once you have it).
(async function () {
  const { esc, pad } = Dex;
  const [list, gifts, trades, areasData] = await Promise.all([
    Dex.json("data/pokemon.json"), Dex.json("data/gifts.json"), Dex.json("data/trades.json"), Dex.json("data/areas.json"),
  ]);
  const itemsByName = trades.some((t) => t.held) ? await Dex.itemsByName() : new Map();
  const mons = Object.fromEntries(list.map((s) => [s.id, s]));
  const order = Object.fromEntries(areasData.areas.map((a, i) => [a.id, i]));
  const byStory = (a, b) => order[a.area] - order[b.area];
  const root = document.getElementById("gifts");
  const controls = document.getElementById("gift-controls");
  const save = Dex.save;

  let version = localStorage.getItem("areaVersion") || ""; // shared with area pages
  const shows = (e) => !version || e.versions.includes(version);
  const done = (e) => e.flag != null && Dex.saveFlag(e.flag);

  const card = (id) => {
    const m = mons[id];
    const types = m.types.map((t) => `<span class="type-${t.toLowerCase()}">${t}</span>`).join('<span class="sep">·</span>');
    return `<a class="evo-mon" href="pokemon.html?id=${id}">
      <img src="sprites/front/${pad(id)}.png" alt="" width="64" height="64" loading="lazy">
      <span class="num">#${pad(id)}</span>
      <span class="t-name">${esc(m.name)}</span>
      <span class="types">${types}</span>
      ${save ? `<span class="card-tag">${Dex.saveTag(id)}</span>` : ""}
    </a>`;
  };
  const where = (e) => `<div class="trade-where"><a href="area.html?id=${e.area}">${esc(e.place)}</a>${Dex.ver(e.versions)}</div>`;
  const vAttr = (e) => `data-v="${e.versions.length === 2 ? "" : e.versions[0]}"`;
  const doneTag = (e, word) => (save && e.flag != null ? (done(e) ? `<span class="save-tag">${word}</span>` : `<span class="save-tag seen">Not yet</span>`) : "");

  // Gifts: "Pick one of …" rows at one place are one choice.
  const groups = [];
  for (const g of gifts.filter((g) => g.kind !== "Prize").sort(byStory)) {
    const prev = groups.at(-1);
    if (prev && g.note?.startsWith("Pick one") && prev[0].note === g.note && prev[0].place === g.place) prev.push(g);
    else groups.push([g]);
  }
  const LABEL = { Gift: "", Egg: "Egg", Buy: "You buy" };
  const giftRow = (gs) => {
    const g = gs[0];
    const got = done(g);
    const lines = [`Lv. ${g.level}`];
    if (g.note) lines.push(esc(g.note));
    return `<div class="trade-row${got ? " got" : ""}" ${vAttr(g)}>
      <div class="trade-swap">
        ${gs.map((x) => `<div class="trade-side">${LABEL[x.kind] ? `<span class="trade-label">${LABEL[x.kind]}</span>` : ""}${card(x.get)}</div>`)
          .join('<span class="gift-or">or</span>')}
      </div>
      <div class="trade-info">
        ${where(g)}
        <div class="muted small">${lines.join(" · ")}</div>
        ${doneTag(g, g.kind === "Buy" ? "Bought" : "Received")}
      </div>
    </div>`;
  };

  const prizes = gifts.filter((g) => g.kind === "Prize").sort(byStory);
  const prizeRow = (g) => `<div class="prize-card" ${vAttr(g)}>
      ${card(g.get)}
      <div class="small"><b>${esc(g.note)}</b>${Dex.ver(g.versions)}</div>
      <div class="muted small">Lv. ${g.level}</div>
    </div>`;

  const tradeRow = (t) => {
    const extra = [`Same level as the one you give`, `Nicknamed <b>${esc(t.nickname)}</b>`, `OT ${esc(t.ot)}`];
    if (t.held) extra.push(`holds ${itemsByName.has(t.held) ? Dex.itemLink(itemsByName.get(t.held)) : esc(t.held)}`);
    return `<div class="trade-row${done(t) ? " got" : ""}" ${vAttr(t)}>
      <div class="trade-swap">
        <div class="trade-side"><span class="trade-label">You give</span>${card(t.give)}</div>
        <span class="trade-arrow" aria-hidden="true">⇄</span>
        <div class="trade-side"><span class="trade-label">You get</span>${card(t.get)}</div>
      </div>
      <div class="trade-info">
        ${where(t)}
        <div class="muted small">${extra.join(" · ")}</div>
        ${doneTag(t, "Traded")}
      </div>
    </div>`;
  };
  // Mr. Nido / Ms. Nido and Nina / Nino are one person's trade, different by version; story order, FireRed first.
  const tradeList = [...trades].sort(byStory);

  root.innerHTML = `
    <p class="muted gifts-intro">Every Pokémon you can get in FireRed and LeafGreen without catching it, in story order.
      Tap a Pokémon for its page, or a place for its area.</p>
    <section class="panel gift-section" id="gift-list">
      <h2>Gifts <span class="count muted" data-count="gifts"></span></h2>
      <div class="trade-list">${groups.map(giftRow).join("")}</div>
    </section>
    <section class="panel gift-section" id="prizes">
      <h2>Game Corner prizes <span class="count muted" data-count="prizes"></span></h2>
      <p class="muted small">Celadon City, Game Corner prize room: swap coins for a Pokémon, as many times as you like.</p>
      <div class="prize-grid">${prizes.map(prizeRow).join("")}</div>
    </section>
    <section class="panel gift-section" id="trades">
      <h2>In-game trades <span class="count muted" data-count="trades"></span></h2>
      <div class="trade-list">${tradeList.map(tradeRow).join("")}</div>
      <p class="muted note">The Pokémon you get keeps its nickname and its original trainer (OT), so it gets 1.5× Exp. but may not obey you at high levels without enough badges. Each person trades only once.</p>
    </section>`;

  const verBtn = (v, label) => `<button type="button" data-ver="${v}">${label}</button>`;
  controls.innerHTML = `<div class="dex-toggle small" role="group" aria-label="Game version">
    ${verBtn("", "Both")}${verBtn("FR", "FireRed")}${verBtn("LG", "LeafGreen")}</div>`;

  // Counts per section for the shown version: "3/12 received" with a save, else "12".
  const countText = (rows, isDone, word) => {
    const shown = rows.filter(shows);
    return save ? `${shown.filter(isDone).length}/${shown.length} ${word}` : String(shown.length);
  };
  const apply = () => {
    root.dataset.ver = version;
    controls.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.ver === version));
    root.querySelector('[data-count="gifts"]').textContent = countText(groups.map((gs) => gs[0]), done, "received");
    const prizeMons = [...new Map(prizes.filter(shows).map((g) => [g.get, g])).values()]; // one per species
    root.querySelector('[data-count="prizes"]').textContent =
      countText(prizeMons, (g) => Dex.saveDex(g.get) === "owned", "caught");
    root.querySelector('[data-count="trades"]').textContent = countText(tradeList, done, "traded");
  };
  controls.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-ver]");
    if (!b) return;
    version = b.dataset.ver;
    version ? localStorage.setItem("areaVersion", version) : localStorage.removeItem("areaVersion");
    apply();
  });
  apply();
})();
