(async function () {
  const grid = document.getElementById("grid");
  const empty = document.getElementById("empty");
  const search = document.getElementById("search");
  const dexButtons = document.querySelectorAll(".dex-toggle button[data-dex]");
  const progress = document.getElementById("dex-progress");

  // Remember the dex/search choice so returning from a detail page keeps it.
  const saved = (() => {
    try { return JSON.parse(sessionStorage.getItem("grid") || "{}"); } catch { return {}; }
  })();
  let dex = saved.dex === "national" ? "national" : "kanto";
  search.value = saved.q || "";

  // Which version has it: "" shows every Pokémon, "FR"/"LG" those you can get in that version without
  // trading with another game. Shared with area pages and Trades & gifts.
  let version = localStorage.getItem("areaVersion") || "";
  // Where a Pokémon comes from, every way that works; each has at least one. None picked means all;
  // several picked shows Pokémon that come from any of them.
  const FROM = [
    ["kanto", "Catch in Kanto"], ["sevii", "Catch on the Sevii Islands"], ["gift", "Gift, in-game trade or prize"],
    ["evolve", "Evolve"], ["breed", "Breed"], ["legendary", "Legendary encounter"],
    ["rse", "Trade from Ruby, Sapphire or Emerald"], ["event", "Event only"],
  ];
  const OUTSIDE = ["rse", "event"]; // in neither version, so left out while one is picked
  let from = FROM.map(([k]) => k).filter((k) => (saved.from || []).includes(k));
  // "Only": leave out Pokémon that also come from a way that isn't picked.
  let only = !!saved.only;
  // How far a Pokémon must be in the save's Pokédex to be listed: each stop is a minimum, so Seen
  // includes caught ones and Unknown lists everything. Only offered, and only applied, with a save.
  const LEVELS = [["unseen", "Unknown"], ["seen", "Seen"], ["owned", "Caught"]];
  let level = Math.max(0, LEVELS.findIndex(([k]) => k === saved.level));
  const filters = document.getElementById("from-filters");
  filters.innerHTML = `
    <div class="frow"><span class="flabel">Version</span>
      <div class="dex-toggle" role="group" aria-label="Version">
        ${[["", "Both"], ["FR", "FireRed"], ["LG", "LeafGreen"]].map(([v, text]) => `<button type="button" data-ver="${v}">${text}</button>`).join("")}
      </div>
    </div>
    <div class="frow"${Dex.save ? "" : " hidden"}><span class="flabel" id="level-label">Visibility</span>
      <div class="level-slider">
        <input type="range" id="level" min="0" max="${LEVELS.length - 1}" step="1" aria-labelledby="level-label">
        <div class="level-stops">${LEVELS.map(([, text], i) => `<button type="button" data-level="${i}" tabindex="-1">${text}</button>`).join("")}</div>
      </div>
    </div>
    <div class="frow" id="from-row" role="group" aria-label="Comes from"><span class="flabel">Comes from</span>
      ${FROM.map(([k, text]) => `<button type="button" class="fchip" data-from="${k}" aria-pressed="false">${text}</button>`).join("")}
      <button type="button" class="only-switch" id="from-only" aria-pressed="false"><span class="sw" aria-hidden="true"></span>Only</button>
    </div>
    <div class="frow fcount"><span id="mon-count" class="muted"></span>
      <button type="button" class="link-btn" id="from-reset" hidden>Clear filters</button></div>`;
  const verButtons = filters.querySelectorAll("[data-ver]");
  const levelInput = document.getElementById("level");
  const levelStops = filters.querySelectorAll("[data-level]");
  const fromRow = document.getElementById("from-row");
  const fromChips = filters.querySelectorAll(".fchip");
  const onlyButton = document.getElementById("from-only");
  const fromReset = document.getElementById("from-reset");
  const count = document.getElementById("mon-count");

  const listWrap = document.getElementById("list-wrap");
  const tbody = document.querySelector("#list tbody");
  const viewButtons = document.querySelectorAll(".view-toggle button");
  const sortHeaders = document.querySelectorAll("#list th[data-sort]");
  // Grid or stats list, and the list's sort, are a lasting preference.
  const pref = (() => {
    try { return JSON.parse(localStorage.getItem("dexView") || "{}"); } catch { return {}; }
  })();
  let view = pref.view === "list" ? "list" : "grid";
  let sortKey = pref.sortKey || "id", sortDir = pref.sortDir === -1 ? -1 : 1;

  const [pokemon, baseStats] = await Promise.all([Dex.json("data/pokemon.json"), Dex.json("data/base-stats.json")]);
  const pad = (n) => String(n).padStart(3, "0");

  function card(p) {
    const li = document.createElement("li");
    li.className = "card";
    const st = Dex.saveDex(p.id); // from the imported save, if any
    if (st) li.classList.add(`save-${st}`);
    const tag = Dex.saveTag(p.id);
    const types = p.types
      .map((t) => `<span class="type-${t.toLowerCase()}">${t}</span>`)
      .join('<span class="sep">·</span>');
    li.innerHTML = `
      <a href="pokemon.html?id=${p.id}">
        <img src="sprites/front/${pad(p.id)}.png" alt="" width="64" height="64" loading="lazy">
        <div class="num">#${pad(p.id)}${tag}</div>
        <span class="name">${p.name}</span>
      </a>
      <div class="types">${types}</div>${Dex.monVer(p)}`;
    return li;
  }

  // Same colour bands as the bars on a Pokémon's own page.
  const statColor = (v) => (v < 50 ? "#f08030" : v < 80 ? "#f8d030" : v < 100 ? "#a0d040" : v < 120 ? "#48b858" : "#20a0b0");

  function row(p, stats) {
    const tr = document.createElement("tr");
    const st = Dex.saveDex(p.id);
    if (st) tr.classList.add(`save-${st}`);
    const types = p.types.map((t) => `<span class="type-${t.toLowerCase()}">${t}</span>`).join('<span class="sep">·</span>');
    const total = stats.reduce((a, b) => a + b, 0);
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

  const cards = pokemon.map((p) => {
    const stats = baseStats[p.id]?.stats || [0, 0, 0, 0, 0, 0];
    const sort = { id: p.id, name: p.name, total: stats.reduce((a, b) => a + b, 0) };
    stats.forEach((v, i) => (sort[`s${i}`] = v));
    return { p, el: card(p), tr: row(p, stats), sort, key: `${p.name.toLowerCase()} ${p.id} ${pad(p.id)}` };
  });
  grid.append(...cards.map((c) => c.el));

  function sortList() {
    const sorted = [...cards].sort((a, b) => {
      const x = a.sort[sortKey], y = b.sort[sortKey];
      const c = typeof x === "string" ? x.localeCompare(y) : x - y;
      return c * sortDir || a.p.id - b.p.id;
    });
    tbody.append(...sorted.map((c) => c.tr));
    sortHeaders.forEach((h) => h.setAttribute("aria-sort", h.dataset.sort === sortKey ? (sortDir > 0 ? "ascending" : "descending") : "none"));
  }
  sortHeaders.forEach((h) =>
    h.addEventListener("click", () => {
      const k = h.dataset.sort;
      // Stats sort highest first on the first tap; number and name sort A to Z.
      sortDir = k === sortKey ? -sortDir : (k === "id" || k === "name" ? 1 : -1);
      sortKey = k;
      sortList();
      savePref();
    })
  );
  function savePref() {
    try { localStorage.setItem("dexView", JSON.stringify({ view, sortKey, sortDir })); } catch {}
  }
  sortList();

  function render() {
    const q = search.value.trim().toLowerCase().replace(/^#/, "");
    if (version) from = from.filter((k) => !OUTSIDE.includes(k));
    let shown = 0;
    for (const { p, el, tr, key } of cards) {
      const ways = Dex.monFrom(p, version);
      const visible = (dex === "national" || p.kanto) && (!q || key.includes(q))
        && (!Dex.save || LEVELS.findIndex(([k]) => k === Dex.saveDex(p.id)) >= level)
        && (!version || ways.length > 0)
        && (!from.length || (from.some((k) => ways.includes(k)) && (!only || ways.every((k) => from.includes(k)))));
      el.hidden = !visible;
      tr.hidden = !visible;
      if (visible) shown++;
    }
    empty.hidden = shown > 0;
    count.textContent = `${shown} of ${pokemon.filter((p) => dex === "national" || p.kanto).length} Pokémon`;
    fromRow.classList.toggle("picking", from.length > 0);
    fromChips.forEach((b) => b.setAttribute("aria-pressed", String(from.includes(b.dataset.from))));
    fromChips.forEach((b) => { b.hidden = !!version && OUTSIDE.includes(b.dataset.from); });
    onlyButton.disabled = !from.length;
    onlyButton.setAttribute("aria-pressed", String(only));
    onlyButton.title = from.length ? "Leave out Pokémon that also come from a way you haven't picked" : "Pick a filter first";
    verButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.ver === version)));
    levelInput.value = level;
    levelInput.setAttribute("aria-valuetext", LEVELS[level][1]);
    levelInput.style.setProperty("--fill", `${(level / (LEVELS.length - 1)) * 100}%`);
    levelStops.forEach((b, i) => b.classList.toggle("on", i === level));
    fromReset.hidden = !from.length && !version && !(Dex.save && level);
    grid.hidden = view !== "grid";
    listWrap.hidden = view !== "list" || shown === 0;
    viewButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
    // "(12/151 seen, 5/151 caught)" for the dex being shown, from the save's Pokédex flags.
    if (Dex.save) {
      const inDex = pokemon.filter((p) => dex === "national" || p.kanto);
      const states = inDex.map((p) => Dex.saveDex(p.id));
      const seen = states.filter((st) => st !== "unseen").length; // caught ones count as seen too
      const caught = states.filter((st) => st === "owned").length;
      progress.textContent = `(${seen}/${inDex.length} seen, ${caught}/${inDex.length} caught)`;
      progress.hidden = false;
    }
    dexButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.dex === dex)));
    try { sessionStorage.setItem("grid", JSON.stringify({ dex, q: search.value, from, only, level: LEVELS[level][0] })); } catch {}
  }

  dexButtons.forEach((btn) =>
    btn.addEventListener("click", () => {
      dex = btn.dataset.dex;
      render();
    })
  );
  viewButtons.forEach((btn) =>
    btn.addEventListener("click", () => {
      view = btn.dataset.view;
      render();
      savePref();
    })
  );
  fromChips.forEach((btn) =>
    btn.addEventListener("click", () => {
      const k = btn.dataset.from;
      from = from.includes(k) ? from.filter((v) => v !== k) : [...from, k];
      render();
    })
  );
  const setVersion = (v) => {
    version = v;
    version ? localStorage.setItem("areaVersion", version) : localStorage.removeItem("areaVersion");
  };
  verButtons.forEach((btn) =>
    btn.addEventListener("click", () => {
      setVersion(btn.dataset.ver);
      render();
    })
  );
  const setLevel = (v) => {
    level = Number(v);
    render();
  };
  levelInput.addEventListener("input", () => setLevel(levelInput.value));
  levelStops.forEach((b) => b.addEventListener("click", () => setLevel(b.dataset.level)));
  onlyButton.addEventListener("click", () => {
    only = !only;
    render();
  });
  fromReset.addEventListener("click", () => {
    from = [];
    only = false;
    level = 0;
    setVersion("");
    render();
  });
  search.addEventListener("input", render);
  render();

  // Content is built after an async fetch, so restore scroll position ourselves.
  const y = Number(sessionStorage.getItem("gridScroll"));
  if (y) window.scrollTo(0, y);
  addEventListener("pagehide", () => sessionStorage.setItem("gridScroll", String(scrollY)));
})();
