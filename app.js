/* global SANDS, MathJax */
(function () {
  "use strict";

  const STORE_KEY = "sands-progress-v1";
  const $ = (id) => document.getElementById(id);
  const data = () => window.SANDS || { chapters: [], entries: [], cards: [], compare: [], pending: [] };

  function el(tag, attrs) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === "className") node.className = v;
        else if (k === "dataset") Object.assign(node.dataset, v);
        else if (k === "text") node.textContent = v;
        else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
        else if (v === true) node.setAttribute(k, "");
        else node.setAttribute(k, String(v));
      }
    }
    for (let i = 2; i < arguments.length; i++) {
      const c = arguments[i];
      if (c == null || c === false) continue;
      node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return node;
  }

  function setTex(node, tex, display) {
    node.classList.add(display ? "mj-display" : "mj");
    node.textContent = display ? "\\[" + tex + "\\]" : "\\(" + tex + "\\)";
  }

  function typeset(root) {
    if (window.MathJax && MathJax.typesetPromise) {
      return MathJax.typesetPromise(root ? [root] : undefined).catch(function () {});
    }
    return Promise.resolve();
  }

  function clearMath(root) {
    if (window.MathJax && MathJax.typesetClear) MathJax.typesetClear([root]);
    root.textContent = "";
  }

  function loadProgress() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || "{}"); }
    catch (e) { return {}; }
  }
  function saveProgress(p) {
    localStorage.setItem(STORE_KEY, JSON.stringify(p));
  }

  function chapterById(id) {
    return data().chapters.find(function (c) { return c.id === id; });
  }

  function renderInline(parent, cell) {
    if (cell == null) return;
    if (typeof cell === "string") { parent.appendChild(document.createTextNode(cell)); return; }
    if (cell.tex) {
      const s = el("span");
      setTex(s, cell.tex, !!cell.display);
      parent.appendChild(s);
      if (cell.text) parent.appendChild(document.createTextNode(" " + cell.text));
      return;
    }
    if (cell.text) parent.appendChild(document.createTextNode(cell.text));
    if (cell.br) parent.appendChild(el("br"));
  }

  function renderBlocks(container, blocks) {
    (blocks || []).forEach(function (b) {
      if (!b) return;
      if (b.t === "p" || b.t === "text") {
        const p = el("p", { className: "block-text" });
        if (b.parts) b.parts.forEach(function (part) { renderInline(p, part); });
        else p.textContent = b.text || "";
        container.appendChild(p);
      } else if (b.t === "tex") {
        const d = el("div");
        setTex(d, b.tex, b.display !== false);
        container.appendChild(d);
      } else if (b.t === "table") {
        const wrap = el("div", { className: "table-wrap", tabindex: "0", role: "region", "aria-label": b.caption || "公式表格" });
        const table = el("table", { className: "data" });
        if (b.caption) wrap.appendChild(el("p", { className: "block-text", text: b.caption }));
        if (b.cols && b.cols.length) {
          const thead = el("thead");
          const tr = el("tr");
          b.cols.forEach(function (c) {
            const th = el("th", { scope: "col" });
            renderInline(th, c);
            tr.appendChild(th);
          });
          thead.appendChild(tr);
          table.appendChild(thead);
        }
        const tbody = el("tbody");
        (b.rows || []).forEach(function (row) {
          const tr = el("tr");
          row.forEach(function (cell) {
            const td = el("td");
            if (Array.isArray(cell)) cell.forEach(function (c, i) {
              if (i) td.appendChild(el("br"));
              renderInline(td, c);
            });
            else renderInline(td, cell);
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        wrap.appendChild(table);
        container.appendChild(wrap);
      } else if (b.t === "note" || b.t === "koujue" || b.t === "sup" || b.t === "pending") {
        const box = el("div", { className: "callout " + (b.t === "note" ? "" : b.t).trim() });
        const tag = b.t === "note" ? "注意" : b.t === "koujue" ? "口诀" : b.t === "sup" ? "补充" : "待核对";
        box.appendChild(el("strong", { className: "tag", text: tag }));
        if (b.parts) b.parts.forEach(function (part) { renderInline(box, part); });
        else box.appendChild(document.createTextNode(b.text || ""));
        if (b.tex) {
          const s = el("div");
          setTex(s, b.tex, true);
          box.appendChild(s);
        }
        container.appendChild(box);
      } else if (b.t === "fig") {
        const fig = el("figure", { className: "figure-box" });
        const svg = drawFigure(b.name, b);
        if (svg) fig.appendChild(svg);
        if (b.caption) fig.appendChild(el("figcaption", { text: b.caption }));
        container.appendChild(fig);
      }
    });
  }

  function svgEl(name, attrs) {
    const n = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.entries(attrs || {}).forEach(function (kv) { n.setAttribute(kv[0], String(kv[1])); });
    return n;
  }
  function svgText(x, y, text, anchor) {
    const t = svgEl("text", { x: x, y: y, "font-size": "12", "text-anchor": anchor || "middle", fill: "#333" });
    t.textContent = text;
    return t;
  }
  function axis(svg, x0, y0, x1, y1, xlabel, ylabel) {
    svg.appendChild(svgEl("line", { x1: x0, y1: y0, x2: x1, y2: y0, stroke: "#333", "stroke-width": 1.2 }));
    svg.appendChild(svgEl("line", { x1: x0, y1: y1, x2: x0, y2: y0, stroke: "#333", "stroke-width": 1.2 }));
    if (xlabel) svg.appendChild(svgText(x1 - 6, y0 + 16, xlabel, "end"));
    if (ylabel) svg.appendChild(svgText(x0 + 8, y1 + 8, ylabel, "start"));
  }
  function stem(svg, x, y0, y1) {
    svg.appendChild(svgEl("line", { x1: x, y1: y0, x2: x, y2: y1, stroke: "#1c1a16", "stroke-width": 2 }));
    svg.appendChild(svgEl("circle", { cx: x, cy: y1, r: 3.2, fill: "#1c1a16" }));
  }

  function drawFigure(name) {
    const svg = svgEl("svg", { viewBox: "0 0 360 160", width: "360", height: "160" });
    if (name === "sa-wave") {
      axis(svg, 30, 90, 340, 16, "t", "Sa(t)");
      let d = "";
      for (let i = 0; i <= 320; i++) {
        const t = (i - 160) / 22; // zeros at ~±π,±2π,...
        const y = t === 0 ? 1 : Math.sin(t) / t;
        const x = 30 + i;
        const yy = 90 - y * 55;
        d += (i ? "L" : "M") + x + " " + yy;
      }
      svg.appendChild(svgEl("path", { d: d, fill: "none", stroke: "#8c2f1b", "stroke-width": 2 }));
      [-4, -3, -2, -1, 1, 2, 3, 4].forEach(function (k) {
        const x = 190 + k * 22 * Math.PI * (22 / 22);
        // t = k*π, x = 30 + (t*22 + 160) = 190 + 22 kπ
        const xx = 190 + 22 * k * Math.PI;
        svg.appendChild(svgEl("line", { x1: xx, y1: 90, x2: xx, y2: 96, stroke: "#333" }));
        svg.appendChild(svgText(xx, 112, (k < 0 ? "−" : "") + (Math.abs(k) === 1 ? "π" : Math.abs(k) + "π")));
      });
      svg.appendChild(svgText(196, 28, "1", "start"));
    } else if (name === "gate") {
      axis(svg, 40, 130, 330, 20, "t", "");
      const y = 50, x1 = 110, x2 = 250, y0 = 130;
      svg.appendChild(svgEl("path", { d: "M" + x1 + " " + y0 + " V" + y + " H" + x2 + " V" + y0, fill: "none", stroke: "#8c2f1b", "stroke-width": 2 }));
      svg.appendChild(svgText(180, 42, "A"));
      svg.appendChild(svgText(110, 148, "−τ/2"));
      svg.appendChild(svgText(250, 148, "τ/2"));
    } else if (name === "tri") {
      axis(svg, 40, 130, 330, 20, "t", "");
      svg.appendChild(svgEl("path", { d: "M110 130 L180 50 L250 130", fill: "none", stroke: "#8c2f1b", "stroke-width": 2 }));
      svg.appendChild(svgText(180, 42, "A"));
      svg.appendChild(svgText(110, 148, "−τ/2"));
      svg.appendChild(svgText(250, 148, "τ/2"));
    } else if (name === "sa-rect") {
      axis(svg, 40, 130, 330, 20, "ω", "");
      svg.appendChild(svgEl("path", { d: "M100 130 V50 H260 V130", fill: "none", stroke: "#8c2f1b", "stroke-width": 2 }));
      svg.appendChild(svgText(180, 42, "1"));
      svg.appendChild(svgText(100, 148, "−ωc"));
      svg.appendChild(svgText(260, 148, "ωc"));
    } else if (name === "conv-trap") {
      axis(svg, 40, 140, 330, 18, "", "");
      svg.appendChild(svgEl("path", { d: "M70 140 L120 50 H240 L290 140", fill: "none", stroke: "#8c2f1b", "stroke-width": 2 }));
      svg.appendChild(svgText(180, 40, "2aAB"));
      svg.appendChild(svgText(70, 154, "−(a+b)"));
      svg.appendChild(svgText(120, 154, "−(b−a)"));
      svg.appendChild(svgText(240, 154, "b−a"));
      svg.appendChild(svgText(290, 154, "a+b"));
      svg.appendChild(svgText(320, 36, "a<b", "end"));
    } else if (name === "conv-tri") {
      axis(svg, 40, 140, 330, 18, "", "");
      svg.appendChild(svgEl("path", { d: "M80 140 L180 50 L280 140", fill: "none", stroke: "#8c2f1b", "stroke-width": 2 }));
      svg.appendChild(svgText(180, 40, "2aA²"));
      svg.appendChild(svgText(80, 154, "−2a"));
      svg.appendChild(svgText(280, 154, "2a"));
    } else if (name === "gate-pair") {
      // two input gates used in convolution table; params via dataset not needed
      axis(svg, 40, 130, 330, 20, "t", "");
      svg.appendChild(svgEl("path", { d: "M90 130 V60 H170 V130", fill: "none", stroke: "#8c2f1b", "stroke-width": 2 }));
      svg.appendChild(svgText(130, 50, "A"));
    } else if (name === "spec-uni-amp" || name === "spec-uni-phase" || name === "spec-bi-amp" || name === "spec-bi-phase") {
      axis(svg, 40, 90, 340, 16, "nω₁", name.indexOf("phase") >= 0 ? "φn" : (name.indexOf("uni") >= 0 ? "Cn" : "Fn"));
      const origin = 40;
      const step = 28;
      const xOf = function (n) { return origin + (n + (name.indexOf("bi") >= 0 ? 6 : 0)) * step; };
      const ys = {
        "spec-uni-amp": { 0: 55, 2: 22, 3: 50, 6: 20 },
        "spec-uni-phase": { 2: 50, 6: 50 },
        "spec-bi-amp": { "-6": 18, "-3": 36, "-2": 16, 0: 55, 2: 16, 3: 36, 6: 18 },
        "spec-bi-phase": { "-6": -50, "-2": -50, 2: 50, 6: 50 }
      }[name];
      const base = name.indexOf("bi") >= 0 ? -6 : 0;
      const maxn = 6;
      for (let n = base; n <= maxn; n++) {
        const x = name.indexOf("bi") >= 0 ? xOf(n) : origin + n * step;
        svg.appendChild(svgEl("line", { x1: x, y1: 90, x2: x, y2: 94, stroke: "#333" }));
        if (n === 0 || Math.abs(n) === 3 || Math.abs(n) === 6 || n === 1) {
          svg.appendChild(svgText(x, 108, n === 0 ? "0" : (n < 0 ? "−" : "") + Math.abs(n) + "ω₁"));
        }
        const h = ys[String(n)];
        if (h) stem(svg, x, 90, 90 - h);
      }
    } else if (name === "filter-lp") {
      axis(svg, 40, 130, 340, 20, "ω", "|H(jω)|");
      svg.appendChild(svgEl("path", { d: "M70 130 V50 H250 V130", fill: "none", stroke: "#8c2f1b", "stroke-width": 2 }));
      svg.appendChild(svgText(40, 46, "K", "start"));
      svg.appendChild(svgText(70, 148, "−ωc"));
      svg.appendChild(svgText(250, 148, "ωc"));
    } else if (name === "filter-hp") {
      axis(svg, 180, 130, 340, 20, "ω", "|H(jω)|");
      svg.appendChild(svgEl("line", { x1: 20, y1: 130, x2: 180, y2: 130, stroke: "#333", "stroke-width": 1.2 }));
      svg.appendChild(svgEl("path", { d: "M20 50 H90 V130 M270 130 V50 H340", fill: "none", stroke: "#8c2f1b", "stroke-width": 2 }));
      svg.appendChild(svgText(188, 46, "K", "start"));
      svg.appendChild(svgText(90, 148, "−ωc"));
      svg.appendChild(svgText(270, 148, "ωc"));
    } else if (name === "filter-bp") {
      axis(svg, 180, 130, 340, 20, "ω", "|H(jω)|");
      svg.appendChild(svgEl("line", { x1: 20, y1: 130, x2: 180, y2: 130, stroke: "#333", "stroke-width": 1.2 }));
      svg.appendChild(svgEl("path", { d: "M50 130 V50 H110 V130 M250 130 V50 H310 V130", fill: "none", stroke: "#8c2f1b", "stroke-width": 2 }));
      svg.appendChild(svgText(188, 46, "K", "start"));
      svg.appendChild(svgText(80, 148, "−ω₀"));
      svg.appendChild(svgText(280, 148, "ω₀"));
    } else if (name === "filter-bs") {
      axis(svg, 180, 130, 340, 20, "ω", "|H(jω)|");
      svg.appendChild(svgEl("line", { x1: 20, y1: 130, x2: 180, y2: 130, stroke: "#333", "stroke-width": 1.2 }));
      svg.appendChild(svgEl("path", { d: "M20 50 H60 V130 M120 130 V50 H240 V130 M300 130 V50 H340", fill: "none", stroke: "#8c2f1b", "stroke-width": 2 }));
      svg.appendChild(svgText(60, 148, "−ω₀"));
      svg.appendChild(svgText(120, 148, "−ωc"));
      svg.appendChild(svgText(240, 148, "ωc"));
      svg.appendChild(svgText(300, 148, "ω₀"));
    } else if (name === "circuit-R") {
      svg.setAttribute("viewBox", "0 0 360 120");
      svg.setAttribute("height", "120");
      svg.appendChild(svgEl("line", { x1: 40, y1: 50, x2: 120, y2: 50, stroke: "#111", "stroke-width": 1.6 }));
      svg.appendChild(svgEl("rect", { x: 120, y: 35, width: 80, height: 30, fill: "none", stroke: "#111", "stroke-width": 1.6 }));
      svg.appendChild(svgText(160, 30, "R"));
      svg.appendChild(svgEl("line", { x1: 200, y1: 50, x2: 300, y2: 50, stroke: "#111", "stroke-width": 1.6 }));
      svg.appendChild(svgEl("polygon", { points: "300,50 286,45 286,55", fill: "#111" }));
      svg.appendChild(svgText(310, 46, "IR(s)", "start"));
      svg.appendChild(svgText(160, 86, "+  UR(s)  −"));
    } else if (name === "circuit-L-series") {
      svg.setAttribute("viewBox", "0 0 360 140");
      svg.setAttribute("height", "140");
      svg.appendChild(svgEl("line", { x1: 30, y1: 50, x2: 90, y2: 50, stroke: "#111", "stroke-width": 1.6 }));
      svg.appendChild(svgEl("polygon", { points: "90,50 76,45 76,55", fill: "#111" }));
      svg.appendChild(svgText(40, 36, "IL(s)", "start"));
      // inductor coils
      for (let i = 0; i < 4; i++) svg.appendChild(svgEl("path", { d: "M" + (100 + i * 18) + " 50 a9 14 0 0 1 18 0", fill: "none", stroke: "#111", "stroke-width": 1.6 }));
      svg.appendChild(svgText(136, 28, "Ls"));
      // voltage source
      svg.appendChild(svgEl("line", { x1: 172, y1: 50, x2: 200, y2: 50, stroke: "#111", "stroke-width": 1.6 }));
      svg.appendChild(svgEl("circle", { cx: 230, cy: 50, r: 16, fill: "none", stroke: "#111", "stroke-width": 1.6 }));
      svg.appendChild(svgText(216, 55, "−", "middle"));
      svg.appendChild(svgText(244, 55, "+", "middle"));
      svg.appendChild(svgText(230, 22, "LiL(0−)"));
      svg.appendChild(svgEl("line", { x1: 246, y1: 50, x2: 330, y2: 50, stroke: "#111", "stroke-width": 1.6 }));
      svg.appendChild(svgText(70, 96, "+", "start"));
      svg.appendChild(svgText(200, 110, "UL(s)"));
      svg.appendChild(svgText(320, 96, "−", "end"));
    } else if (name === "circuit-L-parallel") {
      svg.setAttribute("viewBox", "0 0 360 160");
      svg.setAttribute("height", "160");
      svg.appendChild(svgEl("line", { x1: 30, y1: 40, x2: 90, y2: 40, stroke: "#111", "stroke-width": 1.6 }));
      svg.appendChild(svgEl("polygon", { points: "90,40 76,35 76,45", fill: "#111" }));
      svg.appendChild(svgText(36, 28, "IL(s)", "start"));
      for (let i = 0; i < 4; i++) svg.appendChild(svgEl("path", { d: "M" + (110 + i * 18) + " 40 a9 14 0 0 1 18 0", fill: "none", stroke: "#111", "stroke-width": 1.6 }));
      svg.appendChild(svgText(146, 20, "Ls"));
      svg.appendChild(svgEl("line", { x1: 182, y1: 40, x2: 300, y2: 40, stroke: "#111", "stroke-width": 1.6 }));
      svg.appendChild(svgEl("line", { x1: 100, y1: 40, x2: 100, y2: 100, stroke: "#111", "stroke-width": 1.4 }));
      svg.appendChild(svgEl("line", { x1: 260, y1: 40, x2: 260, y2: 100, stroke: "#111", "stroke-width": 1.4 }));
      svg.appendChild(svgEl("line", { x1: 100, y1: 100, x2: 140, y2: 100, stroke: "#111", "stroke-width": 1.4 }));
      svg.appendChild(svgEl("line", { x1: 200, y1: 100, x2: 260, y2: 100, stroke: "#111", "stroke-width": 1.4 }));
      svg.appendChild(svgEl("circle", { cx: 170, cy: 100, r: 16, fill: "none", stroke: "#111", "stroke-width": 1.6 }));
      svg.appendChild(svgEl("polygon", { points: "196,100 184,95 184,105", fill: "#111" }));
      svg.appendChild(svgText(170, 132, "iL(0−)/s"));
      svg.appendChild(svgText(70, 70, "+", "start"));
      svg.appendChild(svgText(200, 78, "UL(s)"));
      svg.appendChild(svgText(280, 70, "−"));
    } else if (name === "circuit-C-series") {
      svg.setAttribute("viewBox", "0 0 360 140");
      svg.setAttribute("height", "140");
      svg.appendChild(svgEl("line", { x1: 30, y1: 50, x2: 130, y2: 50, stroke: "#111", "stroke-width": 1.6 }));
      svg.appendChild(svgEl("polygon", { points: "130,50 116,45 116,55", fill: "#111" }));
      svg.appendChild(svgText(40, 36, "IC(s)", "start"));
      svg.appendChild(svgEl("line", { x1: 150, y1: 32, x2: 150, y2: 68, stroke: "#111", "stroke-width": 2 }));
      svg.appendChild(svgEl("line", { x1: 162, y1: 32, x2: 162, y2: 68, stroke: "#111", "stroke-width": 2 }));
      svg.appendChild(svgText(156, 22, "1/(sC)"));
      svg.appendChild(svgEl("line", { x1: 162, y1: 50, x2: 200, y2: 50, stroke: "#111", "stroke-width": 1.6 }));
      svg.appendChild(svgEl("circle", { cx: 230, cy: 50, r: 16, fill: "none", stroke: "#111", "stroke-width": 1.6 }));
      svg.appendChild(svgText(216, 55, "+", "middle"));
      svg.appendChild(svgText(246, 55, "−", "middle"));
      svg.appendChild(svgText(230, 22, "uC(0−)/s"));
      svg.appendChild(svgEl("line", { x1: 246, y1: 50, x2: 330, y2: 50, stroke: "#111", "stroke-width": 1.6 }));
      svg.appendChild(svgText(70, 96, "+", "start"));
      svg.appendChild(svgText(200, 110, "UC(s)"));
      svg.appendChild(svgText(320, 96, "−", "end"));
    } else if (name === "circuit-C-parallel") {
      svg.setAttribute("viewBox", "0 0 360 160");
      svg.setAttribute("height", "160");
      svg.appendChild(svgEl("line", { x1: 30, y1: 40, x2: 140, y2: 40, stroke: "#111", "stroke-width": 1.6 }));
      svg.appendChild(svgEl("polygon", { points: "140,40 126,35 126,45", fill: "#111" }));
      svg.appendChild(svgText(36, 28, "IC(s)", "start"));
      svg.appendChild(svgEl("line", { x1: 170, y1: 22, x2: 170, y2: 58, stroke: "#111", "stroke-width": 2 }));
      svg.appendChild(svgEl("line", { x1: 182, y1: 22, x2: 182, y2: 58, stroke: "#111", "stroke-width": 2 }));
      svg.appendChild(svgText(176, 16, "1/(sC)"));
      svg.appendChild(svgEl("line", { x1: 182, y1: 40, x2: 300, y2: 40, stroke: "#111", "stroke-width": 1.6 }));
      svg.appendChild(svgEl("line", { x1: 130, y1: 40, x2: 130, y2: 100, stroke: "#111", "stroke-width": 1.4 }));
      svg.appendChild(svgEl("line", { x1: 250, y1: 40, x2: 250, y2: 100, stroke: "#111", "stroke-width": 1.4 }));
      svg.appendChild(svgEl("line", { x1: 130, y1: 100, x2: 154, y2: 100, stroke: "#111", "stroke-width": 1.4 }));
      svg.appendChild(svgEl("line", { x1: 206, y1: 100, x2: 250, y2: 100, stroke: "#111", "stroke-width": 1.4 }));
      svg.appendChild(svgEl("circle", { cx: 180, cy: 100, r: 16, fill: "none", stroke: "#111", "stroke-width": 1.6 }));
      svg.appendChild(svgEl("polygon", { points: "164,100 176,95 176,105", fill: "#111" }));
      svg.appendChild(svgText(180, 132, "C uC(0−)"));
      svg.appendChild(svgText(90, 70, "+", "start"));
      svg.appendChild(svgText(200, 78, "UC(s)"));
      svg.appendChild(svgText(270, 70, "−"));
    } else {
      return null;
    }
    return svg;
  }

  function renderEntry(entry, opts) {
    opts = opts || {};
    const ch = chapterById(entry.chapter);
    const art = el("article", { className: "entry", id: "e-" + entry.id });
    const head = el("header");
    head.appendChild(el("h2", { text: entry.title }));
    if (ch) head.appendChild(el("span", { className: "ch-tag", text: ch.short || ch.title }));
    const pgs = entry.pages && entry.pages.length > 1
      ? "PDF p." + entry.pages[0] + "–" + entry.pages[entry.pages.length - 1]
      : "PDF p." + entry.page;
    head.appendChild(el("span", { className: "page-tag", text: pgs }));
    art.appendChild(head);
    if (!opts.skipSection && entry.section) {
      art.appendChild(el("p", { className: "block-text", text: entry.section }));
    }
    renderBlocks(art, entry.blocks);
    return art;
  }

  /* ---------- views ---------- */
  let currentView = "toc";
  const pointerIsCoarse = window.matchMedia("(pointer: coarse)");
  const narrowScreen = window.matchMedia("(max-width: 640px)");

  function showView(name, focusSearch) {
    const changed = currentView !== name;
    currentView = name;
    ["toc", "search", "transforms", "drill"].forEach(function (v) {
      const sec = $("view-" + v);
      const tab = $("tab-" + v);
      const on = v === name;
      if (sec) sec.hidden = !on;
      if (tab) {
        tab.setAttribute("aria-selected", String(on));
        tab.tabIndex = on ? 0 : -1;
      }
    });
    if (name === "search" && focusSearch) $("q").focus({ preventScroll: true });
    if (name === "drill" && changed) refreshDrill();
    if (name === "transforms") renderTransformPanel(document.querySelector('.subtab[aria-pressed="true"]').dataset.tfView);
    if (changed) window.scrollTo(0, 0);
  }

  function buildToc() {
    const box = $("toc-list");
    box.textContent = "";
    data().chapters.forEach(function (ch) {
      const card = el("div", { className: "toc-chapter", dataset: { id: ch.id } });
      const sectionListId = "toc-sections-" + ch.id;
      const btn = el("button", { type: "button", "aria-expanded": "false", "aria-controls": sectionListId },
        el("span", { text: ch.title }),
        el("small", { text: "PDF p." + ch.pages[0] + "–" + ch.pages[1] + " · " + ch.sections.length + " 节" })
      );
      btn.addEventListener("click", function () {
        const open = !card.classList.contains("open");
        const previous = box.querySelector(".toc-chapter.open");
        if (previous) {
          previous.classList.remove("open");
          previous.firstElementChild.setAttribute("aria-expanded", "false");
        }
        card.classList.toggle("open", open);
        btn.setAttribute("aria-expanded", String(open));
      });
      const secs = el("div", { className: "toc-sections", id: sectionListId });
      const allBtn = el("button", { type: "button", text: "查看整章" });
      allBtn.addEventListener("click", function () { openChapter(ch.id, null, allBtn); });
      secs.appendChild(allBtn);
      ch.sections.forEach(function (s) {
        const b = el("button", { type: "button", text: s.title + (s.page ? "  ·  p." + s.page : "") });
        b.addEventListener("click", function () { openChapter(ch.id, s.id, b); });
        secs.appendChild(b);
      });
      card.appendChild(btn);
      card.appendChild(secs);
      box.appendChild(card);
    });
  }

  function openChapter(chapterId, sectionId, opener) {
    const overview = $("toc-overview");
    const content = $("toc-content");
    const previousScroll = window.scrollY;
    overview.hidden = true;
    content.hidden = false;
    clearMath(content);
    const ch = chapterById(chapterId);
    const back = el("p", { className: "back-link" });
    const bb = el("button", { type: "button", text: "← 返回目录" });
    bb.addEventListener("click", function () {
      content.hidden = true;
      clearMath(content);
      overview.hidden = false;
      opener.focus({ preventScroll: true });
      window.scrollTo(0, previousScroll);
    });
    back.appendChild(bb);
    content.appendChild(back);
    const section = ch.sections.find(function (s) { return s.id === sectionId; });
    const heading = el("header", { className: "view-head" },
      el("h1", { text: section ? section.title : ch.title, tabindex: "-1" })
    );
    if (section) heading.appendChild(el("p", { text: ch.title }));
    content.appendChild(heading);
    const entries = data().entries.filter(function (e) {
      if (e.chapter !== chapterId) return false;
      if (sectionId && e.sectionId !== sectionId) return false;
      return true;
    });
    entries.forEach(function (e) { content.appendChild(renderEntry(e)); });
    window.scrollTo(0, 0);
    heading.firstElementChild.focus({ preventScroll: true });
    typeset(content);
  }

  function fillChapterSelect(sel, withAll) {
    sel.textContent = "";
    if (withAll) sel.appendChild(el("option", { value: "", text: "全部章节" }));
    data().chapters.forEach(function (ch) {
      sel.appendChild(el("option", { value: ch.id, text: ch.title }));
    });
  }

  function haystack(entry) {
    const parts = [entry.title, entry.section, entry.chapter, "p." + entry.page, "PDF p." + entry.page];
    (entry.pages || []).forEach(function (pg) { parts.push("p." + pg, "PDF p." + pg); });
    const ch = chapterById(entry.chapter);
    if (ch) parts.push(ch.title, ch.short);
    (entry.keywords || []).forEach(function (k) { parts.push(k); });
    (entry.blocks || []).forEach(function walk(b) {
      if (!b) return;
      if (b.text) parts.push(b.text);
      if (b.tex) parts.push(b.tex);
      if (b.caption) parts.push(b.caption);
      (b.parts || []).forEach(function (p) {
        if (typeof p === "string") parts.push(p);
        else if (p) { if (p.text) parts.push(p.text); if (p.tex) parts.push(p.tex); }
      });
      (b.cols || []).forEach(function (c) { walk(typeof c === "object" ? c : { text: c }); });
      (b.rows || []).forEach(function (row) {
        row.forEach(function (cell) {
          if (Array.isArray(cell)) cell.forEach(function (c) { walk(typeof c === "object" ? c : { text: c }); });
          else walk(typeof cell === "object" ? cell : { text: cell });
        });
      });
    });
    return parts.join("\n").toLowerCase();
  }

  const hayCache = new Map();
  function getHay(e) {
    if (!hayCache.has(e.id)) hayCache.set(e.id, haystack(e));
    return hayCache.get(e.id);
  }

  function runSearch() {
    const q = ($("q").value || "").trim().toLowerCase();
    const ch = $("chapter-filter").value;
    const root = $("search-results");
    clearMath(root);
    if (!q && !ch) {
      $("search-meta").textContent = "输入关键词，或先选一章浏览。";
      return;
    }
    const hits = data().entries.filter(function (e) {
      if (ch && e.chapter !== ch) return false;
      if (!q) return true;
      return getHay(e).indexOf(q) !== -1;
    });
    $("search-meta").textContent = hits.length ? "共 " + hits.length + " 条" : "没有找到相关公式。";
    hits.forEach(function (e) { root.appendChild(renderEntry(e)); });
    typeset(root);
  }

  function renderTransformPanel(name) {
    const panel = $("tf-" + name);
    if (panel.dataset.ready) return;
    if (name === "pairs") renderTransformPairs(panel);
    else if (name === "props") renderTransformComparison(panel);
    else {
      data().entries.filter(function (e) { return (e.tags || []).indexOf("THEOREM") !== -1 || e.role === "theorem"; })
        .forEach(function (e) { panel.appendChild(renderEntry(e)); });
    }
    panel.dataset.ready = "1";
    typeset(panel);
  }

  function renderTransformPairs(pairs) {
    const groups = [
      { key: "FS", label: "傅里叶级数", detail: "（三角 / 指数）" },
      { key: "FT", label: "傅里叶变换", detail: "对与性质" },
      { key: "LT", label: "拉普拉斯变换", detail: "对、ROC 与性质" },
      { key: "ZT", label: "Z 变换", detail: "对、ROC 与性质" }
    ];
    const jump = el("nav", { className: "transform-jump", "aria-label": "跳转到变换" });
    pairs.appendChild(jump);
    groups.forEach(function (g) {
      const id = "transform-" + g.key;
      jump.appendChild(el("a", { href: "#" + id, text: g.label }));
      const box = el("section", { className: "tf-block", id: id, "aria-labelledby": id + "-heading" });
      box.appendChild(el("h2", { id: id + "-heading", text: g.label + g.detail }));
      data().entries.filter(function (e) { return (e.tags || []).indexOf(g.key) !== -1 && (e.role === "pair" || e.role === "prop" || e.role === "def"); })
        .forEach(function (e) { box.appendChild(renderEntry(e)); });
      pairs.appendChild(box);
    });
  }

  function renderTransformComparison(props) {
    const cmp = data().compare || [];
    if (cmp.length) {
      const wrap = el("div", { className: "table-wrap" });
      const labels = ["傅里叶变换", "拉普拉斯变换（单边）", "Z 变换"];
      const table = el("table", { className: "data compare-table", role: "table", "aria-labelledby": "compare-title" });
      const thead = el("thead", { role: "rowgroup" });
      const hr = el("tr", { role: "row" });
      ["性质"].concat(labels).forEach(function (label) {
        hr.appendChild(el("th", { text: label, scope: "col", role: "columnheader" }));
      });
      thead.appendChild(hr); table.appendChild(thead);
      const tbody = el("tbody", { role: "rowgroup" });
      cmp.forEach(function (row) {
        const tr = el("tr", { role: "row" });
        tr.appendChild(el("th", { scope: "row", role: "rowheader", text: row.name }));
        [row.FT, row.LT, row.ZT].forEach(function (cell, index) {
          const td = el("td", { role: "cell" });
          td.appendChild(el("span", { className: "compare-label", text: labels[index], "aria-hidden": "true" }));
          const value = el("div", { className: "compare-value" });
          if (cell && cell.tex) setTex(value, cell.tex, false);
          else value.textContent = (cell && cell.text) || (typeof cell === "string" ? cell : "—");
          td.appendChild(value);
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      wrap.appendChild(table);
      props.appendChild(el("h2", { id: "compare-title", text: "同一性质对照" }));
      props.appendChild(el("p", { className: "block-text", text: "「—」表示笔记未列出对应公式。" }));
      props.appendChild(wrap);
    }

  }

  /* ---------- drill ---------- */
  let drillMode = "all";
  let drillQueue = [];
  let drillIndex = 0;
  let revealed = false;

  function allCards() {
    return data().cards || [];
  }
  function scopedCards() {
    const scope = $("drill-scope").value;
    const prog = loadProgress();
    return allCards().filter(function (c) {
      if (scope && c.chapter !== scope) return false;
      const g = prog[c.id] && prog[c.id].grade;
      if (drillMode === "unseen") return !g;
      if (drillMode === "again") return g === "again";
      if (drillMode === "hard") return g === "hard";
      return true;
    });
  }

  function refreshStats() {
    const prog = loadProgress();
    const cards = allCards();
    const scope = $("drill-scope").value;
    const inScope = cards.filter(function (c) { return !scope || c.chapter === scope; });
    let known = 0, weak = 0;
    inScope.forEach(function (c) {
      const g = prog[c.id] && prog[c.id].grade;
      if (g === "good") known++;
      if (g === "again" || g === "hard") weak++;
    });
    $("drill-known").textContent = String(known);
    $("drill-weak").textContent = String(weak);
    $("drill-round").textContent = Math.min(drillIndex + 1, drillQueue.length) + " / " + drillQueue.length;
    $("drill-progress").max = Math.max(drillQueue.length, 1);
    $("drill-progress").value = drillQueue.length ? drillIndex : 0;
  }

  function startDrill() {
    drillQueue = scopedCards().slice();
    drillIndex = 0;
    revealed = false;
    showCard();
  }

  function showCard() {
    const cardEl = $("drill-card");
    const empty = $("drill-empty");
    const controls = $("drill-controls");
    refreshStats();
    if (!drillQueue.length || drillIndex >= drillQueue.length) {
      cardEl.hidden = true;
      controls.hidden = true;
      empty.hidden = false;
      empty.querySelector("h2").textContent = drillQueue.length === 0 ? "这一范围暂时没有卡片" : "本轮已经刷完";
      empty.querySelector("p").textContent = drillQueue.length === 0 ? "换一个章节，或把模式改回「全部」。" : "可以换范围继续，或把没记住的再背一轮。";
      return;
    }
    empty.hidden = true;
    cardEl.hidden = false;
    controls.hidden = false;
    const c = drillQueue[drillIndex];
    const ch = chapterById(c.chapter);
    $("drill-topic").textContent = (ch ? ch.short + " · " : "") + (c.section || "");
    $("drill-page").textContent = "PDF p." + c.page;
    const front = $("drill-front");
    const back = $("drill-back");
    clearMath(front);
    clearMath(back);
    renderBlocks(front, c.front);
    renderBlocks(back, c.back);
    back.hidden = true;
    revealed = false;
    $("drill-reveal").hidden = false;
    $("drill-grades").hidden = true;
    typeset(front);
  }

  function revealCard() {
    if (revealed || $("drill-controls").hidden) return;
    revealed = true;
    const revealWasFocused = document.activeElement === $("drill-reveal");
    $("drill-back").hidden = false;
    $("drill-reveal").hidden = true;
    $("drill-grades").hidden = false;
    if (revealWasFocused && !pointerIsCoarse.matches) $("drill-grades").querySelector("button").focus({ preventScroll: true });
    typeset($("drill-back"));
  }

  function gradeCard(grade) {
    if (!drillQueue[drillIndex]) return;
    const id = drillQueue[drillIndex].id;
    const prog = loadProgress();
    prog[id] = { grade: grade, t: Date.now() };
    saveProgress(prog);
    if (grade === "again") {
      drillQueue.push(drillQueue[drillIndex]);
    }
    drillIndex++;
    revealed = false;
    showCard();
    if (narrowScreen.matches) {
      const target = $("drill-card").hidden ? $("drill-empty") : $("drill-card");
      target.scrollIntoView({ block: "nearest" });
    }
  }

  function fillDrillScope() {
    const sel = $("drill-scope");
    sel.textContent = "";
    sel.appendChild(el("option", { value: "", text: "全部章节" }));
    const byCh = {};
    allCards().forEach(function (c) { byCh[c.chapter] = (byCh[c.chapter] || 0) + 1; });
    data().chapters.forEach(function (ch) {
      const n = byCh[ch.id] || 0;
      sel.appendChild(el("option", { value: ch.id, text: ch.title + "（" + n + "）" }));
    });
  }

  function refreshDrill() {
    if (!$("drill-scope").options.length) fillDrillScope();
    startDrill();
  }

  function bind() {
    const tabs = Array.from(document.querySelectorAll(".tabs [data-view]"));
    tabs.forEach(function (btn, index) {
      btn.addEventListener("click", function (ev) {
        showView(btn.dataset.view, ev.detail > 0 && !pointerIsCoarse.matches);
      });
      btn.addEventListener("keydown", function (ev) {
        let next;
        if (ev.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
        else if (ev.key === "ArrowRight") next = (index + 1) % tabs.length;
        else if (ev.key === "Home") next = 0;
        else if (ev.key === "End") next = tabs.length - 1;
        else return;
        ev.preventDefault();
        showView(tabs[next].dataset.view, false);
        tabs[next].focus({ preventScroll: true });
      });
    });
    fillChapterSelect($("chapter-filter"), true);
    $("q").addEventListener("input", runSearch);
    $("q").addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" && !ev.isComposing && pointerIsCoarse.matches) ev.target.blur();
    });
    $("chapter-filter").addEventListener("change", runSearch);
    document.querySelectorAll(".subtab").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const name = btn.getAttribute("data-tf-view");
        document.querySelectorAll(".subtab").forEach(function (b) {
          b.setAttribute("aria-pressed", String(b === btn));
        });
        $("tf-pairs").hidden = name !== "pairs";
        $("tf-props").hidden = name !== "props";
        $("tf-defs").hidden = name !== "defs";
        renderTransformPanel(name);
      });
    });
    document.querySelectorAll("#view-drill .modes [data-drill-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        drillMode = btn.getAttribute("data-drill-mode");
        document.querySelectorAll("#view-drill .modes [data-drill-mode]").forEach(function (b) {
          b.setAttribute("aria-pressed", b === btn ? "true" : "false");
        });
        startDrill();
      });
    });
    $("drill-scope").addEventListener("change", startDrill);
    $("drill-reveal").addEventListener("click", revealCard);
    $("drill-grades").addEventListener("click", function (ev) {
      const b = ev.target.closest("[data-grade]");
      if (b) gradeCard(b.getAttribute("data-grade"));
    });
    document.addEventListener("keydown", function (ev) {
      if (currentView !== "drill") return;
      if (ev.target.closest("input, select, textarea")) return;
      if (ev.key === " " || ev.key === "Enter") {
        if (ev.target.closest("button, a, [tabindex]")) return;
        ev.preventDefault();
        if (!revealed) revealCard();
      } else if (revealed && ev.key === "1") gradeCard("again");
      else if (revealed && ev.key === "2") gradeCard("hard");
      else if (revealed && ev.key === "3") gradeCard("good");
    });
  }

  function boot() {
    if (!window.SANDS) {
      document.querySelector("main").appendChild(el("p", { text: "数据未能加载，请检查 data.js。" }));
      return;
    }
    buildToc();
    bind();
    runSearch();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
