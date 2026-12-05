(async function () {
  const grid = document.getElementById("grid");
  const empty = document.getElementById("empty");
  const search = document.getElementById("search");
  const dexButtons = document.querySelectorAll(".dex-toggle button");

  // Remember the dex/search choice so returning from a detail page keeps it.
  const saved = (() => {
    try { return JSON.parse(sessionStorage.getItem("grid") || "{}"); } catch { return {}; }
  })();
  let dex = saved.dex === "national" ? "national" : "kanto";
  search.value = saved.q || "";

  const pokemon = await fetch("data/pokemon.json").then((r) => r.json());
  const pad = (n) => String(n).padStart(3, "0");

  function card(p) {
    const li = document.createElement("li");
    li.className = "card";
    const st = Dex.saveDex(p.id); // from the imported save, if any
    if (st) li.classList.add(`save-${st}`);
    const tag = st === "owned" ? '<span class="save-tag">Caught</span>' : st === "seen" ? '<span class="save-tag seen">Seen</span>' : "";
    const types = p.types
      .map((t) => `<span class="type-${t.toLowerCase()}">${t}</span>`)
      .join('<span class="sep">·</span>');
    li.innerHTML = `
      <a href="pokemon.html?id=${p.id}">
        <img src="sprites/front/${pad(p.id)}.png" alt="" width="64" height="64" loading="lazy">
        <div class="num">#${pad(p.id)}${tag}</div>
        <span class="name">${p.name}</span>
      </a>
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
    dexButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.dex === dex)));
    try { sessionStorage.setItem("grid", JSON.stringify({ dex, q: search.value })); } catch {}
  }

  dexButtons.forEach((btn) =>
    btn.addEventListener("click", () => {
      dex = btn.dataset.dex;
      render();
    })
  );
  search.addEventListener("input", render);
  render();

  // Content is built after an async fetch, so restore scroll position ourselves.
  const y = Number(sessionStorage.getItem("gridScroll"));
  if (y) window.scrollTo(0, y);
  addEventListener("pagehide", () => sessionStorage.setItem("gridScroll", String(scrollY)));
})();
