// 모니터 화면: 패드나 PC를 가로로 켜 두고 봅니다. AI 추천을 적용하는 것 말고는 명령을 보내지 않습니다.
import { $, choose, close, current, el, icon, iconEl, open, send, temp } from "./core.js?v=1.18.0";
import {
  AWAY, DAY_NAMES, MIN, OFF, ONDOL, ROOM, averageOf, clock, feelsLike, getAlert, getCard, getFails, getLines, getNows, getOperation, getRemaining, getRuns, getStages, getToday, getTotals, getTrack, getTrend,
  lengthText, stageName, startOfDay, stepMode, toKorea, waterChange, weatherLook, windName,
} from "./logic.js?v=1.18.0";
import { AI_NAME, confirmPlan, face, faceOf, plansOf } from "./ai.js?v=1.18.0";
import { awakeText, canAwake, isAwake } from "./awake.js?v=1.18.0";

const DAY = 1440 * MIN, HOUR = 60 * MIN;
const MODES = { [OFF]: "꺼짐", [ROOM]: "실내난방", [ONDOL]: "온돌", [AWAY]: "외출", "0105": "목욕", "0107": "24시간 예약", "0108": "반복 예약", "0114": "온수전용" };
const PERIODS = [["1", "1시간"], ["6", "6시간"], ["24", "24시간"], ["7d", "7일"], ["30d", "30일"]];
const AVERAGE_COLORS = { water: "#FFD9BC", room: "#BFF3DF" }; // 평균 점선 (바깥 온도에는 긋지 않습니다)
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
let onPlan = () => {};
export const whenPlanActs = (action) => { onPlan = action; };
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
  $("mOnline").replaceChildren(problem ? "조회 실패 · 다시 시도 중" : !s ? "확인 중" : s.online ? "연결됨" : "연결 끊김",
    !problem && s ? el("span", { className: "phone", textContent: ` · ${clock(toKorea(data.stateAt))} 온도` }) : ""); // 휴대폰은 온도 칸에 시각이 없습니다.
  $("mOnline").className = "online " + (!s && !problem ? "" : problem || !s.online ? "off" : "on");
  for (const id of ["mStages", "mNow", "mBottom"]) $(id).classList.toggle("wait", !s);
  if (!s) return $("mStages").replaceChildren(el("section", { className: `nowbox alone ${problem ? "bad" : "gray"}` }, el("div", { className: "what" }, el("b", { textContent: problem || "불러오는 중..." }))));
  const now = toKorea(Date.now());
  document.body.classList.toggle("cold", s.mode === OFF || s.mode === AWAY);
  drawStages(now);
  drawNow(now);
  drawStatus(now);
  drawLogs(now);
  drawChart();
}

// ---------- 지금 단계: 색칸, 운전 방식, 시간 띠 ----------
const KINDS_OF = { schedule: ["schedule", "예약 운전"], quick: ["start", "즉시 시작"], manual: ["hand", "직접 조작"], resting: ["power", "예약 쉬는 중"], off: ["close", "예약 안 씀"] };
const MODE_ICONS = { [OFF]: "power", [ROOM]: "room", [ONDOL]: "ondol", [AWAY]: "away" };
const badge = (kind, iconName, text) => el("span", { className: `badge ${kind}` }, iconEl(iconName), text);

/** 단계의 설정: 가동은 모드와 온도, 멈춤은 멈춤용 실내 온도 */
const settingOf = (x) => x.run ? stageName(x) + (x.step.heatingTemp != null ? ` · 난방수 ${x.step.heatingTemp}℃` : "") : `멈춤 (실내 ${x.step.stopTemp ?? 10}℃)`;

/** 가동 중을 나타내는 움직이는 불꽃. 화면을 새로 그려도 움직임이 처음으로 돌아가지 않게 시각에 맞춰 시작합니다. */
function flame() {
  const node = $("flame").content.firstElementChild.cloneNode(true);
  for (const [name, length] of [["outer", 1100], ["inner", 700]]) node.querySelector(`.${name}`).style.animationDelay = `-${Date.now() % length}ms`;
  return node;
}

