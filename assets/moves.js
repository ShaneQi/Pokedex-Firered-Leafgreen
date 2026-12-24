(async function () {
  const { esc } = Dex;
  const [all, learners, pokemon] = await Promise.all([
    Dex.json("data/moves.json"), Dex.json("data/move-learners.json"), Dex.json("data/pokemon.json")]);
  const moves = Object.values(all).filter((m) => m.id !== "struggle");
  const tbody = document.querySelector("#moves tbody");
  const search = document.getElementById("search");
  const empty = document.getElementById("empty");
  // A cached older moves.html may lack the filter box: add it, so the list still shows.
  let filters = document.getElementById("move-filters");
  if (!filters) {
    filters = Object.assign(document.createElement("div"), { id: "move-filters", className: "threat-filters move-filters" });
    document.querySelector("main .scroll").before(filters);
    document.querySelectorAll(".top select").forEach((s) => s.remove());
  }
  const dexButtons = document.querySelectorAll(".top .dex-toggle button");

  // Kanto: moves that at least one of the 151 Kanto Pokémon learns (level-up, TM/HM, tutor or egg).
  const kantoIds = new Set(pokemon.filter((p) => p.kanto).map((p) => p.id));
  const kantoMove = (id) => {
    const l = learners[id] || {};
    return ["levelUp", "tmhm", "tutor", "egg"].some((k) => (l[k] || []).some((x) => kantoIds.has(Array.isArray(x) ? x[0] : x)));
  };
  moves.forEach((m) => { m.kanto = kantoMove(m.id); });

  // Filters, kept for the visit: picked types and categories (none picked means all).
  const CATS = ["Physical", "Special", "Status"];
  let f = { types: [], cats: [], field: false };
  try { const s = JSON.parse(sessionStorage.getItem("movesFilters") || "{}"); f = { types: s.types || [], cats: s.cats || [], field: !!s.field }; search.value = s.q || ""; } catch {}
  let dex = Dex.getDex();

  const chip = (group, value, text, cls = "", style = "") =>
    `<button type="button" class="fchip ${cls}"${style ? ` style="${style}"` : ""} data-group="${group}" data-value="${value}" aria-pressed="${f[group].includes(value)}">${text}</button>`;
  function drawFilters() {
    filters.innerHTML = `
      <div class="frow${f.types.length ? " picking" : ""}"><span class="flabel">Type</span>
        ${Dex.TYPES.map((t) => chip("types", t, t, `ftype type-bg-${t.toLowerCase()}`, `--c: var(--type-${t.toLowerCase()})`)).join("")}
      </div>
      <div class="frow${f.cats.length ? " picking" : ""}"><span class="flabel">Category</span>
        ${CATS.map((c) => chip("cats", c, c)).join("")}
      </div>
      <div class="frow"><button type="button" class="only-switch" id="moves-field" aria-pressed="${f.field}"><span class="sw" aria-hidden="true"></span>Usable outside battle</button></div>
      <div class="frow fcount"><span id="moves-count" class="muted"></span>
        <button type="button" class="link-btn" id="moves-reset"${f.types.length || f.cats.length || f.field ? "" : " hidden"}>Clear filters</button></div>`;
  }
  filters.addEventListener("click", (e) => {
    const b = e.target.closest(".fchip");
    if (b) {
      const { group, value } = b.dataset;
      f[group] = f[group].includes(value) ? f[group].filter((v) => v !== value) : [...f[group], value];
    } else if (e.target.id === "moves-reset") {
      f = { types: [], cats: [], field: false };
    } else if (e.target.closest("#moves-field")) {
      f.field = !f.field;
      e.target.closest("#moves-field").setAttribute("aria-pressed", f.field); // not redrawn, so the switch keeps focus and slides
      document.getElementById("moves-reset").hidden = !(f.types.length || f.cats.length || f.field);
      return render();
    } else return;
    drawFilters(); render();
  });

  let sortKey = "name", dir = 1;
  const headers = document.querySelectorAll("#moves th[data-sort]");

  function render() {
    const q = search.value.trim().toLowerCase();
    const rows = moves
      .filter((m) => (dex === "national" || m.kanto)
        && (!f.types.length || f.types.includes(m.type)) && (!f.cats.length || f.cats.includes(m.category))
        && (!f.field || m.field) && (!q || m.name.toLowerCase().includes(q)))
      .sort((a, b) => {
        const x = a[sortKey], y = b[sortKey];
        return (typeof x === "number" ? x - y : String(x).localeCompare(y)) * dir || a.name.localeCompare(b.name);
      });
    tbody.innerHTML = rows.map((m) => `<tr>
      <td class="mv-name"><a href="move.html?id=${m.id}">${esc(m.name)}</a>${f.field ? `<div class="mv-field muted small">${esc(m.field)}</div>` : ""}</td>
      <td>${Dex.typePill(m.type)}</td>
      <td>${Dex.category(m.category)}</td>
      <td class="num">${Dex.power(m)}</td>
      <td class="num">${Dex.accuracy(m)}</td>
      <td class="num">${m.pp}</td>
      <td class="desc-col muted">${esc(m.description)}</td>
    </tr>`).join("");
    empty.hidden = rows.length > 0;
    document.getElementById("moves-count").textContent =
      `${rows.length} of ${moves.filter((m) => dex === "national" || m.kanto).length} ${dex === "kanto" ? "Kanto " : ""}moves`;
    headers.forEach((h) => h.setAttribute("aria-sort", h.dataset.sort === sortKey ? (dir > 0 ? "ascending" : "descending") : "none"));
    dexButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.dex === dex)));
    try { sessionStorage.setItem("movesFilters", JSON.stringify({ ...f, q: search.value })); } catch {}
  }

  dexButtons.forEach((b) => b.addEventListener("click", () => { dex = b.dataset.dex; Dex.setDex(dex); render(); }));
  headers.forEach((h) => {
    h.tabIndex = 0;
    const go = () => {
      const k = h.dataset.sort;
      // Numbers start high-to-low, text A–Z.
      dir = k === sortKey ? -dir : (["power", "accuracy", "pp"].includes(k) ? -1 : 1);
      sortKey = k;
      render();
    };
    h.addEventListener("click", go);
    h.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), go()));
  });
  search.addEventListener("input", render);
  drawFilters();
  render();
})();
