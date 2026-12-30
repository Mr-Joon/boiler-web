// 예약 화면: 즐겨찾기 목록 → 즐겨찾기 편집 → 단계 편집. 저장을 눌러야 서버에 적용됩니다.
import { $, ask, button, choose, close, el, icon, open, send, stepRow, temp, toggle } from "./core.js?v=1.18.0";
import { face, planCard, plansOf } from "./ai.js?v=1.18.0";
import { ITEMS, maxStop, setLimits } from "./settings.js?v=1.18.0";
import {
  DAY_NAMES, MAX_NAME, MAX_STEPS, afterText, checkFavorite, checkSchedule, conflictsOf, dayExpect, daysText, describe, favoriteDays, fillName, fullRepeatText, getHandovers, isRepeat,
  lengthText, minuteText, setEnd, shortTime, stepMinutes, stepRuns, stepTimeText, summaryText, toKorea, weekExpect,
} from "./logic.js?v=1.18.0";

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const byStart = (steps) => [...steps].sort((a, b) => a.start - b.start);
/** 우리 집 상한 안으로 맞춥니다. */
const fit = (key, v) => clamp(v, ITEMS[key].min, ITEMS[key].max), fitStop = (v) => clamp(v, 10, maxStop());
const PAUSES = [30, 60, 120, 150, 180]; // 멈춤 시간을 바로 고르는 버튼(분)
const newStep = (stopTemp) => ({ days: [0, 1, 2, 3, 4, 5, 6], start: 360, end: 1320, mode: "ondol", temp: 50, heatingTemp: null, run: 20, pause: 60, every: false, waitFirst: false, stopTemp });

/** 하루 24시간의 가동 시간. 자정을 넘긴 부분은 왼쪽에 이어서 그립니다. */
function timeline(steps) {
  const bar = el("div", { className: "timeline", ariaHidden: "true" });
  const fill = (from, to, mode) => {
    const part = el("span", { className: mode });
    part.style.left = `${from / 14.4}%`;
    part.style.width = `${(to - from) / 14.4}%`;
    bar.append(part);
  };
  for (const step of steps) for (const [start, end] of stepRuns(step)) {
    if (start < 1440) fill(start, Math.min(end, 1440), step.mode);
    if (end > 1440) fill(Math.max(start - 1440, 0), end - 1440, step.mode);
  }
  for (const at of [25, 50, 75]) { const line = el("hr"); line.style.left = `${at}%`; bar.append(line); }
  return bar;
}

/** 단계의 시작부터 끝까지 작동과 멈춤을 시간 비율대로 보여 주는 띠. 화면에 붙인 뒤 폭을 재서 들어가는 글자만 넣습니다. */
function showFlow(node, b) {
  const W = node.clientWidth, font = parseFloat(getComputedStyle(node).fontSize), x = (t) => (t - b.start) / (b.end - b.start) * W, runs = stepRuns(b);
  const bar = el("div", { className: "bar" }), times = el("div", { className: "marks" }), width = (text) => text.length * font * .62;
  const put = (item, left, size) => { item.style.left = `${left}px`; if (size != null) item.style.width = `${size}px`; return item; };
  const gap = (from, to) => {
    if (to <= from) return;
    const size = x(to) - x(from), text = lengthText(to - from), full = `멈춤 ${text}`;
    if (size > width(text) + font * .5) bar.append(put(el("span", { textContent: size > width(full) + font * .5 ? full : text }), x(from), size));
  };
  let last = b.start, used = -Infinity;
  const mark = (t, side) => {
    const text = minuteText(t % 1440), half = width(text) / 2, at = side === "end" ? W - half : Math.max(half, Math.min(W - half, x(t)));
    if (side !== "end" && (at - half < used + font * .4 || at + half > W - half * 2 - font * .4)) return;
    if (side !== "end") used = at + half;
    times.append(put(el("small", { textContent: text }), at));
  };
  for (const [from, to] of runs) {
    gap(last, from);
    bar.append(put(el("b", { className: b.mode }), x(from), Math.max(3, x(to) - x(from))));
    mark(from);
    last = to;
  }
  gap(last, b.end);
  mark(b.end, "end");
  node.replaceChildren(bar, times);
}

