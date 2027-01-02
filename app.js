// 로그인과 첫 화면
import { $, VERSION, ask as askBox, current, getToken, goHome, icon, isAsking, request, send, setToken, startAt, temp, whenLoggedOut } from "./core.js?v=1.22.3";
import { AWAY, OFF, ONDOL, ROOM, clock, getAlert, getCard, getHeat, getLastRun, getNows, getOperation, getPending, getRemaining, getTotals, isReadDue, leftText, lengthText, shortTime, toKorea, weatherLook } from "./logic.js?v=1.22.3";
import { logRow, openData, openLog } from "./records.js?v=1.22.3";
import { hasChart, showTemps } from "./temps.js?v=1.22.3";
import { openSchedule, whenScheduleClosed } from "./schedule.js?v=1.22.3";
import { ITEMS, openSettings, setLimits, whenSettingsClosed } from "./settings.js?v=1.22.3";
import { openBills } from "./bills.js?v=1.22.3";
import { adopt, planCard, plansOf } from "./ai.js?v=1.22.3";
import { addPoint, openMonitor, showMonitor, whenMonitorClosed, whenPlanActs } from "./monitor.js?v=1.22.3";
import "./awake.js?v=1.22.3";
import { checkUpdate } from "./update.js?v=1.22.3";


const MODE_NAMES = { [OFF]: "꺼짐", [ROOM]: "실내난방", [ONDOL]: "온돌", [AWAY]: "외출", "0105": "목욕", "0107": "24시간 예약", "0108": "반복 예약", "0114": "온수전용" };

const round = (v) => Math.round(v) + 0; // "-0℃"로 보이지 않게 합니다.

let data = null;     // 서버에서 받은 첫 화면 내용
let tab = "heat";    // 막대로 조절하는 항목: heat, hot, heating
let pending = null;  // 확인을 기다리는 온도
let busy = false;

// ---------- 서버 통신 ----------
/** 통신을 한 번에 하나씩만 실행하고 오류를 화면에 표시합니다. */
async function run(work) {
  if (busy) return;
  busy = true;
  sent++;
  show();
  try {
    await work();
  } catch (e) {
    say(e.message, "error");
  } finally {
    pending = null;
    busy = false;
    show();
  }
}

let problem = "";     // 마지막 조회가 실패한 이유 (모니터 화면)
let sent = 0, reads = 0, fails = 0; // 보낸 명령 수, 조회 번호, 이어서 실패한 횟수
let asked = 0;       // 마지막으로 조회를 시작한 시각
let reading = false; // 처음이거나 조회를 직접 눌러 기다리는 중

/**
 * 버튼을 잠그지 않고 조용히 조회합니다. 그동안 명령을 보냈거나 온도를 고치는 중이면, 옛날 값이 덮지 않도록 결과를 버립니다.
 * byUser: 조회를 직접 누름, keepMessage: 명령의 결과 안내를 남겨 둠
 * light: 모니터 화면에서 귀뚜라미에 묻지 않고 우리 서버의 내용만 읽음 (정하지 않으면 필요한지 스스로 판단)
 */
