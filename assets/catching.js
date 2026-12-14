// The Catching page: how catching works, a catch chance calculator, the ball table and Safari Zone odds.
// The maths follows Cmd_handleballthrow in pret/pokefirered (src/battle_script_commands.c), integer steps included.
(async function () {
  const { esc, pad } = Dex;
  const [list, items] = await Promise.all([Dex.json("data/pokemon.json"), Dex.items()]);
  const byId = Object.fromEntries(items.map((it) => [it.id, it]));

  // Ball bonus ×10, as the game stores it. ctx: {types, level, turns, caught}.
  const BALLS = [
    { id: "master-ball", bonus: "Always catches", mult: () => null },
    { id: "ultra-ball", bonus: "×2", mult: () => 20 },
    { id: "great-ball", bonus: "×1.5", mult: () => 15 },
    { id: "poke-ball", bonus: "×1", mult: () => 10 },
    { id: "safari-ball", bonus: "×1.5, Safari Zone only", mult: () => 15, safari: true },
    { id: "net-ball", bonus: "×3 on Water and Bug types, otherwise ×1",
      mult: (c) => (c.types.includes("Water") || c.types.includes("Bug") ? 30 : 10) },
    { id: "nest-ball", bonus: "(40 − level) ÷ 10, at least ×1 (better the lower its level)",
      mult: (c) => (c.level < 40 ? Math.max(10, 40 - c.level) : 10) },
    { id: "repeat-ball", bonus: "×3 on species you've caught before, otherwise ×1", mult: (c) => (c.caught ? 30 : 10) },
    { id: "timer-ball", bonus: "(turns passed + 10) ÷ 10, up to ×4", mult: (c) => Math.min(40, c.turns + 10) },
    { id: "dive-ball", bonus: "×3.5 underwater, otherwise ×1 (always ×1 here)", mult: () => 10 },
    { id: "luxury-ball", bonus: "×1 (makes it friendlier faster)", mult: () => 10 },
    { id: "premier-ball", bonus: "×1", mult: () => 10 },
  ].filter((b) => byId[b.id]);
  const obtainable = (b) => byId[b.id].obtainable !== false;

  // Catch value (before the 255 check) and the chance a throw catches.
  function catchValue(rate, mult, maxHP, hp, status) {
    let a = Math.floor((rate * mult) / 10);
    a = Math.floor((a * (maxHP * 3 - hp * 2)) / (3 * maxHP));
    if (status === 2) a *= 2;
    if (status === 1.5) a = Math.floor((a * 15) / 10);
    return a;
  }
  function chance(a) {
    if (a > 254) return { a, shake: null, p: 1 };
    if (a <= 0) return { a, shake: 0, p: 0 };
    const b = Math.floor(1048560 / Math.floor(Math.sqrt(Math.floor(Math.sqrt(Math.floor(16711680 / a))))));
    return { a, shake: b, p: Math.pow(Math.min(b, 65536) / 65536, 4) };
  }
  const pct = (p) => (p >= 1 ? "100%" : p <= 0 ? "0%" : p < 0.001 ? "<0.1%" : p >= 0.995 ? `${(p * 100).toFixed(1)}%`
    : `${(p * 100).toFixed(p < 0.1 ? 1 : 0)}%`);
  // Throws needed on average, and to be 90% sure.
  const throws = (p) => (p >= 1 ? "1" : p <= 0 ? "—" : `${(1 / p).toFixed(1)}`);
  const sure90 = (p) => (p >= 1 ? "1" : p <= 0 ? "—" : String(Math.ceil(Math.log(0.1) / Math.log(1 - p))));

  // Ball table: bonus and how to get each ball.
  document.getElementById("ball-table").innerHTML = `
    <thead><tr><th>Ball</th><th>Bonus</th><th>How to get it</th></tr></thead>
    <tbody>${BALLS.map((b) => {
      const it = byId[b.id];
      const ways = obtainable(b) ? Dex.itemWays(it).map(([k, v]) => `<b>${k}</b>: ${esc(v)}`).join("<br>")
        : '<span class="muted">Not in FireRed/LeafGreen</span>';
      return `<tr><td class="ball-cell"><img src="${Dex.itemIcon(b.id)}" alt="" width="24" height="24">${Dex.itemLink(it)}</td>
        <td>${b.bonus}</td><td class="small">${ways || '<span class="muted">—</span>'}</td></tr>`;
    }).join("")}</tbody>`;

  // ----- Calculator -----
  const q = new URLSearchParams(location.search);
  let recent = [];
  try { recent = JSON.parse(localStorage.getItem("recentPokemon") || "[]"); } catch { /* ignore */ }
  let id = Number(q.get("id")) || recent[0] || 1;
  if (!list.some((m) => m.id === id)) id = 1;
  let mon = null, hpFrac = 1;
  const $ = (s) => document.getElementById(s);
  const levelIn = $("cf-level"), hpIn = $("cf-hp"), statusIn = $("cf-status"), turnsIn = $("cf-turns"), caughtIn = $("cf-caught");

  const maxHPOf = () => {
    const L = Math.min(100, Math.max(1, Number(levelIn.value) || 1));
    // Average IVs (15), no EVs: wild Pokémon have random IVs, and the HP ratio is what matters.
    return mon.id === 292 ? 1 : Math.floor(((2 * mon.stats.HP + 15) * L) / 100) + L + 10;
  };

  async function load(n) {
    id = n;
    mon = await Dex.json(`data/pokemon/${pad(n)}.json`);
    const wild = [...(mon.where?.wild || []).flatMap((w) => w.levels || []),
      ...(mon.where?.special || []).filter((w) => w.kind === "Battle" && w.level).map((w) => w.level)];
    levelIn.value = wild.length ? Math.min(...wild) : 5;
    const st = Dex.saveDex(n);
    caughtIn.checked = st === "owned";
    hpFrac = 1;
    history.replaceState(null, "", `?id=${n}${location.hash}`);
    head();
    render();
    safari();
  }

  function head() {
    const st = Dex.saveDex(mon.id);
    const save = st ? ` <span class="save-tag${st === "owned" ? "" : " seen"}">${{ owned: "Caught", seen: "Seen", unseen: "Not seen" }[st]}</span>` : "";
    $("catch-mon").innerHTML = `
      <a href="pokemon.html?id=${mon.id}"><img src="sprites/front/${pad(mon.id)}.png" alt="" width="64" height="64"></a>
      <div class="catch-mon-info">
        <div><a href="pokemon.html?id=${mon.id}" class="catch-mon-name">${esc(mon.name)}</a> <span class="muted">#${pad(mon.id)}</span>${save}</div>
        <div class="pills">${mon.types.map((t) => Dex.typeLink(t)).join("")}</div>
        <div class="small">Catch rate <b>${mon.catchRate}</b> <span class="muted">of 255</span></div>
        <div class="cmp-pick">
          <input type="search" placeholder="Another Pokémon…" aria-label="Pokémon to catch" autocomplete="off"
            role="combobox" aria-expanded="false" aria-autocomplete="list">
          <div class="ss-results" role="listbox" hidden></div>
        </div>
      </div>`;
    picker($("catch-mon").querySelector(".cmp-pick"));
  }

  function render() {
    const M = maxHPOf();
    hpIn.max = M;
    const hp = Math.max(1, Math.round(hpFrac * M));
    hpIn.value = hp;
    $("cf-hp-text").textContent = `${hp} / ${M}`;
    const frac = hp / M, bar = $("cf-hp-bar");
    bar.style.width = `${frac * 100}%`;
    bar.style.background = frac > 0.5 ? "#48b858" : frac > 0.2 ? "#e8b800" : "#e04030";
    const ctx = { types: mon.types, level: Number(levelIn.value) || 1, turns: Math.max(0, Number(turnsIn.value) || 0), caught: caughtIn.checked };
    const status = Number(statusIn.value);
    const rows = BALLS.map((b) => {
      const mult = b.mult(ctx);
      let r;
      if (mult === null) r = { a: null, shake: null, p: 1 };
      else if (b.safari) r = chance(catchValue(safariRate(mon.catchRate, 0), mult, M, M, 1));
      else r = chance(catchValue(mon.catchRate, mult, M, hp, status));
      return { b, mult, ...r };
    });
    const best = Math.max(...rows.filter((r) => !r.b.safari && r.b.id !== "master-ball" && obtainable(r.b)).map((r) => r.p));
    $("catch-results").innerHTML = `
      <thead><tr><th>Ball</th><th class="num m-hide">Bonus</th><th class="num m-hide">Catch value</th><th class="num"><span class="long">Chance per throw</span><span class="short">Chance</span></th>
        <th class="num"><span class="long">Throws on average</span><span class="short">Avg. throws</span></th><th class="num m-hide">Throws to be 90% sure</th></tr></thead>
      <tbody>${rows.map((r) => {
        const it = byId[r.b.id], off = !obtainable(r.b);
        return `<tr class="${off ? "ball-off" : ""}${!r.b.safari && r.p === best && r.b.id !== "master-ball" && !off ? " ball-best" : ""}">
          <td class="ball-cell"><img src="${Dex.itemIcon(r.b.id)}" alt="" width="24" height="24">${Dex.itemLink(it)}${
            off ? ' <span class="muted small tag-sub">not in FR/LG</span>' : r.b.safari ? ' <span class="muted small tag-sub">full HP, no Bait or Rock</span>' : ""}</td>
          <td class="num m-hide">${r.mult === null ? "—" : `×${r.mult / 10}`}</td>
          <td class="num m-hide">${r.a === null ? "—" : r.a > 254 ? `${r.a} <span class="muted small">(sure)</span>` : r.a}</td>
          <td class="num"><span class="chance-bar"><span style="width:${r.p * 100}%"></span></span><b>${pct(r.p)}</b></td>
          <td class="num">${throws(r.p)}</td><td class="num m-hide">${sure90(r.p)}</td></tr>`;
      }).join("")}</tbody>`;
    $("catch-notes").textContent = `Max HP ${M} assumes average IVs (15) at level ${ctx.level}; real wild Pokémon vary a little, which barely moves the odds. ` +
      "Throws assume nothing changes between them (it stays asleep, its HP stays put).";
  }

  // Safari Zone: catch factor after Rocks (+) or Bait (−), and the flee chance while angry/eating.
  const safariFactor = (rate) => Math.floor((rate * 100) / 1275);
  function safariFactorAfter(rate, k) {
    let f = safariFactor(rate);
    for (let i = 0; i < Math.abs(k); i++) {
      if (k > 0) f = Math.min(20, f << 1);
      else { f >>= 1; if (f <= 2) f = 3; }
    }
    return f;
  }
  function safariRate(rate, k) { return Math.min(255, Math.floor((safariFactorAfter(rate, k) * 1275) / 100)); }
  function safari() {
    const el = $("safari-calc");
    const inSafari = (mon.where?.wild || []).some((w) => w.area === "safari-zone");
    if (!mon.safariFleeRate && !inSafari) {
      el.innerHTML = `<p class="muted">${esc(mon.name)} doesn't live in the Safari Zone.</p>`;
      return;
    }
    let esc0 = safariFactor(mon.safariFleeRate);
    if (esc0 <= 1) esc0 = 2;
    const fleeRock = Math.min(20, esc0 * 2) * 5, fleeBait = Math.max(1, Math.floor(esc0 / 4)) * 5, flee = esc0 * 5;
    const states = [
      ["As it appears", 0, flee], ["After 1 Rock", 1, fleeRock], ["After 2 Rocks", 2, fleeRock],
      ["After 3 Rocks", 3, fleeRock], ["After 1 Bait", -1, fleeBait], ["After 2 Bait", -2, fleeBait],
    ];
    el.innerHTML = `<h3>${esc(mon.name)} in the Safari Zone</h3>
      <div class="scroll"><table class="where-table info-table catch-table">
      <thead><tr><th>When you throw</th><th class="num m-hide">Catch factor</th><th class="num"><span class="long">Catch rate used</span><span class="short">Rate</span></th>
        <th class="num"><span class="long">Chance per Safari Ball</span><span class="short">Chance</span></th><th class="num"><span class="long">Flees each turn</span><span class="short">Flees</span></th></tr></thead>
      <tbody>${states.map(([label, k, fl]) => {
        const r = chance(catchValue(safariRate(mon.catchRate, k), 15, 3, 3, 1));
        return `<tr><td>${label}</td><td class="num m-hide">${safariFactorAfter(mon.catchRate, k)}</td>
          <td class="num">${safariRate(mon.catchRate, k)}</td>
          <td class="num"><span class="chance-bar"><span style="width:${r.p * 100}%"></span></span><b>${pct(r.p)}</b></td>
          <td class="num">${Math.min(100, fl)}%</td></tr>`;
      }).join("")}</tbody></table></div>
      <p class="muted small">Flee chances after a Rock or Bait hold while it's angry or eating (2 to 6 turns). Rocks and
        Bait cancel each other's turns.</p>`;
  }

  hpIn.addEventListener("input", () => { hpFrac = Number(hpIn.value) / Number(hpIn.max); render(); });
  document.querySelector(".hp-quick").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-hp]");
    if (!b) return;
    e.preventDefault();
    hpFrac = Number(b.dataset.hp);
    render();
  });
  [levelIn, statusIn, turnsIn, caughtIn].forEach((x) => x.addEventListener("input", render));

  // A search box over all 386 that swaps the Pokémon.
  function picker(wrap) {
    const input = wrap.querySelector("input"), box = wrap.querySelector(".ss-results");
    let links = [], active = -1;
    const setActive = (i) => {
      links.forEach((l, j) => l.setAttribute("aria-selected", String(j === i)));
      active = i;
      links[i]?.scrollIntoView({ block: "nearest" });
    };
    const close = () => { box.hidden = true; input.setAttribute("aria-expanded", "false"); };
    const update = () => {
      const qn = Dex.norm(input.value);
      if (!qn) return close();
      const num = Number(qn.replace("#", ""));
      const hits = list.map((m) => {
        const k = Dex.norm(m.name);
        const s = num && m.id === num ? 5 : k === qn ? 4 : k.startsWith(qn) ? 3 : k.includes(qn) ? 1 : 0;
        return [s, m];
      }).filter(([s]) => s).sort((x, y) => y[0] - x[0] || x[1].id - y[1].id).slice(0, 8);
      box.innerHTML = hits.length ? hits.map(([, m]) => `
        <a role="option" href="#" data-id="${m.id}">
          <img src="sprites/front/${pad(m.id)}.png" alt="" width="32" height="32">
          <span><span class="ss-name">${esc(m.name)}</span><span class="ss-sub muted">#${pad(m.id)} · ${m.types.join(" · ")}</span></span>
        </a>`).join("") : `<p class="ss-none muted">Nothing found.</p>`;
      links = [...box.querySelectorAll("a")];
      box.hidden = false;
      input.setAttribute("aria-expanded", "true");
      setActive(links.length ? 0 : -1);
    };
    input.addEventListener("input", update);
    input.addEventListener("keydown", (e) => {
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && links.length) {
        e.preventDefault();
        setActive((active + (e.key === "ArrowDown" ? 1 : -1) + links.length) % links.length);
      } else if (e.key === "Enter" && links[active]) {
        e.preventDefault();
        load(Number(links[active].dataset.id));
      } else if (e.key === "Escape") close();
    });
    box.addEventListener("click", (e) => {
      const l = e.target.closest("a[data-id]");
      if (!l) return;
      e.preventDefault();
      load(Number(l.dataset.id));
    });
  }
  document.addEventListener("pointerdown", (e) => {
    const w = document.querySelector("#catch-mon .cmp-pick");
    if (w && !w.contains(e.target)) w.querySelector(".ss-results").hidden = true;
  });

  load(id);
})();
