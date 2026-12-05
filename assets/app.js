(async function () {
  const grid = document.getElementById("grid");
  const empty = document.getElementById("empty");
  const search = document.getElementById("search");
  const dexButtons = document.querySelectorAll(".dex-toggle button");

  const pokemon = await fetch("data/pokemon.json").then((r) => r.json());
  let dex = "kanto";

  const pad = (n) => String(n).padStart(3, "0");

  function card(p) {
    const li = document.createElement("li");
    li.className = "card";
    li.dataset.id = p.id;
    const types = p.types
      .map((t) => `<span class="type-${t.toLowerCase()}">${t}</span>`)
      .join('<span class="sep">·</span>');
    li.innerHTML = `
      <img src="sprites/front/${pad(p.id)}.png" alt="" width="64" height="64" loading="lazy">
      <div class="num">#${pad(p.id)}</div>
      <span class="name">${p.name}</span>
      <div class="types">${types}</div>`;
    return li;
  }

  const cards = pokemon.map((p) => ({ p, el: card(p), key: `${p.name.toLowerCase()} ${p.id} ${pad(p.id)}` }));
  grid.append(...cards.map((c) => c.el));

  function render() {
    const q = search.value.trim().toLowerCase().replace(/^#/, "");
    let shown = 0;
    for (const { p, el, key } of cards) {
      const visible = (dex === "national" || p.kanto) && (!q || key.includes(q));
      el.hidden = !visible;
      if (visible) shown++;
    }
    empty.hidden = shown > 0;
  }

  dexButtons.forEach((btn) =>
    btn.addEventListener("click", () => {
      dex = btn.dataset.dex;
      dexButtons.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      render();
    })
  );
  search.addEventListener("input", render);
  render();
})();