function drawStages(now) {
  const s = data.state, schedule = data.schedule;
  const modeText = `${MODES[s.mode] ?? `알 수 없음(${s.mode})`}${s.mode === ONDOL ? ` ${temp(s.ondol)}` : s.mode === ROOM ? ` ${temp(s.room)}` : ""}`, mode = badge("mode", MODE_ICONS[s.mode] ?? "alert", `설정 ${modeText}`);
  // 색칸: 위에는 지금(상태, 남은 시간, 설정), 아래에는 다음(시각, 설정, 길이)
  const panel = (kind, iconName, title, left, note, coming) => el("section", { className: `nowbox ${kind}` }, kind === "run" ? flame() : null,
    el("div", { className: "what" }, kind === "run" ? null : iconEl(iconName), el("b", { textContent: title }), left ? el("b", { className: "left", textContent: left }) : null), note ? el("small", { textContent: note }) : null,
    coming ? el("div", { className: "next" }, el("span", { textContent: `다음 ${clock(coming.start)}` }), el("b", { textContent: settingOf(coming) }), el("span", { textContent: coming.end === null ? "계속" : lengthText(Math.round((coming.end - coming.start) / MIN)) })) : null);
  if (!schedule) return $("mStages").replaceChildren(panel("bad", "alert", "예약 확인 불가", "", "예약 서버에 다시 연결하는 중"), el("section", { className: "card track" }, el("div", { className: "line" }, mode)));

  const { now: x, next, after } = getStages(schedule, now), operation = getOperation(schedule, now, s, toKorea(data.stateAt)), alert = getAlert(schedule, now, s.online), card = getCard(schedule, now);
  const kind = !x && !next && operation.kind === "manual" ? "off" : operation.kind, auto = kind === "schedule" || kind === "quick";
  const left = x?.end ? lengthText(Math.max(1, Math.ceil((x.end - now) / MIN))) : "", until = left && `${left} 남음`;
  const box = alert?.failing ? panel("bad", "alert", alert.title, "", alert.reason, next)
    : !s.online ? panel("bad", "alert", "조절기 끊김", "", "온도는 끊기기 전의 값입니다", next)
    : kind === "resting" ? panel("gray", MODE_ICONS[s.mode], MODES[s.mode], "", "예약을 건너뛰는 중")
    : kind === "manual" ? panel("gray", "hand", "직접 조작", "", `설정 ${modeText}${operation.note ? ` · ${operation.note.replace(/^오늘 /, "")}` : ""}`)
    : !x ? panel("gray", "stop", next ? "대기 중" : card.title, next ? `${lengthText(Math.ceil((next.start - now) / MIN))} 남음` : "", `설정 ${modeText}`, next)
    : x.run ? panel("run", "fire", "가동 중", until, isCold(points(), x, now) ? "아직 난방수가 데워지지 않음" : `설정 ${modeText} · ${clock(x.start)}~${x.end === null ? "계속" : clock(x.end)}`, next)
    : panel("stop", "stop", "멈춤", until, `설정 ${modeText} · ${clock(x.start)}~${clock(x.end)}`, next);

  const name = x?.name ?? next?.name, coming = after; // 바로 다음은 색칸에 있으므로 그 뒤의 가동을 적습니다.
  // 추천으로 움직이는 중이면 "예약 운전" 대신 표정과 이유를, 새 추천이 있으면 누를 수 있는 단추를 보여 줍니다.
  const plans = plansOf(schedule, now), fresh = plans.find((p) => p.status === "new"), plan = plans.find((p) => p.status === "on"), isAi = kind === "schedule" && name === AI_NAME;
  const offer = fresh && el("button", { type: "button", className: "badge offer", onclick: async () => { if (await confirmPlan(fresh, "aiApply")) onPlan(fresh, "aiApply"); } }, face(faceOf(fresh), true), `${fresh.lines[0].name} ${fresh.lines[0].to} 추천`);
  const head = el("div", { className: "line" }, isAi ? el("span", { className: "badge aion" }, face("on", true), "AI 추천 운전") : badge(kind, ...KINDS_OF[kind]),
    name && kind !== "off" ? el("b", { className: "name", textContent: isAi ? plan?.title ?? name : name }) : null, mode, offer ?? null,
    x && !x.run && auto && s.mode === ROOM ? el("small", { textContent: "멈춤용 설정" }) : null,
    el("small", { className: "grow right", textContent: coming ? `이후 ${clock(coming.start)} ${stageName(coming)} · ${coming.end === null ? "계속" : lengthText(Math.round((coming.end - coming.start) / MIN))}` : "" }));
  const strip = el("div", { className: "strip" }), section = el("section", { className: `card track${auto ? "" : " idle"}` }, head, strip);
  $("mStages").replaceChildren(box, section);
  const known = x && auto && s.online && !alert?.failing; // 예약대로 움직일 때만 "지금" 옆에 내용을 적습니다.
  drawStrip(strip, getTrack(schedule, now), now, known ? ["지금", stageName(x), left && `${left} 남음`].filter(Boolean).join(" · ") : "지금");
}