const countText = (b) => isRepeat(b) ? `${lengthText(stepMinutes(b))} (${stepRuns(b).length}번)` : lengthText(stepMinutes(b));
/** 예상 가동 시간 한 줄 */
const expectLine = (name, minutes) => el("div", { className: "line expectline" }, el("span", { className: "grow", textContent: name }), el("b", { className: "orange", textContent: lengthText(minutes) }));
const dayLine = (steps) => { const { name, minutes } = dayExpect(steps); return expectLine(name, minutes); };

// ==================== 즐겨찾기 목록 ====================
let saved = null;    // 서버에 저장된 내용 (다른 기기에서 바뀌었는지 비교)
let schedule = null; // 고치는 중인 내용
let changed = false, busy = false;

export function openSchedule() {
  saved = schedule = null;
  changed = false;
  open({
    id: "schedule",
    canLeave: async () => !busy && (!changed || await ask("예약", "저장하지 않은 변경이 있습니다. 버리고 나갈까요?", "버리기", "계속 편집") === "yes"),
    closed: () => { changed = false; onClosed(); },
  });
  say("");
  show();
  load();
}
let onClosed = () => {};
export const whenScheduleClosed = (action) => { onClosed = action; };

function say(text, kind = "") {
  $("scheduleMessage").textContent = text;
  $("scheduleMessage").className = "message " + kind;
}

async function work(before, body, after) {
  if (busy) return;
  busy = true;
  say(before);
  show();
  try {
    saved = await send(body);
    setLimits(saved.limits);
    schedule = structuredClone(saved);
    changed = false;
    say(after(), "ok");
  } catch (e) {
    say(e.message, "error");
    $("scheduleReload").hidden = e.code !== "changed" && !!schedule;
  } finally {
    busy = false;
    show();
  }
}
// 예약은 우리 서버에 있어, 귀뚜라미 서버에 문제가 있어도 볼 수 있습니다.
async function load() {
  $("scheduleReload").hidden = true;
  if (busy) return;
  busy = true;
  say("불러오는 중...");
  show();
  try {
    saved = await send({ action: "get" });
    setLimits(saved.limits);
    schedule = structuredClone(saved);
    changed = false;
    say("");
  } catch (e) {
    say(e.message, "error");
    $("scheduleReload").hidden = false;
  } finally {
    busy = false;
    show();
  }
}
$("scheduleReload").onclick = async () => {
  if (!changed || await ask("다시 불러오기", "여기서 고친 내용은 사라집니다. 다시 불러올까요?", "다시 불러오기") === "yes") load();
};

$("scheduleSave").onclick = async () => {
  const problem = checkSchedule(schedule);
  if (problem) return say(problem, "error");
  if (!schedule.enabled && schedule.favorites.some((f) => f.enabled)) {
    const answer = await ask("예약 사용이 꺼져 있습니다", "지금 켜고 저장할까요? 꺼 두면 켜 둔 즐겨찾기도 실행되지 않습니다.", "켜고 저장", "끈 채로 저장");
    if (!answer) return;
    schedule.enabled = answer === "yes";
  }
  const { enabled, stopTemp, favorites } = schedule;
  $("scheduleReload").hidden = true;
  await work("저장하고 보일러에 보내는 중...", { action: "save", enabled, stopTemp, favorites, before: { enabled: saved.enabled, stopTemp: saved.stopTemp, favorites: saved.favorites } },
    () => savedText(saved.sent) + (saved.sent === "retry" ? "" : schedule.enabled ? ` ${describe(schedule, toKorea(Date.now()))}` : " 예약은 꺼져 있습니다."));
};

/** 저장한 뒤의 안내. 지금 가동과 관계있으면 보일러에도 바로 보냅니다. */
const savedText = (sent) => sent === "sent" ? "저장하고 보일러에 보냈습니다." : sent === "retry" ? "저장했습니다. 보일러에는 전달되지 않아 다시 보내는 중입니다." : "저장했습니다.";

