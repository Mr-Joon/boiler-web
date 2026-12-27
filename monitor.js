// 모니터 화면: 패드나 PC를 가로로 켜 두고 보기만 합니다. 보일러에 명령을 보내지 않습니다.
import { $, choose, close, current, el, icon, iconEl, open, send, temp } from "./core.js?v=1.11.1";
import {
  AWAY, DAY_NAMES, MIN, OFF, ONDOL, ROOM, clock, feelsLike, getAlert, getCard, getFails, getLines, getNows, getOperation, getRemaining, getRuns, getStages, getToday, getTotals,
  lengthText, stageName, startOfDay, toKorea, waterChange, weatherLook, windName,
} from "./logic.js?v=1.11.1";
import { awakeText, canAwake, isAwake } from "./awake.js?v=1.11.1";

const DAY = 1440 * MIN, HOUR = 60 * MIN;
const MODES = { [OFF]: "꺼짐", [ROOM]: "실내난방", [ONDOL]: "온돌", [AWAY]: "외출", "0105": "목욕", "0107": "24시간 예약", "0108": "반복 예약", "0114": "온수전용" };
const PERIODS = [["1", "1시간"], ["6", "6시간"], ["24", "24시간"], ["7d", "7일"], ["30d", "30일"]];
const COLORS = { water: "#FFB27A", room: "#7BE0B8", outside: "#A9CBFF" };
const one = (v) => (Math.round(v * 10) / 10 + 0).toFixed(1); // "-0.0"으로 보이지 않게 합니다.

let data = null, problem = "", period = "6", filter = "all";
let live = [];                        // 화면을 켜 둔 동안 직접 읽은 [시각, 실내, 난방수]
const long = { "7d": null, "30d": null }; // 서버에서 묶어 준 기간별 온도
let loading = "";

export function openMonitor() {
  open({ id: "monitor", url: "#monitor", closed: () => onClosed() });
  draw();
}
let onClosed = () => {};
export const whenMonitorClosed = (action) => { onClosed = action; };
$("mHome").onclick = () => close();

/** 귀뚜라미에서 직접 읽은 값을 그래프에 바로 더합니다. */
export function addPoint(state, readAt) {
  if (state.online) live.push([readAt, state.roomNow, state.heatingNow]);
  live = live.filter(([at]) => at > readAt - DAY);
}
export function showMonitor(next, error) {
  [data, problem] = [next, error];
  if (!next) live = [];
  draw();
}

/** 서버에 저장된 값과 화면에서 받은 값을 합칩니다. */
function points() {
  return [...(data?.temps ?? []), ...live].sort((a, b) => a[0] - b[0]);
}

const pair = (name, value, kind = "") => [el("dt", { textContent: name }), el("dd", { textContent: value, className: kind })];

function draw() {
  if (current() !== "monitor") return;
  tick();
  $("mPeriod").replaceChildren(choose(PERIODS, period, (v) => { period = v; draw(); }));
  $("mFilter").replaceChildren(choose([["all", "전체"], ["fail", "에러"], ["schedule", "예약"], ["app", "직접"]], filter, (v) => { filter = v; draw(); }));
  const s = data?.state;
  $("mOnline").textContent = problem ? "조회 실패 · 다시 시도 중" : !s ? "확인 중" : `${s.online ? "연결됨" : "연결 끊김"} · ${clock(toKorea(data.stateAt))} 온도`;
  $("mOnline").className = "online " + (!s && !problem ? "" : problem || !s.online ? "off" : "on");
  for (const id of ["mStages", "mNow", "mBottom"]) $(id).classList.toggle("wait", !s);
  if (!s) return $("mStages").replaceChildren(el("section", { className: "card stage current" }, el("b", { textContent: problem || "불러오는 중..." })));
  const now = toKorea(Date.now());
  document.body.classList.toggle("cold", s.mode === OFF || s.mode === AWAY);
  drawStages(now);
  drawNow(now);
  drawStatus(now);
  drawLogs(now);
  drawChart();
}