/** 가동과 멈춤을 시간 비율대로 놓고 지금 위치를 표시합니다. 좁아서 온도가 들어가지 않는 칸은 시각 옆에 적습니다. */
function drawStrip(strip, track, now, pinText) {
  if (!track) return strip.append(el("p", { textContent: "앞으로 예정된 가동이 없습니다" }));
  const lines = (className, ...texts) => el("span", { className }, ...texts.filter(Boolean).map((text) => el("em", { textContent: text })));
  const { from, to, items } = track, W = strip.clientWidth, font = parseFloat(getComputedStyle(strip).fontSize), x = (t) => (Math.min(to, Math.max(from, t)) - from) / (to - from) * W;
  const bar = el("div", { className: "bar" }), put = (node, left, width) => { node.style.left = `${left}px`; if (width != null) node.style.width = `${width}px`; return node; };
  const marks = [], here = x(now), pinHalf = pinText.length * font * .3;
  let short = false; // 지금 칸이 좁으면 선을 짧게 그려 글자를 가리지 않게 합니다.
  // "지금" 선이 글자를 가리지 않게, 선이 지나는 칸은 더 넓은 쪽에 글자를 놓습니다.
  const free = (a, w) => here <= a || here >= a + w ? [a, w] : here - a > a + w - here ? [a, here - a - font * .3] : [here + font * .3, a + w - here - font * .3];
  items.forEach((r, i) => {
    const a = x(r.start), w = Math.max(3, x(r.end) - a - 1), text = `${r.step.temp}℃`, wide = w > font * 2.6, last = items[i - 1], before = last?.end ?? from, kind = r.step.mode;
    bar.append(put(el("b", { className: `${kind} ${r.end <= now ? "past" : r.start <= now ? "on" : ""}${r.name === AI_NAME ? " byai" : ""}` }), a, w));
    // 추천으로 넣은 가동 위에 작은 얼굴을 붙입니다. "지금" 글자와 겹치면 뺍니다.
    if (r.name === AI_NAME && Math.abs(a + w / 2 - Math.min(W - pinHalf, Math.max(pinHalf, here))) > pinHalf + font * .9) strip.append(put(face("on", true), a + w / 2));
    let [ta, tw] = free(a, w);
    if (wide && tw <= font * 2.6) [ta, tw, short] = [a, w, true];
    if (wide) bar.append(put(lines(`${kind} ${r.end <= now ? "past" : "dark"}`, stepMode(r.step), text), ta, tw));
    if (r.start > from) marks.push([0, a, wide ? clock(r.start) : `${clock(r.start)} ${stageName(r)}`]);
    if (r.end < to || i === items.length - 1) marks.push([1, x(r.end), clock(r.end)]);
    const [ga, gw] = free(x(before), a - x(before));
    if (r.start > before && gw > font * 6.5) bar.append(put(lines("", before > from || i ? `멈춤 ${lengthText(Math.round((r.start - before) / MIN))}` : "멈춤", last && `실내 ${last.step.stopTemp ?? 10}℃`), ga, gw));
  });
  const times = el("div", { className: "times" }), used = [];
  for (const [, at, text] of marks.sort((a, b) => a[0] - b[0])) { // 시작 시각을 먼저 놓고, 자리가 남으면 끝 시각도 적습니다.
    const half = text.length * font * .27, center = Math.min(W - half, Math.max(half, at));
    if (used.some(([c, h]) => Math.abs(c - center) < h + half + font * .3)) continue;
    used.push([center, half]);
    times.append(put(el("small", { textContent: text }), center));
  }
  const pin = el("b", { className: "pin", textContent: pinText });
  strip.append(pin, bar, times);
  const half = pin.offsetWidth / 2;
  put(pin, Math.min(W - half, Math.max(half, here)));
  bar.append(put(el("i", { className: `needle${short ? " short" : ""}` }), here));
}
/** 가동하고 10분이 지났는데 난방수가 오르지 않았으면 true */
function isCold(all, x, now) {
  if (now - x.start < 10 * MIN) return false;
  const change = waterChange(all, x.start, now);
  return !!change && change[1] <= change[0] + 1 && change[1] < x.step.temp - 3;
}