async function refresh({ byUser = false, keepMessage = false, light = null } = {}) {
  if (busy) return;
  asked = Date.now();
  const before = sent, mine = ++reads, isOld = () => before !== sent || mine !== reads || pending || isAsking();
  const monitor = current() === "monitor", again = light !== null; // 이어서 한 번 더 읽는 중이면 또 이어 가지 않습니다.
  light = monitor && !byUser && (light ?? (!problem && !!data?.state && (data.schedule?.reportPhase != null || !isReadDue(data, Date.now())))); // 예약 서버가 이미 읽었을 수 있으면 그것부터 봅니다.
  if (byUser || !data) {
    reading = true;
    if (!keepMessage) say("조회 중...");
    show();
  }
  let more = null;
  try {
    // 앱과 같은 값을 보도록 서버가 방금 읽은 상태를 같이 씁니다. 조회를 직접 누르면 새로 읽습니다.
    const next = await send({ action: "home", ...(monitor ? { temps: true, monitor, light } : hasChart() ? { temps: true } : {}), ...(byUser ? { fresh: true } : {}) });
    if (isOld()) return;
    next.schedule = adopt(next.schedule);
    next.temps ??= data?.temps; // 그래프를 읽지 못했으면 이전 그래프를 둡니다.
    next.outside ??= data?.outside;
    next.stateAt ??= next.readAt;
    if (!light && data?.stateAt > next.stateAt) [next.state, next.stateAt] = [data.state, data.stateAt]; // 이미 더 새로운 상태를 보여 주고 있습니다.
    if (light) {
      const saved = next.sample?.at > data.stateAt ? next.sample : null; // 예약 서버가 더 나중에 읽은 상태가 있으면 씁니다.
      next.state = { ...data.state, ...saved?.state };
      next.stateAt = saved?.at ?? data.stateAt;
    }
    data = next;
    if (!light) {
      problem = "";
      addPoint(next.state, next.stateAt);
      fails = 0;
    } else if (!again && isReadDue(data, Date.now())) more = false; // 방금 단계가 바뀐 것을 알았으면 상태도 바로 읽습니다.
    setLimits(next.limits);
    if (!keepMessage) say("");
  } catch (e) {
    if (!isOld()) {
      if (!light || !again) problem = e.message;
      if (monitor && !light && data && e.code !== "login") more = true; // 귀뚜라미가 답하지 않아도 로그와 예약은 새로 읽습니다.
    }
    // 자동 조회가 한 번 실패한 것은 알리지 않습니다. 이전 내용은 그대로 둡니다.
    if (!isOld() && (byUser || !data || ++fails >= 2)) say(e.message, "error");
  } finally {
    if (mine === reads) reading = false;
    if (!busy) show();
  }
  if (more !== null && mine === reads && current() === "monitor") await refresh({ light: more, keepMessage: true });
}

/** 명령을 보내고 결과를 표시한 뒤, 기록과 예약까지 새로 읽습니다. */
async function command(body, before) {
  let done = "";
  await run(async () => {
    say(before);
    const result = await send(body);
    if (result.schedule) result.schedule = adopt(result.schedule);
    data = { ...data, ...result, stateAt: result.stateAt ?? result.readAt };
    setLimits(result.limits);
    done = result.text ? `${result.text} 확인됨` : body.action === "start" ? "시작 확인됨" : "정지 확인됨";
    // 즉시 시작과 정지는 접수만 되고 보일러의 응답이 늦을 수 있습니다.
    const waiting = !result.text && data.schedule && data.state ? getPending(data.schedule, toKorea(Date.now()), data.state, toKorea(data.stateAt)) : null;
    if (waiting) say(`${waiting.title} · ${waiting.note}`);
    else say(`${done} · 조절기 화면도 확인해 주세요`, "ok");
  });
  if (getToken()) await refresh({ keepMessage: true }); // 실패했어도 실제 상태를 다시 읽습니다.
}

// ---------- 로그인 ----------
async function hash(password) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(password)));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function openLogin(message = "") {
  setToken(null);
  data = pending = null;
  problem = "";
  if ($("ask").open) $("ask").close("");
  startAt("login");
  $("loginMessage").textContent = message;
}

let wantMonitor = location.hash === "#monitor"; // 모니터 주소를 즐겨찾기로 열었을 때
function openHome() {
  startAt("home");
  if (location.hash) history.replaceState(history.state, "", location.pathname + location.search);
  if (wantMonitor) openMonitor();
  wantMonitor = false;
  show();
  refresh();
}

$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if ($("loginButton").disabled) return;
  $("loginButton").disabled = true;
  $("loginMessage").textContent = "";
  try {
    // 비밀번호 원문은 보내지 않습니다.
    const { token } = await request({ action: "login", userId: $("userId").value.trim(), passwordHash: await hash($("password").value) });
    setToken(token);
    openHome();
  } catch (error) {
    $("loginMessage").textContent = error.message;
  } finally {
    $("password").value = "";
    $("loginButton").disabled = false;
  }
});

async function ask(title, text, accept) {
  if (busy) return false;
  cancel();
  return await askBox(title, text, accept) === "yes";
}

// ---------- 온도 ----------
const dialItem = () => tab === "heat" ? (data?.state.mode === ONDOL ? "ondol" : "room") : tab;
const isHeating = () => [ROOM, ONDOL].includes(data?.state.mode);

