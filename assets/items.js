(async function () {
  const { esc } = Dex;
  const all = await Dex.items();
  // With save progress on: only the items in your bag or PC or held by your Pokémon (obtainable or not, since you have them).
  if (Dex.save) {
    const mons = Object.fromEntries((await Dex.json("data/pokemon.json")).map((p) => [p.id, p]));
    all.forEach((it) => { it.heldTag = Dex.saveHeldTag(it, mons); it.count = Dex.saveItemCount(it); });
  }
  const mine = Dex.save ? all.filter((it) => it.count.total) : null;
  const tbody = document.querySelector("#items tbody");
  const search = document.getElementById("search");
  const empty = document.getElementById("empty");
  const filters = document.getElementById("item-filters");

  // Kinds, in roughly the order of the bag's pockets.
  const KINDS = ["Medicine", "Poké Balls", "Hold items", "Battle items", "Evolution", "Berries", "TM", "HM",
    "Key Items", "Field items", "Mail", "Other"];
  const LABEL = { TM: "TMs", HM: "HMs" };
  const WAYS = [["shops", "Buy"], ["found", "Find"], ["gifts", "Gift"], ["prizes", "Prize"], ["wild", "Wild"], ["pickup", "Pickup"]];

  // Filters, kept for the visit: picked kinds (none = all), and whether to list items with no way to get them.
  let f = { kinds: [], all: false };
  try { const s = JSON.parse(sessionStorage.getItem("itemsFilters") || "{}"); f = { kinds: s.kinds || [], all: !!s.all }; search.value = s.q || ""; } catch {}

  // With save progress on: list the bag, the PC and held items apart (an item in two places is in both lists), or all
  // together with one count. Remembered in this browser; together until switched on.
  const PLACES = [["bag", "In your bag", "Nothing in your bag."], ["pc", "In your PC", "Nothing in your PC."], ["held", "Held by your Pokémon", ""]];
  let split = false;
  try { split = localStorage.getItem("dexItemsSplit") === "1"; } catch {}

  const chip = (value, text) =>
    `<button type="button" class="fchip" data-value="${esc(value)}" aria-pressed="${f.kinds.includes(value)}">${esc(text)}</button>`;
  function drawFilters() {
    filters.innerHTML = `
      <div class="frow${f.kinds.length ? " picking" : ""}"><span class="flabel">Kind</span>
        ${KINDS.map((k) => chip(k, LABEL[k] || k)).join("")}
      </div>
      ${mine ? `<div class="frow"><button type="button" class="only-switch" id="items-split" aria-pressed="${split}"><span class="sw" aria-hidden="true"></span>Split bag and PC</button></div>
      <div class="frow muted">Only the items in your bag and PC, or held by your Pokémon. Turn off Save progress to see every item.</div>`
    : `<div class="frow"><label class="fcheck"><input type="checkbox" id="items-all"${f.all ? " checked" : ""}>
        Include items you can't get in FireRed or LeafGreen</label></div>`}
      <div class="frow fcount"><span id="items-count" class="muted"></span>
        <button type="button" class="link-btn" id="items-reset"${f.kinds.length || (f.all && !mine) ? "" : " hidden"}>Clear filters</button></div>`;
  }
  filters.addEventListener("click", (e) => {
    const b = e.target.closest(".fchip");
    if (b) {
      const v = b.dataset.value;
      f.kinds = f.kinds.includes(v) ? f.kinds.filter((x) => x !== v) : [...f.kinds, v];
    } else if (e.target.id === "items-reset") {
      f = { kinds: [], all: false };
    } else if (e.target.closest("#items-split")) {
      split = !split;
      try { if (split) localStorage.setItem("dexItemsSplit", "1"); else localStorage.removeItem("dexItemsSplit"); } catch {}
      e.target.closest("#items-split").setAttribute("aria-pressed", split); // not redrawn, so the switch keeps focus and slides
      return render();
    } else return;
    drawFilters(); render();
  });
  filters.addEventListener("change", (e) => {
    if (e.target.id !== "items-all") return;
    f.all = e.target.checked;
    drawFilters(); render();
  });

  // Default order: the bag's (kind), then the game's own item order within it.
  let sortKey = "category", dir = 1;
  all.forEach((it, i) => { it.order = i; it.kindOrder = KINDS.indexOf(it.category); it.ways = WAYS.filter(([k]) => it[k]).map(([, w]) => w).join(", "); });
  const headers = document.querySelectorAll("#items th[data-sort]");
  const cmp = {
    category: (a, b) => a.kindOrder - b.kindOrder || a.order - b.order,
    name: (a, b) => a.name.localeCompare(b.name),
    price: (a, b) => a.price - b.price || a.name.localeCompare(b.name),
    ways: (a, b) => (a.ways || "~").localeCompare(b.ways || "~") || a.name.localeCompare(b.name),
  };

  // How many you have in all, with where they are on hover.
  const count = ({ bag, pc, held, total }) => ` <span class="item-count" title="${
    [[bag, "in your bag"], [pc, "in your PC"], [held, "held"]].filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(", ")}">×${total}</span>`;

  // `place`: the one place the row is for, when split.
  const row = (it, place) => `<tr${it.obtainable ? "" : ' class="unobtainable"'}>
      <td class="mv-name it-name"><img class="item-icon" src="${Dex.itemIcon(it.id)}" alt="" width="24" height="24" loading="lazy">
        <span>${Dex.itemLink(it)}${it.moveName ? ` <span class="muted small">${esc(it.moveName)}</span>` : ""}${
  place ? ` <span class="item-count">×${it.count[place]}</span>` : mine ? count(it.count) : ""}${it.heldTag && (!place || place === "held") ? ` ${it.heldTag}` : ""}</span></td>
      <td class="kind-col"><span class="item-kind">${esc(it.category)}</span></td>
      <td class="num">${it.price ? Dex.money(it.price) : "—"}</td>
      <td class="small">${it.ways ? esc(it.ways) : it.note ? "Story" : '<span class="muted">—</span>'}</td>
      <td class="desc-col muted">${esc(it.description)}</td>
    </tr>`;

  // The rows under a heading per place. A place with none is left out, unless it's the bag or PC and nothing is filtered.
  const byPlace = (rows, filtered) => PLACES.map(([place, title, none]) => {
    const here = rows.filter((it) => it.count[place]);
    if (!here.length && (filtered || !none)) return "";
    return `<tr class="it-place"><th colspan="5" scope="rowgroup">${title} <span class="muted">${here.length} item${here.length === 1 ? "" : "s"}</span></th></tr>`
      + (here.map((it) => row(it, place)).join("") || `<tr><td colspan="5" class="muted">${none}</td></tr>`);
  }).join("");

  function render() {
    const q = Dex.norm(search.value);
    const pool = mine || all.filter((it) => f.all || it.obtainable);
    const rows = pool
      .filter((it) => (!f.kinds.length || f.kinds.includes(it.category))
        && (!q || Dex.norm(`${it.name} ${it.moveName || ""}`).includes(q)))
      .sort((a, b) => cmp[sortKey](a, b) * dir);
    tbody.innerHTML = mine && split && rows.length ? byPlace(rows, q || f.kinds.length) : rows.map((it) => row(it)).join("");
    empty.hidden = rows.length > 0;
    empty.textContent = mine && !mine.length ? "No items in your bag or PC, or held by your Pokémon." : "No items match.";
    document.getElementById("items-count").textContent = `${rows.length} of ${pool.length} items`;
    headers.forEach((h) => h.setAttribute("aria-sort", h.dataset.sort === sortKey ? (dir > 0 ? "ascending" : "descending") : "none"));
    try { sessionStorage.setItem("itemsFilters", JSON.stringify({ ...f, q: search.value })); } catch {}
  }

  headers.forEach((h) => {
    h.tabIndex = 0;
    const go = () => {
      const k = h.dataset.sort;
      dir = k === sortKey ? -dir : (k === "price" ? -1 : 1); // price starts high-to-low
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