// ---------- 온도계, 날씨, 가동 시간 ----------
const heatColor = (v) => v < 35 ? "#8FC4F5" : v < 55 ? "#FFD27A" : "#FF9A5C";
/** 온도계 카드. set은 설정 온도의 흰 선, range는 오늘 최저~최고를 나타내는 띠 */
function thermo(now, { value, low, high, color, set, range, move: [kind, text], drift, note }) {
  const ratio = (v) => Math.min(1, Math.max(0, (v - low) / (high - low))), tube = el("div", { className: "tube" }, el("i"));
  tube.style.setProperty("--ratio", value == null ? 0 : ratio(value));
  tube.style.setProperty("--color", color);
  const at = (node, v) => { node.style.setProperty("--at", ratio(v)); return node; };
  if (set != null) tube.append(at(el("span", { className: "set", textContent: `${set}°` }), set));
  if (range) { const band = at(el("span", { className: "band" }), range[0]); band.style.setProperty("--to", ratio(range[1])); tube.append(band); if (range[1] > range[0]) tube.append(at(el("span", { className: "end", textContent: `${range[1]}°` }), range[1])); tube.append(at(el("span", { className: "end", textContent: `${range[0]}°` }), range[0])); }
  return el("section", { className: `card thermo ${now.kind === "old" ? "old" : ""}` }, tube, el("div", {}, el("small", { className: "nowTitle" }, el("span", { textContent: now.label }), el("time", { textContent: now.time })), el("b", { className: now.kind === "cold" ? "cold" : "", textContent: now.text }),
    el("div", { className: "line" }, now.kind === "old" || !text ? null : el("span", { className: `move ${kind}`, textContent: text }), el("small", { textContent: now.kind === "old" ? "지금 값이 아님" : drift })), el("small", { textContent: note })));
}
function drawNow(now) {
  const s = data.state, nows = getNows(s, data.lastWater, data.lastWaterAt, data.readAt, data.stateAt), all = points(), today = startOfDay(now);
  const x = data.schedule && getStages(data.schedule, now).now, running = !!x?.run && s.mode === ONDOL || s.mode === ROOM && s.room > s.roomNow;
  const range = (index) => { const list = all.filter((p) => p[index] != null && toKorea(p[0]) >= today).map((p) => p[index]); return list.length ? [Math.min(...list), Math.max(...list)] : null; };
  const rangeText = (r) => !r ? "" : `오늘 ${r[0] === r[1] ? r[0] : `${r[0]}~${r[1]}`}℃`;
  const drift = (t) => !t ? "" : `${t.minutes < 50 ? `${t.minutes}분` : "1시간"} ${t.diff ? `${t.diff > 0 ? "+" : ""}${t.diff}℃` : "동안"}`;
  const move = (t, up, same) => !t ? ["", ""] : Math.abs(t.diff) < up[1] ? ["same", same] : t.diff > 0 ? ["up", `▲ ${up[0]}`] : ["down", `▼ ${up[2]}`];

  const wt = getTrend(all, 2, 15, x ? x.start - MIN : 0), rt = getTrend(all, 1, 60), wr = range(2), rr = range(1), waterSet = s.mode === ONDOL ? s.ondol : s.heating, close = running && s.heatingNow != null && waterSet != null && s.heatingNow >= waterSet - 3;
  const water = thermo(nows.heating, { value: s.heatingNow ?? (nows.heating.kind === "cold" ? 5 : data.lastWater), low: 0, high: Math.max(80, waterSet ?? 0), color: heatColor(s.heatingNow ?? 5), set: waterSet, range: null,
    move: close ? ["same", "설정 온도 도달"] : move(wt, [running ? "데우는 중" : "오르는 중", 2, "식는 중"], "변화 없음"), drift: drift(wt),
    note: running && !close && s.heatingNow != null && waterSet != null ? `설정까지 ${waterSet - s.heatingNow}℃ · 온수 ${temp(s.hot)}` : [rangeText(wr), `온수 ${temp(s.hot)}`].filter(Boolean).join(" · ") });
  const lows = [s.roomNow - 4, rr?.[0] ?? 99, s.mode === ROOM && s.room > s.roomNow ? s.room : 99], highs = [s.roomNow + 4, rr?.[1] ?? 0, s.mode === ROOM && s.room > s.roomNow ? s.room : 0];
  const room = thermo(nows.room, { value: s.roomNow, low: Math.min(...lows) - 1, high: Math.max(...highs) + 1, color: "var(--ok)", set: s.mode === ROOM && s.room > s.roomNow ? s.room : null, range: rr,
    move: move(rt, ["오르는 중", 1, "내려가는 중"], "변화 없음"), drift: drift(rt), note: rangeText(rr) });

  const w = data.weather, look = w ? weatherLook(w.symbol) : null;
  const near = (ago) => { const at = data.readAt - ago, found = (data.outside ?? []).filter(([t]) => Math.abs(t - at) <= 35 * MIN).sort((a, b) => Math.abs(a[0] - at) - Math.abs(b[0] - at))[0]; return found ? `${one(found[1])}℃` : "--"; };
  const outs = (data.outside ?? []).filter(([t]) => toKorea(t) >= today), low = outs.reduce((a, b) => !a || b[1] < a[1] ? b : a, null), high = outs.reduce((a, b) => !a || b[1] > a[1] ? b : a, null);
  const edge = (name, x) => pair(x ? `${name} ${new Date(toKorea(x[0])).getUTCHours()}시` : name, x ? `${one(x[1])}℃` : "--");
  const weather = el("section", { className: "card outside" }, ...(!w ? [el("small", { textContent: "바깥" }), el("b", { textContent: "날씨 확인 불가" })] : [
    el("div", { className: "sky" }, el("small", { textContent: `바깥 · ${w.place}` }), el("div", { className: "line" }, iconEl(look.icon, `i-${look.icon}`), el("b", { textContent: `${one(w.temp)}℃` })),
      el("small", { textContent: `${look.name} · 체감 ${one(feelsLike(w.temp, w.wind))}℃` })),
    el("dl", {}, ...pair("습도", `${Math.round(w.humidity)}%`), ...pair("바람", `${windName(w.from)} ${one(w.wind)}m/s`), ...pair("강수", w.rain == null ? "--" : `${one(w.rain)}mm`)),
    el("dl", {}, ...edge("최고", high), ...edge("최저", low), ...pair("1시간 전", near(HOUR))),
    el("div", { className: "hours" }, ...(w.hours ?? []).filter((_, i) => i % 3 === 0).slice(0, 5).map(([at, t, symbol]) => { const sky = weatherLook(symbol); return el("span", {}, el("small", { textContent: `${new Date(toKorea(at)).getUTCHours()}시` }), iconEl(sky.icon, `i-${sky.icon}`), el("b", { textContent: `${Math.round(t) + 0}°` })); })),
  ]));

  const totals = getTotals(data.days, data.logs, now), done = getToday(data.logs ?? [], now), left = data.schedule ? getRemaining(data.schedule, now, s.mode) : 0;
  const yesterday = data.days?.find((d) => d.day === new Date(today - DAY).toISOString().slice(0, 10));
  const runs = el("section", { className: "card runs" }, el("small", { textContent: "가동 시간" }), el("dl", {},
    ...pair("오늘", `${lengthText(done.minutes)} · ${done.count}번`, "orange"), ...pair("오늘 예상", lengthText(done.minutes + left)), ...pair("어제", yesterday ? lengthText(yesterday.minutes) : "--"),
    ...pair("이번 주", totals ? lengthText(totals.week.minutes) : "--"), ...pair("이번 달", totals ? lengthText(totals.month.minutes) : "--")));
  $("mNow").replaceChildren(
    water, room, weather, runs);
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

  const left = font * 7.6, right = W - font * .8, bottom = H - font * 1.7, x = (t) => left + (t - from) / length * (right - left);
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
    // 고른 기간의 평균. 글자는 위아래 눈금 숫자와 겹치지 않게 조금 옮깁니다.
    const average = AVERAGE_COLORS[key] ? averageOf(list, from, limit) : null;
    if (average !== null) {
      const line = y(average), above = y(high) + font * 1.85, below = y(low) - font * 1.1;
      add("line", { x1: left, x2: right, y1: line, y2: line, stroke: AVERAGE_COLORS[key], "stroke-width": font * .1, "stroke-dasharray": `${font * .45} ${font * .35}`, class: "average" });
      if (above <= below) label(left - font * .4, Math.min(below, Math.max(above, line + font * .35)), `평균 ${key === "room" ? average.toFixed(1) : Math.round(average)}°`, AVERAGE_COLORS[key], "end");
    }
    // 1시간과 6시간은 받은 값마다 점을 찍습니다.
    for (const p of far || +period <= 6 ? inside : inside.slice(-1)) add("circle", { cx: x(p[0]), cy: y(p[1]), r: p === inside.at(-1) ? font * .28 : font * .16, fill: COLORS[key] });
  }
}
new ResizeObserver(() => { if (current() !== "monitor" || !data?.state) return; drawStages(toKorea(Date.now())); drawChart(); }).observe($("mSvg"));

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
