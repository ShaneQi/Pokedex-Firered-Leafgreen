// The Pokémon tab: every Pokémon in one grid. Searching and filtering live on the Advanced search tab (search.js).
(async function () {
  const pokemon = await Dex.json("data/pokemon.json");
  document.getElementById("grid").append(...pokemon.map((p) => Dex.dexCard(p)));

  // "(12/386 seen, 5/386 caught)" from the save's Pokédex flags.
  if (Dex.save) {
    const states = pokemon.map((p) => Dex.saveDex(p.id));
    const seen = states.filter((st) => st !== "unseen").length; // caught ones count as seen too
    const caught = states.filter((st) => st === "owned").length;
    const progress = document.getElementById("dex-progress");
    progress.textContent = `(${seen}/${pokemon.length} seen, ${caught}/${pokemon.length} caught)`;
    progress.hidden = false;
  }

  // Content is built after an async fetch, so restore scroll position ourselves.
  const y = Number(sessionStorage.getItem("gridScroll"));
  if (y) window.scrollTo(0, y);
  addEventListener("pagehide", () => sessionStorage.setItem("gridScroll", String(scrollY)));
})();