// ---------- 이전 · 지금 · 다음 ----------
const span = (x) => `${clock(x.start)}~${x.end === null ? "" : clock(x.end)}`;
const minutes = (x) => x.end === null ? "계속" : lengthText(Math.round((x.end - x.start) / MIN));

function drawStages(now) {
  const s = data.state, schedule = data.schedule, all = points();
  if (!schedule) return $("mStages").replaceChildren(el("section", { className: "card stage current" }, el("b", { textContent: "예약 서버 확인 불가" }), el("small", { textContent: "잠시 뒤 다시 조회합니다" })));
  const stages = getStages(schedule, now), operation = getOperation(schedule, now, s, toKorea(data.stateAt)), alert = getAlert(schedule, now, s.online);
  const box = (name, x, notes, className = "") => el("section", { className: `card stage ${className}` },
    el("div", { className: "line" }, el("small", { textContent: name, className: "grow" }), el("small", { textContent: x ? span(x) : "" })),
    el("b", { textContent: x ? stageName(x) : "없음", className: x?.run ? "orange" : "" }), ...notes.filter(Boolean).map((text) => el("small", { textContent: text })));

  const { before, next, after } = stages, change = before && waterChange(all, before.start, before.end);
  const first = box("이전", before, before ? [`${minutes(before)} ${before.run ? "가동" : "동안 쉼"}`, change && `난방수 ${change[0]} → ${change[1]}℃`] : []);
  const last = box("다음", next, next ? [`${minutes(next)} ${next.run ? "가동 예정" : "쉴 예정"}`, after && `이후 ${clock(after.start)} ${stageName(after)}`] : []);

  // 지금: 실패가 이어지거나 직접 조작했으면 예약보다 그 상태를 먼저 알립니다.
  const x = stages.now, card = getCard(schedule, now), out = operation.kind === "manual" || operation.kind === "resting";
  let title = x ? `${stageName(x)} ${minutes(x)}` : card.title, kind = x?.run ? "run" : "";
  const notes = [x?.name ?? (x ? "즉시 시작" : ""), `설정 ${MODES[s.mode] ?? `알 수 없음(${s.mode})`} ${s.mode === ONDOL ? temp(s.ondol) : s.mode === ROOM ? temp(s.room) : ""}`];
  if (alert?.failing) [title, kind, notes[0]] = [alert.title, "bad", alert.reason];
  else if (!s.online) [title, kind, notes[0]] = ["조절기 연결 끊김", "bad", "온도는 끊기기 전의 값입니다"];
  else if (out && (x || operation.kind === "resting")) [title, kind, notes[0]] = [operation.kind === "resting" ? MODES[s.mode] : "직접 조작 중", "hand", operation.note];
  else if (x?.run && isCold(all, x, now)) notes[0] = "아직 난방수가 데워지지 않음";
  const left = x?.end ? Math.max(1, Math.ceil((x.end - now) / MIN)) : 0, bar = el("progress", { max: 1, value: x?.end ? Math.min(1, (now - x.start) / (x.end - x.start)) : 0, ariaLabel: "지금 단계의 진행" });
  const middle = el("section", { className: `card stage current ${kind}` },
    el("div", { className: "line" }, el("small", { textContent: "지금", className: "grow" }), el("small", { textContent: x ? span(x) : "" })),
    el("div", { className: "line" }, el("b", { textContent: title, className: "grow" }), left ? el("span", { className: "left", textContent: `${lengthText(left)} 남음` }) : null),
    x?.end ? bar : null, el("div", { className: "line" }, el("small", { textContent: notes[0], className: "grow" }), el("small", { textContent: notes[1] })));
  $("mStages").replaceChildren(first, middle, last);
}
/** 가동하고 10분이 지났는데 난방수가 오르지 않았으면 true */
function isCold(all, x, now) {
  if (now - x.start < 10 * MIN) return false;
  const change = waterChange(all, x.start, now);
  return !!change && change[1] <= change[0] + 1 && change[1] < x.step.temp - 3;
}

