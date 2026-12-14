// Draws the stats chart on the dashboard from /api/stats.
(async function () {
  const canvas = document.getElementById("chart");
  if (!canvas || !window.Chart) return;
  const data = await (await fetch("/api/stats?days=60")).json();
  const days = [...new Set(Object.values(data).flatMap(p => p.points.map(x => x.day)))].sort();
  Chart.defaults.color = "#a8a39c";
  Chart.defaults.borderColor = "#2a2a2a";
  const build = metric => Object.values(data)
    .filter(p => p.points.some(x => x[metric] != null))
    .map(p => {
      const byDay = Object.fromEntries(p.points.map(x => [x.day, x[metric]]));
      return { label: p.label, borderColor: p.color, backgroundColor: p.color, tension: .3,
               spanGaps: true, pointRadius: 2, borderDash: p.dashed ? [6, 4] : [], data: days.map(d => byDay[d] ?? null) };
    });
  const chart = new Chart(canvas, {
    type: "line",
    data: { labels: days, datasets: build("followers") },
    options: { interaction: { mode: "index", intersect: false }, plugins: { legend: { position: "bottom" } } },
  });
  document.getElementById("metric").addEventListener("change", e => {
    chart.data.datasets = build(e.target.value);
    chart.update();
  });
})();
