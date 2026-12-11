// The Types tab: the full type chart, and which types are physical or special.
(async function () {
  const { typeChart } = await Dex.json("data/matchups.json");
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

  // Physical and special types, from the moves themselves.
  const moves = Object.values(await Dex.json("data/moves.json"));
  const cat = {};
  for (const m of moves) if (m.id !== "struggle" && m.category !== "Status") (cat[m.type] ??= new Set()).add(m.category);
  const side = (c) => Dex.TYPES.filter((t) => cat[t]?.has(c));
  document.getElementById("split-types").innerHTML = ["Physical", "Special"].map((c) => `
    <div><h3>${Dex.category(c)}</h3><div class="pills wrap">${side(c).map(Dex.typePill).join("")}</div></div>`).join("");
})();
