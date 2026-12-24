(async function () {
  const { esc, pad } = Dex;
  const root = document.getElementById("detail");
  const id = new URLSearchParams(location.search).get("id");

  const [moves, learners, list, inflicts, tms] = await Promise.all([
    Dex.json("data/moves.json"), Dex.json("data/move-learners.json"), Dex.json("data/pokemon.json"),
    Dex.movesStatuses(id), Dex.movesTMs(id),
  ]);
  const m = moves[id];
  if (!m) {
    root.innerHTML = `<p class="empty">No move with that name. <a href="moves.html">See all moves</a>.</p>`;
    return;
  }
  document.title = `${m.name} · FireRed & LeafGreen Pokédex`;
  const mons = Object.fromEntries(list.map((p) => [p.id, p]));
  const who = learners[m.id];

  const row = (label, value) => `<tr><th scope="row">${label}</th><td>${value}</td></tr>`;
  const flag = (label, code) => `${label}<span class="flag-code">(${code})</span>`;
  const yes = (b) => (b ? "Yes" : "No");
  const priority = m.priority > 0 ? `+${m.priority}` : String(m.priority);

  root.innerHTML = `
    <a class="back-link" href="moves.html">← All moves</a>
    <section class="move-hero">
      <h1>${esc(m.name)}</h1>
      <div class="pills">${Dex.typePill(m.type)} ${Dex.category(m.category)}</div>
      <p class="move-desc">${esc(m.description)}</p>
    </section>
    <div class="panels move-details${tms.length ? " has-tm" : ""}">
      <section class="panel">
        <h2>Details</h2>
        <table class="facts">
          ${row("Power", m.power > 1 ? m.power : m.power === 1 ? "Varies" : "—")}
          ${row("Accuracy", m.accuracy ? `${m.accuracy}%` : "—")}
          ${row("PP", `${m.pp} <span class="muted">(max ${Math.floor(m.pp * 1.6)} with PP Ups)</span>`)}
          ${m.effectChance ? row("Effect chance", `${m.effectChance}%`) : ""}
          ${inflicts.length ? row("Causes", `<div class="st-list">${inflicts.map((x) =>
            Dex.statusChip(x.status, Dex.chanceText(x.chance))).join("")}</div>${[...new Set(inflicts.map((x) => x.note).filter(Boolean))]
            .map((n) => `<div class="muted small">${esc(n)}</div>`).join("")}`) : ""}
          ${m.field ? row("Outside battle", esc(m.field)) : ""}
          ${row("Priority", priority)}
          ${row("Target", esc(m.target))}
          ${row(flag("Makes contact", "FLAG_MAKES_CONTACT"), yes(m.contact))}
          ${row(flag("Blocked by Protect", "FLAG_PROTECT_AFFECTED"), yes(m.protect))}
          ${row(flag("Reflected by Magic Coat", "FLAG_MAGIC_COAT_AFFECTED"), yes(m.magicCoat))}
          ${row(flag("Stolen by Snatch", "FLAG_SNATCH_AFFECTED"), yes(m.snatch))}
          ${row(flag("Copied by Mirror Move", "FLAG_MIRROR_MOVE_AFFECTED"), yes(m.mirrorMove))}
          ${row(flag("King's Rock can flinch", "FLAG_KINGS_ROCK_AFFECTED"), yes(m.kingsRock))}
        </table>
        <p class="muted note">${m.category === "Status" ? "Status moves deal no direct damage."
          : `In FireRed and LeafGreen every ${m.type}-type move is ${m.category.toLowerCase()}: it uses ${m.category === "Physical" ? "Attack and Defense" : "Sp. Atk and Sp. Def"}.`}</p>
      </section>
    ${tms.map((it) => {
      const where = Dex.itemWhere(it, mons);
      const inBag = Dex.save && (Dex.saveHasItem(it.name) || (it.key && Dex.saveHasItem(it.key)));
      return `<section class="panel move-tm">
        <h2>Where to get ${esc(it.name)}</h2>
        <div class="tm-head">
          <img class="item-icon" src="${Dex.itemIcon(it.id)}" alt="" width="32" height="32">
          ${Dex.itemLink(it, it.key || it.name)}
          ${inBag ? '<span class="save-tag">In bag</span>' : ""}
          <span class="muted small">${it.category === "HM" ? "Reusable" : "Breaks after one use"}</span>
        </div>
        ${it.note ? `<p>${esc(it.note)}</p>` : ""}
        ${where.map(([title, html]) => `<h3>${title}</h3>${html}`).join("")}
        ${!where.length && !it.note ? `<p class="muted">Nothing in FireRed or LeafGreen gives it out.</p>` : ""}
      </section>`;
    }).join("")}
    </div>
    <section class="panel learners">
      <div class="threats-head">
        <h2>Pokémon that learn it</h2>
        <div class="dex-toggle small" role="group" aria-label="Which Pokémon to list">
          <button type="button" data-dex="kanto">Kanto</button>
          <button type="button" data-dex="national">National</button>
        </div>
      </div>
      <div id="groups"></div>
    </section>`;

  const groups = [
    ["By level up", who.levelUp.map(([id, lv]) => [id, `Lv. ${lv}`]).sort((a, b) => a[0] - b[0])],
    ["By TM/HM", who.tmhm.map(([id, label]) => [id, label])],
    [`By move tutor <a class="small" href="tutors.html#tutor-${m.id}">Where's the tutor?</a>`, who.tutor.map((id) => [id, ""])],
    ["As an egg move", who.egg.map((id) => [id, ""])],
  ];
  const box = document.getElementById("groups");
  const buttons = document.querySelectorAll(".learners .dex-toggle button");
  let dex = Dex.getDex();

  function draw() {
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.dex === dex)));
    let any = false;
    box.innerHTML = groups.map(([title, entries]) => {
      // One card per Pokémon; level-up moves learned at several levels list them all.
      const byId = new Map();
      for (const [id, note] of entries) {
        if (dex === "kanto" && !mons[id].kanto) continue;
        byId.set(id, byId.has(id) && note ? `${byId.get(id)}, ${note.replace("Lv. ", "")}` : note);
      }
      if (!byId.size) return "";
      any = true;
      return `<h3>${title} <span class="muted">(${byId.size})</span></h3>
        <ul class="threats">${[...byId].map(([id, note]) => Dex.monCard(mons[id], esc(note))).join("")}</ul>`;
    }).join("");
    if (!any) box.innerHTML = `<p class="muted">No ${dex === "kanto" ? "Kanto " : ""}Pokémon learn it.</p>`;
  }
  buttons.forEach((b) => b.addEventListener("click", () => { dex = b.dataset.dex; Dex.setDex(dex); draw(); }));
  draw();
})();
