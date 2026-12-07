// The Types tab: a card per type, and the full type chart.
(async function () {
  const [list, moves, { typeChart }] = await Promise.all([
    Dex.json("data/pokemon.json"), Dex.json("data/moves.json"), Dex.json("data/matchups.json"),
  ]);
  document.getElementById("type-cards").innerHTML = Dex.TYPES.map((t) => {
    const mons = list.filter((p) => p.types.includes(t)).length;
    const mv = Object.values(moves).filter((m) => m.type === t && m.id !== "struggle").length;
    const strong = Dex.TYPES.filter((d) => Dex.effectiveness(typeChart, t, d) > 1);
    return `<li><a href="${Dex.typeUrl(t)}">
      <span class="pill type-bg-${t.toLowerCase()}">${t}</span>
      <span class="muted small">${mons} Pokémon · ${mv} moves · ${Dex.PHYSICAL_TYPES.has(t) ? "Physical" : "Special"}</span>
      <span class="small">${strong.length ? `Strong against ${strong.join(", ")}` : "Strong against nothing"}</span>
    </a></li>`;
  }).join("");
  // The chart, with a button that swaps attacking and defending types between rows and columns (remembered).
  const flipBtn = document.getElementById("chart-flip");
  let flipped = localStorage.getItem("typeChartFlipped") === "1";
  const drawChart = () => {
    document.getElementById("type-chart").innerHTML = Dex.typeChartTable(typeChart, flipped);
    document.getElementById("chart-att").textContent = flipped ? "columns" : "rows";
    document.getElementById("chart-def").textContent = flipped ? "rows" : "columns";
    flipBtn.setAttribute("aria-pressed", String(flipped));
  };
  flipBtn.addEventListener("click", () => {
    flipped = !flipped;
    localStorage.setItem("typeChartFlipped", flipped ? "1" : "0");
    drawChart();
  });
  drawChart();
})();
