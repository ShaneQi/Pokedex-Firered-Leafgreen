(async function () {
  const { esc, pad, ver, levels } = Dex;
  const root = document.getElementById("detail");
  const id = new URLSearchParams(location.search).get("id");
  const [data, list, moves] = await Promise.all([Dex.json("data/areas.json"), Dex.json("data/pokemon.json"), Dex.json("data/moves.json")]);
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
    const st = Dex.saveDex(pid);
    return `<a class="a-mon${st ? ` save-${st}` : ""}" href="pokemon.html?id=${pid}">
      <img src="sprites/front/${pad(pid)}.png" alt="" width="40" height="40" loading="lazy">
      <span><span class="muted">#${pad(pid)}</span> ${esc(p.name)}${ver(versions)}${Dex.saveTag(pid)}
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

  // Each floor: the whole map, with what's on it listed beside it. A hidden item is marked
  // with a circle; anything else is ringed while its row is hovered.
  const moveByName = Object.fromEntries(Object.values(moves).map((m) => [m.name, m.id]));
  const itemName = (name) => {
    const m = /^(TM|HM)\d\d (.+)$/.exec(name);
    return m && moveByName[m[2]] ? `<a href="move.html?id=${moveByName[m[2]]}">${esc(name)}</a>` : esc(name);
  };
  // With an imported save: what's been picked up and beaten.
  const got = (o) => !!Dex.save && o.flag != null && Dex.saveFlag(o.flag);
  const beaten = (t) => !!Dex.save && Dex.saveFlag(data.trainers[t.id].flag);
  const where = (o) => o.x == null ? "" : ` data-x="${o.x}" data-y="${o.y}"`;
  const money = (n) => `₽${n.toLocaleString("en-US")}`;
  const npc = (gfx) => gfx ? `<img class="npc" src="images/npcs/${gfx}.png" alt="" loading="lazy">` : "";

  // Renewable hidden items: after 1,500 steps, entering a map with any of them gives each one a
  // chance to come back.
  const renewNote = (it) => `Comes back: after you walk 1,500 steps, entering an area with renewable items gives it a ${it.renew}% chance to reappear (each time)`;
  const renewTag = (it) => `<span class="kind kind-renew" title="${renewNote(it)}">Renews · ${it.renew}%</span>`;
  const pickups = (f) => !f.items.length ? "" : `
    <div class="list"><h3>Items on the ground</h3>
    <div class="scroll"><table class="where-table area-table floor-table">
      <thead><tr><th>Item</th><th>How to get it</th></tr></thead>
      <tbody>${f.items.map((it) => `
        <tr${where(it)} class="${[it.hidden && "is-hidden", got(it) && "done"].filter(Boolean).join(" ")}">
          <td>${itemName(it.item)}${it.qty > 1 ? ` <span class="muted">×${it.qty}</span>` : ""}${got(it) ? ' <span class="save-tag">Picked up</span>' : ""}</td>
          <td>${it.hidden ? `<span class="kind kind-hidden">Hidden</span>${it.renew ? ` ${renewTag(it)}` : ""} <span class="muted small">${it.underfoot ? "Press A while standing on it" : "Press A facing the spot"}</span>`
            : `<span class="muted">Item ball</span>`}</td>
        </tr>`).join("")}</tbody>
    </table></div></div>`;

  // A trainer's Pokémon: sprite and level, with a corner mark for caught (✓) or seen in the save.
  const partyMon = (id, lv) => {
    const st = Dex.saveDex(id), what = { owned: ", caught", seen: ", seen", unseen: ", not seen yet" }[st] ?? "";
    const mark = st === "owned" ? '<b class="pk-st owned" aria-hidden="true">✓</b>' : st === "seen" ? '<b class="pk-st seen" aria-hidden="true"></b>' : "";
    return `<a href="pokemon.html?id=${id}" title="${esc(mons[id].name)} Lv. ${lv}${what}">
      <img src="sprites/front/${pad(id)}.png" alt="${esc(mons[id].name)}${what}" width="40" height="40" loading="lazy"><span>${lv}</span>${mark}</a>`;
  };
  const trainerTable = (f) => !f.trainers.length ? "" : `
    <div class="list list-wide"><h3>Trainers</h3>
    ${Dex.save ? `<p class="muted small party-key"><b class="pk-st owned">✓</b> caught · <b class="pk-st seen"></b> seen in your save</p>` : ""}
    <div class="scroll"><table class="where-table area-table floor-table trainer-table">
      <thead><tr><th>Trainer</th><th>Pokémon</th><th class="num">Prize</th></tr></thead>
      <tbody>${f.trainers.map((t) => {
        const info = data.trainers[t.id];
        return `
        <tr${where(t)}${beaten(t) ? ' class="done"' : ""}>
          <td><div class="trainer">${npc(t.gfx)}<span>${beaten(t) ? '<span class="save-tag">Beaten</span> ' : ""}${esc(info.class)}${info.name ? ` <b>${esc(info.name)}</b>` : ""}
            ${info.double ? '<span class="kind">Double</span>' : ""}${t.note ? `<span class="muted small t-note">${esc(t.note)}</span>` : ""}</span></div></td>
          <td><span class="party">${info.party.map(([id, lv]) => partyMon(id, lv)).join("")}</span></td>
          <td class="num">${money(info.money)}</td>
        </tr>`;
      }).join("")}</tbody>
    </table></div></div>`;

  const shopTable = (f) => f.shops.map((sh) => `
    <div class="list"><h3>Shop</h3>
    <div class="scroll"><table class="where-table area-table floor-table">
      <thead><tr${where(sh)}><th>Item</th><th class="num">Price</th></tr></thead>
      <tbody>${sh.items.map(([n, p]) => `<tr${where(sh)}><td>${itemName(n)}</td><td class="num">${money(p)}</td></tr>`).join("")}</tbody>
    </table></div></div>`).join("");

  const giftTable = (f) => !f.gifts.length ? "" : `
    <div class="list"><h3>Items you're given</h3>
    <div class="scroll"><table class="where-table area-table floor-table">
      <thead><tr><th>Item</th><th>From</th></tr></thead>
      <tbody>${f.gifts.map((g) => `<tr${where(g)}><td>${itemName(g.item)}</td><td>${g.who ? esc(g.who) : '<span class="muted">Story event</span>'}</td></tr>`).join("")}</tbody>
    </table></div></div>`;

  const tutorTable = (f) => !f.tutors.length ? "" : `
    <div class="list"><h3>Move tutors</h3>
    <div class="scroll"><table class="where-table area-table floor-table">
      <thead><tr><th>Move</th><th>Tutor</th></tr></thead>
      <tbody>${f.tutors.map((t) => `<tr${where(t)}><td><a href="move.html?id=${t.move}">${esc(moves[t.move]?.name ?? t.move)}</a></td><td>${esc(t.who)}</td></tr>`).join("")}</tbody>
    </table></div></div>`;

  // One marker per spot; hidden items show theirs all the time.
  const markers = (f) => {
    const spots = new Map();
    // done: the spot's items and trainers are all done in the save (only when there's a save).
    const add = (o, hidden, title, todo = null) => {
      if (o.x == null) return;
      const k = `${o.x},${o.y}`;
      const s = spots.get(k) || { x: o.x, y: o.y, hidden: false, renew: false, titles: [], tracked: false, todo: false };
      s.hidden ||= hidden; s.renew ||= !!o.renew; s.titles.push(title);
      if (todo !== null) { s.tracked = true; s.todo ||= todo; }
      spots.set(k, s);
    };
    f.items.forEach((it) => add(it, it.hidden, `${it.hidden ? "Hidden " : ""}${it.item}${it.qty > 1 ? ` ×${it.qty}` : ""}${it.renew ? ` (renews, ${it.renew}%)` : ""}`, Dex.save ? !got(it) : null));
    f.trainers.forEach((t) => { const i = data.trainers[t.id]; add(t, false, `${i.class} ${i.name}`.trim(), Dex.save ? !beaten(t) : null); });
    f.shops.forEach((sh) => add(sh, false, "Shop"));
    f.gifts.forEach((g) => add(g, false, `${g.who}: ${g.item}`));
    f.tutors.forEach((t) => add(t, false, `${t.who}: ${moves[t.move]?.name ?? t.move}`));
    return [...spots.values()].map((s) => `<span class="mk${s.hidden ? (s.renew ? " mk-hidden mk-renew" : " mk-hidden") : ""}${s.tracked && !s.todo ? " mk-done" : ""}" data-x="${s.x}" data-y="${s.y}"
      title="${esc(s.titles.join(", "))}" style="left:${(s.x / f.w) * 100}%;top:${(s.y / f.h) * 100}%;width:${100 / f.w}%;height:${100 / f.h}%"></span>`).join("");
  };

  const floorTitle = (f) => f.name || (a.areas.length > 1 ? a.name : "");
  const floors = a.areas.map((f) => `
    <section class="panel area-part floor">
      ${floorTitle(f) ? `<h2>${esc(floorTitle(f))}</h2>` : ""}
      <div class="floor-body">
        <figure class="fmap">
          <div class="fmap-scroll"><div class="fmap-inner" style="width:min(100%, ${f.w * 32}px);aspect-ratio:${f.w}/${f.h}">
            <img src="images/areas/${f.map}.png" alt="Map of ${esc(f.name || a.name)}" width="${f.w * 16}" height="${f.h * 16}" loading="lazy">
            ${markers(f)}
          </div></div>
          ${f.items.some((it) => it.hidden) ? `<figcaption class="muted small">${f.items.some((it) => it.hidden && !it.renew) ? `<span class="mk-key"></span> Hidden item` : ""}
            ${f.items.some((it) => it.renew) ? `<span class="mk-key mk-renew" title="Comes back: after you walk 1,500 steps, entering an area with renewable items can make it reappear"></span> Renewable hidden item` : ""}</figcaption>` : ""}
        </figure>
        <div class="floor-lists">
          ${(f.methods || []).map((m) => `<div class="list">${methodTable(m)}</div>`).join("")}
          ${pickups(f)}${trainerTable(f)}${giftTable(f)}${shopTable(f)}${tutorTable(f)}
          ${!f.methods?.length && !f.items.length && !f.trainers.length && !f.gifts.length && !f.shops.length && !f.tutors.length
            ? `<p class="muted">Nothing to pick up or battle here.</p>` : ""}
        </div>
      </div>
    </section>`).join("");

  const special = !a.special.length ? "" : `
    <section class="panel area-part">
      <h2>Other Pokémon here</h2>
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

  const prog = Dex.save ? Dex.areaProgress(a, data.trainers) : null;
  const caught = Dex.save && a.mons.length ? Dex.saveCaught(a.mons) : null;
  const count = (k) => a.areas.reduce((n, f) => n + f[k].length, 0);
  const summary = [[a.mons.length, "Pokémon"], [count("items"), "items"], [count("trainers"), "trainers"], [count("gifts"), "gifts"]]
    .filter(([n]) => n).map(([n, w]) => `${n} ${n === 1 ? w.replace(/s$/, "") : w}`).join(" · ") || "Nothing to catch";
  root.innerHTML = `
    <section class="area-hero">
      <div>
        <h1>${esc(a.name)}</h1>
        <div class="muted">${esc(a.island && a.island !== a.name ? `${a.island}, Sevii Islands` : a.island ? "Sevii Islands" : a.region === "Kanto" ? "Kanto" : a.region)}
          · ${summary}</div>
        <div class="muted small">${esc(a.chapter)}</div>
        ${prog ? (() => {
          const line = Dex.saveCounts([[...(caught || [0, 0]), "Pokémon caught"], [...prog.items, "items picked up"], [...prog.trainers, "trainers beaten"]]);
          return line ? `<div class="save-state save-seen">In your save: ${line}</div>` : "";
        })() : ""}
      </div>
      <figure class="area-map">
        ${Dex.regionMap({ key: a.map.key, places, current: a.name })}
        <figcaption class="muted small"><span id="map-label" data-default="${esc(a.name)} on the ${esc(mapName)} map">${esc(a.name)} on the ${esc(mapName)} map</span></figcaption>
      </figure>
    </section>
    ${floors}
    ${special}
    ${a.areas.some((f) => f.methods?.length) ? `<p class="muted note">Chance is the share of encounters with that method in that area. Prize money is what you win at full price.</p>` : ""}`;

  // Hovering a row rings its spot on the map; clicking scrolls the map to it.
  root.querySelectorAll(".floor").forEach((fl) => {
    const mk = (el) => el && fl.querySelector(`.mk[data-x="${el.dataset.x}"][data-y="${el.dataset.y}"]`);
    fl.addEventListener("mouseover", (e) => {
      fl.querySelectorAll(".mk.on, tr.on").forEach((x) => x.classList.remove("on"));
      const row = e.target.closest("tr[data-x]"), m = e.target.closest(".mk");
      if (row) mk(row)?.classList.add("on");
      if (m) { m.classList.add("on"); fl.querySelectorAll(`tr[data-x="${m.dataset.x}"][data-y="${m.dataset.y}"]`).forEach((r) => r.classList.add("on")); }
    });
    fl.addEventListener("mouseleave", () => fl.querySelectorAll(".mk.on, tr.on").forEach((x) => x.classList.remove("on")));
    fl.addEventListener("click", (e) => {
      const row = e.target.closest("tr[data-x]");
      if (!row || e.target.closest("a")) return;
      const m = mk(row);
      if (!m) return;
      m.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
      m.classList.remove("flash"); void m.offsetWidth; m.classList.add("flash");
    });
  });

  Dex.wireRegionMap(root.querySelector(".rmap"), document.getElementById("map-label"));

  document.addEventListener("keydown", (e) => {
    if (e.target.closest("input, select, textarea") || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowLeft") location.href = `area.html?id=${prev.id}`;
    if (e.key === "ArrowRight") location.href = `area.html?id=${next.id}`;
  });
})();
