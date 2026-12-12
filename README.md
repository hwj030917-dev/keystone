# Keystone

**You did not fail elasticity. You failed percentage change.**

Keystone is a study tool that diagnoses *where a wrong answer came from*. Point it at a course,
answer five questions, and it names the prerequisite concept that is actually broken — then
spends your remaining study minutes repairing that concept and everything it was capping,
instead of the symptom the question happened to name.

Built for [ConstructEd 2026](https://constructed-2026.devpost.com/) (Understand & Diagnose theme).
Runs offline from two files: no account, no server, no network, no data collected.

- **Live prototype:** https://hwj030917-dev.github.io/keystone/
- **Demo video:** https://youtu.be/bFXEqBb2PoA

---

## The problem

Students rarely fail because they studied too little. They fail because they cannot see *where*
the understanding is thin until the exam shows them.

Two well-established findings frame it:

- Retrieval practice beats rereading by a wide margin (Roediger & Karpicke, 2006) — and students
  still mostly reread, because rereading *feels* productive. Fluency is the trap: the material is
  familiar, so the gap stays invisible.
- Knowledge is not additive, it is load-bearing (Doignon & Falmagne's knowledge-space theory). Some
  questions are not answerable until other ideas are in place. A student who cannot compute a
  midpoint percentage change will get the elasticity item wrong *and* the tax-incidence item wrong,
  and will conclude, reasonably, that they "don't get elasticity".

Flashcard systems schedule **items**, not **structure**. They can tell you that forty cards keep
failing; they cannot tell you that one idea underneath them is missing. So the honest advice they
can give is "review more", which is exactly the advice that does not work.

## What Keystone does

| Screen | What it shows |
|---|---|
| **Diagnose** | Five four-option questions, each chosen for expected information gain. After a miss, a counterfactual attribution panel shows which concept, if repaired, would most have changed *that* answer — often not the concept the question named. |
| **Concept map** | 26 concepts, 42 prerequisite links, laid out by dependency depth. Circle size is exam weight, colour is *usable* mastery. A weak prerequisite visibly caps everything downstream of it. |
| **Plan** | A minute budget (10–90) converted into an ordered study plan: marginal expected marks per minute, re-measured after every step so that unlocking a foundation shows up as a larger gain on its children. Projected score before and after, with the deliberately skipped list. |
| **Evidence** | The app's own falsification test: 300 simulated students with planted gaps, four study strategies, 45 minutes, one question — does the diagnosis find the break, and does the plan beat the alternatives? |
| **Method** | The model, the formulas, the parameters, and what this is *not*. |

## How it works

**1. The graph.** 26 concepts and 42 prerequisite links hand-built from a microeconomics midterm
syllabus, each link carrying a strength — how much of the child collapses when the parent is
missing. Load of a concept = the exam weight that depends on it, transitively.

**2. The ceiling rule.**

```
usable(c) = min( own(c),  0.30 + 0.70 · Π_p usable(p)^strength(p→c) )
```

This is the modelling bet the product rests on: a concept you "know" but cannot use, because its
prerequisite is missing, counts as not known. Every screen reports usable mastery, not raw mastery.

**3. The response model.** An item's probability of being answered correctly is the weighted
geometric mean of the mastery of every concept it exercises — the concept it names at 0.62, the
prerequisites it quietly uses at 0.38 between them — through a 0.18 guessing floor and 0.04 slip,
sharpened by the item's difficulty. Each answer updates a 19-point posterior per concept
(mean-field Bayes, in the family of Corbett & Anderson's Bayesian knowledge tracing).

**4. Attribution.** After a miss, each concept in the item is raised to 0.88 in turn and the
probability of *that exact option being correct* is recomputed. The rise is the counterfactual
blame; a softmax over the rises gives the bars. Asked of a student who divides by the starting
price instead of the midpoint, the elasticity item blames *percentage change*, not elasticity.

**5. Item selection.** The next question is the one that most reduces uncertainty about the
remaining candidate causes, subject to covering what is worth the most on the paper. Five questions
is a deliberate constraint — a diagnostic that costs twenty minutes is a diagnostic nobody takes.

**6. The planner.** Each repair has a minute cost. The planner repeatedly buys the repair with the
highest marginal expected-mark gain per minute, discounted by the probability there is anything to
repair, re-measuring after every step. Gain is measured on the exam model, never typed in by hand.

## Evaluation

Every number below is produced by the app itself (Evidence tab, `src/core.js → runEval`), on 300
simulated students, 45 minutes, seed 20261212. Students are generated by the same ceiling rule the
app assumes — which makes this a test of the diagnosis and planner *under a stated model*, not
proof about real students.

| Strategy (all 45 minutes) | Mean expected exam score |
|---|---|
| **Keystone: 5-item diagnosis + priced plan** | **69.0%** |
| Same diagnosis, spent on the weakest estimate first | 68.3% |
| Symptom-first: study the concepts you just missed | 67.6% |
| Weight-first: the heaviest concepts, no diagnosis | 67.2% |
| Reread four chapters for the same 45 minutes | 66.7% |
| Oracle: the same minutes with perfect knowledge of the gap | 70.0% |

- A five-question diagnosis captures **~70%** of the gain that perfect knowledge of the gap would
  buy, and beats studying exactly what you missed by **1.4 points**.
- The top diagnosis is a genuinely weak concept **45%** of the time; the planted root cause is in
  the top three **57%** of the time. That is the ceiling of five noisy multiple-choice answers over
  26 concepts, and it is the number a longer diagnostic would improve — not the planner.
- The advantage grows with the budget: at 90 minutes Keystone leads symptom-first by 4.5 points,
  because more minutes mean more of them land on the cause instead of the symptom.

Stable across seeds (Keystone 68.4–69.0, symptom-first 67.1–67.6, reread 66.1–66.7), and the oracle
gap is reproducible. Run it yourself with a different seed.

## What this is not

- **Not a validated psychometric instrument.** 0.18 guessing, 0.04 slip and the ceiling constants
  are principled but not calibrated on real response data. Calibrating needs a few hundred real
  attempts per item; that is the next experiment, not a claim being made now.
- **Not proof from the simulation.** The synthetic students share the app's model. The simulation
  can show that the mechanism is coherent and that the naive alternatives are worse *if* the model
  holds. It cannot show that real students learn this way.
- **Not a chatbot.** There is no language model in the loop. Every number is arithmetic you can
  re-run, and the page works with the network cable pulled out.
- **Not a replacement for the professor.** The graph encodes one reading of one syllabus. A wrong
  edge is a wrong diagnosis — which is why the graph is a plain data file, not hidden logic.

## Running it

```
git clone https://github.com/hwj030917-dev/keystone
cd keystone
python3 -m http.server 8000    # or just open index.html
```

No build step, no dependencies, no package manager. `index.html` + `style.css` + three scripts.

```
src/data.js      course content: concepts, prerequisite links, item bank (plain data)
src/core.js      graph, response model, attribution, planner, simulation (no DOM)
src/app.js       interface
tools/check.py   headless smoke test: answers all five items, runs the plan and the 300-student
                 evaluation, fails on any console error or NaN on screen
```

`core.js` has no DOM dependency and exports the same functions to `window` and to Node.

## Data and credit

The course content is an original microeconomics midterm-2 syllabus written for this prototype;
concept weights are illustrative and labelled as such in the interface. No student data is
collected, stored or transmitted. AI assistance (Claude) was used for drafting and code review,
disclosed under the ConstructEd rules; the model, the graph, the evaluation and every design
decision are the author's.

References: Roediger & Karpicke (2006), *Test-enhanced learning*, Psychological Science 17(3) ·
Bjork & Bjork (2011), *Making things hard on yourself, but in a good way* · Corbett & Anderson
(1994), *Knowledge tracing*, UMUAI 4 · Doignon & Falmagne (1985), *Spaces for the assessment of
knowledge*.

MIT licensed.