/** AI 추천을 적용하거나 되돌립니다. 여기서 고치던 예약은 그대로 둡니다. */
async function actPlan(plan, action) {
  if (busy) return;
  busy = true;
  say("보내는 중...");
  show();
  try {
    const next = await send({ action, id: plan.id });
    schedule.ai = saved.ai = next.ai;
    say({ aiApply: "AI 추천을 적용했습니다.", aiSkip: "이번 추천은 지웠습니다.", aiUndo: "원래 예약으로 돌아왔습니다." }[action] + (changed ? " 고친 예약은 저장을 눌러야 적용됩니다." : ""), "ok");
  } catch (e) {
    say(e.message, "error");
  } finally {
    busy = false;
    show();
  }
}
/** 맨 위의 추천. 없으면 자는 얼굴로 알립니다. */
function planCards() {
  const now = toKorea(Date.now()), plans = plansOf(schedule, now);
  if (!plans.length) return [el("section", { className: "card ai none" }, face("sleep"), el("b", { textContent: "AI 추천 스케줄" }), el("small", { textContent: "지금은 추천할 것이 없습니다. 내 예약대로 움직입니다." }))];
  return [...plans.map((p) => { const card = planCard(p, now, actPlan, busy); card.classList.add("card"); return card; }), el("p", { className: "small", textContent: "추천을 적용한 기간에만 아래 예약 대신 움직입니다. 내 예약은 바뀌지 않고, 끝나면 그대로 돌아옵니다." })];
}

function mark() {
  changed = true;
  say("저장을 눌러야 적용됩니다.", "changed");
  show();
}

/** 즐겨찾기를 켭니다. 시간이 겹치는 것이 있으면 어느 것을 쓸지 묻습니다. */
async function turnOn(favorite) {
  const conflicts = conflictsOf(schedule, favorite);
  if (conflicts.length) {
    const names = conflicts.map((f) => f.name).join(", ");
    if (await ask("시간이 겹칩니다", `${names}와(과) 시간이 겹칩니다. 끄고 ${favorite.name}을(를) 켤까요?`, "바꿔 켜기") !== "yes") return show();
    for (const f of conflicts) f.enabled = false;
  }
  favorite.enabled = true;
  mark();
}

function addFavorite() {
  openFavorite({ name: "", enabled: false, steps: [newStep(schedule.stopTemp)] }, true, (result) => {
    schedule.favorites.push(result);
    mark();
    turnOn(result);
  });
}
function editFavorite(favorite) {
  openFavorite(structuredClone(favorite), false, (result) => {
    const index = schedule.favorites.indexOf(favorite);
    if (result) {
      result.enabled = false; // 고친 시간이 다른 즐겨찾기와 겹치는지 다시 확인하고 켭니다.
      schedule.favorites[index] = result;
    } else schedule.favorites.splice(index, 1);
    mark();
    if (result && favorite.enabled) turnOn(result);
  });
}
function copyFavorite(favorite) {
  const copy = structuredClone(favorite);
  copy.enabled = false; // 원본과 시간이 겹치므로 꺼 둡니다.
  copy.name = `${favorite.name.slice(0, MAX_NAME - 3)} 복사`;
  schedule.favorites.splice(schedule.favorites.indexOf(favorite) + 1, 0, copy);
  mark();
}

function favoriteCard(f) {
  return el("section", { className: "card favorite" + (f.enabled ? " on" : "") },
    el("div", { className: "title" }, el("b", { className: "grow", textContent: `${f.name}  (${favoriteDays(f)})` }),
      toggle(f.enabled, `${f.name} 켜기`, (on) => { if (on) turnOn(f); else { f.enabled = false; mark(); } }, busy)),
    dayLine(f.steps),
    el("ol", {}, ...byStart(f.steps).map((b) => el("li", {}, el("div", {}, el("span", { textContent: `${stepTimeText(b)}  ${summaryText(b)} · ${fullRepeatText(b)}` }), el("b", { textContent: countText(b) }))))),
    el("div", { className: "actions" }, button("편집", "edit", () => editFavorite(f), "", busy), button("복사", "copy", () => copyFavorite(f), "", busy || schedule.favorites.length >= 20)));
}