// ---------- 온도, 날씨, 가동 시간 ----------
function drawNow(now) {
  const s = data.state, nows = getNows(s, data.lastWater, data.lastWaterAt, data.readAt), all = points(), today = startOfDay(now);
  const past = (index, ago) => { const at = data.readAt - ago; const p = all.filter((x) => x[index] != null && Math.abs(x[0] - at) <= 12 * MIN).sort((a, b) => Math.abs(a[0] - at) - Math.abs(b[0] - at))[0]; return p?.[index]; };
  const range = (index) => { const list = all.filter((x) => x[index] != null && toKorea(x[0]) >= today).map((x) => x[index]); return list.length ? `오늘 ${Math.min(...list)}~${Math.max(...list)}℃` : ""; };
  const hour = (index) => past(index, HOUR) == null ? "" : `1시간 전 ${past(index, HOUR)}℃`;
  const big = (name, text, color, kind, notes) => el("section", { className: "card big" }, el("small", { textContent: name }), el("b", { textContent: text, className: `${color} ${kind}` }), ...notes.map((n) => el("small", { textContent: n })));

  const w = data.weather, look = w ? weatherLook(w.symbol) : null;
  const near = (ago) => { const at = data.readAt - ago, found = (data.outside ?? []).filter(([t]) => Math.abs(t - at) <= 35 * MIN).sort((a, b) => Math.abs(a[0] - at) - Math.abs(b[0] - at))[0]; return found ? `${one(found[1])}℃` : "--"; };
  const outs = (data.outside ?? []).filter(([t]) => toKorea(t) >= today), low = outs.reduce((a, b) => !a || b[1] < a[1] ? b : a, null), high = outs.reduce((a, b) => !a || b[1] > a[1] ? b : a, null);
  const edge = (x) => x ? `${one(x[1])}℃ (${new Date(toKorea(x[0])).getUTCHours()}시)` : "--";
  const weather = el("section", { className: "card outside" }, ...(!w ? [el("small", { textContent: "바깥" }), el("b", { textContent: "날씨 확인 불가" })] : [
    el("div", { className: "sky" }, el("small", { textContent: `바깥 · ${w.place}` }), el("div", { className: "line" }, iconEl(look.icon, `i-${look.icon}`), el("b", { textContent: `${one(w.temp)}℃` })),
      el("small", { textContent: `${look.name} · 체감 ${one(feelsLike(w.temp, w.wind))}℃` })),
    el("dl", {}, ...pair("습도", `${Math.round(w.humidity)}%`), ...pair("바람", `${windName(w.from)} ${one(w.wind)}m/s`), ...pair("강수", w.rain == null ? "--" : `${one(w.rain)}mm`), ...pair("구름", w.cloud == null ? "--" : `${Math.round(w.cloud)}%`)),
    el("dl", {}, ...pair("오늘 최고", edge(high)), ...pair("오늘 최저", edge(low)), ...pair("1시간 전", near(HOUR)), ...pair("어제 이맘때", near(DAY))),
    el("div", { className: "hours" }, ...(w.hours ?? []).filter((_, i) => i % 3 === 0).slice(0, 7).map(([at, t, symbol]) => { const sky = weatherLook(symbol); return el("span", {}, el("small", { textContent: `${new Date(toKorea(at)).getUTCHours()}시` }), iconEl(sky.icon, `i-${sky.icon}`), el("b", { textContent: `${Math.round(t) + 0}°` })); })),
  ]));

  const totals = getTotals(data.days, data.logs, now), done = getToday(data.logs ?? [], now), left = data.schedule ? getRemaining(data.schedule, now, s.mode) : 0;
  const yesterday = data.days?.find((d) => d.day === new Date(today - DAY).toISOString().slice(0, 10));
  const runs = el("section", { className: "card runs" }, el("small", { textContent: "가동 시간" }), el("dl", {},
    ...pair("오늘", `${lengthText(done.minutes)} · ${done.count}번`, "orange"), ...pair("오늘 예상", lengthText(done.minutes + left)), ...pair("어제", yesterday ? lengthText(yesterday.minutes) : "--"),
    ...pair("이번 주", totals ? lengthText(totals.week.minutes) : "--"), ...pair("이번 달", totals ? lengthText(totals.month.minutes) : "--")));
  $("mNow").replaceChildren(
    big(nows.room.label, nows.room.text, "green", nows.room.kind, [hour(1), range(1)]),
    big(nows.heating.label, nows.heating.text, "orange", nows.heating.kind, [`설정 ${temp(s.mode === ONDOL ? s.ondol : s.heating)} · 온수 ${temp(s.hot)}`, range(2) || hour(2)]), weather, runs);
}

