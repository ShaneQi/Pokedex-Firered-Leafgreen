// Badges: the eight Gym badges, their leaders and what each badge does (data/badges.json from scripts/badge_data.py).
(async function () {
  const { esc } = Dex;
  const [badges, moves, mons, items] = await Promise.all([Dex.json("data/badges.json"), Dex.json("data/moves.json"),
    Dex.json("data/pokemon.json"), Dex.items()]);
  const name = Object.fromEntries(mons.map((p) => [p.id, p.name]));
  const types = Object.fromEntries(mons.map((p) => [p.id, p.types]));
  const item = Object.fromEntries(items.map((it) => [it.id, it]));
  const s = Dex.save;
  const got = (b) => !!s?.badges?.[b.n - 1];
  const moveLink = (id) => `<a href="move.html?id=${id}">${esc(moves[id]?.name ?? id)}</a>`;
  const itemLink = (id) => item[id] ? Dex.itemLink(item[id]) : esc(id);
  const hmItem = (move) => items.find((it) => it.category === "HM" && it.move === move);
  const gymUrl = (b) => `area.html?id=${b.area}#map-${b.gym}`;
  const tag = (b) => got(b) ? ' <span class="save-tag">Got it</span>' : "";

  if (s) {
    const n = badges.filter(got).length;
    const obey = [...badges].reverse().find((b) => got(b) && b.obey)?.obey ?? 10;
    const el = document.getElementById("badge-progress");
    el.hidden = false;
    el.innerHTML = `You have <b>${n} of 8</b> badges. Traded Pokémon obey you ${obey >= 100 ? "at any level" : `up to level ${obey}`}.`;
  }

  document.getElementById("badge-table").innerHTML = `
    <thead><tr><th>Badge</th><th>Gym</th><th>Outside battle</th><th>In battle</th><th>Traded Pokémon obey</th></tr></thead>
    <tbody>${badges.map((b) => {
      const hm = b.hm && hmItem(b.hm);
      return `<tr${got(b) ? ' class="picked"' : ""}>
        <th scope="row"><a href="#badge-${b.id}"><span class="badge-num">${b.n}</span>${esc(b.name)}</a>${tag(b)}</th>
        <td data-label="Gym">${esc(b.leaderName)} · ${Dex.typePill(b.type)}<div class="muted small">${esc(b.city)}</div></td>
        <td data-label="Outside battle">${hm ? `Use ${moveLink(b.hm)} <span class="muted small">(${Dex.itemLink(hm)})</span>` : '<span class="muted">—</span>'}</td>
        <td data-label="In battle">${b.boost.length ? b.boost.map((x) => `<span class="nat-up">▲ ${x}</span>`).join(" ") + ' <span class="muted small">×1.1</span>' : '<span class="muted">—</span>'}</td>
        <td data-label="Traded Pokémon obey">${b.obey ? (b.obey >= 100 ? "<b>All levels</b>" : `Up to Lv. <b>${b.obey}</b>`) : '<span class="muted">—</span>'}</td></tr>`;
    }).join("")}</tbody>`;

  document.getElementById("badge-gyms").innerHTML = badges.map((b) => {
    const beaten = s && Dex.saveFlag(b.flag);
    return `<section class="panel badge-gym${got(b) ? " got" : ""}" id="badge-${b.id}">
      <h2><span class="badge-num">${b.n}</span>${esc(b.name)}${tag(b)}</h2>
      <div class="gym-head">
        <img class="npc" src="images/npcs/${b.gfx}.png" alt="" loading="lazy">
        <div>
          <div><b>${esc(b.leaderName)}</b>, ${Dex.typePill(b.type)} Gym in <a href="${gymUrl(b)}">${esc(b.city)}</a>${beaten ? ' <span class="save-tag">Beaten</span>' : ""}</div>
          <div class="muted small">Prize ₽${(b.money ?? 0).toLocaleString()} · Gives ${itemLink(b.tm)}${item[b.tm]?.move ? ` (${moveLink(item[b.tm].move)})` : ""}${b.items.length ? ` · Uses ${b.items.map(itemLink).join(", ")}` : ""}</div>
        </div>
      </div>
      <ul class="gym-party">${b.party.map((m) => `<li>
        <a href="pokemon.html?id=${m.species}"><img src="sprites/front/${Dex.pad(m.species)}.png" alt="" width="64" height="64" loading="lazy"></a>
        <div><a class="name" href="pokemon.html?id=${m.species}">${esc(name[m.species])}</a> <span class="muted">Lv. ${m.level}</span>
          <div class="mon-types">${(types[m.species] || []).map(Dex.typePill).join("")}</div>
          ${m.item ? `<div class="muted small">Holds ${itemLink(m.item)}</div>` : ""}
          <ul class="small mon-moves">${m.moves.map((id) => `<li>${moveLink(id)}</li>`).join("")}</ul></div></li>`).join("")}</ul>
    </section>`;
  }).join("");
  // The hash may point into the cards drawn just now.
  const t = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (t && t.closest("#badge-gyms")) t.scrollIntoView({ block: "start" });
})();
