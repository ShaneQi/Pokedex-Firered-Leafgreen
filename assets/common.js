// Shared helpers for all pages.
const Dex = {
  pad: (n) => String(n).padStart(3, "0"),
  esc: (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`),
  json: (url) => fetch(url).then((r) => r.json()),

  // Kanto/National choice, shared by every page.
  getDex() {
    try { return JSON.parse(sessionStorage.getItem("grid") || "{}").dex === "national" ? "national" : "kanto"; }
    catch { return "kanto"; }
  },
  setDex(dex) {
    try {
      const g = JSON.parse(sessionStorage.getItem("grid") || "{}");
      sessionStorage.setItem("grid", JSON.stringify({ ...g, dex }));
    } catch {}
  },

  typeText: (t) => `<span class="type-${t.toLowerCase()}">${t}</span>`,
  typePill: (t) => `<span class="pill type-bg-${t.toLowerCase()}">${t}</span>`,
  category: (c) => `<span class="cat cat-${c.toLowerCase()}">${c}</span>`,
  power: (m) => (m.power > 1 ? m.power : m.power === 1 ? `<span class="muted" title="Varies or fixed damage">—</span>` : "—"),
  accuracy: (m) => (m.accuracy ? `${m.accuracy}%` : "—"),

  // A table row for a move; `lead` is an optional first cell (level, TM number…).
  moveRow(m, lead) {
    return `<tr>
      ${lead === undefined ? "" : `<td class="lead">${lead}</td>`}
      <td class="mv-name"><a href="move.html?id=${m.id}">${Dex.esc(m.name)}</a></td>
      <td>${Dex.typePill(m.type)}</td>
      <td>${Dex.category(m.category)}</td>
      <td class="num">${Dex.power(m)}</td>
      <td class="num">${Dex.accuracy(m)}</td>
      <td class="num">${m.pp}</td>
    </tr>`;
  },
  moveHead(lead) {
    return `<thead><tr>${lead ? `<th class="lead">${lead}</th>` : ""}<th>Move</th><th>Type</th><th>Cat.</th>
      <th class="num">Power</th><th class="num">Acc.</th><th class="num">PP</th></tr></thead>`;
  },

  // A FireRed/LeafGreen tag for things only in one version; nothing when in both.
  ver: (v) => v.length === 2 ? "" : v[0] === "FR"
    ? ' <span class="ver fr" title="FireRed only">FireRed</span>'
    : ' <span class="ver lg" title="LeafGreen only">LeafGreen</span>',
  levels: (lo, hi) => (lo === hi ? String(lo) : `${lo}–${hi}`),

  // Small Pokémon cards (sprite, name, a note line) linking to their pages.
  monCard(p, note = "") {
    return `<li><a href="pokemon.html?id=${p.id}">
      <img src="sprites/front/${Dex.pad(p.id)}.png" alt="" width="64" height="64" loading="lazy">
      <span class="t-name">${Dex.esc(p.name)}</span>
      ${note ? `<span class="t-how muted">${note}</span>` : ""}
    </a></li>`;
  },
};