// ---------- 상태와 로그 ----------
function drawStatus(now) {
  const s = data.state, fails = getFails(data.logs ?? [], now), alert = data.schedule && getAlert(data.schedule, now, s.online), theirs = problem.startsWith("귀뚜라미");
  $("mStatus").replaceChildren(
    ...pair("조절기", s.online ? "연결됨" : "연결 끊김", s.online ? "green" : "error"),
    ...pair("귀뚜라미 서버", theirs ? "응답 없음" : problem ? "확인 안 됨" : "정상", theirs ? "error" : problem ? "" : "green"),
    ...pair("예약 서버", !data.schedule ? "응답 없음" : problem && !theirs ? "확인 안 됨" : "정상", !data.schedule ? "error" : problem && !theirs ? "" : "green"),
    ...pair("날씨", data.weather ? "정상" : "응답 없음", data.weather ? "green" : "error"),
    ...pair("오늘 실패", `${fails.count}번${fails.last ? ` · ${fails.last}` : ""}`, fails.count ? "orange" : "green"),
    ...pair("이어지는 실패", alert?.failing ? "있음" : "없음", alert?.failing ? "error" : "green"));
}
const KINDS = { run: "가동", stop: "멈춤", fail: "실패", user: "직접", info: "안내" };
function drawLogs(now) {
  const lines = getLines(data.logs ?? [], now).filter((x) => filter === "all" || (filter === "fail" ? x.kind === "fail" : filter === "app" ? x.source === "app" : x.source !== "app"));
  $("mLogs").replaceChildren(...lines.slice(0, 40).map((x) => el("li", { className: x.kind }, el("small", { textContent: x.day === "오늘" ? x.time : `${x.day} ${x.time}` }), el("b", { textContent: KINDS[x.kind] }), el("span", { className: "grow", textContent: x.text }),
    el("small", { className: x.result.includes("성공") ? "green" : x.result ? "orange" : "", textContent: x.result || x.name }))));
  if (!lines.length) $("mLogs").append(el("li", {}, el("span", { textContent: "기록이 없습니다" })));
}

// ---------- 온도 그래프 ----------
async function load(key) {
  if (loading || (long[key] && Date.now() - long[key].at < 10 * MIN)) return;
  loading = key;
  try {
    long[key] = { at: Date.now(), ...await send({ action: "history", days: key === "7d" ? 7 : 30 }) };
  } catch (e) {
    long[key] = { at: Date.now() - 9 * MIN, error: e.message, temps: long[key]?.temps ?? [], outside: long[key]?.outside ?? [], days: long[key]?.days ?? [] }; // 1분 뒤 다시 읽습니다.
  } finally { loading = ""; }
  if (current() === "monitor") period in long && period !== key ? load(period) : drawChart();
}

