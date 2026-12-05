(async function () {
  const { esc, pad, ver, levels } = Dex;
  const root = document.getElementById("detail");
  const id = new URLSearchParams(location.search).get("id");
  const [data, list] = await Promise.all([Dex.json("data/areas.json"), Dex.json("data/pokemon.json")]);
  const areas = data.areas;
  const i = areas.findIndex((a) => a.id === id);
  if (i < 0) {
    root.innerHTML = `<p class="empty">No area with that name. <a href="areas.html">See all areas</a>.</p>`;
    return;
  }
  const a = areas[i];
  const mons = Object.fromEntries(list.map((p) => [p.id, p]));
  document.title = `${a.name} · FireRed & LeafGreen Pokédex`;

  const prev = areas[(i - 1 + areas.length) % areas.length], next = areas[(i + 1) % areas.length];
  Object.assign(document.getElementById("prev"), { href: `area.html?id=${prev.id}`, textContent: `← ${prev.name}` });
  Object.assign(document.getElementById("next"), { href: `area.html?id=${next.id}`, textContent: `${next.name} →` });

  const mon = (pid, versions) => {
    const p = mons[pid];
    return `<a class="a-mon" href="pokemon.html?id=${pid}">
      <img src="sprites/front/${pad(pid)}.png" alt="" width="40" height="40" loading="lazy">
      <span><span class="muted">#${pad(pid)}</span> ${esc(p.name)}${ver(versions)}
      <span class="types">${p.types.map(Dex.typeText).join('<span class="sep">·</span>')}</span></span>
    </a>`;
  };

  const methodTable = (m) => `
    <h3>${esc(m.method)}</h3>
    <div class="scroll"><table class="where-table area-table">
      <thead><tr><th>Pokémon</th><th class="num">Lv.</th><th class="num">Chance</th></tr></thead>
      <tbody>${m.mons.map((r) => `
        <tr>
          <td>${mon(r.id, r.versions)}</td>
          <td class="num">${levels(...r.levels)}</td>
          <td class="num">${r.chance}%</td>
        </tr>`).join("")}</tbody>
    </table></div>`;

  const named = a.areas.length > 1 || (a.areas[0] && a.areas[0].name);
  const wild = a.areas.map((ar) => `
    <section class="panel area-part">
      <h2>${named ? esc(ar.name) : "Wild Pokémon"}</h2>
      ${ar.methods.map(methodTable).join("")}
    </section>`).join("");

  const special = !a.special.length ? "" : `
    <section class="panel area-part">
      <h2>${a.areas.length ? "Also here" : "Pokémon here"}</h2>
      <div class="scroll"><table class="where-table area-table">
        <thead><tr><th>Pokémon</th><th>How</th><th class="num">Lv.</th></tr></thead>
        <tbody>${a.special.map((r) => `
          <tr>
            <td>${mon(r.id, r.versions)}</td>
            <td><span class="kind kind-${r.kind.toLowerCase()}">${esc(r.kind)}</span>
              <div class="muted small">${esc(r.place)}${r.note ? ` · ${esc(r.note)}` : ""}</div></td>
            <td class="num">${r.level ?? (r.kind === "Trade" ? "Same as yours" : "")}</td>
          </tr>`).join("")}</tbody>
      </table></div>
    </section>`;

  // The region map this area is on, with it highlighted; other places with pages are links.
  const byName = Object.fromEntries(areas.map((x) => [x.name, x]));
  const places = data.places.filter((pl) => pl.key === a.map.key && pl.name !== a.name)
    .map((pl) => ({ ...pl, href: byName[pl.name] ? `area.html?id=${byName[pl.name].id}` : null }))
    .concat([{ name: a.name, cells: a.map.cells }]);
  const mapName = data.maps.find((m) => m.key === a.map.key).name;

  root.innerHTML = `
    <section class="area-hero">
      <div>
        <h1>${esc(a.name)}</h1>
        <div class="muted">${esc(a.island && a.island !== a.name ? `${a.island}, Sevii Islands` : a.island ? "Sevii Islands" : a.region === "Kanto" ? "Kanto" : a.region)}
          · ${a.mons.length} Pokémon</div>
        <div class="muted small">${esc(a.chapter)}</div>
      </div>
      <figure class="area-map">
        ${Dex.regionMap({ key: a.map.key, places, current: a.name })}
        <figcaption class="muted small"><span id="map-label" data-default="${esc(a.name)} on the ${esc(mapName)} map">${esc(a.name)} on the ${esc(mapName)} map</span></figcaption>
      </figure>
    </section>
    ${wild}
    ${special}
    ${a.areas.length ? `<p class="muted note">Chance is the share of encounters with that method in that area.</p>` : ""}`;

  Dex.wireRegionMap(root.querySelector(".rmap"), document.getElementById("map-label"));

  document.addEventListener("keydown", (e) => {
    if (e.target.closest("input, select, textarea") || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowLeft") location.href = `area.html?id=${prev.id}`;
    if (e.key === "ArrowRight") location.href = `area.html?id=${next.id}`;
  });
})();
