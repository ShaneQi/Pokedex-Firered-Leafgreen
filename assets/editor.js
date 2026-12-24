// Save editor: changes the imported save file and downloads the result. Nothing is uploaded, and the file you picked
// isn't touched. So far it sorts the bag.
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
  const original = DexSaveFile.readBag(file);
  Object.values(original).flat().forEach((slot) => {
    slot.item = byName.get(meta.items[slot.id]);
    slot.name = slot.item?.name || meta.items[slot.id] || `Item ${slot.id}`;
  });
  const bag = Object.fromEntries(Object.entries(original).map(([k, slots]) => [k, [...slots]]));

  const kind = (slot) => { const i = Dex.ITEM_KINDS.indexOf(slot.item?.category); return i < 0 ? 99 : i; };
  // Each way to sort: its label, and how two slots compare. Ties keep the game's own order (item number).
  const SORTS = {
    kind: ["Kind", (a, b) => kind(a) - kind(b)],
    name: ["Name", (a, b) => a.name.localeCompare(b.name)],
    amount: ["Amount", (a, b) => b.qty - a.qty],
    game: ["Game order", () => 0],
  };
  const POCKETS = [["items", "Items", ["kind", "name", "amount", "game"]], ["keyItems", "Key Items", ["name", "game"]],
    ["balls", "Poké Balls", ["name", "amount", "game"]]];
  const sorted = {}; // pocket -> {by, dir} it was last sorted by, until something is moved by hand

  const changed = () => POCKETS.filter(([k]) => bag[k].some((slot, i) => slot !== original[k][i]));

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
      <h2>Sort your bag</h2>
      <p class="muted small">Tap a sort again to reverse it. <b>To top</b> puts one item first. The TM Case and Berry Pouch
        aren't here because the game sorts them itself every time you open them.</p>
      <div class="bag-lists">${POCKETS.map(([k, label, ways]) => `
        <div data-pocket="${k}">
          <h3>${label} <span class="muted small">${bag[k].length}</span></h3>
          ${bag[k].length ? `<div class="frow bag-sort" role="group" aria-label="Sort ${label}">${ways.map((w) =>
            `<button type="button" class="fchip" data-sort="${w}"></button>`).join("")}</div>
          <ol class="bag-list"></ol>` : `<p class="muted small">Empty</p>`}
        </div>`).join("")}</div>
    </section>
    <section class="panel area-part">
      <h2>Using the edited save</h2>
      <p>Keep your original file as a backup, then load the edited one in your emulator or flash cart in its place and choose
        Continue. Don't load an older save state afterwards: it brings the old bag back.</p>
      <p class="muted small">The download is a copy with only the bag's order changed. If you've played since you imported
        this save, re-upload the newer file first, or you'll lose that progress.</p>
    </section>`;

  function draw() {
    for (const [k] of POCKETS) {
      const box = root.querySelector(`[data-pocket="${k}"]`), list = box.querySelector(".bag-list");
      if (!list) continue;
      box.querySelectorAll("[data-sort]").forEach((b) => {
        const on = sorted[k]?.by === b.dataset.sort;
        b.setAttribute("aria-pressed", String(on));
        b.textContent = SORTS[b.dataset.sort][0] + (on ? (sorted[k].dir > 0 ? " ↓" : " ↑") : "");
      });
      list.innerHTML = bag[k].map((slot, i) => `<li>
        ${slot.item ? `<img class="item-icon" src="${Dex.itemIcon(slot.item.id)}" alt="" width="24" height="24">` : ""}
        <span class="bag-name">${slot.item ? Dex.itemLink(slot.item) : esc(slot.name)}</span>
        ${k === "keyItems" ? "" : `<span class="bag-qty muted">×${slot.qty}</span>`}
        <button type="button" class="to-first" data-i="${i}"${i ? "" : " disabled"} aria-label="Move ${esc(slot.name)} to the top">To top</button></li>`).join("");
    }
    const names = changed().map(([, label]) => label);
    document.getElementById("status").textContent = names.length ? `Changed: ${names.join(", ")}` : "No changes yet";
    document.getElementById("undo").hidden = !names.length;
    document.getElementById("download").disabled = !names.length;
  }

  root.addEventListener("click", (e) => {
    const k = e.target.closest("[data-pocket]")?.dataset.pocket;
    const sort = e.target.closest("[data-sort]"), first = e.target.closest(".to-first");
    if (sort) {
      const by = sort.dataset.sort, dir = sorted[k]?.by === by ? -sorted[k].dir : 1;
      sorted[k] = { by, dir };
      bag[k].sort((a, b) => (SORTS[by][1](a, b) || (by === "game" ? a.id - b.id : 0)) * dir || a.id - b.id);
    } else if (first) {
      bag[k].unshift(...bag[k].splice(+first.dataset.i, 1));
      delete sorted[k];
    } else if (e.target.id === "undo") {
      POCKETS.forEach(([p]) => { bag[p] = [...original[p]]; delete sorted[p]; });
    } else if (e.target.id === "download") {
      return download();
    } else return;
    draw();
  });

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
