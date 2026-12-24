// Save editor: changes the imported save file and downloads the result. Nothing is uploaded, and the file you picked
// isn't touched. So far it edits the bag and the PC's items.
(async function () {
  const { esc } = Dex;
  const root = document.getElementById("editor");
  const s = Dex.storedSave, file = Dex.storedSaveFile();

  if (!s || !file) {
    const why = !s ? "Pick your FireRed or LeafGreen save file to start."
      : s.state ? "You imported a save state, which can't be edited. Save inside the game, then pick the game's save file here."
      : "Your save was imported before the site had an editor. Pick the file again to edit it.";
    root.innerHTML = `<h1>Save editor</h1>
      <section class="panel save-import">
        <p>${why}</p>
        <label class="drop" id="drop"><input type="file" id="file" accept="${Dex.SAVE_TYPES}">
          <span><b>Choose a save file</b> or drop it here</span></label>
        <p class="muted small">The file is read in your browser and never uploaded. It's kept in this browser only, until you
          remove it on the <a href="save.html">My save</a> page, and the other pages show its progress too.</p>
        <p class="save-error" role="alert" id="error"></p>
      </section>`;
    const drop = document.getElementById("drop");
    const load = (f) => f && Dex.importSave(f).catch((e) => { document.getElementById("error").textContent = e.message || String(e); });
    document.getElementById("file").addEventListener("change", (e) => load(e.target.files[0]));
    drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); load(e.dataTransfer.files[0]); });
    return;
  }

  const [meta, byName] = await Promise.all([Dex.json("data/save-meta.json"), Dex.itemsByName()]);
  // Game item number -> the site's item.
  const itemOf = meta.items.map((name) => (name && byName.get(name)) || null);
  const nameOf = (id) => itemOf[id]?.name || meta.items[id] || `Item ${id}`;
  const original = DexSaveFile.readBag(file);
  let bag;
  const reset = () => { bag = Object.fromEntries(Object.entries(original).map(([k, slots]) => [k, slots.map((s) => ({ ...s }))])); };
  reset();

  const MAX = 999, TM_CASE = 364, BERRY_POUCH = 365, ENIGMA_BERRY = 175;
  const isHM = (id) => itemOf[id]?.category === "HM";
  const kind = (slot) => { const i = Dex.ITEM_KINDS.indexOf(itemOf[slot.id]?.category); return i < 0 ? 99 : i; };
  // Each way to sort: its label, and how two slots compare. Ties keep the game's own order (item number).
  const SORTS = {
    kind: ["Kind", (a, b) => kind(a) - kind(b)],
    name: ["Name", (a, b) => nameOf(a.id).localeCompare(nameOf(b.id))],
    amount: ["Amount", (a, b) => b.qty - a.qty],
    game: ["Game order", () => 0],
  };
  // Pocket, label, slots, ways to sort. The game keeps TMs (HMs first) and berries sorted itself.
  const POCKETS = [["items", "Items", 42, ["kind", "name", "amount", "game"]], ["balls", "Poké Balls", 13, ["name", "amount", "game"]],
    ["tms", "TMs & HMs", 58, []], ["berries", "Berries", 43, []], ["keyItems", "Key Items", 30, ["name", "game"]],
    ["pc", "PC items", 30, ["kind", "name", "amount", "game"]]];
  const LABEL = Object.fromEntries(POCKETS.map(([k, label]) => [k, label])), CAP = Object.fromEntries(POCKETS.map(([k, , cap]) => [k, cap]));
  const CASES = { tms: TM_CASE, berries: BERRY_POUCH };
  const gameOrder = (a, b) => isHM(b.id) - isHM(a.id) || a.id - b.id;
  const sorted = {}; // pocket -> {by, dir} it was last sorted by, until something else changes its order
  // The bag pocket an item belongs in.
  const pocketOf = (id) => POCKETS.find(([k, name]) => k !== "pc" && name === itemOf[id]?.pocket)?.[0];

  const changed = () => POCKETS.filter(([k]) => bag[k].length !== original[k].length
    || bag[k].some((slot, i) => slot.id !== original[k][i].id || slot.qty !== original[k][i].qty));
  // Key Items and the HMs you had stay, so an edit can't leave the story stuck.
  const isKey = (id) => pocketOf(id) === "keyItems";
  const removable = (id) => !isKey(id) && !(isHM(id) && Object.values(original).flat().some((s) => s.id === id));
  const movable = (k, id) => (k === "pc" ? !!pocketOf(id) : !isKey(id) && !isHM(id));

  const pocketHtml = ([k, label, , ways]) => `
        <div data-pocket="${k}">
          <div class="bag-head"><h3>${label} <span class="muted small bag-count"></span></h3>
            ${k === "keyItems" ? "" : `<button type="button" class="button bag-add" aria-expanded="false">+ Add item</button>`}</div>
          <div class="add-box" hidden>
            <input type="search" placeholder="Find an item to add" aria-label="Find an item to add to ${esc(label)}" autocomplete="off">
            <ul class="add-list"></ul>
          </div>
          ${ways.length ? `<div class="frow bag-sort" role="group" aria-label="Sort ${esc(label)} by"><span class="flabel">Sort by</span>${ways.map((w) =>
            `<button type="button" class="fchip" data-sort="${w}"></button>`).join("")}</div>` : ""}
          <ol class="bag-list"></ol>
        </div>`;

  root.innerHTML = `
    <section class="save-hero">
      <div>
        <h1>Save editor</h1>
        <div class="muted">${esc(s.name)} · Played ${s.playTime.h}:${String(s.playTime.m).padStart(2, "0")}</div>
        <div class="muted small">${esc(s.file || "save file")}, imported ${new Date(s.imported).toLocaleString()}</div>
      </div>
      <div class="editor-actions">
        <span class="muted small" id="status" role="status"></span>
        <button type="button" class="link-btn" id="undo">Undo all</button>
        <button type="button" class="button primary" id="download">Download edited save</button>
      </div>
    </section>
    <section class="panel area-part">
      <h2>Edit your bag</h2>
      <p class="muted small">Change an amount by typing it (up to ${MAX}). Tap a sort again to reverse it; <b>Top</b> puts one
        item first. TMs and berries have no sorts because the game sorts them itself every time you open them. Key Items
        can only be sorted, so your story can't get stuck.</p>
      <div class="bag-lists">${POCKETS.filter(([k]) => k !== "pc").map(pocketHtml).join("")}</div>
    </section>
    <section class="panel area-part">
      <h2>Edit your PC</h2>
      <p class="muted small">The items stored in your PC. <b>→&nbsp;PC</b> and <b>→&nbsp;Bag</b> move all you have of an item. To move only
        some, move it, then add it back on the other side and set both amounts.</p>
      <div class="bag-lists">${pocketHtml(POCKETS.find(([k]) => k === "pc"))}</div>
    </section>
    <section class="panel area-part">
      <h2>Using the edited save</h2>
      <p>Keep your original file as a backup, then load the edited one in your emulator or flash cart in its place and choose
        Continue. Don't load an older save state afterwards: it brings the old bag back.</p>
      <p class="muted small">The download is a copy with only your items changed. If you've played since you imported
        this save, re-upload the newer file first, or you'll lose that progress.</p>
    </section>
    <div class="editor-toast" role="status" hidden></div>`;

  // A short message at the top of the screen, since the two ends of a move are far apart on the page.
  const toastBox = root.querySelector(".editor-toast");
  let toastTimer;
  function toast(text) {
    toastBox.textContent = text;
    toastBox.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastBox.hidden = true; }, 4000);
  }

  const pocketBox = (k) => root.querySelector(`[data-pocket="${k}"]`);
  const label = (id) => { const it = itemOf[id]; return `${it ? Dex.itemLink(it) : esc(nameOf(id))}${it?.moveName ? ` <span class="muted small">${esc(it.moveName)}</span>` : ""}`; };
  const icon = (id) => (itemOf[id] ? `<img class="item-icon" src="${Dex.itemIcon(itemOf[id].id)}" alt="" width="24" height="24" loading="lazy">` : "");

  function drawStatus() {
    const names = changed().map(([, name]) => name);
    document.getElementById("status").textContent = names.length ? `Changed: ${names.join(", ")}` : "No changes yet";
    document.getElementById("undo").hidden = !names.length;
    document.getElementById("download").disabled = !names.length;
  }
  function drawSorts(k) {
    pocketBox(k).querySelectorAll("[data-sort]").forEach((b) => {
      const on = sorted[k]?.by === b.dataset.sort;
      b.setAttribute("aria-pressed", String(on));
      b.textContent = SORTS[b.dataset.sort][0] + (on ? (sorted[k].dir > 0 ? " ↓" : " ↑") : "");
    });
  }
  function draw() {
    for (const [k, , cap, ways] of POCKETS) {
      const box = pocketBox(k), add = box.querySelector(".bag-add");
      const full = bag[k].length >= cap;
      box.querySelector(".bag-count").textContent = `${bag[k].length}/${cap} slots`;
      if (add) {
        add.disabled = full;
        add.textContent = full ? (k === "pc" ? "PC full" : "Pocket full") : "+ Add item";
        if (full) openAdd(k, false);
      }
      drawSorts(k);
      box.querySelector(".bag-list").innerHTML = bag[k].map(({ id, qty }, i) => `<li data-id="${id}">
        ${icon(id)}<span class="bag-name">${label(id)}</span>
        ${isKey(id) ? "" : isHM(id) ? `<span class="muted">×${qty}</span>`
          : `<input class="bag-qty" type="text" inputmode="numeric" maxlength="3" value="${qty}" aria-label="How many ${esc(nameOf(id))}">`}
        ${ways.length ? `<button type="button" class="to-first"${i ? "" : " disabled"} aria-label="Move ${esc(nameOf(id))} to the top">Top</button>` : ""}
        ${movable(k, id) ? `<button type="button" class="to-other" aria-label="Move ${esc(nameOf(id))} to your ${k === "pc" ? "bag" : "PC"}">→ ${k === "pc" ? "Bag" : "PC"}</button>` : ""}
        ${removable(id) ? `<button type="button" class="bag-remove" aria-label="Remove ${esc(nameOf(id))}">×</button>` : isKey(id) ? "" : '<span class="bag-remove"></span>'}</li>`).join("")
        || `<li class="muted small">Empty</li>`;
    }
    drawStatus();
  }

  // ----- Adding -----
  // What can go in each pocket: items you can get in the game first, then the ones only other games have.
  const LISTS = Object.fromEntries(["items", "balls", "tms", "berries", "pc"].map((k) => [k, itemOf
    .map((it, id) => ({ it, id }))
    .filter(({ it, id }) => it && (k === "pc" ? !isKey(id) && !isHM(id) : it.pocket === LABEL[k]) && id !== ENIGMA_BERRY) // the Enigma Berry needs e-Reader data
    .sort((a, b) => b.it.obtainable - a.it.obtainable || a.id - b.id)]));
  function drawAdd(k) {
    const box = pocketBox(k).querySelector(".add-box"), q = Dex.norm(box.querySelector("input").value);
    const have = new Map(bag[k].map((s) => [s.id, s.qty]));
    box.querySelector(".add-list").innerHTML = LISTS[k].filter(({ it }) => !q || Dex.norm(`${it.name} ${it.moveName || ""}`).includes(q))
      .map(({ it, id }) => `<li><button type="button" data-add="${id}">${icon(id)}<span class="bag-name">${esc(it.name)}${
        it.moveName ? ` <span class="muted small">${esc(it.moveName)}</span>` : ""}</span><span class="muted small">${
        have.has(id) ? `You have ×${have.get(id)}` : it.obtainable ? "" : "Not found in FR/LG"}</span></button></li>`).join("")
      || `<li class="muted small">No items match.</li>`;
  }
  function openAdd(k, open) {
    const box = pocketBox(k).querySelector(".add-box");
    box.hidden = !open;
    pocketBox(k).querySelector(".bag-add").setAttribute("aria-expanded", String(open));
    if (!open) return;
    box.querySelector("input").value = "";
    drawAdd(k);
    box.querySelector("input").focus();
  }
  // Puts some of an item in a pocket or the PC, as the game does (AddBagItem, AddPCItem), and gives back how many fit.
  function put(k, id, qty) {
    const have = bag[k].find((s) => s.id === id);
    if (have) {
      const fits = Math.max(0, Math.min(qty, MAX - have.qty));
      have.qty += fits;
      if (!fits) toast(`${k === "pc" ? "Your PC" : "Your bag"} already has ${MAX} ${nameOf(id)}, the most it can hold.`);
      return fits;
    }
    if (bag[k].length >= CAP[k]) { toast(k === "pc" ? "Your PC is full." : `Your ${LABEL[k]} pocket is full.`); return 0; }
    // The first TM or berry comes with the case it goes in.
    const holder = CASES[k];
    if (holder && !bag.keyItems.some((s) => s.id === holder)) {
      if (bag.keyItems.length >= CAP.keyItems) { toast(`You need a free Key Items slot for the ${nameOf(holder)}.`); return 0; }
      bag.keyItems.push({ id: holder, qty: 1 });
      toast(`The ${nameOf(holder)} was added to your Key Items too, to hold ${k === "tms" ? "TMs" : "berries"}.`);
    }
    bag[k].push({ id, qty });
    if (holder) bag[k].sort(gameOrder); else delete sorted[k];
    return qty;
  }
  function add(k, id) {
    if (!bag[k].some((s) => s.id === id) && !put(k, id, 1)) return;
    openAdd(k, false);
    draw();
    // On to its amount.
    const li = pocketBox(k).querySelector(`li[data-id="${id}"]`);
    li.scrollIntoView({ block: "center" });
    li.classList.add("just-added");
    const qty = li.querySelector(".bag-qty");
    qty?.focus({ preventScroll: true });
    qty?.select();
  }
  // Moves all of an item between the bag and the PC, or as many as fit.
  function move(k, at) {
    const slot = bag[k][at], to = k === "pc" ? pocketOf(slot.id) : "pc", keys = bag.keyItems.length;
    const n = put(to, slot.id, slot.qty);
    if (!n) return;
    slot.qty -= n;
    if (!slot.qty) bag[k].splice(at, 1);
    [k, to].forEach((p) => { if (sorted[p]?.by === "amount") delete sorted[p]; });
    const where = to === "pc" ? "your PC" : "your bag";
    if (bag.keyItems.length === keys || to === "keyItems") toast(`Moved ${nameOf(slot.id)} ×${n} to ${where}.${slot.qty ? ` ${slot.qty} didn't fit.` : ""}`);
    draw();
    pocketBox(to).querySelector(`li[data-id="${slot.id}"]`).classList.add("just-added");
  }

  root.addEventListener("click", (e) => {
    const k = e.target.closest("[data-pocket]")?.dataset.pocket, id = Number(e.target.closest("li[data-id]")?.dataset.id);
    const at = k ? bag[k].findIndex((s) => s.id === id) : -1;
    const sort = e.target.closest("[data-sort]"), pick = e.target.closest("[data-add]");
    if (e.target.id === "download") return download();
    if (e.target.closest(".bag-add")) return openAdd(k, pocketBox(k).querySelector(".add-box").hidden);
    if (pick) return add(k, Number(pick.dataset.add));
    if (e.target.closest(".to-other")) {
      move(k, at);
      POCKETS.forEach(([p]) => { if (pocketBox(p).querySelector(".add-box").hidden === false) drawAdd(p); });
      return;
    }
    if (sort) {
      const by = sort.dataset.sort, dir = sorted[k]?.by === by ? -sorted[k].dir : 1;
      sorted[k] = { by, dir };
      bag[k].sort((a, b) => (SORTS[by][1](a, b) || (by === "game" ? a.id - b.id : 0)) * dir || a.id - b.id);
    } else if (e.target.closest(".to-first")) {
      bag[k].unshift(...bag[k].splice(at, 1));
      delete sorted[k];
    } else if (e.target.closest("button.bag-remove")) {
      bag[k].splice(at, 1);
    } else if (e.target.id === "undo") {
      reset();
      Object.keys(sorted).forEach((p) => delete sorted[p]);
    } else return;
    draw();
    if (k && !pocketBox(k).querySelector(".add-box")?.hidden) drawAdd(k);
  });

  root.addEventListener("input", (e) => {
    const k = e.target.closest("[data-pocket]")?.dataset.pocket;
    if (e.target.closest(".add-box")) return drawAdd(k);
    if (!e.target.matches(".bag-qty")) return;
    // Rows aren't redrawn while typing. Anything but 1 to 999 waits until you leave the box, then goes back.
    const text = e.target.value.trim(), n = Number(text);
    if (!/^\d+$/.test(text) || n < 1 || n > MAX) return;
    bag[k].find((s) => s.id === Number(e.target.closest("li").dataset.id)).qty = n;
    if (sorted[k]?.by === "amount") { delete sorted[k]; drawSorts(k); }
    drawStatus();
  });
  root.addEventListener("change", (e) => {
    if (!e.target.matches(".bag-qty")) return;
    const k = e.target.closest("[data-pocket]").dataset.pocket;
    e.target.value = bag[k].find((s) => s.id === Number(e.target.closest("li").dataset.id)).qty;
  });
  root.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches(".bag-qty")) e.target.blur(); });

  function download() {
    const out = DexSaveFile.writeBag(file, Object.fromEntries(changed().map(([k]) => [k, bag[k]])));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([out], { type: "application/octet-stream" }));
    // An archive's save comes out as a plain .sav, so its own ending isn't kept.
    const [, base, ext] = /^(.*?)(\.[^.]*)?$/.exec(s.file || "pokemon.sav");
    a.download = `${base}-edited${!ext || /^\.dmsync$/i.test(ext) ? ".sav" : ext}`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  draw();
})();