function show() {
  $("scheduleSave").disabled = busy || !changed;
  const list = $("scheduleBody");
  list.replaceChildren();
  if (!schedule) return;
  const handovers = getHandovers(schedule);
  list.append(...planCards(),
    el("section", { className: "card line" }, el("b", { className: "grow", textContent: "예약 사용" }), toggle(schedule.enabled, "예약 사용", (on) => { schedule.enabled = on; mark(); }, busy)),
    el("section", { className: "card" }, expectLine("일주일 예상 (켜 둔 예약)", weekExpect(schedule))),
    ...(schedule.quick ? [el("p", { className: "small orange", textContent: "즉시 시작 중입니다. 즐겨찾기는 즉시 정지한 뒤 다시 켜야 작동합니다." })] : []),
    ...(schedule.favorites.length ? schedule.favorites.map(favoriteCard) : [el("p", { className: "small", textContent: "저장된 예약이 없습니다." })]),
    button("새 예약", "plus", addFavorite, "", busy || schedule.favorites.length >= 20),
    ...(handovers.length ? [el("p", { className: "small green lines", textContent: `자동 전환\n${handovers.join("\n")}` })] : []),
    stepRow("새 단계의 기본 멈춤 온도", temp(schedule.stopTemp), (step) => {
      const value = fitStop(schedule.stopTemp + step);
      if (busy || value === schedule.stopTemp) return;
      schedule.stopTemp = value;
      mark();
    }),
    el("p", { className: "small", textContent: "멈춤은 전원을 끄지 않고 실내난방을 정한 온도로 한 번 낮추는 것입니다. 현재 실내보다 높게 정하면 멈춤 때도 난방이 돕니다. 밤을 넘긴 예약은 다음 날 첫 예약이 시작되면 자동으로 바뀝니다. 다른 단계가 10분 안에 시작하면 멈추지 않고 이어 갑니다. 보일러가 꺼짐이나 외출이면 건너뜁니다." }),
    el("section", { className: "card small" }, el("b", { textContent: "최근 예약 기록" }),
      ...schedule.logs.slice(0, 6).map((l) => el("p", { className: l.ok ? "" : "error", textContent: `${shortTime(toKorea(l.at))} ${l.ok ? "" : "[실패] "}${l.message}` }))));
}

// ==================== 즐겨찾기 편집 ====================
function openFavorite(favorite, isNew, done) {
  const before = JSON.stringify(favorite);
  const message = $("favoriteMessage");
  open({
    id: "favorite",
    canLeave: async () => JSON.stringify({ ...favorite, name: $("favoriteName").value }) === before || await ask("편집 취소", "고친 내용을 버리고 나갈까요?", "버리기", "계속 편집") === "yes",
    closed: (result) => result && done(result.favorite),
  });
  $("favoriteName").value = favorite.name;
  $("favoriteRemove").disabled = isNew;
  $("favoriteRemove").onclick = async () => {
    if (await ask("즐겨찾기 삭제", `${favorite.name}을(를) 삭제할까요? 저장을 눌러야 서버에서도 지워집니다.`, "삭제") === "yes") close({ favorite: null });
  };
  $("favoriteCancel").onclick = () => close();
  $("favoriteApply").onclick = () => {
    favorite.name = $("favoriteName").value;
    fillName(favorite);
    message.textContent = checkFavorite(favorite);
    if (!message.textContent) close({ favorite });
  };
  const draw = () => {
    message.textContent = checkFavorite(favorite);
    const steps = byStart(favorite.steps);
    $("favoriteBody").replaceChildren(
      timeline(steps),
      el("div", { className: "hours" }, ...["0시", "6시", "12시", "18시", "24시"].map((text) => el("small", { textContent: text }))),
      dayLine(steps),
      el("p", { className: "small", textContent: "단계를 누르면 고칠 수 있습니다." }),
      ...steps.map((b, i) => el("button", { type: "button", className: `stepcard ${b.mode}`, onclick: () => edit(b) },
        el("b", { textContent: `${i + 1}. ${stepTimeText(b)} (${daysText(b.days)})` }), el("span", { textContent: `${summaryText(b)} · ${fullRepeatText(b)} · ${countText(b)}` }), el("small", { textContent: afterText(favorite, b) }))),
      button("단계", "plus", add, "", favorite.steps.length >= MAX_STEPS),
      el("p", { className: "small", textContent: "끝나는 시각과 다음 단계의 시작 시각을 같게 하면 멈춤 없이 바로 이어집니다." }));
  };
  const edit = (b) => openStep(structuredClone(b), false, favorite.steps.filter((x) => x !== b), (result) => {
    favorite.steps.splice(favorite.steps.indexOf(b), 1, ...(result ? [result] : []));
    draw();
  });
  const add = () => {
    // 마지막 단계가 끝나는 시각부터 1시간을 제안합니다.
    const last = byStart(favorite.steps).at(-1), step = last ? structuredClone(last) : newStep(schedule.stopTemp);
    if (last) {
      if (last.end >= 1440) step.days = last.days.map((d) => (d + 1) % 7); // 다음 날로 넘어감
      step.start = last.end % 1440;
      step.end = step.start + 60;
    }
    openStep(step, true, favorite.steps, (result) => { favorite.steps.push(result); draw(); });
  };
  draw();
}

