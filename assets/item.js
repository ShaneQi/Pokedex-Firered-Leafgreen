(async function () {
  const { esc } = Dex;
  const root = document.getElementById("detail");
  const id = new URLSearchParams(location.search).get("id");

  const [items, moves, list] = await Promise.all([Dex.items(), Dex.json("data/moves.json"), Dex.json("data/pokemon.json")]);
  const it = items.find((x) => x.id === id);
  if (!it) {
    root.innerHTML = `<p class="empty">No item with that name. <a href="items.html">See all items</a>.</p>`;
    return;
  }
  document.title = `${it.name} · FireRed & LeafGreen Pokédex`;
  const mons = Object.fromEntries(list.map((p) => [p.id, p]));
  const mv = it.move && moves[it.move];

  const row = (label, value) => `<tr><th scope="row">${label}</th><td>${value}</td></tr>`;
  const place = (x) => `<a href="area.html?id=${x.area}">${esc(x.place)}</a>${x.floor ? ` <span class="muted">${esc(x.floor)}</span>` : ""}`;
  const table = (head, rows) => `<div class="scroll"><table class="moves-table item-where">
    <thead><tr>${head.map((h) => `<th${h.startsWith("#") ? ' class="num"' : ""}>${h.replace("#", "")}</th>`).join("")}</tr></thead>
    <tbody>${rows.join("")}</tbody></table></div>`;
  const inBag = Dex.save && (Dex.saveHasItem(it.name) || (it.key && Dex.saveHasItem(it.key)));

  const sections = [];
  if (it.shops) sections.push(["Buy", table(["Where", "#Price"], it.shops.map((s) =>
    `<tr><td>${place(s)}${s.vending ? ' <span class="muted small">(vending machine)</span>' : ""}</td><td class="num">${Dex.money(s.vending || it.price)}</td></tr>`))]);
  if (it.found) sections.push(["Find", table(["Where", "How"], it.found.map((x) =>
    `<tr><td>${place(x)}</td><td>${x.hidden ? "Hidden" : "Item ball"}${x.qty > 1 ? ` ×${x.qty}` : ""}${x.renew ? ` <span class="muted small">(comes back, ${x.renew}%)</span>` : ""}</td></tr>`))]);
  if (it.gifts) sections.push(["Gift", table(["Where", "From"], it.gifts.map((g) =>
    `<tr><td>${place(g)}</td><td>${g.who ? esc(g.who) : '<span class="muted">Story event</span>'}${g.for ? ` <span class="muted small">for ${esc(g.for)}</span>` : ""}</td></tr>`))]);
  if (it.prizes) sections.push(["Game Corner prize", table(["Where", "#Coins"], it.prizes.map((p) =>
    `<tr><td>${place(p)}</td><td class="num">${p.coins.toLocaleString("en-US")}</td></tr>`))]);
  if (it.wild) sections.push(["Held by wild Pokémon", `<ul class="threats">${it.wild.map((w) => Dex.monCard(mons[w.id], `${w.chance}% held`)).join("")}</ul>`]);

  const evolves = it.evolves ? `<section class="panel item-section">
      <h2>Evolution</h2>
      <ul class="threats">${it.evolves.map((e) => Dex.monCard(mons[e.to], `${esc(mons[e.from].name)}, ${e.trade ? "traded holding it" : "use it"}`)).join("")}</ul>
    </section>` : "";

  root.innerHTML = `
    <a class="back-link" href="items.html">← All items</a>
    <section class="move-hero item-hero">
      <img class="item-icon big" src="${Dex.itemIcon(it.id)}" alt="" width="48" height="48">
      <div>
        <h1>${esc(it.name)}</h1>
        <div class="pills"><span class="item-kind">${esc(it.category)}</span>${inBag ? ' <span class="save-tag">In bag</span>' : ""}</div>
      </div>
      <p class="move-desc">${esc(it.description)}</p>
    </section>
    <div class="panels move-details">
      <section class="panel">
        <h2>Details</h2>
        <table class="facts">
          ${row("Pocket", esc(it.pocket))}
          ${mv ? row("Teaches", `<a href="move.html?id=${mv.id}">${esc(mv.name)}</a> ${Dex.typePill(mv.type)} ${Dex.category(mv.category)}`) : ""}
          ${row("Price", it.price ? Dex.money(it.price) : '<span class="muted">Not sold</span>')}
          ${row("Sells for", it.price ? Dex.money(it.price / 2) : '<span class="muted">Can\'t be sold</span>')}
          ${it.hold ? row("When held", esc(it.hold)) : ""}
        </table>
        ${it.category === "HM" ? `<p class="muted note">HMs can be used again and again, and their moves can't be forgotten in the usual way: only the Move Deleter in Fuchsia City removes them.</p>`
          : it.category === "TM" ? `<p class="muted note">A TM breaks after one use, so buy or win another to teach it again.</p>` : ""}
      </section>
    </div>
    <section class="panel item-section">
      <h2>Where to get it</h2>
      ${it.note ? `<p>${esc(it.note)}</p>` : ""}
      ${sections.map(([title, html]) => `<h3>${title}</h3>${html}`).join("")}
      ${!sections.length && !it.note ? `<p class="muted">Nothing in FireRed or LeafGreen gives it out: it's in the game's data, shared with Ruby and Sapphire.</p>` : ""}
    </section>
    ${evolves}`;
})();
