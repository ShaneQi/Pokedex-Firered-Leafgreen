(async function () {
  const { esc, pad } = Dex;
  const root = document.getElementById("areas");
  const search = document.getElementById("search");
  const [data, list] = await Promise.all([Dex.json("data/areas.json"), Dex.json("data/pokemon.json")]);
  const areas = data.areas;
  const mons = Object.fromEntries(list.map((p) => [p.id, p]));
  const byName = Object.fromEntries(areas.map((a) => [a.name, a]));
  const STRIP = 8;
  // Where the save stands: named at the top, its card ringed, its place blinking on the map.
  const here = Dex.saveWhere(areas);

  // Map: one tab per in-game region map; places with a page are links.
  let mapKey = sessionStorage.getItem("areasMap") || here?.area.map.key || "kanto";
  const mapPlaces = (key) => data.places.filter((pl) => pl.key === key).map((pl) => ({
    name: pl.name, cells: pl.cells, href: byName[pl.name] ? `area.html?id=${byName[pl.name].id}` : null,
  }));

  const count = (a, k) => a.areas.reduce((n, f) => n + f[k].length, 0);
  const summary = (a) => [[a.mons.length, "Pokémon"], [count(a, "items"), "items"], [count(a, "trainers"), "trainers"], [count(a, "gifts"), "gifts"]]
    .filter(([n]) => n).map(([n, w]) => `${n} ${n === 1 ? w.replace(/s$/, "") : w}`).join(" · ") || "Story stop";
  const card = (a) => {
    const n = a.mons.length;
    const prog = Dex.save ? Dex.areaProgress(a, data.trainers) : null;
    const caught = Dex.save && n ? Dex.saveCaught(a.mons) : null;
    const sprites = a.mons.slice(0, STRIP).map((id) => {
      const st = Dex.saveDex(id), what = { owned: " (caught)", seen: " (seen)", unseen: " (not seen)" }[st] ?? "";
      return `<img src="sprites/front/${pad(id)}.png" alt="" title="${esc(mons[id].name)}${what}"${st ? ` class="save-${st}"` : ""} width="40" height="40" loading="lazy">`;
    }).join("");
    const isHere = here?.area === a;
    return `<li data-id="${a.id}"${isHere ? ' class="here"' : ""}><a href="area.html?id=${a.id}">
      <span class="a-name">${esc(a.name)}${isHere ? ` <span class="here-tag">You're here</span>` : ""}</span>
      <span class="muted a-count">${a.island ? `${esc(a.island)} · ` : ""}${summary(a)}${prog ? ((s) => s ? ` · ${s}` : "")(Dex.saveCounts([[...(caught || [0, 0]), "caught"], [...prog.items, "items found"]])) : ""}</span>
      <span class="a-strip">${sprites}${n > STRIP ? `<span class="muted a-more">+${n - STRIP}</span>` : ""}</span>
    </a></li>`;
  };

  // Story order, one heading per chapter.
  const chapters = [];
  for (const a of areas) {
    if (chapters.at(-1)?.name !== a.chapter) chapters.push({ name: a.chapter, areas: [] });
    chapters.at(-1).areas.push(a);
  }
  root.innerHTML = `
    ${here ? `<p class="you-here">${Dex.hereIcon} You saved in <a href="${here.href}">${esc(here.area.name)}${here.place ? ` · ${esc(here.place)}` : ""}</a></p>` : ""}
    <section class="map-panel">
      <div>
        <div class="map-tabs" role="group" aria-label="Region map">${data.maps.map((m) =>
          `<button type="button" data-map="${m.key}" aria-pressed="${m.key === mapKey}">${esc(m.name)}</button>`).join("")}</div>
        <div id="map"></div>
      </div>
      <div class="map-side">
        <p class="map-label" id="map-label" data-default="Pick a place on the map">Pick a place on the map</p>
        <p class="muted note">Tap a place to see its Pokémon. Filtering lights up the places that match. Areas are listed below in the order the story reaches them.</p>
      </div>
    </section>
    ${chapters.map((c) => `
      <section class="chapter-block">
        <h2 class="chapter">${esc(c.name)}</h2>
        ${c.name === "Event islands" ? `<p class="muted note">Only reachable with tickets that were given out at events.</p>` : ""}
        <ul class="area-list">${c.areas.map(card).join("")}</ul>
      </section>`).join("")}
    <p id="empty" class="empty" hidden>No areas match.</p>`;

  const mapEl = document.getElementById("map"), label = document.getElementById("map-label");
  Dex.wireRegionMap(mapEl, label);
  function drawMap() {
    mapEl.innerHTML = Dex.regionMap({ key: mapKey, places: mapPlaces(mapKey), current: here?.area.name });
    root.querySelectorAll(".map-tabs button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.map === mapKey)));
    markMatches();
  }
  root.querySelector(".map-tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-map]");
    if (!b) return;
    mapKey = b.dataset.map;
    try { sessionStorage.setItem("areasMap", mapKey); } catch {}
    drawMap();
  });

  const norm = Dex.norm;
  const itemsAt = Object.fromEntries(areas.map((a) => [a.id, a.areas.flatMap((f) =>
    [...f.items.map((i) => i.item), ...f.gifts.map((g) => g.item),
      ...(f.prizes || []).flatMap((c) => c.prizes.filter((r) => r.item).map((r) => r.item))]).map(norm)]));
  const matches = (a, q) => !q || norm(a.name).includes(q) || a.mons.some((id) => norm(mons[id].name).includes(q))
    || itemsAt[a.id].some((i) => i.includes(q));
  // On the map: places with a page are lit; when filtering, only the matching ones.
  function markMatches() {
    const q = norm(search.value);
    mapEl.querySelector(".rmap")?.classList.toggle("filtering", !!q);
    // A cell opens one place but can hold others (a cave on a route): lit if any of them match.
    mapEl.querySelectorAll(".rm-cell").forEach((c) => {
      const here = [c.dataset.place, ...(c.dataset.also ? c.dataset.also.split("|") : [])].map((n) => byName[n]).filter(Boolean);
      const hit = here.some((a) => matches(a, q));
      c.classList.toggle("lit", hit);
      c.classList.toggle("dim", !hit);
    });
  }
  function filter() {
    const q = norm(search.value);
    let any = false;
    root.querySelectorAll(".area-list li").forEach((li) => {
      const hit = matches(areas.find((a) => a.id === li.dataset.id), q);
      li.hidden = !hit;
      any ||= hit;
    });
    root.querySelectorAll(".chapter-block").forEach((s) => (s.hidden = ![...s.querySelectorAll("li")].some((li) => !li.hidden)));
    document.getElementById("empty").hidden = any;
    markMatches();
    try { sessionStorage.setItem("areasQ", search.value); } catch {}
  }
  try { search.value = sessionStorage.getItem("areasQ") || ""; } catch {}
  search.addEventListener("input", filter);
  drawMap();
  filter();
})();
