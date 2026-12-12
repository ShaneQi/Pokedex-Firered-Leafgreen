// Tutors tab: every move tutor (data/tutors.json from scripts/tutor_data.py), what it teaches and who can learn it.
// Save marks: a tutor's FLAG_TUTOR_* is set once it has taught; your own Pokémon that can learn each move.
(async function () {
  const { esc, pad } = Dex;
  const [data, moves, learners, list, items] = await Promise.all([Dex.json("data/tutors.json"), Dex.json("data/moves.json"),
    Dex.json("data/move-learners.json"), Dex.json("data/pokemon.json"), Dex.items()]);
  const { tutors, reminder } = data;
  const mons = Object.fromEntries(list.map((p) => [p.id, p]));
  const item = Object.fromEntries(items.map((it) => [it.id, it]));
  const s = Dex.save;
  const taught = (t) => Dex.saveFlag(t.flag);
  const placeUrl = (t) => `area.html?id=${t.area}${t.floor ? `#map-${t.floor}` : ""}`;
  const itemLink = (x) => (x.id && item[x.id] ? Dex.itemLink(item[x.id], x.name) : esc(x.name));
  // Who can learn it: the Cape Brink moves are one species each; the rest come from tutor learnsets.
  const who = (t) => (t.only ? [t.only] : learners[t.move].tutor.filter((id) => mons[id]));
  const needs = (t) => t.only
    ? `First in party: ${esc(mons[t.only].name)} with max friendship`
    : t.item ? `Bring a ${itemLink(t.item)} (she keeps it)` : "";
  const tag = (t) => (!s ? "" : taught(t) ? ' <span class="save-tag">Taught</span>' : ' <span class="save-tag seen">Not used yet</span>');

  if (s) {
    const regular = tutors.filter((t) => !t.only), cape = tutors.filter((t) => t.only);
    const el = document.getElementById("tutor-progress");
    el.hidden = false;
    el.innerHTML = `You've used <b>${regular.filter(taught).length} of ${regular.length}</b> tutors, and
      <b>${cape.filter(taught).length} of ${cape.length}</b> Cape Brink moves.`;
  }

  // Your Pokémon (party first, then boxes) that can learn the move and don't know it yet.
  const yours = (t) => {
    if (!s || taught(t)) return ""; // a tutor that has taught never teaches again
    const can = new Set(who(t));
    const found = Dex.saveMons().filter(({ mon }) => !mon.egg && can.has(mon.species) && !mon.moves.includes(t.move));
    if (!found.length) return `<p class="muted small tutor-yours">None of your Pokémon can learn it right now.</p>`;
    return `<div class="tutor-yours"><span class="small"><b>Your Pokémon that can learn it</b>
        <span class="muted">(${found.length}, highlighted ones are in your party)</span></span>
      <div class="nat-mine">${found.map(({ mon, where }) => {
        const label = `${mon.nickname || mons[mon.species].name}, Lv. ${mon.level} (${where})` +
          (t.only ? ` · friendship ${mon.friendship ?? "?"}/255` : "");
        return `<a href="pokemon.html?id=${mon.species}" title="${esc(label)}"${where === "Party" ? ' class="in-party"' : ""}><img src="sprites/front/${pad(mon.species)}.png" alt="${esc(label)}" width="40" height="40" loading="lazy"></a>`;
      }).join("")}</div>
      ${t.only ? found.filter(({ where }) => where === "Party").map(({ mon }) =>
        `<div class="small">${esc(mon.nickname || mons[mon.species].name)}: ♥ ${mon.friendship ?? "?"}/255${mon.friendship === 255 ? " (ready)" : ""}</div>`).join("") : ""}
    </div>`;
  };

  const moveFacts = (m) => `${Dex.typePill(m.type)} ${Dex.category(m.category)}
    <span class="muted small">Power ${Dex.power(m)} · Acc. ${Dex.accuracy(m)} · PP ${m.pp}</span>`;

  let dex = Dex.getDex();
  const table = document.getElementById("tutor-table");
  const cards = document.getElementById("tutor-cards");
  const buttons = document.querySelectorAll("#tutor-summary .dex-toggle button");
  const shown = (ids) => (dex === "kanto" ? ids.filter((id) => mons[id].kanto) : ids);

  function draw() {
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.dex === dex)));
    table.innerHTML = `
      <thead><tr><th>Move</th><th>Type</th><th>Cat.</th><th class="num">Power</th><th class="num">Acc.</th><th class="num">PP</th><th>Where</th><th>Needs</th><th class="num">Can learn</th></tr></thead>
      <tbody>${tutors.map((t) => {
        const m = moves[t.move];
        return `<tr${s && taught(t) ? ' class="picked"' : ""}>
          <th scope="row"><a href="#tutor-${t.move}">${esc(m.name)}</a>${tag(t)}</th>
          <td data-label="Type">${Dex.typePill(m.type)}</td>
          <td class="t-stat">${Dex.category(m.category)}</td>
          <td class="num t-stat">${Dex.power(m)}</td><td class="num t-stat">${Dex.accuracy(m)}</td><td class="num t-stat">${m.pp}</td>
          <td class="t-stats small">${Dex.category(m.category)} <span class="muted">Power</span> ${Dex.power(m)} <span class="muted">· Acc.</span> ${Dex.accuracy(m)} <span class="muted">· PP</span> ${m.pp}</td>
          <td data-label="Where"><a href="${placeUrl(t)}">${esc(t.place)}</a></td>
          <td data-label="Needs"${needs(t) ? "" : ' class="none"'}>${needs(t) || '<span class="muted">—</span>'}</td>
          <td data-label="Can learn" class="num">${shown(who(t)).length}</td></tr>`;
      }).join("")}</tbody>`;

    cards.innerHTML = tutors.map((t) => {
      const m = moves[t.move];
      const ids = shown(who(t));
      return `<section class="panel tutor-card${s && taught(t) ? " got" : ""}" id="tutor-${t.move}">
        <h2>${esc(m.name)}${tag(t)}</h2>
        <div class="gym-head">
          ${t.npc ? `<img class="npc" src="images/npcs/${t.npc}.png" alt="" loading="lazy">` : ""}
          <div>
            <div>${moveFacts(m)} <a class="small" href="move.html?id=${t.move}">Move details</a></div>
            <div class="small"><a href="${placeUrl(t)}">${esc(t.place)}</a>
              ${needs(t) ? `<span class="muted">· Needs: ${needs(t)}</span>` : ""}</div>
          </div>
        </div>
        <p class="muted small tutor-desc">${esc(m.description)}</p>
        ${yours(t)}
        <details class="tutor-learners"${t.only ? " open" : ""}>
          <summary>Pokémon that can learn it <span class="muted">(${ids.length})</span></summary>
          ${ids.length ? `<ul class="threats">${ids.map((id) => Dex.monCard(mons[id], s ? Dex.saveTag(id) : "")).join("")}</ul>`
            : `<p class="muted">No ${dex === "kanto" ? "Kanto " : ""}Pokémon can learn it.</p>`}
        </details>
      </section>`;
    }).join("");
  }
  buttons.forEach((b) => b.addEventListener("click", () => { dex = b.dataset.dex; Dex.setDex(dex); draw(); }));
  draw();

  const cost = reminder.cost.map((c) => `${c.count > 1 ? `${c.count} ` : "one "}${itemLink(c)}${c.count > 1 ? "s" : ""}`).join(" or ");
  document.getElementById("reminder-text").innerHTML = `Not a tutor, but close: the Move Maniac in
    <a href="area.html?id=${reminder.area}">Two Island</a> reminds a Pokémon of a level-up move it forgot or skipped,
    for ${cost}. Unlike the tutors, he does it as often as you like.`;

  // The hash may point into the cards drawn just now.
  const target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (target && target.closest("#tutor-cards")) target.scrollIntoView({ block: "start" });
})();