/** 온도를 바꿀 수 없는 이유 */
function lockReason() {
  const s = data?.state;
  if (!s) return "";
  if (!s.online) return "조절기 연결이 끊겨 있습니다.";
  if (s.mode === OFF) return "보일러가 꺼져 있습니다.";
  if (tab === "heat" && !isHeating()) return `${MODE_NAMES[s.mode] ?? "이"} 모드에서는 난방 온도를 바꿀 수 없습니다.`;
  return s[dialItem()] === null ? "온도를 읽지 못했습니다." : "";
}

/** 온도를 고릅니다. 확인을 눌러야 전송됩니다. */
function choose(value) {
  if (busy || !data || lockReason()) return;
  const key = dialItem(), item = ITEMS[key], saved = data.state[key], after = Math.min(item.max, Math.max(item.min, value));
  if (after === (pending?.temp ?? saved)) return;
  if (after === saved) return cancel(); // 원래 값으로 돌아오면 보낼 것이 없습니다.
  pending = { item: key, temp: after };
  say(`${item.name} ${temp(saved)} → ${temp(after)} · 확인을 눌러야 전송됩니다`, "changed");
  show();
}
const step = (amount) => choose((pending?.temp ?? data?.state[dialItem()]) + amount);

function cancel() {
  if (!pending || busy) return;
  pending = null;
  say("변경을 취소했습니다.");
  show();
}

$("minus").onclick = () => step(-1);
$("plus").onclick = () => step(1);
$("range").oninput = (e) => choose(+e.target.value);
$("cancel").onclick = cancel;
$("send").onclick = () => pending && command({ action: "set", ...pending }, "전송 중... (10초쯤 걸립니다)");
$("tabs").onclick = (e) => {
  const button = e.target.closest("button");
  if (!button || busy) return;
  cancel();
  tab = button.dataset.tab;
  say("");
  show();
};

// ---------- 모드, 전원, 즉시 시작/정지 ----------
const hasSchedule = () => !!data?.schedule && getOperation(data.schedule, toKorea(Date.now()), { mode: ROOM }, 0).kind !== "manual";
const returnNote = () => hasSchedule() ? "\n\n예약 사용 중: 다음 예약 시각에 예약한 모드로 다시 바뀝니다." : "";
const skipNote = () => hasSchedule() ? "\n\n예약 사용 중: 꺼짐이나 외출 동안에는 예약을 건너뜁니다." : "";

$("modes").onclick = async (e) => {
  const to = e.target.closest("button")?.dataset.mode;
  if (!to || !data) return;
  const s = data.state, target = { room: ROOM, ondol: ONDOL, away: AWAY }[to];
  if (s.mode === target) return say(`이미 ${MODE_NAMES[target]} 모드입니다.`);
  const change = `모드: ${MODE_NAMES[s.mode] ?? s.mode} → ${MODE_NAMES[target]}`;
  const item = ITEMS[to], value = item && s[to] !== null ? Math.min(item.max, Math.max(item.min, s[to])) : null;
  if (await ask("운전 모드 변경", to === "away" ? change + skipNote() : `${change}\n온도: ${temp(value)}${returnNote()}`, "변경"))
    command({ action: "set", to }, "전송 중... (10초쯤 걸립니다)");
};

$("power").onclick = async () => {
  if (!data) return;
  const on = data.state.mode === OFF;
  if (await ask(on ? "보일러 켜기" : "보일러 끄기", on ? "보일러를 켭니다." + returnNote() : "집을 비울 때는 동파 예방을 위해 외출을 권합니다." + skipNote(), on ? "켜기" : "끄기"))
    command({ action: "set", to: on ? "on" : "off" }, "전송 중... (10초쯤 걸립니다)");
};

$("start").onclick = async () => {
  if (data?.schedule && getCard(data.schedule, toKorea(Date.now())).title === "즉시 시작" && data.schedule.quick) return say("이미 즉시 시작 중입니다.");
  if (await ask("즉시 시작할까요?", "온돌 50℃로 20분 작동, 50분 멈춤(실내 10℃)을 반복합니다.\n\n자동으로 끝나지 않습니다. 즉시 정지를 눌러야 멈추며, 그동안 켜 둔 예약은 쉽니다.", "시작"))
    command({ action: "start" }, "시작 중... (10초쯤 걸립니다)");
};

