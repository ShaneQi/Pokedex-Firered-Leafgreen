(async function () {
  const { esc, pad } = Dex;
  const root = document.getElementById("areas");
  const search = document.getElementById("search");
  const [areas, list] = await Promise.all([Dex.json("data/areas.json"), Dex.json("data/pokemon.json")]);
  const mons = Object.fromEntries(list.map((p) => [p.id, p]));
  const STRIP = 8;

  const card = (a) => {
    const n = a.mons.length;
    const sprites = a.mons.slice(0, STRIP).map((id) =>
      `<img src="sprites/front/${pad(id)}.png" alt="" title="${esc(mons[id].name)}" width="40" height="40" loading="lazy">`).join("");
    return `<li data-id="${a.id}"><a href="area.html?id=${a.id}">
      <span class="a-name">${esc(a.name)}</span>
      <span class="muted a-count">${n} Pokémon${a.areas.length > 1 ? ` · ${a.areas.length} areas` : ""}</span>
      <span class="a-strip">${sprites}${n > STRIP ? `<span class="muted a-more">+${n - STRIP}</span>` : ""}</span>
    </a></li>`;
  };

  // Kanto, then the Sevii Islands island by island, then the event islands.
  const groups = [];
  for (const a of areas) {
    const region = a.region, sub = a.island || "";
    let g = groups.at(-1);
    if (!g || g.region !== region || g.sub !== sub) groups.push((g = { region, sub, areas: [] }));
    g.areas.push(a);
  }
  let html = "", lastRegion = "";
  for (const g of groups) {
    if (g.region !== lastRegion) html += `<h2 class="region" data-region="${esc(g.region)}">${esc(g.region)}</h2>`;
    lastRegion = g.region;
    if (g.region === "Event islands") {
      html += `<p class="muted note" data-region="${esc(g.region)}">Only reachable with tickets that were given out at events.</p>`;
    }
    html += `${g.sub ? `<h3 class="island">${esc(g.sub)}</h3>` : ""}<ul class="area-list">${g.areas.map(card).join("")}</ul>`;
  }
  root.innerHTML = html + `<p id="empty" class="empty" hidden>No areas match.</p>`;

  const byId = Object.fromEntries(areas.map((a) => [a.id, a]));
  const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  function filter() {
    const q = norm(search.value.trim());
    let any = false;
    root.querySelectorAll(".area-list li").forEach((li) => {
      const a = byId[li.dataset.id];
      const hit = !q || norm(a.name).includes(q) || a.mons.some((id) => norm(mons[id].name).includes(q));
      li.hidden = !hit;
      any ||= hit;
    });
    // Hide headings with nothing left under them.
    root.querySelectorAll(".area-list").forEach((ul) => {
      const empty = ![...ul.children].some((li) => !li.hidden);
      ul.hidden = empty;
      if (ul.previousElementSibling?.matches("h3")) ul.previousElementSibling.hidden = empty;
    });
    root.querySelectorAll("h2.region").forEach((h) => {
      const r = h.dataset.region;
      const vis = areas.some((a) => a.region === r && !root.querySelector(`li[data-id="${a.id}"]`).hidden);
      root.querySelectorAll(`[data-region="${r}"]`).forEach((el) => (el.hidden = !vis));
    });
    document.getElementById("empty").hidden = any;
    try { sessionStorage.setItem("areasQ", search.value); } catch {}
  }
  try { search.value = sessionStorage.getItem("areasQ") || ""; } catch {}
  search.addEventListener("input", filter);
  filter();
})();
