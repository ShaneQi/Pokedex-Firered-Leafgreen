// The Status tab: every status condition, from data/statuses.json (scripts/status_data.py).
(async function () {
  const { esc } = Dex;
  const [list, moves, itemsByName] = await Promise.all([Dex.statuses(), Dex.json("data/moves.json"), Dex.itemsByName()]);
  const itemName = (name) => { const it = itemsByName.get(name); return it ? Dex.itemLink(it) : esc(name); };
  const groups = [
    ["major", "Status conditions", "A Pokémon can have only one of these at a time. They stay after battle until healed, and show next to its HP bar."],
    ["volatile", "Battle conditions", "These come on top of a status condition and end when the Pokémon switches out or the battle ends."],
  ];

  document.getElementById("status-toc").innerHTML = groups.map(([kind, title]) => `
    <nav class="toc" aria-label="${title}"><span class="toc-label">${title}</span>${list.filter((s) => s.kind === kind)
      .map((s) => `<a href="#${s.id}">${esc(s.name)}</a>`).join("")}</nav>`).join("");

  // A move that hits always causes it when the chance is 100; a status move's chance is its accuracy.
  const chance = (r, m) => r.chance < 100 ? `${r.chance}%` : m.category === "Status" && m.accuracy ? `${m.accuracy}%` : "Always";
  const moveRows = (rows, withChance) => `<div class="scroll"><table class="where-table status-moves">
    <thead><tr><th>Move</th><th>Type</th>${withChance ? `<th class="num">Chance</th>` : ""}<th>Note</th></tr></thead>
    <tbody>${rows.map((r) => {
      const m = moves[r.id];
      return `<tr><td><a href="move.html?id=${m.id}">${esc(m.name)}</a></td><td>${Dex.typePill(m.type)}</td>
        ${withChance ? `<td class="num">${chance(r, m)}</td>` : ""}<td class="small">${esc(r.note || "")}</td></tr>`;
    }).join("")}</tbody></table></div>`;

  const card = (s) => {
    const items = s.items.filter((i) => i.found);
    return `<section class="panel status-card" id="${s.id}">
      <h2>${s.abbr ? `<span class="st st-major st-${s.id}">${s.abbr}</span> ` : ""}${esc(s.name)}</h2>
      <p class="status-summary">${esc(s.summary)}</p>
      <ul>${s.effects.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>
      ${s.immune.length ? `<p><b>Can't get it:</b> ${esc(s.immune.join(", "))}.</p>` : ""}
      ${s.moves.length ? `<h3>Moves that cause it <span class="muted">(${s.moves.length})</span></h3>
        <p class="muted small">The chance when the move hits; for a status move, its accuracy.</p>${moveRows(s.moves, true)}` : ""}
      ${s.related.length ? `<h3>Other moves</h3>${moveRows(s.related, false)}` : ""}
      ${s.abilities.length ? `<h3>Abilities</h3><ul class="status-abilities">${s.abilities.map((a) =>
        `<li><b>${esc(a.name)}</b>: ${esc(a.text)}</li>`).join("")}</ul>` : ""}
      ${items.length ? `<h3>Items</h3><ul class="status-abilities">${items.map((i) =>
        `<li><b>${itemName(i.name)}</b>: ${esc(i.how)}</li>`).join("")}</ul>` : ""}
    </section>`;
  };

  document.getElementById("status-list").innerHTML = groups.map(([kind, title, note]) => `
    <h2 class="status-group">${title}</h2><p class="muted">${note}</p>
    ${list.filter((s) => s.kind === kind).map(card).join("")}`).join("");

  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
})();
