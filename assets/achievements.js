// Achievements tab: the 50 goals of data/achievements.json, with what the save has earned (achievement-checks.js).
(async function () {
  const { esc } = Dex, A = Dex.achievements;
  const root = document.getElementById("achievements");
  const save = Dex.save;
  const data = await A.load();
  const { results, earned, isNew } = save ? await A.record(save) : { results: {}, earned: {}, isNew: [] };
  const list = data.achievements;
  const byId = Object.fromEntries(list.map((a) => [a.id, a]));
  const has = (a) => a.id in earned;
  const total = list.filter(has).length;
  const num = (n) => n.toLocaleString("en-US");

  const FILTERS = [["all", "All"], ["earned", "Earned"], ["todo", "To do"]];
  let filter = "all";
  try { filter = sessionStorage.getItem("achievementsFilter") || "all"; } catch {}
  if (!save || !FILTERS.some(([id]) => id === filter) || byId[location.hash.slice(1)]) filter = "all";

  const bar = (have, goal) => `<div class="ach-bar" role="img" aria-label="${num(have)} of ${num(goal)}"><span style="width:${(have / goal) * 100}%"></span></div>`;

  function status(a) {
    if (has(a)) {
      const e = earned[a.id];
      return `<div class="ach-earned">✓ Earned${e ? ` <span>by ${new Date(e.at).toLocaleDateString(undefined, { dateStyle: "medium" })}, <span class="nowrap">${esc(e.play)} played</span></span>` : ""}</div>`;
    }
    const r = results[a.id];
    if (!r) return "";
    if (r.state === "unknown") return `<div class="small muted">${save.version >= 4 ? "The Hall of Fame in this save couldn't be read" : "Upload again to check"}</div>`;
    return r.goal > 1 ? `<div class="ach-progress">${bar(r.have, r.goal)}<span class="small">${num(r.have)}/${num(r.goal)}</span></div>` : "";
  }

  // `id` is only set in the groups, so a card repeated at the top isn't a second target for links.
  const card = (a, id = "") => `<li class="ach${has(a) ? " got" : save ? " open" : ""}"${id && ` id="${id}"`}>
      <img src="${Dex.itemIcon(`${a.ball}-ball`)}" alt="${A.BALLS[a.ball]}" title="Difficulty: ${A.BALLS[a.ball]}" width="24" height="24">
      <div class="ach-body">
        <h3>${esc(a.name)}</h3>
        <p>${esc(a.how)}</p>
        ${a.hint ? `<p class="small muted">${esc(a.hint)}</p>` : ""}
        ${status(a)}
        ${a.link ? `<a class="small" href="${a.link}" aria-label="Show me: ${esc(a.name)}">Show me</a>` : ""}
      </div>
    </li>`;
  const cards = (all) => `<ul class="ach-list">${all.map((a) => card(a)).join("")}</ul>`;

  function top() {
    if (!save) return `<section class="panel ach-note">${Dex.storedSave
      ? `<p>Save progress is off, so this shows every goal without yours. <button type="button" class="link-btn" id="ach-show">Turn it on</button></p>`
      : `<p><a href="save.html">Upload your save file</a> to see which ones you've earned. The file is read in your browser and never sent anywhere.</p>`}</section>`;
    const { now, next } = A.rank(data, total);
    const old = save.version >= 4 ? "" : `<section class="panel ach-note"><p>This save was stored before the site had achievements, so some can't be
      checked yet. <button type="button" class="link-btn" id="ach-again">Upload it again</button> to check them all.</p></section>`;
    const close = list.filter((a) => !has(a) && results[a.id].state === "open" && results[a.id].goal > 1 && results[a.id].have)
      .sort((a, b) => results[b.id].have / results[b.id].goal - results[a.id].have / results[a.id].goal).slice(0, 3);
    return `${old}
      <section class="ach-rank ${now.name.split(" ")[0].toLowerCase()}" aria-label="Your rank">
        <div class="ach-rank-head"><b>${esc(now.name)}</b><span>${esc(save.name)}</span></div>
        <div class="ach-total"><b>${total}</b> of ${list.length}</div>
        ${bar(total, list.length)}
        <div>${next ? `${next.at - total} more for the ${esc(next.name)}` : "Every achievement earned"}</div>
      </section>
      ${isNew.length ? `<section class="panel" id="new"><h2>New since your last upload</h2>${cards(isNew.map((id) => byId[id]).filter(Boolean))}</section>` : ""}
      ${close.length ? `<section class="panel" id="closest"><h2>Closest to done</h2>${cards(close)}</section>` : ""}`;
  }

  function groups() {
    return data.groups.map((g) => {
      const all = list.filter((a) => a.group === g.id);
      const shown = all.filter((a) => filter === "all" || has(a) === (filter === "earned"));
      return `<section class="panel" id="${g.id}">
        <h2>${esc(g.name)} <span class="muted small">${save ? `${all.filter(has).length}/${all.length}` : all.length}</span></h2>
        ${shown.length ? `<ul class="ach-list">${shown.map((a) => card(a, a.id)).join("")}</ul>`
          : `<p class="muted small">${filter === "earned" ? "None earned yet." : "All earned."}</p>`}
      </section>`;
    }).join("");
  }

  root.innerHTML = `${top()}
    <div class="ach-tools">
      ${save ? `<div class="dex-toggle small" role="group" aria-label="Show">${FILTERS.map(([id, label]) =>
        `<button type="button" data-filter="${id}" aria-pressed="${id === filter}">${label}</button>`).join("")}</div>` : ""}
      <p class="ach-legend small muted"><span>Easy to hard:</span> ${Object.entries(A.BALLS).map(([id, name]) =>
        `<span><img src="${Dex.itemIcon(`${id}-ball`)}" alt="" width="24" height="24">${name}</span>`).join("")}</p>
    </div>
    <div id="ach-groups">${groups()}</div>`;

  root.querySelectorAll("[data-filter]").forEach((b) => b.addEventListener("click", () => {
    filter = b.dataset.filter;
    try { sessionStorage.setItem("achievementsFilter", filter); } catch {}
    root.querySelectorAll("[data-filter]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    document.getElementById("ach-groups").innerHTML = groups();
  }));
  document.getElementById("ach-show")?.addEventListener("click", () => Dex.setSaveHidden(false));
  document.getElementById("ach-again")?.addEventListener("click", () => document.querySelector(".save-upload input").click());

  // The hash may point at a card drawn just now (from the header search).
  const jump = () => { const t = location.hash && document.getElementById(location.hash.slice(1)); if (t && root.contains(t)) t.scrollIntoView({ block: "start" }); };
  jump();
  // A search from this page only changes the hash, and the card may be filtered out.
  addEventListener("hashchange", () => { if (byId[location.hash.slice(1)] && filter !== "all") root.querySelector('[data-filter="all"]').click(); jump(); });
})();
