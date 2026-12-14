/*!
 * compare-chart.js
 * "3. 두 산업군 비교" 섹션(#industry-compare)에 나타나는 결과 표를
 * 막대그래프로 자동 변환합니다. 외부 라이브러리 없음.
 *
 * 사용법: index.html 의 </body> 바로 위에 아래 한 줄 추가
 *   <script src="compare-chart.js" defer></script>
 */
(function () {
  "use strict";

  var SECTION_ID = "industry-compare";
  var COLORS = ["#2f6fed", "#f08c2e", "#2ba577", "#c2437d", "#7a5af8"];

  // ---------- 스타일 ----------
  var css = [
    ".cc-wrap{margin:16px 0;--cc-fg:#1f2933;--cc-sub:#6b7785;--cc-track:#eef1f5;--cc-line:#e3e7ec;--cc-bg:#fff}",
    "@media (prefers-color-scheme:dark){.cc-wrap{--cc-fg:#e6e9ee;--cc-sub:#9aa5b1;--cc-track:#2a313a;--cc-line:#343c47;--cc-bg:#171b21}}",
    ".cc-wrap{color:var(--cc-fg);font-family:inherit}",
    ".cc-legend{display:flex;flex-wrap:wrap;gap:14px;margin:0 0 10px;font-size:14px;font-weight:600}",
    ".cc-legend span{display:inline-flex;align-items:center;gap:6px}",
    ".cc-legend i{width:12px;height:12px;border-radius:3px;display:inline-block}",
    ".cc-row{padding:12px 14px;margin-bottom:10px;border:1px solid var(--cc-line);border-radius:10px;background:var(--cc-bg)}",
    ".cc-label{font-size:14px;font-weight:700;margin-bottom:8px;word-break:keep-all}",
    ".cc-bar{display:grid;grid-template-columns:minmax(70px,18%) 1fr minmax(80px,auto);align-items:center;gap:10px;margin:5px 0;font-size:13px}",
    ".cc-name{color:var(--cc-sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
    ".cc-track{height:20px;background:var(--cc-track);border-radius:6px;overflow:hidden}",
    ".cc-fill{height:100%;border-radius:6px;width:0;transition:width .7s cubic-bezier(.2,.8,.2,1)}",
    ".cc-val{text-align:right;font-variant-numeric:tabular-nums;font-weight:600}",
    ".cc-diff{margin-top:6px;font-size:12px;color:var(--cc-sub);text-align:right}",
    ".cc-toggle{margin:4px 0 12px;padding:6px 12px;font-size:13px;border:1px solid var(--cc-line);",
    "border-radius:8px;background:transparent;color:inherit;cursor:pointer}",
    "@media (max-width:520px){.cc-bar{grid-template-columns:1fr;gap:3px}.cc-val{text-align:left}}"
  ].join("");
  var style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  // ---------- 유틸 ----------
  function parseNum(text) {
    var t = String(text).replace(/[,\s]/g, "").replace(/[%원배]$/g, "");
    if (t === "" || !/^[-+]?\d*\.?\d+$/.test(t)) return NaN;
    return parseFloat(t);
  }
  function cellsOf(tr) {
    return Array.prototype.map.call(tr.children, function (c) {
      return c.textContent.trim();
    });
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // ---------- 표 → 그래프 ----------
  function buildChart(table) {
    var headRow = table.querySelector("thead tr") || table.querySelector("tr");
    var bodyRows = Array.prototype.slice.call(table.querySelectorAll("tbody tr"));
    if (!bodyRows.length) {
      bodyRows = Array.prototype.slice.call(table.querySelectorAll("tr")).slice(1);
    }
    if (!headRow || !bodyRows.length) return null;

    var heads = cellsOf(headRow);
    var rows = bodyRows.map(cellsOf).filter(function (r) { return r.length > 1; });
    if (!rows.length) return null;

    // 숫자 열 판별 ('코드' 열은 제외)
    var numCols = [];
    heads.forEach(function (h, i) {
      if (/코드/.test(h)) return;
      var ok = rows.every(function (r) { return !isNaN(parseNum(r[i])); });
      if (ok) numCols.push(i);
    });
    if (!numCols.length) return null;

    var labelCols = [];
    heads.forEach(function (h, i) {
      if (numCols.indexOf(i) === -1 && !/코드/.test(h)) labelCols.push(i);
    });
    if (!labelCols.length) labelCols = [0];

    var wrap = el("div", "cc-wrap");

    // 범례
    var legend = el("div", "cc-legend");
    numCols.forEach(function (ci, k) {
      var s = el("span");
      var sw = el("i");
      sw.style.background = COLORS[k % COLORS.length];
      s.appendChild(sw);
      s.appendChild(document.createTextNode(heads[ci]));
      legend.appendChild(s);
    });
    if (numCols.length > 1) wrap.appendChild(legend);

    var fills = [];
    rows.forEach(function (r) {
      var card = el("div", "cc-row");
      card.appendChild(el("div", "cc-label", labelCols.map(function (i) { return r[i]; }).join(" ")));

      var vals = numCols.map(function (ci) { return parseNum(r[ci]); });
      var max = Math.max.apply(null, vals.map(Math.abs)) || 1;

      numCols.forEach(function (ci, k) {
        var line = el("div", "cc-bar");
        line.appendChild(el("div", "cc-name", heads[ci]));
        var track = el("div", "cc-track");
        var fill = el("div", "cc-fill");
        fill.style.background = COLORS[k % COLORS.length];
        track.appendChild(fill);
        line.appendChild(track);
        line.appendChild(el("div", "cc-val", r[ci]));
        card.appendChild(line);
        fills.push([fill, Math.abs(vals[k]) / max * 100]);
      });

      // 두 값 비교일 때 차이 표시
      if (vals.length === 2 && vals[0] !== 0 && isFinite(vals[0]) && isFinite(vals[1])) {
        var ratio = vals[1] / vals[0];
        card.appendChild(el("div", "cc-diff",
          heads[numCols[1]] + "은(는) " + heads[numCols[0]] + "의 " + ratio.toFixed(2) + "배"));
      }
      wrap.appendChild(card);
    });

    // 애니메이션 시작
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        fills.forEach(function (f) { f[0].style.width = f[1] + "%"; });
      });
    });
    return wrap;
  }

  // ---------- 섹션 감시 ----------
  var section = document.getElementById(SECTION_ID);
  if (!section) return;
  var busy = false;

  function process() {
    if (busy) return;
    busy = true;
    observer.disconnect();
    try {
      Array.prototype.forEach.call(section.querySelectorAll("table"), function (table) {
        var sig = table.textContent;
        if (table.dataset.ccSig === sig) return;           // 이미 변환됨
        // 이전 그래프/버튼 제거
        var prev = table.previousElementSibling;
        while (prev && prev.classList && (prev.classList.contains("cc-wrap") || prev.classList.contains("cc-toggle"))) {
          var p2 = prev.previousElementSibling;
          prev.parentNode.removeChild(prev);
          prev = p2;
        }
        var chart = buildChart(table);
        table.dataset.ccSig = sig;
        if (!chart) { table.style.display = ""; return; }

        var btn = el("button", "cc-toggle", "표로 보기");
        btn.type = "button";
        btn.addEventListener("click", function () {
          var showTable = table.style.display === "none";
          table.style.display = showTable ? "" : "none";
          chart.style.display = showTable ? "none" : "";
          btn.textContent = showTable ? "그래프로 보기" : "표로 보기";
        });
        table.parentNode.insertBefore(btn, table);
        table.parentNode.insertBefore(chart, table);
        table.style.display = "none";
      });
    } finally {
      busy = false;
      observer.observe(section, { childList: true, subtree: true, characterData: true });
    }
  }

  var timer;
  var observer = new MutationObserver(function () {
    clearTimeout(timer);
    timer = setTimeout(process, 80);
  });
  observer.observe(section, { childList: true, subtree: true, characterData: true });
  process();
})();