// ==================== 단계 편집 ====================
const HOURS = Array.from({ length: 24 }, (_, h) => h * 60), MINUTES = Array.from({ length: 12 }, (_, m) => m * 5);
const picker = (values, value, label, onpick) => {
  const node = el("select", { ariaLabel: label }, ...values.map((v) => el("option", { value: v, textContent: String(values === HOURS ? v / 60 : v).padStart(2, "0") })));
  node.value = value;
  node.onchange = () => onpick(+node.value);
  return node;
};
const timePicker = (label, minute, onpick) => el("div", { className: "time" }, el("small", { textContent: label }),
  picker(HOURS, minute - minute % 60, `${label} 시`, (h) => onpick(h + minute % 60)), ":", picker(MINUTES, minute % 60, `${label} 분`, (m) => onpick(minute - minute % 60 + m)));

/** others: 같은 즐겨찾기의 다른 단계. 하루 예상을 함께 계산합니다. */
function openStep(b, isNew, others, done) {
  const before = JSON.stringify(b), past = dayExpect(isNew ? others : [...others, structuredClone(b)]).minutes;
  open({
    id: "step",
    canLeave: async () => JSON.stringify(b) === before || await ask("편집 취소", "고친 내용을 버리고 나갈까요?", "버리기", "계속 편집") === "yes",
    closed: (result) => result && done(result.step),
  });
  $("stepRemove").disabled = isNew;
  $("stepRemove").onclick = () => close({ step: null });
  $("stepCancel").onclick = () => close();
  $("stepApply").onclick = () => {
    const problem = checkFavorite({ steps: [b] }) || (stepRuns(b).length ? "" : "이 시간 안에는 한 번도 작동하지 않습니다.");
    $("stepMessage").textContent = problem;
    if (!problem) close({ step: b });
  };
  const set = (values) => { Object.assign(b, values); draw(); };
  const setDays = (days) => set({ days });
  // 넣은 숫자가 그대로 작동 시간과 멈춤 시간입니다. (예전의 "몇 시간마다"는 고치는 순간 이 방식으로 바뀝니다)
  const setRepeat = (run, pause) => set({ run, pause, every: false, waitFirst: run ? b.waitFirst : false });

  const draw = () => {
    const runs = stepRuns(b), repeat = isRepeat(b);
    // 저장하기 전에 가동 시간이 얼마나 달라지는지 바로 보여 줍니다.
    const day = dayExpect([...others, b]), diff = day.minutes - past;
    $("stepExpect").replaceChildren(
      el("span", {}, "이 단계 ", el("b", { textContent: `${runs.length}번 · ${lengthText(stepMinutes(b))}` })),
      el("span", {}, `${day.name} `, el("b", { className: "orange", textContent: lengthText(day.minutes) })),
      el("small", { textContent: `${isNew ? "추가하기" : "바꾸기"} 전 ${lengthText(past)}` }),
      el("small", { className: diff > 0 ? "error" : diff < 0 ? "green" : "", textContent: diff ? `${diff > 0 ? "+" : "−"}${lengthText(Math.abs(diff))}` : "변화 없음" }));
    $("stepMessage").textContent = runs.length && runs[0][1] - runs[0][0] < 15 ? "너무 짧은 가동은 효율이 낮습니다. 15분 이상을 권합니다." : "";
    const when = [timeline([b]),
      el("div", { className: "line" }, el("small", { className: "grow", textContent: "시작하는 요일" }),
        ...[["매일", [0, 1, 2, 3, 4, 5, 6]], ["평일", [1, 2, 3, 4, 5]], ["주말", [0, 6]]].map(([text, days]) => button(text, null, () => setDays(days), "small"))),
      el("div", { className: "days" }, ...DAY_NAMES.map((name, d) => {
        const on = b.days.includes(d), node = el("button", { type: "button", className: on ? "on" : "", textContent: name, onclick: () => setDays(on ? b.days.filter((x) => x !== d) : [...b.days, d].sort()) });
        node.setAttribute("aria-pressed", on);
        return node;
      })),
      el("div", { className: "line times" },
        timePicker("시작", b.start, (start) => { const end = b.end % 1440; b.start = start; setEnd(b, end); draw(); }), // 끝 시각은 그대로 두고 당일인지 다음 날인지만 다시 정합니다.
        timePicker("끝", b.end % 1440, (end) => { setEnd(b, end); draw(); })),
      el("b", { className: "center orange", textContent: stepTimeText(b) }),
    ];
    const parts = [
      el("small", { textContent: "모드" }),
      choose([["room", "실내난방", "room"], ["ondol", "온돌", "ondol"]], b.mode, (mode) => mode !== b.mode && set({ mode, temp: fit(mode, mode === "ondol" ? 50 : 22), heatingTemp: null })),
      stepRow(b.mode === "ondol" ? "온돌 온도" : "실내 온도", temp(b.temp), (step) => set({ temp: fit(b.mode, b.temp + step) })),
    ];
    if (b.mode === "room") {
      parts.push(el("div", { className: "line" }, el("span", { className: "grow", textContent: "난방수 온도도 바꾸기" }), toggle(b.heatingTemp != null, "난방수 온도도 바꾸기", (on) => set({ heatingTemp: on ? 50 : null }))));
      if (b.heatingTemp != null) parts.push(stepRow("난방수 온도", temp(b.heatingTemp), (step) => set({ heatingTemp: fit("heating", b.heatingTemp + step) })));
    }
    parts.push(el("small", { textContent: "작동 방식" }), choose([[false, "계속"], [true, "작동/멈춤"]], repeat, (on) => on !== repeat && (on ? setRepeat(20, 60) : setRepeat(null, null))));
    const flow = el("div", { className: "flow", ariaHidden: "true" });
    if (repeat) {
      parts.push(
        stepRow("작동 시간", lengthText(b.run), (step) => setRepeat(clamp(b.run + step * 5, 5, 720), b.pause)),
        stepRow("멈춤 시간", lengthText(b.pause), (step) => setRepeat(b.run, clamp(b.pause + step * 5, 5, 720))),
        el("div", { className: "chips" }, ...PAUSES.map((minutes) => button(lengthText(minutes), null, () => setRepeat(b.run, minutes), minutes === b.pause ? "small main" : "small"))),
        choose([[false, "바로 작동"], [true, "멈춤부터"]], !!b.waitFirst, (waitFirst) => set({ waitFirst })),
        el("div", { className: "card" }, el("small", { textContent: "이렇게 움직입니다" }), flow,
          el("p", { className: "small", textContent: `작동 시각 ${runs.slice(0, 10).map(([s]) => minuteText(s % 1440)).join(", ")}${runs.length > 10 ? " …" : ""}` })));
    }
    parts.push(stepRow("멈춤 때 실내난방 온도", temp(b.stopTemp ?? 10), (step) => set({ stopTemp: fitStop((b.stopTemp ?? 10) + step) })));
    $("stepBody").replaceChildren(el("div", { className: "part" }, ...when), el("div", { className: "part" }, ...parts)); // 넓은 화면에서는 두 줄
    if (repeat) showFlow(flow, b);
  };
  draw();
}
