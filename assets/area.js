(async function () {
  const { esc, pad, ver, levels } = Dex;
  const root = document.getElementById("detail");
  const id = new URLSearchParams(location.search).get("id");
  const [data, list, moves, itemsByName] = await Promise.all([Dex.json("data/areas.json"), Dex.json("data/pokemon.json"),
    Dex.json("data/moves.json"), Dex.itemsByName()]);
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

  // Every encounter method folds; Surfing and fishing start collapsed, the rest open.
  const COLLAPSED = new Set(["Surfing", "Old Rod", "Good Rod", "Super Rod"]);
  // Heading count: "2/4 caught" with a save, else "4 Pokémon" (distinct species).
  const methodCount = (m) => {
    const [got, all] = Dex.saveCaught(m.mons.map((r) => r.id));
    return `<span class="method-count muted small">${Dex.save ? `${got}/${all} caught` : `${all} Pokémon`}</span>`;
  };
  const methodTable = (m) => `
    <details class="method-fold"${COLLAPSED.has(m.method) ? "" : " open"}>
      <summary><h3 class="method-h">${esc(m.method)} ${methodCount(m)}</h3></summary>
      ${methodRows(m)}
    </details>`;
  const methodRows = (m) => `
    <div class="scroll"><table class="where-table area-table">
      <thead><tr><th>Pokémon</th><th class="num">Lv.</th><th class="num">Chance</th></tr></thead>
      <tbody>${m.mons.map((r) => `
        <tr${Dex.saveDex(r.id) === "owned" ? ' class="caught"' : ""}>
          <td>${mon(r.id, r.versions)}</td>
          <td class="num">${levels(...r.levels)}</td>
          <td class="num">${r.chance}%</td>
        </tr>`).join("")}</tbody>
    </table></div>`;

  // Each floor: the whole map, with what's on it listed beside it. A hidden item is marked
  // with a circle; anything else is ringed while its row is hovered.
  const moveByName = Object.fromEntries(Object.values(moves).map((m) => [m.name, m.id]));
  // An item links to its page (tapping opens the item popover); a TM's move also opens its own popover.
  const itemName = (name) => {
    const it = itemsByName.get(name);
    const m = /^(TM|HM)\d\d (.+)$/.exec(name);
    if (it && m && moveByName[m[2]]) return `${Dex.itemLink(it, `${m[1]}${name.slice(2, 4)}`)} <a href="move.html?id=${moveByName[m[2]]}">${esc(m[2])}</a>`;
    if (it) return Dex.itemLink(it);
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
  // With a save, a renewable item is on the ground now, gone until the step counter fills, or up
  // for a new roll the next time you enter any area with renewable items (Dex.renewState).
  const steps = Dex.save?.renewSteps;
  const stepsLeft = steps == null ? null : Math.max(0, Dex.RENEW_STEPS - steps);
  const rowState = (it) => {
    const st = Dex.renewState(it);
    return st === "gone" ? "done picked" : st === "ready" ? "renew-ready" : st ? "" : got(it) ? "done picked" : "";
  };
  const itemTag = (it) => {
    const st = Dex.renewState(it);
    if (st === "here") return ' <span class="save-tag here" title="It\'s on the ground now. The next reshuffle can hide it again if you leave it.">On the ground</span>';
    if (st === "gone") return ' <span class="save-tag" title="Picked up, or it didn\'t show up last reshuffle">Gone for now</span>';
    if (st === "ready") return ` <span class="save-tag renew" title="Entering any area with renewable items rerolls them all">${it.renew}% chance it's back</span>`;
    return got(it) ? ' <span class="save-tag">Picked up</span>' : "";
  };
  // One line on the shared step counter, over a list that has renewable items.
  const renewLine = (f) => !Dex.save || !f.items.some((it) => it.renew) ? "" : `
    <p class="muted small renew-line">${steps == null ? "Re-upload your save to see when renewable items reshuffle." : stepsLeft
      ? `Renewable items reshuffle after <b>${stepsLeft.toLocaleString("en-US")}</b> more steps (${steps.toLocaleString("en-US")} of 1,500 walked), the next time you enter any area that has them.`
      : `<b class="renew-ready-text">Reshuffle ready.</b> The next time you enter any area with renewable items (walking in, or through a door), every one is hidden and each area rolls again. Items still on the ground can vanish too.`}</p>`;
  const pickups = (f) => !f.items.length ? "" : `
    <div class="list list-wide"><h3>Items on the ground</h3>${renewLine(f)}
    <div class="scroll"><table class="where-table area-table floor-table">
      <thead><tr><th>Item</th><th>How to get it</th></tr></thead>
      <tbody>${f.items.map((it) => `
        <tr${where(it)} class="${[it.hidden && "is-hidden", rowState(it)].filter(Boolean).join(" ")}">
          <td>${itemName(it.item)}${it.qty > 1 ? ` <span class="muted">×${it.qty}</span>` : ""}${itemTag(it)}</td>
          <td>${it.hidden ? `<span class="kind kind-hidden">Hidden</span>${it.renew ? ` ${renewTag(it)}` : ""} <span class="muted small">${it.underfoot ? "Press A while standing on it" : "Press A facing the spot"}</span>`
            : `<span class="muted">Item ball</span>`}</td>
        </tr>`).join("")}</tbody>
    </table></div></div>`;

  // A trainer's Pokémon: sprite and level (no caught/seen mark: you can't catch these).
  const partyMon = (id, lv) => `<a href="pokemon.html?id=${id}" title="${esc(mons[id].name)} Lv. ${lv}">
      <img src="sprites/front/${pad(id)}.png" alt="${esc(mons[id].name)}" width="40" height="40" loading="lazy"><span>${lv}</span></a>`;
  const trainerTable = (f) => !f.trainers.length ? "" : `
    <div class="list list-wide"><h3>Trainers</h3>
    <div class="scroll"><table class="where-table area-table floor-table trainer-table">
      <thead><tr><th>Trainer</th><th>Pokémon</th><th class="num">Prize</th></tr></thead>
      <tbody>${f.trainers.map((t) => {
        const info = data.trainers[t.id];
        return `
        <tr${where(t)}${beaten(t) ? ' class="done picked"' : ""}>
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
    f.items.forEach((it) => add(it, it.hidden, `${it.hidden ? "Hidden " : ""}${it.item}${it.qty > 1 ? ` ×${it.qty}` : ""}${it.renew ? ` (renews, ${it.renew}%)` : ""}`, Dex.save ? (it.renew ? Dex.renewState(it) !== "gone" : !got(it)) : null));
    f.trainers.forEach((t) => { const i = data.trainers[t.id]; add(t, false, `${i.class} ${i.name}`.trim(), Dex.save ? !beaten(t) : null); });
    f.shops.forEach((sh) => add(sh, false, "Shop"));
    f.gifts.forEach((g) => add(g, false, `${g.who}: ${g.item}`));
    f.tutors.forEach((t) => add(t, false, `${t.who}: ${moves[t.move]?.name ?? t.move}`));
    return [...spots.values()].map((s) => `<span class="mk${s.hidden ? (s.renew ? " mk-hidden mk-renew" : " mk-hidden") : ""}${s.tracked && !s.todo ? " mk-done" : ""}" data-x="${s.x}" data-y="${s.y}"
      title="${esc(s.titles.join(", "))}" style="left:${(s.x / f.w) * 100}%;top:${(s.y / f.h) * 100}%;width:${100 / f.w}%;height:${100 / f.h}%"></span>`).join("");
  };

  // Ways between this area's maps: the same number marks both ends of a staircase, ladder or hole.
  // Numbered in the order the maps are shown, top to bottom.
  const linkNo = new Map();
  for (const f of a.areas) {
    for (const l of [...(f.links || [])].sort((p, q) => p.y - q.y || p.x - q.x)) {
      if (!linkNo.has(l.n)) linkNo.set(l.n, linkNo.size + 1);
    }
  }
  const linkTitle = (l, n) => l.oneway ? `${n}: one way, down to ${n} on ${l.to.join(", ")}`
    : l.landing ? `${n}: where you land from ${n}` : `${n}: to ${n} on ${l.to.join(", ")}`;
  const linkMarkers = (f) => (a.areas.length > 1 ? f.links || [] : []).map((l) => {
    const n = linkNo.get(l.n);
    return `<button type="button" class="mk-link${l.oneway ? " oneway" : ""}" data-link="${n}" title="${esc(linkTitle(l, n))}"
      style="left:${((l.x + 0.5) / f.w) * 100}%;top:${((l.y + 0.5) / f.h) * 100}%">${l.oneway ? "↓" : ""}${n}</button>`;
  }).join("");

  // Ways out to other places: doors and cave mouths (a door icon) and map edges (an arrow and
  // the neighbour's name). Tapping one opens a card with where it leads and a link to that page.
  const door = '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2.5 11V1.5h7V11M1 11h10" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="7.6" cy="6.6" r="0.9" fill="currentColor"/></svg>';
  const arrow = { up: "▲", down: "▼", left: "◀", right: "▶" };
  const exitMarkers = (f, fi) => (f.exits || []).map((e, i) => !e.area && !e.map ? "" : `<button type="button" class="mk-exit${e.edge ? ` edge edge-${e.edge}` : ""}" data-f="${fi}" data-exit="${i}"
      aria-label="${esc(`To ${e.to}`)}" title="${esc(`To ${e.to}`)}" style="left:${((e.x + 0.5) / f.w) * 100}%;top:${((e.y + 0.5) / f.h) * 100}%">${e.edge
        ? `<span aria-hidden="true">${arrow[e.edge]}</span> ${esc(e.to)}` : door}</button>`).join("");
  const byId = Object.fromEntries(areas.map((x) => [x.id, x]));
  const exitCard = (e) => {
    const dest = e.area && byId[e.area];
    const how = e.edge ? `Walk off the ${{ up: "top", down: "bottom", left: "left", right: "right" }[e.edge]} edge of this map`
      : e.via ? `Through ${esc(e.via)}` : "";
    const go = dest ? `<a class="mp-link" href="area.html?id=${dest.id}${e.map && dest.areas.length > 1 ? `#map-${e.map}` : ""}">Go to ${esc(dest.name)} →</a>`
      : e.map ? `<button type="button" class="mp-link mp-jump" data-map="${esc(e.map)}">Show that map ↓</button>`
      : `<p class="mp-desc small muted">Nothing to catch, pick up or battle in there, so it has no map on this site.</p>`;
    return `<div class="mp-head"><b class="mp-name">${esc(e.to)}</b>
        <button type="button" class="mp-close" aria-label="Close">×</button></div>
      ${how ? `<p class="mp-desc small muted">${how}</p>` : ""}${go}`;
  };

  const floorTitle = (f) => f.name || (a.areas.length > 1 ? a.name : "");
  const floors = a.areas.map((f, fi) => `
    <section class="panel area-part floor" id="map-${esc(f.map)}">
      ${(() => {
        const toggle = /class="mk/.test(markers(f) + linkMarkers(f) + exitMarkers(f, fi))
          ? `<button type="button" class="fmap-toggle" aria-pressed="true" title="Show or hide the markers on this map">Markers: on</button>` : "";
        const title = floorTitle(f) ? `<h2>${esc(floorTitle(f))}</h2>` : "";
        return toggle ? `<div class="floor-head">${title || "<span></span>"}${toggle}</div>` : title;
      })()}
      <div class="floor-body">
        <figure class="fmap">
          <div class="fmap-scroll" style="width:min(100%, ${f.w * 32}px);aspect-ratio:${f.w}/${f.h}"><div class="fmap-inner">
            <img src="images/areas/${f.map}.png" alt="Map of ${esc(f.name || a.name)}" width="${f.w * 16}" height="${f.h * 16}" loading="lazy">
            ${markers(f)}${linkMarkers(f)}${exitMarkers(f, fi)}
          </div></div>
          ${a.areas.length > 1 && f.links?.length ? `<figcaption class="muted small"><span class="mk-link key">1</span> Stairs, ladders and holes: the same number on another map is where it leads${f.links.some((l) => l.oneway) ? " (↓ one way)" : ""}. Click one to jump there.</figcaption>` : ""}
          ${f.exits?.some((e) => e.area || e.map) ? `<figcaption class="muted small exit-key">${[f.exits.some((e) => !e.edge && (e.area || e.map)) && `<span class="mk-exit key">${door}</span> Door or entrance`,
            f.exits.some((e) => e.edge) && `<span class="mk-exit key edge">▲</span> Edge of the map`].filter(Boolean).join(" · ")}: tap one to see where it goes.</figcaption>` : ""}
          ${f.items.some((it) => it.hidden) ? `<figcaption class="muted small">${f.items.some((it) => it.hidden && !it.renew) ? `<span class="mk-key"></span> Hidden item` : ""}
            ${f.items.some((it) => it.renew) ? `<span class="mk-key mk-renew" title="Comes back: after you walk 1,500 steps, entering an area with renewable items can make it reappear"></span> Renewable hidden item` : ""}</figcaption>` : ""}
        </figure>
        <div class="floor-lists">
          ${(f.methods || []).map((m) => `<div class="list list-wide">${methodTable(m)}</div>`).join("")}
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
          <tr${Dex.saveDex(r.id) === "owned" ? ' class="caught"' : ""}>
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

  // A numbered way lights up its other end(s); clicking jumps there.
  const ends = (n) => root.querySelectorAll(`.mk-link[data-link="${n}"]`);
  root.addEventListener("mouseover", (e) => {
    const b = e.target.closest(".mk-link[data-link]");
    root.querySelectorAll(".mk-link.on").forEach((x) => x.classList.remove("on"));
    if (b) ends(b.dataset.link).forEach((x) => x.classList.add("on"));
  });
  root.addEventListener("click", (e) => {
    const b = e.target.closest(".mk-link[data-link]");
    if (!b) return;
    const all = [...ends(b.dataset.link)], fl = b.closest(".floor");
    const other = all.find((x) => x.closest(".floor") !== fl) || b;
    other.closest(".floor").scrollIntoView({ block: "start", behavior: "smooth" });
    setTimeout(() => {
      other.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
      all.forEach((x) => { x.classList.remove("flash"); void x.offsetWidth; x.classList.add("flash", "on"); });
    }, 350);
  });

  // Each map's toggle shows or hides everything drawn over it.
  root.addEventListener("click", (e) => {
    const t = e.target.closest(".fmap-toggle");
    if (!t) return;
    const on = t.getAttribute("aria-pressed") !== "true";
    t.setAttribute("aria-pressed", on);
    t.textContent = `Markers: ${on ? "on" : "off"}`;
    t.closest(".floor").querySelector(".fmap").classList.toggle("bare", !on);
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });

  // An exit opens a card naming where it leads, with a link to that place's page.
  root.addEventListener("click", (e) => {
    const b = e.target.closest(".mk-exit[data-exit]");
    if (!b) return;
    const x = a.areas[b.dataset.f].exits[b.dataset.exit];
    if (Dex.popover) return Dex.popover(b, x.to, exitCard(x));
    if (x.area) location.href = `area.html?id=${x.area}`;
  });
  document.addEventListener("click", (e) => {
    const j = e.target.closest(".mp-jump");
    if (!j) return;
    const fl = document.getElementById(`map-${j.dataset.map}`);
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    fl?.scrollIntoView({ block: "start", behavior: "smooth" });
  });
  // Arriving from another place's exit (#map-<Map>): show that map.
  if (location.hash.startsWith("#map-")) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({ block: "start" });

  Dex.wireRegionMap(root.querySelector(".rmap"), document.getElementById("map-label"));

  document.addEventListener("keydown", (e) => {
    if (e.target.closest("input, select, textarea") || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowLeft") location.href = `area.html?id=${prev.id}`;
    if (e.key === "ArrowRight") location.href = `area.html?id=${next.id}`;
  });
})();
