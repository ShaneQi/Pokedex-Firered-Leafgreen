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

  // A wild or other Pokémon row: green when caught; data-v marks a one-version row so the
  // FireRed/LeafGreen filter can hide it, data-id lets the counts be redone after filtering.
  const rowAttrs = (r) => `${Dex.saveDex(r.id) === "owned" ? ' class="caught"' : ""} data-id="${r.id}"${
    r.versions.length === 1 ? ` data-v="${r.versions[0]}"` : ""}`;
  // Which version's Pokémon to show: "FR", "LG" or "" (both), remembered across areas.
  let version = localStorage.getItem("areaVersion") || "";
  const prizeMons = a.areas.flatMap((f) => (f.prizes || []).flatMap((c) => c.prizes.filter((r) => r.id)));
  const allRows = [...a.areas.flatMap((f) => (f.methods || []).flatMap((m) => m.mons)), ...a.special, ...prizeMons];
  const hasExclusive = allRows.some((r) => r.versions.length === 1);
  const shows = (r) => !version || r.versions.includes(version);

  // Every encounter method folds; Surfing and fishing start collapsed, the rest open.
  const COLLAPSED = new Set(["Surfing", "Old Rod", "Good Rod", "Super Rod"]);
  // With save progress shown, a method starts open once the save can use it, and collapsed until then:
  // a rod in the bag or PC; Surf and Rock Smash need their HM and the badge that allows them outside battle.
  const badge = (n) => !!Dex.save?.badges?.[n - 1];
  const UNLOCKED = {
    "Old Rod": () => Dex.saveHasItem("Old Rod"),
    "Good Rod": () => Dex.saveHasItem("Good Rod"),
    "Super Rod": () => Dex.saveHasItem("Super Rod"),
    "Surfing": () => Dex.saveHasItem("HM03 Surf") && badge(5), // Soul Badge
    "Rock Smash": () => Dex.saveHasItem("HM06 Rock Smash") && badge(6), // Marsh Badge
  };
  const startsOpen = (method) => Dex.save && UNLOCKED[method] ? UNLOCKED[method]() : !COLLAPSED.has(method);
  // Heading count: "2/4 caught" with a save, else "4 Pokémon" (distinct species).
  const methodCount = (m) => {
    return `<span class="method-count muted small">${countText(m.mons)}</span>`;
  };
  const countText = (rows) => {
    const [got, all] = Dex.saveCaught(rows.filter(shows).map((r) => r.id));
    return Dex.save ? `${got}/${all} caught` : `${all} Pokémon`;
  };
  const methodTable = (m) => `
    <details class="method-fold" data-method="${esc(m.method)}"${startsOpen(m.method) ? " open" : ""}>
      <summary><h3 class="method-h">${esc(m.method)} ${methodCount(m)}</h3></summary>
      ${methodRows(m)}
    </details>`;
  const methodRows = (m) => `
    <div class="scroll"><table class="where-table area-table">
      <thead><tr><th>Pokémon</th><th class="num">Lv.</th><th class="num">Chance</th></tr></thead>
      <tbody>${m.mons.map((r) => `
        <tr${rowAttrs(r)}>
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
  // With a save, a renewable item is on the ground now, gone (on the map you saved on: you've walked
  // in already), or hidden elsewhere with a chance to be back when you walk in.
  const rowState = (it, f) => {
    const st = Dex.renewState(it, f.map);
    return st === "gone" ? "done picked" : st === "chance" ? "renew-ready" : st ? "" : got(it) ? "done picked" : "";
  };
  const itemTag = (it, f) => {
    const st = Dex.renewState(it, f.map);
    if (st === "here") return ' <span class="save-tag here" title="It\'s on the ground now">On the ground</span>';
    if (st === "gone") return ' <span class="save-tag" title="You saved here, so this area already rolled: it\'s picked up or didn\'t spawn. Leave and come back for a new chance">Gone · you\'re here</span>';
    if (st === "chance") return ` <span class="save-tag renew" title="Picked up or not spawned. Walking in can bring it back">${it.renew}% chance it's there</span>`;
    return got(it) ? ' <span class="save-tag">Picked up</span>' : "";
  };
  const pickups = (f) => !f.items.length ? "" : `
    <div class="list list-wide"><h3>Items on the ground</h3>
    <div class="scroll"><table class="where-table area-table floor-table">
      <thead><tr><th>Item</th><th>How to get it</th></tr></thead>
      <tbody>${f.items.map((it) => `
        <tr${where(it)} class="${[it.hidden && "is-hidden", rowState(it, f)].filter(Boolean).join(" ")}">
          <td>${itemName(it.item)}${it.qty > 1 ? ` <span class="muted">×${it.qty}</span>` : ""}${itemTag(it, f)}</td>
          <td>${it.hidden ? `<span class="kind kind-hidden">Hidden</span>${it.renew ? ` ${renewTag(it)}` : ""} ${it.underfoot ? ` <span class="kind kind-itemfinder">Itemfinder</span> <span class="muted small">Stand on the spot and use the ${itemName("Itemfinder")} from your bag. Pressing A finds nothing</span>`
              : ` <span class="muted small">Press A facing the spot</span>`}`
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

  // Game Corner prize counters: one clerk each for Pokémon, TMs and items, priced in coins. A row only
  // in one version gets data-v, so the FireRed/LeafGreen filter can hide it.
  const PRIZE_TITLE = { "Pokémon": "Prizes: Pokémon", TMs: "Prizes: TMs", Items: "Prizes: items" };
  const coinCase = itemsByName.get("Coin Case");
  const prizeTable = (f) => (f.prizes || []).map((c, i) => `
    <div class="list${c.kind === "Pokémon" ? " list-wide" : ""}"><h3>${esc(PRIZE_TITLE[c.kind] || "Prizes")}</h3>
    <div class="scroll"><table class="where-table area-table floor-table">
      <thead><tr${where(c)}><th>Prize</th>${c.kind === "Pokémon" ? '<th class="num">Lv.</th>' : ""}<th class="num">Coins</th></tr></thead>
      <tbody>${c.prizes.map((r) => r.id ? `
        <tr${where(c)}${rowAttrs(r)}><td>${mon(r.id, r.versions)}</td><td class="num">${r.level ?? ""}</td><td class="num">${r.coins.toLocaleString("en-US")}</td></tr>` : `
        <tr${where(c)}${r.versions.length === 1 ? ` data-v="${r.versions[0]}"` : ""}><td>${itemName(r.item)}${ver(r.versions)}</td><td class="num">${r.coins.toLocaleString("en-US")}</td></tr>`).join("")}</tbody>
    </table></div>
    ${i === 0 ? `<p class="muted small">Swap coins for prizes here, as many times as you like. You need the ${coinCase ? Dex.itemLink(coinCase) : "Coin Case"} to hold coins.</p>` : ""}</div>`).join("");

  // With an imported save, a gift is received once its flag is set, or (have) while the item is in the bag or PC.
  // tracked: the save can tell either way.
  const received = (g) => !!Dex.save && (got(g) || (!!g.have && Dex.saveHasItem(g.item)));
  const tracked = (g) => g.flag != null || !!g.have;
  const giftTable = (f) => !f.gifts.length ? "" : `
    <div class="list"><h3>Items you're given</h3>
    <div class="scroll"><table class="where-table area-table floor-table">
      <thead><tr><th>Item</th><th>From</th></tr></thead>
      <tbody>${f.gifts.map((g) => `<tr${where(g)}${received(g) ? ' class="done picked"' : ""}><td>${itemName(g.item)}${received(g) ? ' <span class="save-tag">Received</span>' : ""}</td><td>${g.who ? esc(g.who) : '<span class="muted">Story event</span>'}</td></tr>`).join("")}</tbody>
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
    // ball: an item ball stands there, drawn into the map image (grayed out once it's picked up).
    const add = (o, hidden, title, todo = null, ball = false) => {
      if (o.x == null) return;
      const k = `${o.x},${o.y}`;
      const s = spots.get(k) || { x: o.x, y: o.y, hidden: false, renew: false, ball: false, titles: [], tracked: false, todo: false };
      s.hidden ||= hidden; s.renew ||= !!o.renew; s.ball ||= ball; s.titles.push(title);
      if (todo !== null) { s.tracked = true; s.todo ||= todo; }
      spots.set(k, s);
    };
    f.items.forEach((it) => add(it, it.hidden, `${it.hidden ? "Hidden " : ""}${it.item}${it.qty > 1 ? ` ×${it.qty}` : ""}${it.renew ? ` (renews, ${it.renew}%)` : ""}`, Dex.save ? (it.renew ? Dex.renewState(it, f.map) !== "gone" : !got(it)) : null, !it.hidden));
    f.trainers.forEach((t) => { const i = data.trainers[t.id]; add(t, false, `${i.class} ${i.name}`.trim(), Dex.save ? !beaten(t) : null); });
    f.shops.forEach((sh) => add(sh, false, "Shop"));
    (f.prizes || []).forEach((c) => add(c, false, `Prize clerk: ${c.kind}`));
    f.gifts.forEach((g) => add(g, false, `${g.who}: ${g.item}`, Dex.save && tracked(g) ? !received(g) : null));
    f.tutors.forEach((t) => add(t, false, `${t.who}: ${moves[t.move]?.name ?? t.move}`));
    return [...spots.values()].map((s) => `<span class="mk${s.hidden ? (s.renew ? " mk-hidden mk-renew" : " mk-hidden") : ""}${s.ball ? " mk-ball" : ""}${s.tracked && !s.todo ? " mk-done" : ""}" data-x="${s.x}" data-y="${s.y}"
      title="${esc(s.titles.join(", "))}" style="left:${(s.x / f.w) * 100}%;top:${(s.y / f.h) * 100}%;width:${100 / f.w}%;height:${100 / f.h}%"></span>`).join("");
  };

  // Walls you can't see in the game (the Fuchsia Gym): each tile hatched, with an outline round
  // each run of them, drawn under the markers. The data lists them only for maps where that's the puzzle.
  const wallLayer = (f, fi) => {
    if (!f.walls?.length) return "";
    const on = new Set(f.walls.map(([x, y]) => `${x},${y}`));
    const wall = (x, y) => on.has(`${x},${y}`);
    let edges = "";
    for (const [x, y] of f.walls) {
      if (!wall(x, y - 1)) edges += `M${x} ${y}h1`;
      if (!wall(x, y + 1)) edges += `M${x} ${y + 1}h1`;
      if (!wall(x - 1, y)) edges += `M${x} ${y}v1`;
      if (!wall(x + 1, y)) edges += `M${x + 1} ${y}v1`;
    }
    return `<svg class="fmap-walls" viewBox="0 0 ${f.w} ${f.h}" preserveAspectRatio="none" aria-hidden="true">
      <defs><pattern id="wall-hatch-${fi}" width="0.35" height="0.35" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="0.35" height="0.35" fill="rgba(255,45,85,0.25)"/><rect width="0.12" height="0.35" fill="rgba(255,45,85,0.85)"/></pattern></defs>
      <path d="${f.walls.map(([x, y]) => `M${x} ${y}h1v1h-1z`).join("")}" fill="url(#wall-hatch-${fi})"/>
      <path d="${edges}" fill="none" stroke="#ff2d55" stroke-width="0.12" stroke-linecap="square"/>
    </svg>`;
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

  // Warp tiles that send you to another spot on the same map (the Saffron Gym's teleporters, Silph Co's
  // pads): both ends of a pair share a letter, lettered top to bottom. A one-way tile gets ↓ and its landing spot.
  const padsOf = (f) => (f.pads || []).map((p) => {
    const [a, b] = (p.a[1] - p.b[1] || p.a[0] - p.b[0]) <= 0 || p.oneway ? [p.a, p.b] : [p.b, p.a];
    return { a, b, oneway: !!p.oneway };
  }).sort((p, q) => p.a[1] - q.a[1] || p.a[0] - q.a[0]).map((p, i) => ({ ...p, id: String.fromCharCode(65 + i) }));
  const padMarkers = (f, fi) => padsOf(f).flatMap((p) => [[p.a, p.oneway ? "↓" : "", p.oneway ? `${p.id}: warp tile, one way to ${p.id}` : `${p.id}: warp tile, takes you to the other ${p.id}`],
    [p.b, "", p.oneway ? `${p.id}: where warp tile ${p.id} lands you` : `${p.id}: warp tile, takes you to the other ${p.id}`]]
    // A tile on the map's left or right edge (half the Saffron Gym's) keeps its marker inside the map.
    .map(([[x, y], pre, title]) => `<button type="button" class="mk-pad${x === 0 ? " at-left" : x === f.w - 1 ? " at-right" : ""}" data-pad="${fi}-${p.id}" title="${esc(title)}" aria-label="${esc(title)}"
      style="left:${(x === 0 ? 0 : x === f.w - 1 ? 1 : (x + 0.5) / f.w) * 100}%;top:${((y + 0.5) / f.h) * 100}%">${pre}${p.id}</button>`)).join("");

  // Statue switches and the gates they work (the Pokémon Mansion). Every statue flips one shared switch, so
  // each one opens the gates that start closed and closes the ones that start open, on every floor. The map
  // image is drawn with the switch off; tapping a switch flips what the gate markers show on all floors.
  const switchIcon = '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M4 2.6a4 4 0 1 0 4 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M6 1v4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  const gateTitle = (g) => g.closed ? "Gate: closed with the switch off, open with it on" : "Gate: open with the switch off, closed with it on";
  const gateMarkers = (f, fi) => !f.gates?.length ? "" : f.gates.map((g) => `<span class="mk-gate ${g.closed ? "start-closed" : "start-open"}" data-gate="${fi}"
      title="${gateTitle(g)}" style="left:${(g.x / f.w) * 100}%;top:${(g.y / f.h) * 100}%;width:${(g.w / f.w) * 100}%;height:${(g.h / f.h) * 100}%"></span>`).join("")
    + (f.switches || []).map(([x, y]) => `<button type="button" class="mk-switch" data-switch="${fi}" aria-pressed="false"
      title="Statue switch: flips every gate in the mansion" aria-label="Statue switch: flips every gate in the mansion"
      style="left:${((x + 0.5) / f.w) * 100}%;top:${((y + 0.5) / f.h) * 100}%">${switchIcon}</button>`).join("");
  const switchState = (on) => on ? "Shown: switch on (the statues' eyes turn red)." : "Shown: switch off, as you first find the mansion.";

  // Other Pokémon (gifts, trades, one-time battles): each spot shows the Pokémon's sprite, or the first one's and
  // how many more. Tapping it opens a card. With a save, a spot fades once everything there is done.
  const spotDone = (s) => !!Dex.save && s.flag != null && Dex.saveFlag(s.flag);
  const isPick = (r) => /\bpick (one|it)\b/i.test(r.note || ""); // one of several: taking one rules out the rest
  const taken = (r, s) => spotDone(s) || (isPick(r) && a.special.some((o) => isPick(o) && o.spots.some(spotDone)));
  const TAKEN = { Trade: "Traded", Buy: "Bought", Battle: "Battled", Event: "Battled" };
  const takenTag = (r, s) => taken(r, s) ? ` <span class="save-tag">${isPick(r) ? "Picked one" : TAKEN[r.kind] || "Received"}</span>` : "";
  const monSpots = (f) => {
    const spots = new Map();
    for (const r of a.special) {
      for (const s of shows(r) ? r.spots.filter((x) => x.map === f.map) : []) {
        const k = `${s.x},${s.y}`;
        spots.set(k, spots.get(k) || { x: s.x, y: s.y, here: [] });
        spots.get(k).here.push({ r, s });
      }
    }
    return [...spots.values()];
  };
  const hasMons = (f) => a.special.some((r) => r.spots.some((s) => s.map === f.map));
  const monIcon = (id) => `<img src="sprites/front/${pad(id)}.png" alt="" width="28" height="28">`;
  // Kept inside the map when the spot is right on its edge.
  const inside = (pct) => `clamp(13px, ${pct}%, calc(100% - 13px))`;
  const monMarkers = (f, fi) => monSpots(f).map(({ x, y, here }) => {
    const ids = [...new Set(here.map((h) => h.r.id))];
    const label = ids.map((n) => mons[n].name).join(", ");
    const lifted = f.items.some((it) => it.hidden && it.x === x && it.y === y);
    return `<button type="button" class="mk-mon${here.every((h) => taken(h.r, h.s)) ? " mk-done" : ""}${lifted ? " lifted" : ""}" data-mon="${fi}" data-x="${x}" data-y="${y}" title="${esc(label)}" aria-label="${esc(label)}"
      style="left:${inside(((x + 0.5) / f.w) * 100)};top:${inside(((y + 0.5) / f.h) * 100)}"><span class="mk-face">${monIcon(ids[0])}</span>${ids.length > 1 ? `<b>+${ids.length - 1}</b>` : ""}</button>`;
  }).join("");
  const monLevel = (r) => r.level ? `Lv. ${r.level}` : r.kind === "Trade" ? "Same level as yours" : "";
  const monCard = (here) => `<div class="mp-head"><b class="mp-name">Other Pokémon</b>
      <button type="button" class="mp-close" aria-label="Close">×</button></div>
    <div class="mp-mons">${here.map(({ r, s }) => `<div class="mp-mon">${mon(r.id, r.versions)}
      <div class="small"><span class="kind kind-${r.kind.toLowerCase()}">${esc(r.kind)}</span>${takenTag(r, s)}
        <span class="muted">${esc([monLevel(r), r.note].filter(Boolean).join(" · "))}</span></div></div>`).join("")}</div>`;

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

  // Where the save stands: a line in the hero (a link to that area, or to the floor when it's here)
  // and a tag on this area's floor you're on.
  const here = Dex.saveWhere(areas);
  const hereLine = !here ? "" : here.area === a
    ? `<div class="you-here small">${Dex.hereIcon} You saved here${here.place ? `: ${here.floor && a.areas.length > 1 ? `<a href="${here.href}">${esc(here.place)}</a>` : esc(here.place)}` : ""}</div>`
    : `<div class="you-here small">${Dex.hereIcon} You saved in <a href="${here.href}">${esc(here.area.name)}${here.place ? ` · ${esc(here.place)}` : ""}</a></div>`;
  const hereTag = (f) => here?.floor === f ? ` <span class="here-tag">You're here</span>` : "";
  const floorTitle = (f) => f.name || (a.areas.length > 1 ? a.name : "");
  const floors = a.areas.map((f, fi) => `
    <section class="panel area-part floor" id="map-${esc(f.map)}">
      ${(() => {
        const toggle = f.walls?.length || /class="mk/.test(markers(f) + linkMarkers(f) + padMarkers(f, fi) + gateMarkers(f, fi) + exitMarkers(f, fi)) || hasMons(f)
          ? `<button type="button" class="fmap-toggle" aria-pressed="true" title="Show or hide the markers on this map">Markers: on</button>` : "";
        const title = floorTitle(f) ? `<h2>${esc(floorTitle(f))}${hereTag(f)}</h2>` : "";
        return toggle ? `<div class="floor-head">${title || "<span></span>"}${toggle}</div>` : title;
      })()}
      <div class="floor-body">
        <figure class="fmap">
          <div class="fmap-scroll" style="width:min(100%, ${f.w * 32}px);aspect-ratio:${f.w}/${f.h}"><div class="fmap-inner">
            <img src="images/areas/${f.map}.png" alt="Map of ${esc(f.name || a.name)}" width="${f.w * 16}" height="${f.h * 16}" loading="lazy">
            ${wallLayer(f, fi)}${gateMarkers(f, fi)}${markers(f)}${linkMarkers(f)}${padMarkers(f, fi)}${exitMarkers(f, fi)}${hasMons(f) ? `<div class="mk-mons" data-f="${fi}"></div>` : ""}
          </div></div>
          ${hasMons(f) ? `<figcaption class="muted small"><span class="mk-mon key"><span class="mk-face">${monIcon(monSpots(f)[0]?.here[0].r.id ?? a.special[0].id)}</span></span> Gift, trade or one-time Pokémon: tap one for details.</figcaption>` : ""}
          ${f.walls?.length ? `<figcaption class="muted small"><span class="wall-key"></span> Invisible wall: looks like floor in the game, but you can't walk through it.</figcaption>` : ""}
          ${f.gates?.length ? `<figcaption class="muted small switch-key"><span><span class="mk-switch key">${switchIcon}</span> Statue switch: all the mansion's statues work one switch.
            Press any of them and every <span class="gate-key start-closed"></span> closed gate opens and every <span class="gate-key start-open"></span> open one closes, on every floor.
            Tap a switch to flip it. <span class="switch-state">${switchState(false)}</span></span></figcaption>` : ""}
          ${f.pads?.length ? `<figcaption class="muted small"><span class="mk-pad key">A</span> Warp tile: step on it and you come out on the other tile with the same letter${f.pads.some((p) => p.oneway) ? " (↓ one way)" : ""}. Tap one to light up both.</figcaption>` : ""}
          ${a.areas.length > 1 && f.links?.length ? `<figcaption class="muted small"><span class="mk-link key">1</span> Stairs, ladders and holes: the same number on another map is where it leads${f.links.some((l) => l.oneway) ? " (↓ one way)" : ""}. Click one to jump there.</figcaption>` : ""}
          ${f.exits?.some((e) => e.area || e.map) ? `<figcaption class="muted small exit-key">${[f.exits.some((e) => !e.edge && (e.area || e.map)) && `<span class="mk-exit key">${door}</span> Door or entrance`,
            f.exits.some((e) => e.edge) && `<span class="mk-exit key edge">▲</span> Edge of the map`].filter(Boolean).join(" · ")}: tap one to see where it goes.</figcaption>` : ""}
          ${f.items.some((it) => it.hidden) ? `<figcaption class="muted small">${f.items.some((it) => it.hidden && !it.renew) ? `<span class="mk-key"></span> Hidden item` : ""}
            ${f.items.some((it) => it.renew) ? `<span class="mk-key mk-renew" title="Comes back: after you walk 1,500 steps, entering an area with renewable items can make it reappear"></span> Renewable hidden item` : ""}</figcaption>` : ""}
        </figure>
        <div class="floor-lists">
          ${(f.methods || []).map((m) => `<div class="list list-wide">${methodTable(m)}</div>`).join("")}
          ${pickups(f)}${trainerTable(f)}${giftTable(f)}${shopTable(f)}${prizeTable(f)}${tutorTable(f)}
          ${!f.methods?.length && !f.items.length && !f.trainers.length && !f.gifts.length && !f.shops.length && !f.prizes?.length && !f.tutors.length
            ? `<p class="muted">${hasMons(f) ? `Just the Pokémon on the map, listed under <a href="#other-pokemon">Other Pokémon here</a>.`
              : f.links?.length > 1 ? "Just a way through to the other maps." : "Nothing to pick up or battle here."}</p>` : ""}
        </div>
      </div>
    </section>`).join("");

  const special = !a.special.length ? "" : `
    <section class="panel area-part" id="other-pokemon">
      <h2>Other Pokémon here</h2>
      <div class="scroll"><table class="where-table area-table">
        <thead><tr><th>Pokémon</th><th>How</th><th class="num">Lv.</th></tr></thead>
        <tbody>${a.special.map((r) => `
          <tr${rowAttrs(r)}>
            <td>${mon(r.id, r.versions)}</td>
            <td><span class="kind kind-${r.kind.toLowerCase()}">${esc(r.kind)}</span>
              <div class="muted small">${esc(r.place)}${r.note ? ` · ${esc(r.note)}` : ""}</div>
              <button type="button" class="mp-link small show-spot" data-id="${r.id}" data-spots="${r.spots.map((s) => `${s.map},${s.x},${s.y}`).join(" ")}">Show on map ↑</button></td>
            <td class="num">${r.level ?? (r.kind === "Trade" ? "Same as yours" : "")}</td>
          </tr>`).join("")}</tbody>
      </table></div>
    </section>`;

  // The region map this area is on, with it highlighted; other places with pages are links.
  const byName = Object.fromEntries(areas.map((x) => [x.name, x]));
  // Kept in the game's order, so a shared cell opens its town or route (see Dex.regionMap).
  const places = data.places.filter((pl) => pl.key === a.map.key)
    .map((pl) => pl.name === a.name ? { name: a.name, cells: a.map.cells }
      : { ...pl, href: byName[pl.name] ? `area.html?id=${byName[pl.name].id}` : null });
  if (!places.some((pl) => pl.name === a.name)) places.push({ name: a.name, cells: a.map.cells });
  const mapName = data.maps.find((m) => m.key === a.map.key).name;

  const prog = Dex.save ? Dex.areaProgress(a, data.trainers) : null;
  // Species in this area for the picked version (wild encounters and "Other Pokémon here").
  const monIds = () => a.mons.filter((id) => allRows.some((r) => r.id === id && shows(r)));
  const caughtNow = () => (Dex.save && a.mons.length ? Dex.saveCaught(monIds()) : null);
  const count = (k) => a.areas.reduce((n, f) => n + f[k].length, 0);
  const summaryText = () => [[monIds().length, "Pokémon"], [count("items"), "items"], [count("trainers"), "trainers"], [count("gifts"), "gifts"]]
    .filter(([n]) => n).map(([n, w]) => `${n} ${n === 1 ? w.replace(/s$/, "") : w}`).join(" · ") || "Nothing to catch";
  const saveLine = () => {
    if (!prog) return "";
    const line = Dex.saveCounts([[...(caughtNow() || [0, 0]), "Pokémon caught"], [...prog.items, "items picked up"], [...prog.trainers, "trainers beaten"]]);
    return line ? `In your save: ${line}` : "";
  };
  const verBtn = (v, label) => `<button type="button" data-ver="${v}" aria-pressed="${version === v}">${label}</button>`;
  root.innerHTML = `
    <section class="area-hero">
      <div>
        <h1>${esc(a.name)}</h1>
        <div class="muted">${esc(a.island && a.island !== a.name ? `${a.island}, Sevii Islands` : a.island ? "Sevii Islands" : a.region === "Kanto" ? "Kanto" : a.region)}
          · <span id="area-summary">${summaryText()}</span></div>
        <div class="muted small">${esc(a.chapter)}</div>
        ${saveLine() ? `<div class="save-state save-seen" id="area-save">${saveLine()}</div>` : ""}
        ${hereLine}
        ${hasExclusive ? `<div class="ver-filter"><span class="muted small">Version</span>
          <div class="dex-toggle small" role="group" aria-label="Game version">
            ${verBtn("", "Both")}${verBtn("FR", "FireRed")}${verBtn("LG", "LeafGreen")}</div></div>` : ""}
      </div>
      <figure class="area-map">
        ${Dex.regionMap({ key: a.map.key, places, current: a.name })}
        <figcaption class="muted small"><span id="map-label" data-default="${esc(a.name)} on the ${esc(mapName)} map">${esc(a.name)} on the ${esc(mapName)} map</span></figcaption>
      </figure>
    </section>
    ${floors}
    ${special}
    ${a.areas.some((f) => f.methods?.length) ? `<p class="muted note">Chance is the share of encounters with that method in that area. Prize money is what you win at full price.</p>` : ""}`;

  // The "On this page" outline (common.js) lists the maps (each floor's h2) and Other Pokémon here. With one map
  // there's nothing to jump between, so it goes.
  if (a.areas.length < 2) Dex.hideOutline?.();

  // The version filter hides the other version's rows and redoes every count.
  const applyVersion = () => {
    root.dataset.ver = version;
    root.querySelectorAll(".ver-filter button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.ver === version));
    root.querySelectorAll("details.method-fold[data-method]").forEach((d) => {
      const fl = d.closest(".floor");
      const f = a.areas[[...root.querySelectorAll(".floor")].indexOf(fl)];
      const m = f?.methods?.find((x) => x.method === d.dataset.method);
      if (!m) return;
      d.querySelector(".method-count").textContent = countText(m.mons);
      d.closest(".list").hidden = !m.mons.some(shows);
    });
    root.querySelectorAll(".mk-mons").forEach((el) => { el.innerHTML = monMarkers(a.areas[el.dataset.f], el.dataset.f); });
    const sum = root.querySelector("#area-summary");
    if (sum) sum.textContent = summaryText();
    const sv = root.querySelector("#area-save");
    if (sv) sv.textContent = saveLine();
  };
  root.querySelector(".ver-filter")?.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-ver]");
    if (!b) return;
    version = b.dataset.ver;
    version ? localStorage.setItem("areaVersion", version) : localStorage.removeItem("areaVersion");
    applyVersion();
  });
  applyVersion();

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

  // A warp tile lights up its other end on hover; tapping flashes both (and brings the other one into view).
  const padEnds = (id) => root.querySelectorAll(`.mk-pad[data-pad="${id}"]`);
  root.addEventListener("mouseover", (e) => {
    const b = e.target.closest(".mk-pad[data-pad]");
    root.querySelectorAll(".mk-pad.on").forEach((x) => x.classList.remove("on"));
    if (b) padEnds(b.dataset.pad).forEach((x) => x.classList.add("on"));
  });
  root.addEventListener("click", (e) => {
    const b = e.target.closest(".mk-pad[data-pad]");
    if (!b) return;
    root.querySelectorAll(".mk-pad.on").forEach((x) => x.classList.remove("on"));
    const all = [...padEnds(b.dataset.pad)];
    all.find((x) => x !== b)?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
    all.forEach((x) => { x.classList.remove("flash"); void x.offsetWidth; x.classList.add("flash", "on"); });
  });

  // A statue switch rings this floor's gates on hover; tapping flips the switch for every floor (they share it)
  // and flashes the gates here. Tapping a gate flashes this floor's switches.
  const flash = (els) => els.forEach((x) => { x.classList.remove("flash"); void x.offsetWidth; x.classList.add("flash"); });
  root.addEventListener("mouseover", (e) => {
    const b = e.target.closest(".mk-switch[data-switch]");
    root.querySelectorAll(".mk-gate.on").forEach((x) => x.classList.remove("on"));
    if (b) root.querySelectorAll(`.mk-gate[data-gate="${b.dataset.switch}"]`).forEach((x) => x.classList.add("on"));
  });
  root.addEventListener("click", (e) => {
    const b = e.target.closest(".mk-switch[data-switch]"), g = e.target.closest(".mk-gate[data-gate]");
    if (b) {
      const on = root.classList.toggle("switch-on");
      root.querySelectorAll(".mk-switch[data-switch]").forEach((x) => x.setAttribute("aria-pressed", on));
      root.querySelectorAll(".switch-state").forEach((x) => { x.textContent = switchState(on); });
      flash(root.querySelectorAll(`.mk-gate[data-gate="${b.dataset.switch}"]`));
    } else if (g) {
      const sw = [...root.querySelectorAll(`.mk-switch[data-switch="${g.dataset.gate}"]`)];
      sw[0]?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
      flash(sw);
    }
  });

  // A Pokémon's mark opens its card; "Show on map" in the list below scrolls up to its mark(s) and flashes them.
  root.addEventListener("click", (e) => {
    const b = e.target.closest(".mk-mon[data-mon]"), show = e.target.closest(".show-spot");
    if (b) {
      const at = monSpots(a.areas[b.dataset.mon]).find((s) => s.x === +b.dataset.x && s.y === +b.dataset.y);
      if (Dex.popover) Dex.popover(b, b.title, monCard(at.here));
      else location.href = `pokemon.html?id=${at.here[0].r.id}`;
    } else if (show) {
      const marks = show.dataset.spots.split(" ").map((s) => {
        const [map, x, y] = s.split(",");
        return document.getElementById(`map-${map}`)?.querySelector(`.mk-mon[data-x="${x}"][data-y="${y}"]`);
      }).filter(Boolean);
      if (!marks.length) return;
      const fl = marks[0].closest(".floor");
      if (fl.querySelector(".fmap.bare")) fl.querySelector(".fmap-toggle").click();
      (marks.length > 1 ? fl.querySelector(".fmap-scroll") : marks[0]).scrollIntoView({ block: "center", behavior: "smooth" });
      flash(marks);
    }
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