function drawChart() {
  const svg = $("mSvg"), box = svg.getBoundingClientRect(), W = box.width, H = box.height;
  if (!W || !H || !data) return;
  const far = period in long, saved = far ? long[period] : null;
  if (far) load(period);
  svg.replaceChildren();
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const font = parseFloat(getComputedStyle(svg).fontSize), now = toKorea(data.readAt), length = far ? parseInt(period) * DAY : period * HOUR, from = now - length;
  const add = (tag, values, text) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in values) node.setAttribute(k, values[k]);
    if (text !== undefined) node.textContent = text;
    svg.append(node);
  };
  const label = (x, y, text, fill = "#CBC1D6", anchor = "start") => add("text", { x, y, fill, "text-anchor": anchor }, text);

  // 선마다 [시각, 값, 최저, 최고]. 하루나 한 시간으로 묶은 값은 그 가운데에 찍습니다.
  const middle = period === "7d" ? HOUR / 2 : DAY / 2;
  const series = far
    ? { water: saved?.temps.map((x) => [x[0] + middle, x[4], x[5], x[6]]), room: saved?.temps.map((x) => [x[0] + middle, x[1], x[2], x[3]]), outside: saved?.outside.map((x) => [x[0] + middle, x[1], x[2], x[3]]) }
    : { water: points().map((x) => [x[0], x[2]]), room: points().map((x) => [x[0], x[1]]), outside: [...(data.outside ?? []), ...(data.weather ? [[data.readAt, data.weather.temp]] : [])] };
  for (const key in series) series[key] = (series[key] ?? []).map(([at, ...v]) => [Math.min(toKorea(at), now), ...v]).filter((x) => x[1] != null);
  // 기간이 시작하기 바로 전 값에서 선이 이어지도록 하나를 남깁니다.
  for (const key in series) { const start = series[key].findIndex((x) => x[0] >= from); series[key] = start < 0 ? [] : series[key].slice(Math.max(0, start - 1)); }
  if (!Object.values(series).some((x) => x.length > 1)) { $("mRange").textContent = ""; return label(W / 2, H / 2, saved?.error ?? (far && !saved ? "불러오는 중..." : "온도를 모으는 중입니다"), "#CBC1D6", "middle"); }

  const left = font * 5.5, right = W - font * .8, bottom = H - font * 1.7, x = (t) => left + (t - from) / length * (right - left);
  add("clipPath", { id: "mClip" });
  svg.lastChild.append(Object.assign(document.createElementNS("http://www.w3.org/2000/svg", "rect")));
  for (const [k, v] of Object.entries({ x: left, y: 0, width: right - left, height: bottom + 2 })) svg.lastChild.firstChild.setAttribute(k, v);
  if (far) {
    // 날짜별 가동 시간은 아래에서 올라오는 막대로
    for (const d of saved?.days ?? []) {
      const at = Date.parse(d.day), a = x(Math.max(at, from)), b = x(Math.min(at + DAY, now)), h = d.minutes / 1440 * bottom;
      if (b > a) add("rect", { x: a + 1, y: bottom - h, width: Math.max(1, b - a - 2), height: h, fill: "#FFB27A", opacity: .25 });
    }
  } else for (const [start, end] of getRuns(data.logs ?? [], now)) if (end > from) { const a = x(Math.max(start, from)); add("rect", { x: a, y: 0, width: Math.max(1.5, x(end) - a), height: bottom, fill: "#FFB27A", opacity: .2 }); }

  // 시각 눈금
  const unit = { 1: 10 * MIN, 6: HOUR, 24: 3 * HOUR, "7d": DAY, "30d": 5 * DAY }[period];
  for (let t = Math.ceil(from / unit) * unit; t <= now; t += unit) {
    const d = new Date(t), text = far ? `${d.getUTCMonth() + 1}/${d.getUTCDate()}${period === "7d" ? ` (${DAY_NAMES[d.getUTCDay()]})` : ""}` : clock(t);
    add("line", { x1: x(t), x2: x(t), y1: 0, y2: bottom, stroke: "#ffffff1f" });
    if (x(t) > left + font * 1.5 && x(t) < right - font * 1.5) label(x(t), H - font * .3, text, "#CBC1D6", "middle");
  }

  const gap = font * .9, room = bottom - gap * 2, texts = [];
  lane("water", "난방수", 0, room * .46, 10, 20);
  lane("room", "실내", room * .46 + gap, room * .7 + gap, 1, 2);
  lane("outside", "바깥", room * .7 + gap * 2, bottom, 1, 3);
  $("mRange").textContent = `${saved?.error ? "새로 읽지 못함 · " : ""}${texts.join(" · ")}${far ? " · 막대는 가동 시간" : " · 밝은 띠는 가동"}`;

  function lane(key, name, top, base, step, least) {
    const list = series[key], inside = list.filter((p) => p[0] >= from), values = list.flatMap((p) => p.slice(1)).filter((v) => v != null);
    label(font * .2, (top + base) / 2 + font * .35, name, COLORS[key]);
    if (!inside.length) return;
    const seen = inside.flatMap((p) => p.slice(1)).filter((v) => v != null), digits = (v) => key === "outside" ? one(v) : Math.round(v);
    texts.push(`${name} ${digits(Math.min(...seen))}~${digits(Math.max(...seen))}℃`);
    let low = Math.floor(Math.min(...values) / step) * step, high = Math.ceil(Math.max(...values) / step) * step;
    while (high - low < least) { high += step; if (high - low < least) low -= step; }
    const y = (v) => base - (v - low) / (high - low) * (base - top - font * .3);
    for (const v of [low, high]) {
      add("line", { x1: left, x2: right, y1: y(v), y2: y(v), stroke: "#ffffff33" });
      label(left - font * .4, y(v) + (v === high ? font * .75 : 0), `${v}°`, "#CBC1D6", "end");
    }
    const limit = far ? middle * 5 : key === "outside" ? 130 * MIN : 35 * MIN, parts = []; // 기록이 오래 비면 선을 잇지 않습니다.
    for (const p of list) { if (!parts.length || p[0] - parts.at(-1).at(-1)[0] > limit) parts.push([]); parts.at(-1).push(p); }
    const at = (p, i) => `${x(p[0]).toFixed(1)} ${y(p[i]).toFixed(1)}`;
    for (const part of parts) {
      if (far && part.length > 1) add("path", { d: `M${part.map((p) => at(p, 3)).join("L")}L${part.toReversed().map((p) => at(p, 2)).join("L")}Z`, fill: COLORS[key], opacity: .22, "clip-path": "url(#mClip)" });
      add("path", { d: `M${part.map((p) => at(p, 1)).join("L")}`, fill: "none", stroke: COLORS[key], "stroke-width": font * .15, "stroke-linejoin": "round", "clip-path": "url(#mClip)" });
    }
    // 1시간과 6시간은 받은 값마다 점을 찍습니다.
    for (const p of far || +period <= 6 ? inside : inside.slice(-1)) add("circle", { cx: x(p[0]), cy: y(p[1]), r: p === inside.at(-1) ? font * .28 : font * .16, fill: COLORS[key] });
  }
}
new ResizeObserver(() => { if (current() === "monitor") drawChart(); }).observe($("mSvg"));

// ---------- 시계 ----------
let minute = "";
function tick() {
  const now = toKorea(Date.now()), d = new Date(now), text = clock(now);
  if (text !== minute) $("mClock").replaceChildren(text, el("small", { textContent: `${d.getUTCMonth() + 1}/${d.getUTCDate()} (${DAY_NAMES[d.getUTCDay()]})` }));
  minute = text;
  $("mAwake").textContent = isAwake() ? "화면 켜짐 유지" : canAwake ? "화면이 꺼질 수 있음" : "화면 켜짐 유지 안 됨";
  $("mAwake").title = awakeText();
}
setInterval(() => {
  if (current() !== "monitor" || document.hidden) return;
  if (clock(toKorea(Date.now())) !== minute) draw(); // 1분마다 남은 시간과 단계를 새로 그립니다.
}, 1000);
addEventListener("awakechange", tick);
