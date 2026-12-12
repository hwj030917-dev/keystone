# Devpost submission — Keystone (ConstructEd 2026)

**Project title:** Keystone — the study tool that diagnoses where a wrong answer came from

**Tagline (≤ 200 chars):**
Every study app tells you what you got wrong. Keystone finds the concept that actually broke — one or two steps upstream — and spends your remaining minutes repairing that instead of the symptom.

**Theme fit:** Understand & Diagnose (primary) · Support & Empower (secondary)

**Links**
- Live prototype: https://hwj030917-dev.github.io/keystone/
- Source: https://github.com/hwj030917-dev/keystone
- Demo video: https://youtu.be/bFXEqBb2PoA
- Screenshots: docs/01-intro.png … docs/06-evidence.png

---

## Inspiration

I am a public administration student, and like most students I have failed exams in a very specific way: I understood every lecture, I could follow every worked example in the textbook, and then in the exam I got the elasticity question wrong — twice — and concluded that I "don't get elasticity".

I did not have an elasticity problem. I had a percentage-change problem. The elasticity formula divides a change by the *average* of the two prices; I was dividing by the starting price. That single arithmetic habit made me choose the wrong option on every question that depended on it, and it made me reread the elasticity chapter three times, which fixed nothing.

That is the pattern this hackathon names directly: "college readiness and preparedness continue to decrease while grade point averages stay the same… the need for tools focused on understanding rather than accuracy". The tools I had were built for accuracy. Flashcards schedule *items*; quiz apps report *scores*; nothing told me *where* the understanding was thin. So I built the tool I needed at 2am before a midterm.

## What it does

Keystone diagnoses the *cause* of a wrong answer, then converts that diagnosis into a plan.

**1. Five questions, chosen adaptively.** Each item names one concept and quietly exercises its prerequisites. After every answer the next item is chosen for expected information gain about which concept is actually broken, weighted by how much of the paper each concept holds up. Five questions is a deliberate constraint — a diagnostic that costs twenty minutes is a diagnostic nobody takes.

**2. Counterfactual attribution.** After a miss, Keystone raises each concept in that item to a solid level in turn and asks how much the probability of *that exact answer* would have risen. The largest rise is the most likely cause. This is why the tool can say "you missed the equilibrium question, but the break is upstream" instead of "review equilibrium".

**3. A concept map with a ceiling rule.** 26 concepts, 42 prerequisite links. Usable mastery is `min(own mastery, 0.30 + 0.70 × Π prerequisite mastery^strength)` — knowledge is load-bearing, not additive. A weak prerequisite visibly caps everything to its right, however well you studied it.

**4. A plan priced per mark.** Given a minute budget (10–90), the planner repeatedly buys the repair with the highest marginal expected-mark gain per minute, re-measuring after every step so that unlocking a foundation shows up as a larger gain on its children. The projection ("56% → 60% in 40 minutes") comes from the same model as the diagnosis — no number on screen is typed in by hand.

**5. Evidence built into the product.** The app ships its own falsification test: 300 simulated students with planted gaps, four study strategies, 45 minutes, one question — did the diagnosis find the real break, and did the plan beat the obvious alternatives?

## How I built it

Two files plus a data file: `index.html`, `style.css`, `src/core.js`, `src/app.js`, `src/data.js`. Vanilla JavaScript, SVG for the graph, no framework, no build step, no network calls. It runs from a USB stick.

**The graph.** Course content is a plain data file: concepts with exam weights, prerequisite links with strengths, and 26 four-option items with a per-item difficulty, an explanation and a misconception label. A wrong answer is not just "wrong" — it is a specific wrong *rule*.

**The response model.** An item's probability of being answered correctly is the weighted geometric mean of the mastery of every concept it exercises (the concept it names at 0.62, its prerequisites at 0.38 between them), through a 0.18 guessing floor and a 0.04 slip rate, sharpened by item difficulty. Each answer updates a 19-point posterior per concept — mean-field Bayes, in the family of Corbett & Anderson's Bayesian knowledge tracing.

**The attribution.** `P(correct | concept raised to 0.88) − P(correct | current state)` for each concept in the item, softmaxed. Nothing is a rule of thumb: the question "what if this one had been fixed?" is the whole method.

**The planner.** Greedy marginal gain per minute with re-measurement after each purchase, discounted by the posterior probability that there is anything to repair — so minutes are not wasted on concepts the diagnostic never tested.

## The evaluation

This is the part I care most about, because claims about learning are cheap. The Evidence tab runs 300 synthetic students through four strategies with the same 45 minutes:

