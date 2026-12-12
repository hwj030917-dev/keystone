/* Keystone — the model.
 *
 * Five pieces, all deterministic and auditable:
 *   1. a concept graph with prerequisite strengths and transitive load,
 *   2. a knowledge state that updates by Bayes on a 19-point grid per concept,
 *   3. counterfactual attribution: which concept, if repaired, would have saved
 *      this particular wrong answer,
 *   4. a planner that spends a minute budget on expected marginal exam marks,
 *   5. a simulation harness, so every claim the app makes can be re-run.
 *
 * No network, no libraries, no build step.
 */
(function (global) {
  'use strict';

  const CFG = { GUESS: 0.18 };  // four options, distractors built to catch specific errors
  const GUESS = () => CFG.GUESS;
  const SLIP = 0.04;    // a mastered student still misreads the odd question
  const CEIL_BASE = 0.30, CEIL_SPAN = 0.70; // a broken prerequisite caps its children here
  const GRID = 19;      // posterior resolution per concept
  const REPAIR = 0.55;  // mastery a full repair adds

  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const clamp01 = (x) => clamp(x, 0, 1);
  const gridValue = (i) => 0.05 + (0.90 * i) / (GRID - 1);

  /* ---------------------------------------------------------------- graph */

  function totalWeightOf(course) {
    return course.concepts.reduce((a, c) => a + c.weight, 0);
  }

  function buildGraph(course) {
    const byId = {};
    course.concepts.forEach((c) => {
      byId[c.id] = Object.assign({}, c, { preds: [], succs: [], level: 0, load: 0, closure: [] });
    });

    (course.deps || []).forEach(([child, parent, s]) => {
      if (!byId[child]) throw new Error('unknown concept in deps: ' + child);
      if (!byId[parent]) throw new Error('unknown concept in deps: ' + parent);
      if (s <= 0.05) return;
      byId[child].preds.push({ id: parent, s });
      byId[parent].succs.push({ id: child, s });
    });

    // Longest-path layering, which is also a topological order.
    const order = [];
    const seen = {};
    const visit = (id) => {
      if (seen[id]) return;
      seen[id] = 1;
      byId[id].preds.forEach((p) => visit(p.id));
      order.push(id);
    };
    Object.keys(byId).forEach(visit);
    order.forEach((id) => {
      const c = byId[id];
      c.level = c.preds.length ? 1 + Math.max.apply(null, c.preds.map((p) => byId[p.id].level)) : 0;
    });

    // Load: the exam weight that depends on a concept, transitively.
    const closure = {};
    const walk = (id, acc) => {
      if (acc.indexOf(id) >= 0) return;
      acc.push(id);
      byId[id].succs.forEach((s) => walk(s.id, acc));
    };
    Object.keys(byId).forEach((id) => {
      const acc = [];
      walk(id, acc);
      closure[id] = acc;
      byId[id].closure = acc;
      byId[id].load = acc.reduce((a, x) => a + byId[x].weight, 0);
    });

    const totalWeight = totalWeightOf(course);
    const levels = {};
    order.forEach((id) => {
      const l = byId[id].level;
      (levels[l] = levels[l] || []).push(id);
    });

    return { byId, order, totalWeight, levels, closure };
  }

  /* ------------------------------------------------------------- response */

  function itemNodes(item) {
    const nodes = [{ id: item.c, w: item.reqs && item.reqs.length ? 0.62 : 1.0 }];
    if (item.reqs && item.reqs.length) {
      const share = 0.38 / item.reqs.length;
      item.reqs.forEach((r) => nodes.push({ id: r, w: share }));
    }
    return nodes;
  }

  // Weighted geometric mean of the nodes' mastery, through a four-option
  // guessing floor and the item's difficulty exponent.
  function pCorrect(theta, item) {
    const nodes = itemNodes(item);
    let base = 1;
    for (let i = 0; i < nodes.length; i++) {
      const t = clamp01(theta[nodes[i].id] == null ? 0.5 : theta[nodes[i].id]);
      base *= Math.pow(Math.max(t, 0.02), nodes[i].w);
    }
    return clamp01(GUESS() + (1 - GUESS() - SLIP) * Math.pow(base, item.d || 1));
  }

  // What the learner can actually use: a weak prerequisite caps the child.
  function effective(theta, graph) {
    const eff = {};
    for (let i = 0; i < graph.order.length; i++) {
      const id = graph.order[i];
      const c = graph.byId[id];
      const t = clamp01(theta[id] == null ? 0.5 : theta[id]);
      if (!c.preds.length) { eff[id] = t; continue; }
      let reach = 1;
      for (let j = 0; j < c.preds.length; j++) {
        const p = c.preds[j];
        reach *= Math.pow(eff[p.id], p.s);
      }
      eff[id] = Math.min(t, CEIL_BASE + CEIL_SPAN * reach);
    }
    return eff;
  }

  function pExam(v) {
    return clamp01(GUESS() + (1 - GUESS() - SLIP) * clamp01(v));
  }

  // Expected share of exam marks, 0..1.
  function score(theta, graph) {
    const eff = effective(theta, graph);
    let sum = 0;
    for (let i = 0; i < graph.order.length; i++) {
      const id = graph.order[i];
      sum += graph.byId[id].weight * pExam(eff[id]);
    }
    return sum / graph.totalWeight;
  }

  /* ------------------------------------------------------- knowledge state */

  const SD = (conf) => Math.max(0.055, 0.24 - 0.16 * conf);

  function priorAt(t, conf, v) {
    const z = (v - t) / SD(conf);
    return Math.exp(-0.5 * z * z) + 1e-9;
  }

  function initialState(course) {
    const theta = {}, conf = {}, post = {};
    course.concepts.forEach((c) => {
      theta[c.id] = 0.5;
      conf[c.id] = 0;
      const w = [];
      for (let i = 0; i < GRID; i++) w.push(priorAt(0.5, 0, gridValue(i)));
      const z = w.reduce((a, x) => a + x, 0);
      post[c.id] = w.map((x) => x / z);
    });
    return { theta, conf, post, answered: [], log: [] };
  }

  // Mean-field Bayes: each node of the item gets its own 1-D posterior, holding
  // the other nodes at their current means. An answer to a question that loads
  // 0.62 on elasticity says more about elasticity than about its prerequisites.
  function update(state, item) {
    const nodes = itemNodes(item);
    const observed = item.lastCorrect;
    const before = Object.assign({}, state.theta);
    const d = item.d || 1;

    nodes.forEach((node) => {
      const id = node.id;
      let others = 1;
      nodes.forEach((n) => {
        if (n.id === id) return;
        others *= Math.pow(Math.max(clamp01(state.theta[n.id]), 0.02), n.w);
      });

      const w = [];
      let total = 0;
      for (let i = 0; i < GRID; i++) {
        const v = gridValue(i);
        const p = clamp01(GUESS() + (1 - GUESS() - SLIP) * Math.pow(Math.pow(v, node.w) * others, d));
        const lik = observed ? p : 1 - p;
        const val = priorAt(before[id], state.conf[id] || 0, v) * lik;
        w.push(val);
        total += val;
      }
      total = total || 1;
      let mean = 0;
      for (let i = 0; i < GRID; i++) { w[i] /= total; mean += gridValue(i) * w[i]; }
      state.post[id] = w;
      state.theta[id] = clamp01(mean);
      state.conf[id] = clamp01((state.conf[id] || 0) + 0.30 * node.w);
    });

    state.answered.push(item.id);
    state.log.push({ item: item.id, concept: item.c, correct: !!observed });
    return state;
  }

  // Probability that a concept is genuinely weak, straight from its posterior.
  function weakProb(state, id) {
    const w = state.post[id];
    if (!w) return 0.5;
    let s = 0;
    for (let i = 0; i < GRID; i++) if (gridValue(i) < 0.55) s += w[i];
    return s;
  }

  /* --------------------------------------------------------- attribution */

  // Counterfactual blame: raise one candidate to a solid level and ask how much
  // the probability of this exact answer rises. Softmax over those rises.
  function attribute(state, item, graph, k) {
    const p0 = pCorrect(state.theta, item);
    const rows = itemNodes(item).map((n) => n.id).map((id) => {
      const probe = Object.assign({}, state.theta);
      probe[id] = Math.max(probe[id], 0.88);
      return { id, delta: pCorrect(probe, item) - p0 };
    }).filter((r) => r.delta > 0.005);

    const T = 0.05;
    const scored = rows.map((r) => ({ id: r.id, e: Math.exp(r.delta / T) }));
    const z = scored.reduce((a, r) => a + r.e, 0) || 1;
    return scored.map((r) => ({ id: r.id, p: r.e / z })).sort((a, b) => b.p - a.p).slice(0, k || 4);
  }

  // The diagnosis. Blame from every miss, accumulated per concept and weighted
  // by how much the missed question was worth. This is the product's central
  // claim: the cause is not always the concept the question named.
  function suspicion(state, graph) {
    const eff = effective(state.theta, graph);
    const blame = {};
    let misses = 0;

    state.log.forEach((entry) => {
      if (entry.correct || !entry.attribution) return;
      misses++;
      const item = { c: entry.concept };
      const w = (graph.byId[entry.concept] || { weight: 5 }).weight;
      entry.attribution.forEach((a) => {
        blame[a.id] = (blame[a.id] || 0) + a.p * w;
      });
    });

    const ids = Object.keys(blame);
    if (ids.length) {
      const total = ids.reduce((a, id) => a + blame[id], 0) || 1;
      return graph.order.map((id) => {
        const c = graph.byId[id];
        return {
          id,
          evidence: blame[id] ? blame[id] / total : 0,
          score: (blame[id] || 0) / total,
          gap: 1 - clamp01(eff[id]),
          eff: eff[id],
          loadShare: c.load / graph.totalWeight
        };
      }).sort((a, b) => b.score - a.score);
    }

    // No miss to explain: fall back to "where would a repair buy the most".
    return repairRanking(state, graph).map((r) => ({
      id: r.id, evidence: 0, score: r.priority,
      gap: 1 - clamp01(eff[r.id]), eff: eff[r.id],
      loadShare: graph.byId[r.id].load / graph.totalWeight
    }));
  }

  // Marginal expected-mark gain of repairing each concept, discounted by the
  // probability there is anything to repair. Unknown concepts are not worth
  // minutes; a known-broken child's prerequisites are, because the gain shows up
  // through the ceiling.
  function repairRanking(state, graph) {
    const p0 = score(state.theta, graph);
    return graph.order.map((id) => {
      const probe = Object.assign({}, state.theta);
      probe[id] = clamp01(probe[id] + REPAIR);
      const gain = score(probe, graph) - p0;
      const trust = 0.15 + 0.85 * weakProb(state, id);
      return { id, gain, priority: gain * trust };
    }).sort((a, b) => b.priority - a.priority);
  }

  function entropy(ps) {
    return -ps.reduce((a, p) => a + (p > 0 ? p * Math.log2(p) : 0), 0);
  }

  // Expected information gain about which concept is the break.
  function infoGain(state, item, hypotheses) {
    const hyps = hypotheses.slice(0, 4);
    if (!hyps.length) return 0;
    const z = hyps.reduce((a, x) => a + x.p, 0) || 1;
    const p = hyps.map((h) => h.p / z);
    const H0 = entropy(p);
    let expected = 0;
    [0, 1].forEach((y) => {
      const probs = hyps.map((h, i) => {
        const probe = Object.assign({}, state.theta);
        if (y === 0) probe[h.id] = Math.min(probe[h.id], 0.22);
        const pc = pCorrect(probe, item);
        return (y === 1 ? pc : 1 - pc) * p[i];
      });
      const py = probs.reduce((a, x) => a + x, 0);
      if (py < 1e-6) return;
      expected += py * entropy(probs.map((x) => x / py));
    });
    return H0 - expected;
  }

  // Ask the item that buys the most: coverage of important unknowns, plus
  // separation between the candidate causes.
  function nextItem(state, course, graph, W) {
    const wIG = W == null ? 0.35 : W;
    const unanswered = course.items.filter((i) => state.answered.indexOf(i.id) < 0);
    if (!unanswered.length) return null;

    const sus = suspicion(state, graph).slice(0, 4);
    const hyp = sus.map((s, i) => ({ id: s.id, p: Math.exp(-i * 0.8) }));

    let best = null, bestScore = -1;
    unanswered.forEach((item) => {
      let reach = 0;
      itemNodes(item).forEach((n) => {
        const c = graph.byId[n.id];
        const ign = 1 - (state.conf[n.id] || 0);
        reach += n.w * ign * (0.35 + 0.65 * (c.load / graph.totalWeight));
      });
      const s = reach + wIG * infoGain(state, item, hyp);
      if (s > bestScore) { bestScore = s; best = item; }
    });
    return best;
  }

  // Headless diagnostic for the simulation harness.
  function diagnose(state, course, graph, maxItems, rng, trueTheta) {
    const asked = [];
    const rand = rng || Math.random;
    for (let n = 0; n < (maxItems || 5); n++) {
      const item = nextItem(state, course, graph);
      if (!item) break;
      asked.push(item);
      item.lastCorrect = rand() < pCorrect(trueTheta || state.theta, item);
      update(state, item);
      if (!item.lastCorrect) item.attribution = attribute(state, item, graph, 4);
    }
    return asked;
  }

  /* -------------------------------------------------------------- planner */

  function repairCost(course, id) {
    const c = course.concepts.find((x) => x.id === id);
    return Math.round(7 + c.weight * 1.1);
  }

  function repair(theta, id, amount) {
    const next = Object.assign({}, theta);
    next[id] = clamp01(next[id] + amount);
    return next;
  }

  // Greedy marginal gain per minute, re-measured after every step so that
  // unlocking a foundation shows up as a larger gain on its children.
  function plan(state, course, graph, minutes) {
    let theta = Object.assign({}, state.theta);
    let budget = minutes;
    const baseScore = score(theta, graph);
    const steps = [];
    const used = {};

    while (budget >= 5) {
      const current = score(theta, graph);
      let best = null;
      course.concepts.forEach((c) => {
        if (used[c.id]) return;
        const full = repairCost(course, c.id);
        const spend = Math.min(full, budget);
        const amount = REPAIR * (spend / full);
        const gain = score(repair(theta, c.id, amount), graph) - current;
        const trust = 0.15 + 0.85 * weakProb(state, c.id);
        const rate = (gain * trust) / spend;
        if (!best || rate > best.rate) best = { id: c.id, spend, amount, gain, rate, full, trust };
      });
      if (!best || best.gain <= 0.0005) break;
      steps.push({
        id: best.id, minutes: best.spend, amount: best.amount,
        partial: best.spend < best.full, gain: best.gain,
        before: current, after: current + best.gain
      });
      theta = repair(theta, best.id, best.amount);
      used[best.id] = true;
      budget -= best.spend;
    }

    const after = score(theta, graph);
    return {
      steps, before: baseScore, after, gain: after - baseScore,
      spent: minutes - budget, unmet: budget, theta,
      skipped: course.concepts.filter((c) => !used[c.id])
        .map((c) => ({ id: c.id, gain: score(repair(state.theta, c.id, REPAIR), graph) - baseScore }))
        .sort((a, b) => b.gain - a.gain)
    };
  }

  function sectionBreakdown(theta, graph, course) {
    const eff = effective(theta, graph);
    const totals = {}, got = {};
    graph.order.forEach((id) => {
      const c = graph.byId[id];
      const sec = course.concepts.find((x) => x.id === id).sec;
      totals[sec] = (totals[sec] || 0) + c.weight;
      got[sec] = (got[sec] || 0) + c.weight * pExam(eff[id]);
    });
    return Object.keys(totals).map((s) => ({ sec: +s, share: got[s] / totals[s], weight: totals[s] }));
  }

  /* ----------------------------------------------------------- simulation */

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // A synthetic student. Gaps are drawn with probability proportional to load —
  // a broken foundation is the common failure, a broken leaf the rare one — and
  // every other concept is capped by its parents through the same rule the app
  // assumes, which is what makes the simulation a test of the planner rather
  // than a free win.
  function makeLearner(course, graph, rng) {
    const base = {}, gapIds = [];
    const pool = [];
    graph.order.forEach((id) => {
      const tickets = Math.max(1, Math.round((graph.byId[id].load / graph.totalWeight) * 40));
      for (let i = 0; i < tickets; i++) pool.push(id);
    });
    const nGaps = 1 + Math.floor(rng() * 2);
    for (let i = 0; i < nGaps; i++) {
      const id = pool[Math.floor(rng() * pool.length)];
      if (gapIds.indexOf(id) < 0) gapIds.push(id);
    }
    course.concepts.forEach((c) => {
      base[c.id] = gapIds.indexOf(c.id) >= 0 ? 0.14 + rng() * 0.24 : 0.70 + rng() * 0.28;
    });
    const cap = effective(base, graph);
    const theta = {};
    course.concepts.forEach((c) => { theta[c.id] = Math.min(base[c.id], cap[c.id]); });
    return { theta, base, gaps: gapIds };
  }

  function runEval(course, graph, opts) {
    const o = Object.assign({ n: 300, minutes: 45, seed: 20261212, diagItems: 5 }, opts || {});
    const rng = mulberry32(o.seed);
    const rows = { keystone: [], symptom: [], weight: [], weakest: [], reread: [], oracle: [] };
    let rootHit = 0, weakHit = 0, anyWeak = 0, top3 = 0, diagnosed = 0;

    const spendOn = (order, start, minutes) => {
      let t = start, budget = minutes;
      order.forEach((id) => {
        if (budget < 5) return;
        const full = repairCost(course, id);
        const spend = Math.min(full, budget);
        t = repair(t, id, REPAIR * (spend / full));
        budget -= spend;
      });
      return t;
    };

    for (let i = 0; i < o.n; i++) {
      const L = makeLearner(course, graph, rng);
      const start = score(L.theta, graph);
      const st = initialState(course);
      const missedItems = [];

      for (let k = 0; k < o.diagItems; k++) {
        const item = nextItem(st, course, graph);
        if (!item) break;
        item.lastCorrect = rng() < pCorrect(L.theta, item);
        const before = JSON.parse(JSON.stringify(st.theta));
        update(st, item);
        if (!item.lastCorrect) {
          item.attribution = attribute({ theta: before, post: st.post, conf: st.conf }, item, graph, 4);
          st.log[st.log.length - 1].attribution = item.attribution;
          missedItems.push(item);
        }
      }

      const sus = suspicion(st, graph);
      const names = sus.slice(0, 3).map((s) => s.id);
      diagnosed++;
      if (L.gaps.indexOf(names[0]) >= 0) rootHit++;
      if (L.theta[names[0]] < 0.5) weakHit++;
      if (names.some((id) => L.theta[id] < 0.5)) anyWeak++;
      if (L.gaps.some((g) => names.indexOf(g) >= 0)) top3++;

      // Keystone: the priced plan over everything the diagnosis left behind.
      const p = plan(st, course, graph, o.minutes);
      let th = L.theta;
      p.steps.forEach((s) => { th = repair(th, s.id, s.amount); });
      rows.keystone.push(score(th, graph));

      // Symptom-first: study the concepts whose questions you missed.
      const missedIds = missedItems.map((it) => it.c)
        .sort((a, b) => graph.byId[b].weight - graph.byId[a].weight);
      rows.symptom.push(score(spendOn(missedIds, L.theta, o.minutes), graph));

      // Weight-first: the heaviest concepts, no diagnosis at all.
      rows.weight.push(score(spendOn(course.concepts.slice().sort((a, b) => b.weight - a.weight).map((c) => c.id), L.theta, o.minutes), graph));

      // Weakest-first: same diagnosis, spent on the lowest estimate.
      rows.weakest.push(score(spendOn(Object.keys(st.theta).sort((a, b) => st.theta[a] - st.theta[b]), L.theta, o.minutes), graph));

      // Rereading: four chapters read once in the same 45 minutes, then passed
      // through the ceiling. It cannot fix a gap that is not where you read.
      const rereadOrder = course.concepts.slice().sort((a, b) => b.weight - a.weight).slice(0, 4);
      const base2 = Object.assign({}, L.base);
      rereadOrder.forEach((c) => { base2[c.id] = clamp01(base2[c.id] + 0.03); });
      const cap2 = effective(base2, graph);
      const thR = {};
      course.concepts.forEach((c) => { thR[c.id] = Math.min(base2[c.id], cap2[c.id]); });
      rows.reread.push(score(thR, graph));

      // Oracle: the same minutes, spent with perfect knowledge of the real gap.
      // The gap between this and Keystone is the price of a five-question
      // diagnosis, which is the honest way to report what the diagnostic costs.
      const oracleOrder = L.gaps.slice().sort((a, b) => graph.byId[b].load - graph.byId[a].load)
        .concat(graph.order.slice().sort((a, b) => graph.byId[b].load - graph.byId[a].load));
      rows.oracle.push(score(spendOn(oracleOrder, L.theta, o.minutes), graph));
    }

    const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    const out = {};
    Object.keys(rows).forEach((k) => { out[k] = mean(rows[k]); });
    out.rootHit = rootHit / diagnosed;
    out.weakHit = weakHit / diagnosed;
    out.anyWeak = anyWeak / diagnosed;
    out.top3 = top3 / diagnosed;
    out.n = o.n;
    out.minutes = o.minutes;
    out.diagItems = o.diagItems;
    return out;
  }

  /* --------------------------------------------------------------- output */

  global.KeystoneCore = {
    CFG, GUESS, SLIP, GRID, REPAIR,
    clamp01, gridValue, buildGraph, totalWeightOf, itemNodes, pCorrect, effective, score, pExam,
    initialState, update, weakProb, attribute, suspicion, repairRanking, infoGain, nextItem, diagnose,
    plan, repairCost, repair, sectionBreakdown, mulberry32, makeLearner, runEval, entropy
  };
  if (typeof module !== 'undefined') module.exports = global.KeystoneCore;
})(typeof window !== 'undefined' ? window : globalThis);
