// The Natures page: every nature, the nature grid, berries, and the save's Pokémon by nature.
(async function () {
  const { esc } = Dex;
  // Natures: the row raises a stat, the column lowers one (pret gNatureStatTable order).
  const NATURES = ["Hardy", "Lonely", "Brave", "Adamant", "Naughty", "Bold", "Docile", "Relaxed", "Impish", "Lax",
    "Timid", "Hasty", "Serious", "Jolly", "Naive", "Modest", "Mild", "Quiet", "Bashful", "Rash",
    "Calm", "Gentle", "Sassy", "Careful", "Quirky"];
  const STATS = ["Attack", "Defense", "Speed", "Sp. Atk", "Sp. Def"];
  // Flavor of each stat, and the berry that confuses a nature disliking it (pret sPokeblockFlavorCompatibilityTable).
  const FLAVOR = ["Spicy", "Sour", "Sweet", "Dry", "Bitter"];
  const BERRY = [["figy-berry", "Figy Berry"], ["iapapa-berry", "Iapapa Berry"], ["mago-berry", "Mago Berry"],
    ["wiki-berry", "Wiki Berry"], ["aguav-berry", "Aguav Berry"]];
  const berry = (j) => `<a class="item-link" href="${Dex.itemUrl(BERRY[j][0])}">${BERRY[j][1]}</a>`;
  const up = (i) => `<span class="nat-up">▲ ${STATS[i]}</span>`;
  const down = (j) => `<span class="nat-down">▼ ${STATS[j]}</span>`;

  document.getElementById("nature-grid").innerHTML = `
    <thead><tr><th class="corner"><span>+10% ↓</span><span>−10% →</span></th>${STATS.map((s) => `<th>${s}</th>`).join("")}</tr></thead>
    <tbody>${STATS.map((u, i) => `<tr><th scope="row">${u}</th>${STATS.map((d, j) =>
      `<td class="${i === j ? "muted" : ""}" title="${i === j ? "No change" : `+${u}, −${d}`}">${NATURES[i * 5 + j]}</td>`).join("")}</tr>`).join("")}</tbody>`;

  document.getElementById("nature-berry-table").innerHTML = `
    <thead><tr><th>Berry</th><th>Flavor</th><th>Confuses natures that lower</th><th>Those natures</th></tr></thead>
    <tbody>${STATS.map((st, j) => `<tr><td>${berry(j)}</td><td>${FLAVOR[j]}</td><td>${down(j)}</td>
      <td>${STATS.map((_, i) => i).filter((i) => i !== j).map((i) => NATURES[i * 5 + j]).join(", ")}</td></tr>`).join("")}</tbody>`;

  // The save's Pokémon, grouped by nature (party first, then boxes).
  const own = {};
  const saved = Dex.saveMons().filter(({ mon }) => !mon.egg && mon.species);
  let names = {};
  if (saved.length) {
    names = Object.fromEntries((await Dex.json("data/pokemon.json")).map((p) => [p.id, p.name]));
    for (const x of saved) (own[x.mon.nature] ??= []).push(x);
    const note = document.getElementById("nature-save-note");
    note.hidden = false;
    note.textContent = `Your Pokémon column: the ${saved.length} Pokémon in your save's party and boxes.`;
  }
  const mine = (n) => (own[n] || []).map(({ mon, where }) => {
    const name = names[mon.species] || "";
    const label = `${mon.nickname || name}${mon.nickname && mon.nickname.toLowerCase() !== name.toLowerCase() ? ` (${name})` : ""}, Lv. ${mon.level} · ${where}`;
    return `<a href="pokemon.html?id=${mon.species}" title="${esc(label)}"${where === "Party" ? ' class="in-party"' : ""}><img src="sprites/front/${Dex.pad(mon.species)}.png" alt="${esc(label)}" width="40" height="40" loading="lazy"></a>`;
  }).join("") || '<span class="muted">—</span>';

  const order = NATURES.map((n, k) => k).sort((a, b) => NATURES[a].localeCompare(NATURES[b]));
  document.getElementById("nature-list-table").innerHTML = `
    <thead><tr><th>Nature</th><th>Raises</th><th>Lowers</th><th>Confused by</th>${saved.length ? "<th>Your Pokémon</th>" : ""}</tr></thead>
    <tbody>${order.map((k) => {
      const i = Math.floor(k / 5), j = k % 5, neutral = i === j;
      return `<tr${neutral ? ' class="nat-neutral"' : ""}><th scope="row">${NATURES[k]}</th>
        <td>${neutral ? '<span class="muted">Nothing</span>' : up(i)}</td>
        <td>${neutral ? '<span class="muted">Nothing</span>' : down(j)}</td>
        <td>${neutral ? '<span class="muted">No berry</span>' : berry(j)}</td>
        ${saved.length ? `<td class="nat-mine">${mine(NATURES[k])}</td>` : ""}</tr>`;
    }).join("")}</tbody>`;
})();