$("stop").onclick = async () => {
  if (await ask("모두 정지할까요?", "즉시 시작과 모든 예약을 취소하고 실내난방 10℃로 바꿉니다. 가족 모두에게 적용됩니다.\n\n즐겨찾기 내용은 지워지지 않으며, 예약 화면에서 다시 켤 수 있습니다.", "모두 정지"))
    command({ action: "stopAll" }, "정지 중... (10초쯤 걸립니다)");
};

$("refresh").onclick = $("refreshTop").onclick = () => refresh({ byUser: true });
$("logout").onclick = $("navLogout").onclick = async () => {
  if (!await ask("로그아웃", "이 기기에서 로그아웃할까요? 예약은 계속 실행됩니다.", "로그아웃")) return;
  request({ action: "logout", token: getToken() }).catch(() => {});
  openLogin();
};

/** AI 추천을 적용하거나 되돌립니다. 확인은 카드에서 이미 받았습니다. */
async function actPlan(plan, action) {
  if (isAsking()) return;
  cancel();
  await run(async () => {
    say("보내는 중...");
    data = { ...data, schedule: adopt(await send({ action, id: plan.id })) };
    say({ aiApply: "AI 추천을 적용했습니다", aiSkip: "이번 추천은 지웠습니다", aiUndo: "원래 예약으로 돌아왔습니다" }[action], "ok");
  });
  if (getToken()) await refresh({ keepMessage: true });
}
whenPlanActs(actPlan);

// ---------- 다른 화면 ----------
const go = (openPage) => async () => {
  if (isAsking()) return;
  cancel();
  if (await goHome()) openPage?.();
};
$("navHome").onclick = go();
$("navSchedule").onclick = go(openSchedule);
$("navLog").onclick = go(openLog);
const openRuns = (period) => go(() => openData(data && getTotals(data.days, data.logs, toKorea(Date.now())), period));
$("navData").onclick = openRuns("week");
$("navBills").onclick = go(openBills);
$("openBills").onclick = openBills; // 데이터 화면 위에 엽니다.
$("openSettings").onclick = $("navSettings").onclick = go(openSettings);
whenSettingsClosed(() => refresh());
whenMonitorClosed(() => refresh());
$("navMonitor").onclick = $("openMonitorButton").onclick = go(() => { openMonitor(); show(); refresh(); });
$("openSchedule").onclick = $("scheduleCard").onclick = go(openSchedule);
$("openLog").onclick = $("recent").onclick = go(openLog);
$("openData").onclick = openRuns("week");
// 예약 카드 안에서 가동 시간은 데이터, 마지막 작동은 기록을 엽니다. 예약 화면이 함께 열리지 않게 합니다.
const inCard = (open) => (e) => { e.stopPropagation(); open(); };
$("totals").onclick = (e) => inCard(openRuns(e.target.closest("[data-period]")?.dataset.period ?? "week"))(e);
whenScheduleClosed(() => refresh({ keepMessage: true }));
whenLoggedOut(openLogin);

// ---------- 화면 표시 ----------
function say(text, kind = "") {
  $("message").textContent = text;
  $("message").className = "hint " + kind;
  showHeat();
}

/** 온도 설정 제목 옆의 난방 상태. 안내나 오류가 있으면 그 글이 먼저이고, 없을 때만 보여 줍니다. */
function showHeat() {
  const badge = $("heat"), heat = getHeat(data?.state, data?.reached), message = $("message");
  const free = !message.textContent || message.dataset.note === message.textContent;
  badge.hidden = !heat || !free;
  if (!free) return;
  message.textContent = message.dataset.note = heat ? heat.note : "막대를 밀거나 − / + 로 조절";
  if (!heat) return;
  badge.className = "badge " + heat.kind;
  badge.firstElementChild.textContent = icon({ heating: "fire", reached: "check", rest: "stop" }[heat.kind]);
  badge.lastElementChild.textContent = heat.text;
}