| Strategy | Mean expected exam score |
|---|---|
| **Keystone: 5-item diagnosis + priced plan** | **69.0%** |
| Same diagnosis, spent on the weakest estimate first | 68.3% |
| Symptom-first: study exactly the concepts you just missed | 67.6% |
| Weight-first: the heaviest concepts, no diagnosis | 67.2% |
| Reread four chapters for the same 45 minutes | 66.7% |
| Oracle: the same minutes with perfect knowledge of the gap | 70.0% |

- A five-question diagnosis captures **~70%** of the gain that perfect knowledge of the gap would buy.
- It beats studying exactly what you missed by **1.4 points**, and the gap widens with the budget (4.5 points at 90 minutes).
- The top diagnosis is a genuinely weak concept **45%** of the time and in the top three **57%** of the time. That is the ceiling of five noisy multiple-choice answers over 26 concepts — and it is diagnosis error, not planning error, that accounts for most of the distance to the oracle. A longer diagnostic would buy accuracy; the planner is already close to the ceiling it is given.
- The test is designed to be able to fail: students are generated by the same ceiling rule the app assumes, so it tests the planner *under a stated model*, not whether real students learn this way. The app says that in the interface, not only in a footnote.
- Results are stable across seeds (Keystone 68.4–69.0, symptom-first 67.1–67.6, reread 66.1–66.7), and deterministic given a seed, so any judge can reproduce them.

## Challenges

**Making time honest.** My first planner compared projected scores computed at different mastery states and silently inflated every gain. Recomputing from the same state after each step cut the headline number nearly in half — and made the plan believable.

**The diagnosis that always blames the foundation.** My first attribution ranked concepts by their marginal gain, which meant the biggest foundation won every time, whatever the student actually missed. The fix was to attribute per *answer*: only concepts inside the missed item can be blamed, and the counterfactual is computed on the state *before* that answer.

**Resisting the urge to overclaim.** The simulation can be made to show any number by tuning the learner model. I kept the synthetic students on the same ceiling rule the app uses, published the mediocre diagnosis accuracy, and wrote the oracle row so the headroom is visible. A tool that says "45% of the time, and here is why" is more useful than one that says 99% and means nothing.

## What I learned

Localisation beats volume. The same 45 minutes produce measurably different outcomes depending on whether they land on the cause or the symptom, and students have no way to tell those apart without a tool that models the difference. Also: the interface has to be honest about its own uncertainty, or people will trust a projection that came from five answers as if it were a measurement.

## What's next

- Calibrate the guessing floor, slip rate and ceiling constants on real response data (a few hundred attempts per item) and report the calibration curve.
- Import a real syllabus: a paste-a-syllabus path that builds the graph with an LLM, then a human confirms each edge — the graph is already a plain data file.
- Add the "check test" action the planner currently lacks: when a concept is unknown, offer a two-minute verification before spending fifteen minutes on it.
- Run a small classroom study and report the honest result, whatever it is.

## Honest limits

- Not a validated psychometric instrument; the parameters are principled but uncalibrated.
- The simulation uses synthetic students that share the app's model — it tests the mechanism, not human learning.
- The concept graph encodes one reading of one syllabus. A wrong edge is a wrong diagnosis, which is why the graph is editable data.
- No language model is in the loop; every number is arithmetic you can re-run.

## Built with

`javascript` · `html` · `css` · `svg` — no libraries, no framework, no backend, no tracking.

---

## 한국어 요약 (원준님 확인용)

**한 줄:** 모든 공부 앱은 "무엇을 틀렸는지"만 알려주지만, Keystone은 "그 오답이 어디서 왔는지"를 5문항으로 진단하고 남은 시간을 원인 개념 수리에 배분합니다.

**핵심 화면 5개**
1. **진단** — 5문항(정보이득 기준 선택). 오답 시 "이 개념을 고쳤다면 이 답이 맞았을 확률"의 상승폭을 막대로 표시 (예: 시장균형 87% / 수요 7% / 공급 7%)
2. **개념 지도** — 26개 개념·42개 선수관계, 원 크기=시험 비중, 색=실제 사용 가능한 숙달도. 선수 개념이 약하면 오른쪽 전체가 상한에 걸림
3. **계획** — 10~90분 예산에서 "분당 기대 점수" 순으로 정렬. 56%→60%, +4.1점처럼 같은 모델로 계산
4. **근거** — 300명 시뮬레이션: Keystone 69.0% > 약점우선 68.3% > 증상우선 67.6% > 중요도우선 67.2% > 재독 66.7%, 완전정보 70.0%
5. **방법론** — 모델·공식·한계·AI 사용 공개

**추천 저장소 이름:** `keystone` (사용 중)
