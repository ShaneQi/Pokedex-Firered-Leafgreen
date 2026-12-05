(async function () {
  const { esc } = Dex;
  const moves = Object.values(await Dex.json("data/moves.json")).filter((m) => m.id !== "struggle");
  const tbody = document.querySelector("#moves tbody");
  const search = document.getElementById("search");
  const typeSel = document.getElementById("type");
  const catSel = document.getElementById("cat");
  const empty = document.getElementById("empty");

  const types = [...new Set(moves.map((m) => m.type))].sort();
  typeSel.insertAdjacentHTML("beforeend", types.map((t) => `<option>${t}</option>`).join(""));

  let sortKey = "name", dir = 1;
  const headers = document.querySelectorAll("#moves th[data-sort]");

  function render() {
    const q = search.value.trim().toLowerCase();
    const rows = moves
      .filter((m) => (!typeSel.value || m.type === typeSel.value) && (!catSel.value || m.category === catSel.value)
        && (!q || m.name.toLowerCase().includes(q)))
      .sort((a, b) => {
        const x = a[sortKey], y = b[sortKey];
        return (typeof x === "number" ? x - y : String(x).localeCompare(y)) * dir || a.name.localeCompare(b.name);
      });
    tbody.innerHTML = rows.map((m) => `<tr>
      <td class="mv-name"><a href="move.html?id=${m.id}">${esc(m.name)}</a></td>
      <td>${Dex.typePill(m.type)}</td>
      <td>${Dex.category(m.category)}</td>
      <td class="num">${Dex.power(m)}</td>
      <td class="num">${Dex.accuracy(m)}</td>
      <td class="num">${m.pp}</td>
      <td class="desc-col muted">${esc(m.description)}</td>
    </tr>`).join("");
    empty.hidden = rows.length > 0;
    headers.forEach((h) => h.setAttribute("aria-sort", h.dataset.sort === sortKey ? (dir > 0 ? "ascending" : "descending") : "none"));
  }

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
  [search, typeSel, catSel].forEach((el) => el.addEventListener("input", render));
  render();
})();