function show() {
  const s = data?.state;
  $("menu").hidden = !!pending && !busy;
  $("confirm").hidden = !pending || busy;
  for (const id of ["refresh", "refreshTop"]) $(id).disabled = busy || reading;
  for (const id of ["start", "stop"]) $(id).disabled = busy || (reading && !data);
  $("power").disabled = busy || !s?.online;

  if (s) {
    const off = s.mode === OFF;
    document.body.classList.toggle("cold", off || s.mode === AWAY);
    $("online").textContent = `${s.online ? "연결됨" : "연결 끊김"} ${clock(toKorea(data.stateAt))}`;
    $("online").className = "online " + (s.online ? "on" : "off");
    $("power").lastElementChild.textContent = off ? "켜기" : "끄기";
    $("power").classList.toggle("white", off);
    $("modeHint").textContent = off ? "보일러가 꺼져 있습니다" : isHeating() || s.mode === AWAY ? "누르면 확인 후 바뀝니다" : `현재 ${MODE_NAMES[s.mode] ?? "알 수 없음"}`;
    const nows = getNows(s, data.lastWater, data.lastWaterAt, data.readAt, data.stateAt);
    for (const name of ["room", "heating"]) {
      const { label, text, kind, time } = nows[name];
      $(`${name}Label`).textContent = label;
      $(`${name}Time`).textContent = time;
      $(`${name}Now`).textContent = text;
      $(`${name}Now`).className = kind;
    }
    if (!busy && !pending && lockReason() && !$("message").classList.contains("ok") && !$("message").classList.contains("error")) say(lockReason(), "changed");
  }
  for (const button of $("modes").children) {
    const on = s?.mode === { room: ROOM, ondol: ONDOL, away: AWAY }[button.dataset.mode];
    button.classList.toggle("on", on);
    button.setAttribute("aria-pressed", on);
    button.disabled = !on && (busy || !s?.online || s.mode === OFF);
  }
  showHeat();
  showSlider();
  showWeather(data?.weather);
  showSchedule();
  if (data) showTemps(data.temps, data.logs, data.readAt);
  showMonitor(data, problem);
}

function showSlider() {
  const s = data?.state, key = dialItem(), item = ITEMS[key], ondol = s?.mode === ONDOL;
  const values = { heat: isHeating() ? s[ondol ? "ondol" : "room"] : null, hot: s?.hot, heating: s?.heating };
  for (const button of $("tabs").children) {
    const name = button.dataset.tab, on = name === tab;
    button.classList.toggle("on", on);
    button.setAttribute("aria-pressed", on);
    const value = button.querySelector("b");
    value.textContent = temp(values[name]);
    value.className = on ? `t-${dialItem()}` : "";
    if (name === "heat") {
      button.querySelector("i").textContent = icon(ondol ? "ondol" : "room");
      button.querySelector("span > span").textContent = ondol ? "난방(온돌)" : "난방(실내)";
    }
  }
  const value = pending?.temp ?? values[tab], locked = busy || !s || !!lockReason();
  $("dialValue").textContent = temp(value);
  $("dialValue").className = pending ? "changed" : "";
  $("dialTitle").textContent = s && tab === "heat" && !isHeating() ? "난방 쉬는 중" : item.name;
  $("minus").disabled = locked || value <= item.min;
  $("plus").disabled = locked || value >= item.max;
  // 막대: 난방(실내)은 현재 실내, 온돌과 난방수는 현재 난방수와 비교합니다. 온수는 현재 온도를 알 수 없습니다.
  const range = $("range"), ratio = (v) => Math.min(1, Math.max(0, (v - item.min) / (item.max - item.min)));
  [range.min, range.max] = [item.min, item.max];
  range.value = value ?? item.min;
  range.disabled = locked;
  range.style.setProperty("--ratio", value == null ? 0 : ratio(value));
  range.style.setProperty("--color", item.color);
  range.setAttribute("aria-valuetext", temp(value));
  $("rangeMin").textContent = `${item.min}°`;
  $("rangeMax").textContent = `${item.max}°`;
  const nowTemp = !s?.online ? null : { room: s?.roomNow, ondol: s?.heatingNow, heating: s?.heatingNow }[key];
  $("mark").hidden = $("markText").hidden = nowTemp == null;
  if (nowTemp != null) {
    for (const id of ["mark", "markText"]) $(id).style.setProperty("--ratio", ratio(nowTemp));
    $("markText").textContent = `현재 ${nowTemp}°`;
  }
}

