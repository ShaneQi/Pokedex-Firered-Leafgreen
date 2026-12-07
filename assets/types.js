// The Types tab: the full type chart.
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
})();
