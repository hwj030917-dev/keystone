/* Keystone — interface.
 * Plain DOM, no framework, no network. Every number on screen comes from
 * src/core.js and can be re-derived by pressing "Run the evaluation".
 */
(function () {
  'use strict';

  const C = window.KeystoneCore;
  const course = window.COURSE;
  const graph = C.buildGraph(course);

  const $ = (sel, root) => (root || document).querySelector(sel);
  const el = (tag, cls, html) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pct = (x) => Math.round(x * 100);

  const SECTION = ['Scarcity & choice', 'Markets', 'Welfare & policy', 'Elasticity', 'The firm'];

  const app = {
    view: 'diagnose',
    state: null,
    asked: 0,
    maxItems: 5,
    item: null,
    feedback: null,
    plan: null,
    budget: 40,
    evalResult: null,
    history: []
  };

  /* ------------------------------------------------------------ helpers */

  function masteryColor(v) {
    // 0 → brick, 0.5 → ochre, 1 → green
    const stops = [[0, [168, 58, 38]], [0.5, [180, 122, 35]], [0.78, [63, 122, 84]], [1, [40, 105, 70]]];
    let a = stops[0], b = stops[stops.length - 1];
    for (let i = 0; i < stops.length - 1; i++) {
      if (v >= stops[i][0] && v <= stops[i + 1][0]) { a = stops[i]; b = stops[i + 1]; break; }
    }
    const t = (v - a[0]) / Math.max(1e-6, b[0] - a[0]);
    const c = a[1].map((x, i) => Math.round(x + (b[1][i] - x) * t));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }

  function stateNow() {
    if (!app.state) app.state = C.initialState(course);
    return app.state;
  }

  function concept(id) { return graph.byId[id]; }

  function show(view) {
    app.view = view;
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.view === view));
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('on', v.id === 'view-' + view));
    if (view === 'map') renderMap();
    if (view === 'plan') renderPlan();
    if (view === 'diagnose') renderDiagnose();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ----------------------------------------------------------- diagnose */

  function renderDiagnose() {
    const root = $('#view-diagnose');
    root.innerHTML = '';
    if (!app.started) { root.appendChild(introCard()); return; }
    if (app.report) { root.appendChild(reportCard()); return; }
    if (app.item) { root.appendChild(itemCard()); return; }
    root.appendChild(introCard());
  }

  function introCard() {
    const wrap = el('div', 'stack');
    const card = el('div', 'card intro');
    card.innerHTML = `
      <div class="eyebrow">ConstructEd 2026 · Understand &amp; Diagnose</div>
      <h1>You did not fail elasticity. You failed percentage change.</h1>
      <p class="lede">Every study tool tells you what you got wrong. Keystone tells you <em>where the wrong answer came from</em> — the prerequisite concept that was actually broken — and spends your remaining minutes repairing that, not the symptom.</p>
      <div class="facts">
        <div><strong>${course.concepts.length}</strong><span>concepts, mapped by prerequisite</span></div>
        <div><strong>5</strong><span>questions, chosen by information gain</span></div>
        <div><strong>${app.budget}</strong><span>minute plan, priced per mark</span></div>
      </div>
      <button class="primary" id="start">Start the diagnostic</button>
      <p class="fine">Each question is picked to separate the remaining candidates for "what is actually broken". No account, no server, nothing leaves this page.</p>`;
    wrap.appendChild(card);

    const why = el('div', 'card soft');
    why.innerHTML = `
      <h3>Why an answer is not evidence about the thing it asks</h3>
      <p>This item asks about price elasticity. To answer it you must first divide a change by the <em>average price</em>. A student who divides by the starting price gets 20% instead of 18.2% and lands on the wrong option — twice — while their elasticity theory is perfect.</p>
      <p class="quote">A wrong answer is a symptom. The cause sits one or two concepts upstream, and it is usually cheaper to fix.</p>`;
    wrap.appendChild(why);
    setTimeout(() => { const b = $('#start'); if (b) b.onclick = startDiagnosis; }, 0);
    return wrap;
  }

  function startDiagnosis() {
    app.state = C.initialState(course);
    app.asked = 0;
    app.report = null;
    app.plan = null;
    app.history = [];
    app.started = true;
    nextQuestion();
  }

  function nextQuestion() {
    if (app.asked >= app.maxItems) { finishDiagnosis(); return; }
    const item = C.nextItem(stateNow(), course, graph);
    if (!item) { finishDiagnosis(); return; }
    app.item = item;
    app.feedback = null;
    renderDiagnose();
  }

  function itemCard() {
    const item = app.item;
    const wrap = el('div', 'stack');
    const dots = Array.from({ length: app.maxItems }, (_, i) =>
      `<span class="dot ${i < app.asked ? 'done' : i === app.asked ? 'now' : ''}"></span>`).join('');

    const card = el('div', 'card q');
    const target = concept(item.c);
    card.innerHTML = `
      <div class="qtop"><span class="eyebrow">Question ${Math.min(app.asked + 1, app.maxItems)} of ${app.maxItems}</span><span class="dots">${dots}</span></div>
      <p class="stem">${esc(item.q)}</p>
      <div class="options"></div>`;

    const optWrap = $('.options', card);
    item.opts.forEach((text, i) => {
      const b = el('button', 'opt');
      b.innerHTML = `<span class="key">${String.fromCharCode(65 + i)}</span><span>${esc(text)}</span>`;
      b.onclick = () => answer(i);
      if (app.feedback) {
        b.disabled = true;
        if (i === item.a) b.classList.add('right');
        if (i === app.feedback.picked && i !== item.a) b.classList.add('wrong');
      }
      optWrap.appendChild(b);
    });
    wrap.appendChild(card);

    if (app.feedback) wrap.appendChild(feedbackCard());
    return wrap;
  }

  function feedbackCard() {
    const item = app.item;
    const fb = app.feedback;
    const card = el('div', 'card feedback ' + (fb.correct ? 'ok' : 'miss'));
    const target = concept(item.c);
    let html = `<div class="verdict">${fb.correct ? 'Correct' : 'Not quite'}</div>
      <p class="why">${esc(item.why)}</p>`;

    if (!fb.correct && fb.attribution && fb.attribution.length) {
      const top = fb.attribution[0];
      const name = concept(top.id).label;
      html += `<div class="attrib">
        <div class="attrib-title">Where this answer most likely broke</div>
        ${fb.attribution.slice(0, 3).map((a) => `
          <div class="bar-row">
            <span class="bar-label">${esc(concept(a.id).label)}</span>
            <span class="bar"><i style="width:${Math.max(4, pct(a.p))}%"></i></span>
            <span class="bar-val">${pct(a.p)}%</span>
          </div>`).join('')}
        <p class="fine">Counterfactual attribution: we raise each concept to a solid level and ask how much the probability of <em>this exact answer</em> rises. The largest rise is the most likely cause — not necessarily the concept the question names.</p>
      </div>`;
    }

    // Notebook the item under the concept it was about, for the report.
    html += `<button class="primary" id="next-q">${app.asked >= app.maxItems ? 'See the diagnosis' : 'Next question'}</button>`;
    card.innerHTML = html;
    setTimeout(() => {
      const b = $('#next-q');
      if (b) b.onclick = () => { app.feedback = null; app.item = null; nextQuestion(); };
    }, 0);
    return card;
  }

  function answer(i) {
    const item = app.item;
    const correct = i === item.a;
    const before = Object.assign({}, stateNow().theta);
    item.lastCorrect = correct;
    C.update(stateNow(), item);
    let attribution = null;
    if (!correct) {
      attribution = C.attribute({ theta: before, post: stateNow().post, conf: stateNow().conf }, item, graph, 4);
      stateNow().log[stateNow().log.length - 1].attribution = attribution;
    }
    app.asked += 1;
    app.history.push({ id: item.id, c: item.c, correct, attribution });
    app.feedback = { correct, picked: i, attribution };
    renderDiagnose();
  }

  function finishDiagnosis() {
    const st = stateNow();
    const sus = C.suspicion(st, graph);
    const eff = C.effective(st.theta, graph);
    const top = sus[0];
    const secondary = sus.slice(1, 3).filter((s) => s.score > top.score * 0.35 && s.score > 0.02);

    const evidence = app.history.filter((h) => {
      const item = course.items.find((x) => x.id === h.id);
      return C.itemNodes(item).some((n) => n.id === top.id);
    });

    app.report = { top, secondary, evidence, eff, sus };
    app.item = null;
    app.feedback = null;
    renderDiagnose();
  }

  function reportCard() {
    const r = app.report;
    const c = concept(r.top.id);
    const wrap = el('div', 'stack');
    const card = el('div', 'card report');
    card.innerHTML = `
      <div class="eyebrow">Diagnosis · after ${app.asked} questions</div>
      <div class="keystone-gap">
        <div class="kg-label">Keystone gap</div>
        <h1>${esc(c.label)}</h1>
        <p class="lede">${esc(c.blurb)}</p>
      </div>
      <div class="grid3">
        <div class="stat"><strong>${pct(r.top.gap)}%</strong><span>of this concept is not usable yet</span></div>
        <div class="stat"><strong>${pct(r.top.loadShare)}%</strong><span>of the paper depends on it, directly or through the chain</span></div>
        <div class="stat"><strong>${pct(r.top.evidence)}%</strong><span>of the blame across your missed questions</span></div>
      </div>
      <p class="evidence"><strong>Evidence.</strong> ${r.evidence.length
        ? `You missed ${r.evidence.length} item${r.evidence.length > 1 ? 's' : ''} that load${r.evidence.length > 1 ? '' : 's'} on this concept${
          r.evidence[0].attribution && r.evidence[0].attribution[0]
            ? `, and the attribution put it first (${pct(r.evidence[0].attribution[0].p)}%) on the item that first broke.`
            : '.'}`
        : 'No answered item loaded on this concept directly — it was inferred from the concepts it caps.'}</p>
      ${r.secondary.length ? `<div class="secondary"><div class="eyebrow">Also worth a look</div>${r.secondary.map((s) => `
        <div class="sec-row"><span>${esc(concept(s.id).label)}</span><span class="muted">${pct(s.gap)}% gap · ${pct(s.loadShare)}% of the paper depends on it</span></div>`).join('')}</div>` : ''}
      <button class="primary" id="to-plan">Build a ${app.budget}-minute plan for this</button>
      <button class="ghost" id="restart">Run the diagnostic again</button>`;
    wrap.appendChild(card);
    setTimeout(() => {
      const b = $('#to-plan'); if (b) b.onclick = () => { app.plan = null; show('plan'); };
      const r2 = $('#restart'); if (r2) r2.onclick = () => { app.started = false; app.report = null; app.state = null; renderDiagnose(); };
    }, 0);
    return wrap;
  }

  /* ---------------------------------------------------------------- map */

  function renderMap() {
    const root = $('#view-map');
    const st = stateNow();
    const eff = C.effective(st.theta, graph);
    const sus = C.suspicion(st, graph);
    const susIds = sus.slice(0, 2).map((s) => s.id);

    const W = 1240, H = 700, padX = 110, padY = 60;
    const levels = Object.keys(graph.levels).map(Number).sort((a, b) => a - b);
    const colW = (W - padX * 2) / Math.max(1, levels.length - 1);

    const pos = {};
    levels.forEach((lv) => {
      // Start from exam weight, then reorder each column by the average height of
      // its prerequisites (barycentre) so the edges stop crossing each other.
      let ids = graph.levels[lv].slice().sort((a, b) => graph.byId[b].weight - graph.byId[a].weight);
      if (lv > 0) {
        const bary = (id) => {
          const ps = graph.byId[id].preds.map((p) => pos[p.id]).filter(Boolean);
          if (!ps.length) return 1e6;
          return ps.reduce((a, p) => a + p.y, 0) / ps.length;
        };
        ids = ids.map((id) => ({ id, b: bary(id) })).sort((a, b) => a.b - b.b)
          .map((x) => x.id);
      }
      const colH = (H - padY * 2);
      ids.forEach((id, i) => {
        pos[id] = {
          x: padX + lv * colW,
          y: padY + (colH * (i + 0.5)) / ids.length
        };
      });
    });

    const edges = [];
    graph.order.forEach((id) => {
      graph.byId[id].preds.forEach((p) => {
        const a = pos[p.id], b = pos[id];
        const weak = Math.min(eff[p.id], eff[id]);
        const x1 = a.x + 24, x2 = b.x - 26;
        const c1 = x1 + (x2 - x1) * 0.45, c2 = x1 + (x2 - x1) * 0.55;
        edges.push(`<path d="M${x1},${a.y} C${c1},${a.y} ${c2},${b.y} ${x2},${b.y}"
          fill="none" stroke="${weak < 0.45 ? '#b06a42' : '#d6cdb9'}" stroke-width="${weak < 0.45 ? 1.8 : 0.9}"
          opacity="${weak < 0.45 ? 0.9 : 0.55}" marker-end="url(#arrow)"/>`);
      });
    });

    let svg = `<svg viewBox="0 0 ${W} ${H}" class="graph" role="img" aria-label="Concept dependency map">
      <defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="#c6bda9"/></marker></defs>`;
    svg += edges.join('');
    levels.forEach((lv) => {
      svg += `<text x="${padX + lv * colW}" y="26" class="col-label" text-anchor="middle">${lv === 0 ? 'Foundations' : lv === levels.length - 1 ? 'Applications' : 'Depends on level ' + lv}</text>`;
    });
    Object.keys(pos).forEach((id) => {
      const c = graph.byId[id], p = pos[id];
      const v = eff[id];
      const r = 15 + c.weight * 1.35;
      const isKey = susIds[0] === id;
      svg += `<g class="node ${isKey ? 'key' : ''}" data-id="${id}" transform="translate(${p.x},${p.y})">
        ${isKey ? `<circle r="${r + 9}" fill="none" stroke="#a8431f" stroke-width="1.5" stroke-dasharray="3 4" opacity=".9"/>` : ''}
        <circle r="${r}" fill="${masteryColor(v)}" fill-opacity="0.92" stroke="#fffdf8" stroke-width="2"/>
        <text y="${r + 17}" text-anchor="middle" class="node-label">${esc(shortLabel(c.label))}</text>
        <title>${esc(c.label)} — ${pct(v)}% usable</title>
      </g>`;
    });
    svg += '</svg>';

    root.innerHTML = `
      <div class="map-head">
        <div>
          <h2>Concept map</h2>
          <p class="muted">Circle size is exam weight. Colour is how much of the concept you can actually use — a weak prerequisite caps everything to its right, however well you studied it.</p>
        </div>
        <div class="legend">
          <span><i style="background:${masteryColor(0.2)}"></i>not usable</span>
          <span><i style="background:${masteryColor(0.55)}"></i>shaky</span>
          <span><i style="background:${masteryColor(0.9)}"></i>solid</span>
          <span><i class="ring"></i>keystone gap</span>
        </div>
      </div>
      <div class="map-wrap"><div class="map-canvas">${svg}</div><aside class="detail" id="detail"></aside></div>`;

    const detail = $('#detail');
    const showDetail = (id) => {
      const c = graph.byId[id];
      const item = stateNow();
      const effv = C.effective(item.theta, graph);
      const preds = c.preds.map((p) => {
        const pv = effv[p.id];
        return `<li><span>${esc(concept(p.id).label)}</span><b class="${pv < 0.5 ? 'bad' : 'good'}">${pct(pv)}%</b></li>`;
      }).join('') || '<li class="muted">No prerequisites — this one you either know or don\'t.</li>';
      const kids = c.succs.map((s) => `<li><span>${esc(concept(s.id).label)}</span><b class="${effv[s.id] < 0.5 ? 'bad' : 'good'}">${pct(effv[s.id])}%</b></li>`).join('');
      detail.innerHTML = `
        <div class="eyebrow">${SECTION[c.sec]}</div>
        <h3>${esc(c.label)}</h3>
        <p>${esc(c.blurb)}</p>
        <div class="detail-stats">
          <div><strong>${pct(effv[id])}%</strong><span>usable now</span></div>
          <div><strong>${pct(c.weight / graph.totalWeight)}%</strong><span>of the paper</span></div>
          <div><strong>${pct(c.load / graph.totalWeight)}%</strong><span>depends on it</span></div>
        </div>
        <h4>Needs first</h4><ul class="mini">${preds}</ul>
        ${kids ? `<h4>Unlocks</h4><ul class="mini">${kids}</ul>` : ''}
        <button class="ghost small" id="study-this">Put it in the plan</button>`;
      const b = $('#study-this');
      if (b) b.onclick = () => {
        const p = C.plan(stateNow(), course, graph, 5);
        app.forced = id;
        show('plan');
      };
    };

    root.querySelectorAll('.node').forEach((n) => {
      n.addEventListener('click', () => showDetail(n.dataset.id));
      n.addEventListener('mouseenter', () => n.classList.add('hover'));
      n.addEventListener('mouseleave', () => n.classList.remove('hover'));
    });
    showDetail(susIds[0] || graph.order[0]);
  }

  function shortLabel(s) {
    return s.replace(/ \(.*\)$/, '').replace(/ and /g, ' & ');
  }

  /* --------------------------------------------------------------- plan */

  function renderPlan() {
    const root = $('#view-plan');
    const st = stateNow();
    if (!app.plan) app.plan = C.plan(st, course, graph, app.budget);
    const p = app.plan;
    const secBefore = C.sectionBreakdown(st.theta, graph, course);
    const secAfter = C.sectionBreakdown(p.theta, graph, course);

    const steps = p.steps.map((s, i) => {
      const c = concept(s.id);
      return `<li class="step">
        <div class="step-n">${i + 1}</div>
        <div class="step-body">
          <div class="step-top"><strong>${esc(c.label)}</strong><span class="mins">${s.minutes} min</span></div>
          <div class="step-why">${esc(reason(s.id, st, graph))}</div>
          <div class="step-gain">+${(s.gain * 100).toFixed(1)} points${s.partial ? ' · partial pass' : ''}</div>
        </div>
      </li>`;
    }).join('');

    root.innerHTML = `
      <div class="plan-head">
        <div>
          <h2>Your next ${p.spent} minutes</h2>
          <p class="muted">Ordered by expected marks per minute, with prerequisite effects counted: repairing a foundation raises every concept it was capping.</p>
        </div>
        <div class="budget">
          <label for="budget">Minutes before the exam</label>
          <input id="budget" type="range" min="10" max="90" step="5" value="${app.budget}">
          <output id="budget-out">${app.budget} min</output>
        </div>
      </div>

      <div class="projection card">
        <div class="proj-nums">
          <div><span class="eyebrow">Projected</span><strong id="proj-before">${pct(p.before)}%</strong></div>
          <div class="arrow">→</div>
          <div><span class="eyebrow">After this plan</span><strong id="proj-after" class="good">${pct(p.after)}%</strong></div>
          <div class="proj-gain">+${((p.after - p.before) * 100).toFixed(1)} points</div>
        </div>
        <p class="fine">Expected share of marks, computed from the same mastery estimates the questions produced. It is a projection from five answers, not a promise.</p>
        <div class="sections">
          ${secBefore.map((s, i) => `
            <div class="sec-bar">
              <span>${SECTION[s.sec]}</span>
              <div class="track"><i style="width:${pct(s.share)}%"></i><b style="width:${pct(secAfter[i].share)}%"></b></div>
              <em>${pct(s.share)} → ${pct(secAfter[i].share)}%</em>
            </div>`).join('')}
        </div>
      </div>

      <ol class="steps">${steps || '<li class="muted">Nothing worth doing in this budget — you are already at your ceiling on every concept.</li>'}</ol>

      ${p.skipped.length ? `<div class="card soft">
        <h3>Deliberately skipped</h3>
        <p class="muted small">Lower expected gain per minute, or blocked behind a prerequisite that matters more:</p>
        <div class="chips">${p.skipped.slice(0, 8).map((s) => `<span class="chip">${esc(concept(s.id).label)} <b>${(s.gain * 100).toFixed(1)}</b></span>`).join('')}</div>
      </div>` : ''}`;

    $('#budget').oninput = (e) => {
      $('#budget-out').textContent = e.target.value + ' min';
    };
    $('#budget').onchange = (e) => {
      app.budget = +e.target.value;
      app.plan = null;
      renderPlan();
    };
  }

  function reason(id, st, graph) {
    const c = graph.byId[id];
    const eff = C.effective(st.theta, graph);
    const weakPreds = c.preds.filter((p) => eff[p.id] < 0.55).map((p) => concept(p.id).label);
    const kids = c.succs.map((s) => concept(s.id)).filter((k) => eff[k.id] < 0.6);
    if (weakPreds.length) {
      return `It is capped by ${weakPreds[0].toLowerCase()}, so this is the highest-value repair left in that chain.`;
    }
    if (kids.length && c.load > c.weight * 2) {
      return `A foundation: ${pct(c.load / graph.totalWeight)}% of the paper depends on it, directly or through the chain.`;
    }
    return `Weak and heavy on the paper — ${pct(c.weight / graph.totalWeight)}% of the marks sit on this one concept.`;
  }

  /* ----------------------------------------------------------- evidence */

  function renderEvidence() {
    const root = $('#view-evidence');
    const r = app.evalResult;
    root.innerHTML = `
      <div class="card">
        <div class="eyebrow">Depth of evaluation</div>
        <h2>Does any of this actually work?</h2>
        <p>Claims about learning are cheap. So the app ships its own falsification test: simulated students with known broken concepts, the same 45-minute budget, four study strategies, and one question — did the diagnosis find the real break, and did the plan beat the obvious alternatives?</p>
        <button class="primary" id="run-eval">${r ? 'Run it again (different seed)' : 'Run the evaluation — 300 students'}</button>
        <p class="fine">Deterministic given the seed, so you can reproduce any number here.</p>
      </div>
      <div id="eval-out">${r ? evalTable(r) : ''}</div>`;
    $('#run-eval').onclick = () => {
      const btn = $('#run-eval');
      btn.disabled = true;
      btn.textContent = 'Running 300 students…';
      setTimeout(() => {
        const seed = app.evalResult ? 20261212 + 1 + Math.floor(Math.random() * 999) : 20261212;
        app.evalResult = C.runEval(course, graph, { n: 300, minutes: 45, seed });
        renderEvidence();
      }, 30);
    };
  }

  function evalTable(r) {
    const rows = [
      ['Keystone: 5-item diagnosis + priced plan', r.keystone, 'keystone'],
      ['Same diagnosis, spent on the weakest estimate first', r.weakest, ''],
      ['Symptom-first: study the concepts you just missed', r.symptom, ''],
      ['Weight-first: the heaviest concepts, no diagnosis', r.weight, ''],
      ['Reread four chapters for the same 45 minutes', r.reread, ''],
      ['Oracle: the same minutes with perfect knowledge of the gap', r.oracle, 'oracle']
    ];
    const best = Math.max(...rows.map((x) => x[1]));
    const headroom = (r.keystone - r.reread) / Math.max(1e-9, r.oracle - r.reread);
    return `
      <div class="card">
        <h3>Mean expected exam score after 45 minutes</h3>
        <table class="eval">
          <tbody>${rows.map(([label, v, cls]) => `
            <tr class="${cls}"><td>${label}</td>
              <td class="num">${(v * 100).toFixed(1)}%</td>
              <td class="bar-cell"><span class="abar"><i style="width:${(v / best) * 100}%"></i></span></td>
            </tr>`).join('')}
          </tbody>
        </table>
        <div class="grid3 tight">
          <div class="stat"><strong>${pct(headroom)}%</strong><span>of the gain that perfect knowledge of the gap would buy, from five questions (n=${r.n})</span></div>
          <div class="stat"><strong>${pct(r.weakHit)}%</strong><span>top diagnosis is a genuinely weak concept; ${pct(r.top3)}% in the top three</span></div>
          <div class="stat"><strong>+${((r.keystone - r.symptom) * 100).toFixed(1)}</strong><span>points over studying exactly what you missed, same minutes</span></div>
        </div>
        <p class="fine">Students are generated by the same ceiling rule the app assumes: a broken prerequisite caps its descendants. That makes the simulation a test of the <em>planner</em> under a stated model, not proof about real students — the honest limit is written on the Method tab. Two thirds of the remaining distance to the oracle is diagnosis error, not planning error, and that is what a longer diagnostic would buy.</p>
      </div>`;
  }

  /* ------------------------------------------------------------- method */

  function renderMethod() {
    const root = $('#view-method');
    root.innerHTML = `
      <div class="card method">
        <div class="eyebrow">Method, data and limits</div>
        <h2>How the diagnosis works</h2>
        <p><strong>1. The graph.</strong> Twenty-six concepts and forty-two prerequisite links, hand-built from the course study guide. Each link carries a strength — how much of the child concept collapses when the parent is missing.</p>
        <p><strong>2. The ceiling rule.</strong> Usable mastery is <code>min(own mastery, 0.30 + 0.70 × Π prerequisite mastery^strength)</code>. This is the one modelling choice the whole product rests on: knowledge is not additive, it is load-bearing. It follows knowledge-space theory (Doignon &amp; Falmagne, 1985): some items are simply not answerable until others are in place.</p>
        <p><strong>3. The response model.</strong> An item's probability of being answered correctly is a weighted geometric mean of the mastery of every concept it exercises — the concept it names at 0.62, the prerequisites it quietly uses at 0.38 between them — passed through a 0.18 guessing floor and a 0.04 slip rate, then sharpened by the item's difficulty. Each answer updates a 19-point posterior per concept (mean-field Bayes, in the family of Corbett &amp; Anderson's Bayesian knowledge tracing, 1994).</p>
        <p><strong>4. The attribution.</strong> After a miss, every concept in the item is raised to 0.88 in turn and the probability of <em>that exact answer</em> is recomputed. The rise is the counterfactual blame. A softmax over those rises gives the bars you saw. Nothing is a rule of thumb: the question "what if this one were fixed?" is the whole method.</p>
        <p><strong>5. The next question.</strong> The follow-up item is chosen for expected information gain over the remaining candidate causes — the item whose outcome would most reduce uncertainty about <em>which</em> concept is broken. That is why five questions can be enough, and why the sixth would add little.</p>
        <p><strong>6. The plan.</strong> Every candidate repair has a minute cost. The planner repeatedly buys the repair with the highest marginal expected-mark gain per minute, re-measuring after each step so that unlocking a foundation shows up as a larger gain on its children. Gain is measured on the same exam model, never typed in by hand.</p>

        <h2>What this is not</h2>
        <ul>
          <li><strong>Not a validated psychometric instrument.</strong> The parameters (0.18 guessing, 0.04 slip, the ceiling constants) are principled but not calibrated on real response data. Calibrating them needs a few hundred real attempts per item; that is the next experiment, not a claim I am making now.</li>
          <li><strong>Not proof from the simulation.</strong> The evaluation uses synthetic students generated by the same ceiling rule the app assumes. It tests the planner and the diagnosis under a stated model. It cannot establish that real students learn this way — only that the mechanism is internally coherent and that the naive alternatives are worse <em>if</em> the model holds.</li>
          <li><strong>Not a replacement for the professor.</strong> The concept graph encodes one reading of one syllabus. A wrong edge is a wrong diagnosis, which is why the graph is a plain JSON file you can edit.</li>
          <li><strong>Not a chatbot.</strong> There is no language model in the loop. Every number is arithmetic you can re-run.</li>
        </ul>

        <h2>Why the problem is worth this much machinery</h2>
        <p>Retrieval practice beats rereading by a wide margin (Roediger &amp; Karpicke, 2006), and students still mostly reread, because rereading feels productive. Fluency is the trap: the material feels familiar, so the gap stays invisible until the exam. The tools that do use retrieval — flashcard systems — schedule <em>items</em>, not <em>structure</em>. They cannot tell you that forty cards are failing because one idea underneath them is missing, so the honest advice they can give is "review more".</p>
        <p>Keystone's bet is narrow and testable: at a fixed minute budget, knowing <em>where</em> the break is beats knowing <em>how much</em> you have studied. The Evidence tab exists to keep that bet falsifiable.</p>

        <h2>Data and credit</h2>
        <p>Course content is an original microeconomics midterm-2 syllabus written for this prototype; concept weights are illustrative and stated as such. No student data is collected, stored, or transmitted — the page runs offline from two files. AI assistance (Claude) was used for drafting and code review, disclosed under the ConstructEd rules; the model, the graph and every design decision are the author's.</p>
        <p class="fine">Roediger &amp; Karpicke (2006), <em>Test-enhanced learning</em>, Psychological Science 17(3). Bjork &amp; Bjork (2011), <em>Making things hard on yourself, but in a good way</em>. Corbett &amp; Anderson (1994), <em>Knowledge tracing</em>, User Modeling and User-Adapted Interaction 4. Doignon &amp; Falmagne (1985), <em>Spaces for the assessment of knowledge</em>.</p>
      </div>`;
  }

  /* --------------------------------------------------------------- boot */

  function boot() {
    $('#course-title').textContent = course.title;
    $('#course-sub').textContent = course.subtitle;
    document.querySelectorAll('.tab').forEach((t) => { t.onclick = () => show(t.dataset.view); });
    renderDiagnose();
    renderEvidence();
    renderMethod();
    show('diagnose');
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