function showWeather(w) {
  if (!data) return;
  const look = w ? weatherLook(w.symbol) : { name: "날씨 확인 불가", icon: "none" };
  $("weatherIcon").textContent = icon(look.icon);
  $("weatherIcon").className = `i-${look.icon}`;
  $("weatherTemp").textContent = w ? `${round(w.temp)}℃` : "--";
  $("weatherName").textContent = look.name;
  $("weatherPlace").textContent = w ? `${w.place} · MET Norway` : "MET Norway";
  $("weatherRange").textContent = w ? `최저 ${round(w.low)}° · 최고 ${round(w.high)}°` : "";
  $("weatherDetail").textContent = w ? `습도 ${round(w.humidity)}% · 바람 ${round(w.wind)}m/s` : "";
}

const OPERATIONS = { schedule: ["schedule", "예약 운전"], quick: ["start", "즉시 시작"], manual: ["hand", "직접 조작"], resting: ["power", "예약 쉬는 중"] };

function showSchedule() {
  const s = data?.schedule, now = toKorea(Date.now());
  $("operation").hidden = !s;
  $("steps").replaceChildren();
  $("aiPlans").replaceChildren(...plansOf(s, now).slice(0, 2).map((p) => planCard(p, now, actPlan, busy)));
  $("rows").replaceChildren();
  const totals = data && getTotals(data.days, data.logs, now);
  $("totals").hidden = !totals;
  if (totals) {
    $("todayRun").textContent = lengthText(totals.today);
    $("weekRun").textContent = lengthText(totals.week.minutes);
    $("monthRun").textContent = lengthText(totals.month.minutes);
    // 오늘 예상 = 이미 가동한 시간 + 자정까지 남은 예약
    const expect = s && totals.today + getRemaining(s, now, data.state.mode);
    $("todayExpect").hidden = $("todayBar").hidden = !s;
    $("todayExpect").lastElementChild.textContent = lengthText(expect ?? 0);
    $("todayBar").firstElementChild.style.width = `${expect ? totals.today / expect * 100 : 0}%`;
  }
  $("recentList").replaceChildren(...(data?.logs ?? []).slice(0, 20).map((l) => logRow({ ...l, message: l.message.replace(/^전송 실패, 1분 뒤 다시 시도합니다\..*$/s, "전송 실패 · 1분 뒤 재시도") }, shortTime(toKorea(l.at)))));
  if (!s) {
    if (data) $("scheduleTitle").textContent = "예약 서버 확인 불가";
    $("scheduleBadge").hidden = $("progress").hidden = $("note").hidden = $("alert").hidden = true;
    $("scheduleIcon").className = "";
    return;
  }
  const card = getCard(s, now), { kind, note } = getOperation(s, now, data.state, toKorea(data.stateAt));
  const on = card.badge !== "", running = card.badge === "가동 중";
  const waiting = data.state.online && kind !== "resting" ? getPending(s, now, data.state, toKorea(data.stateAt)) : null; // 보일러가 바뀐 것을 확인하기 전
  const out = on && !waiting && (kind === "manual" || kind === "resting"); // 예약의 진행 대신 언제 예약으로 돌아가는지 보여 줍니다.

  $("operation").className = `badge ${kind}`;
  $("operation").firstElementChild.textContent = icon(OPERATIONS[kind][0]);
  $("operation").lastElementChild.textContent = OPERATIONS[kind][1];
  $("scheduleIcon").className = on ? "on" : "";
  $("scheduleTitle").textContent = card.title;
  const alert = getAlert(s, now, data.state.online), failing = !!alert?.failing;
  $("alert").hidden = !failing;
  if (failing) [$("alertTitle").textContent, $("alertReason").textContent] = [alert.title, alert.reason];
  $("scheduleBadge").hidden = !on && !failing && !waiting;
  const isRun = running && !out && !failing && !waiting, fire = $("scheduleBadge").querySelector(".flame"); // 가동 중에는 불꽃. 다시 그려도 움직임이 끊기지 않게 그대로 둡니다.
  if (isRun !== !!fire) fire ? fire.remove() : $("scheduleBadge").prepend($("flame").content.firstElementChild.cloneNode(true));
  $("scheduleBadge").lastElementChild.textContent = failing ? "연속 전송 실패" : waiting ? waiting.title : !out ? card.badge : kind === "manual" ? "직접 조작" : "쉬는 중";
  $("scheduleBadge").className = "badge" + (failing ? " failing" : isRun ? " running" : "");
  $("note").hidden = failing || !(waiting || (out && note));
  $("note").textContent = waiting?.note ?? note;
  $("note").className = `note ${waiting ? "" : kind}`;

  const bar = $("progress").children;
  $("progress").hidden = failing || waiting || !on || out || card.from === null || card.to === null;
  if (!$("progress").hidden) {
    bar[0].textContent = clock(card.from);
    bar[1].value = Math.min(1, Math.max(0, (now - card.from) / (card.to - card.from)));
    bar[2].textContent = clock(card.to);
    bar[3].textContent = leftText(card, now);
  }
  for (const line of failing ? [] : card.steps) {
    const row = document.createElement("div"), mark = document.createElement("i");
    row.className = line.state === 0 ? "step now" : "step";
    mark.textContent = line.state === 0 ? icon("next") : line.state < 0 ? icon("check") : "";
    row.append(mark, ...[line.time, line.mode, line.repeat].map((text) => Object.assign(document.createElement("span"), { textContent: text })));
    $("steps").append(row);
  }
  // 늦게라도 성공했으면 30분 동안 마지막 작동 대신 보여 줍니다.
  const rows = [["다음 작동", card.next, "next"], alert && !failing ? ["복구됨", alert.text, "late"] : ["마지막", getLastRun(s.logs, now)], ["다음 예약", card.other]];
  for (const [name, text, style = ""] of rows) if (text) {
    const cells = [Object.assign(document.createElement("dt"), { textContent: name }), Object.assign(document.createElement("dd"), { textContent: text, className: style })];
    if (name === "마지막" || name === "복구됨") for (const cell of cells) cell.onclick = inCard(go(openLog));
    $("rows").append(...cells);
  }
}

// ---------- 시작 ----------
const autoRefresh = () => {
  if (document.hidden) return;
  checkUpdate();
  if (["home", "monitor"].includes(current()) && !pending && !isAsking()) refresh();
};
/** 화면이 보일 때 1분마다 조회합니다. 예약 서버가 매분 0초에 읽은 값을 바로 받도록 20초에 맞춥니다. */
const nextRefresh = () => setTimeout(() => { nextRefresh(); autoRefresh(); }, 60_000 - (Date.now() + 40_000) % 60_000);
nextRefresh();
/** 보일러의 응답을 기다리는 동안에는 8초마다 확인합니다. 이어서 실패하는 중이면 1분마다 하는 조회로 충분합니다. */
let waited = false;
setInterval(() => {
  if (document.hidden || busy || !data?.schedule || !data.state || !["home", "monitor"].includes(current())) return;
  const now = toKorea(Date.now()), waiting = data.state.online && !getAlert(data.schedule, now, true)?.failing && !!getPending(data.schedule, now, data.state, toKorea(data.stateAt));
  if (waiting !== waited) show();
  waited = waiting;
  if (waiting && Date.now() - asked >= 8000 && !pending && !isAsking()) refresh({ keepMessage: true });
}, 2000);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { if (!busy) cancel(); } // 확인하지 않고 벗어나면 변경을 취소합니다.
  else if (data && Date.now() - data.readAt > 20_000) autoRefresh();
  else checkUpdate();
});

for (const node of document.querySelectorAll("[data-icon]")) node.textContent = icon(node.dataset.icon);
for (const node of document.querySelectorAll(".version")) node.textContent = VERSION;
$("version").textContent = VERSION.replace("웹 ", "");
for (const node of document.querySelectorAll("[data-back]")) node.onclick = () => history.back();
say("");
if (window.top !== window.self) document.body.replaceChildren(); // 다른 사이트 안에 숨겨서 누르게 하는 것을 막습니다.
else if (getToken()) openHome();
else openLogin();
checkUpdate();
