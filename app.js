import { AWAY, OFF, ONDOL, ROOM, clock, getCard, getLastRun, getOperation, getToday, leftText, lengthText, toKorea, weatherLook } from "./logic.js";

const VERSION = "웹 v1.0.0";
const SERVER = "https://dywuixdcpvvqeftsqtzl.supabase.co/functions/v1/boiler-web";
const REFRESH = 60_000; // 화면이 보일 때 1분마다 조회
const TOKEN = "boiler-token";

const ICONS = {
  room: 0xF156D, ondol: 0xF1AAF, away: 0xF158C, power: 0xF0425, hot: 0xF09A1, heating: 0xF0438, home: 0xF0F55, water: 0xF1A86, start: 0xF040D, stop: 0xF0667,
  schedule: 0xF16E1, refresh: 0xF0450, minus: 0xF0374, plus: 0xF0415, check: 0xF012C, close: 0xF0156, logout: 0xF0343, next: 0xF0142, hand: 0xF0741,
  sunny: 0xF0599, night: 0xF0594, partly: 0xF0595, partlyNight: 0xF0F31, cloudy: 0xF0590, fog: 0xF0591, rain: 0xF0597, snow: 0xF0598, sleet: 0xF067F, thunder: 0xF067E, none: 0xF0164,
};
// 온도를 정할 수 있는 항목. 서버도 같은 범위로 다시 검사합니다.
const ITEMS = {
  room: { name: "실내 온도", min: 10, max: 30, color: "#FFB27A" }, ondol: { name: "온돌 온도", min: 45, max: 65, color: "#FFD27A" },
  hot: { name: "온수 온도", min: 35, max: 50, color: "#8FC4F5" }, heating: { name: "난방수 온도", min: 45, max: 65, color: "#FFB27A" },
};
const MODE_NAMES = { [OFF]: "꺼짐", [ROOM]: "실내난방", [ONDOL]: "온돌", [AWAY]: "외출", "0105": "목욕", "0107": "24시간 예약", "0108": "반복 예약", "0114": "온수전용" };

const $ = (id) => document.getElementById(id);
const icon = (name) => String.fromCodePoint(ICONS[name] ?? ICONS.none);
const temp = (v) => v == null ? "--" : `${v}℃`;
const round = (v) => Math.round(v) + 0; // "-0℃"로 보이지 않게 합니다.

let data = null;     // 서버에서 받은 첫 화면 내용
let tab = "heat";    // 다이얼로 조절하는 항목: heat, hot, heating
let pending = null;  // 확인을 기다리는 온도
let busy = false, asking = false;

// ---------- 저장 (쿠키 차단 등으로 저장할 수 없으면 이번 화면에서만 유지) ----------
let memoryToken = null;
function getToken() { try { return localStorage.getItem(TOKEN) ?? memoryToken; } catch { return memoryToken; } }
function setToken(value) {
  memoryToken = value;
  try { value ? localStorage.setItem(TOKEN, value) : localStorage.removeItem(TOKEN); } catch { /* 저장할 수 없는 브라우저 */ }
}

// ---------- 서버 통신 ----------
class LoginError extends Error {}
async function request(body) {
  let res, json;
  try {
    res = await fetch(SERVER, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(90_000), credentials: "omit" });
    json = await res.json();
  } catch (e) {
    throw new Error(e.name === "TimeoutError" ? "서버 응답이 너무 늦습니다." : "서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.");
  }
  if (res.ok) return json;
  throw json.code === "login" ? new LoginError(json.error) : new Error(json.error ?? "서버 오류입니다.");
}

/** 통신을 한 번에 하나씩만 실행하고 오류를 화면에 표시합니다. */
async function run(work) {
  if (busy) return;
  busy = true;
  show();
  try {
    await work((body) => request({ ...body, token: getToken() }));
  } catch (e) {
    if (e instanceof LoginError) return openLogin(e.message);
    say(e.message, "error");
  } finally {
    pending = null;
    busy = false;
    show();
  }
}

const refresh = (keepMessage = false) => run(async (send) => {
  if (!keepMessage && !data) say("조회 중...");
  data = await send({ action: "home" });
  if (!keepMessage) say("");
});

/** 명령을 보내고 결과를 표시한 뒤, 기록과 예약까지 새로 읽습니다. */
async function command(body, before) {
  let done = "";
  await run(async (send) => {
    say(before);
    const result = await send(body);
    data = { ...data, ...result };
    done = result.text ? `${result.text} 확인됨` : body.action === "start" ? "시작했습니다" : "모두 정지했습니다";
    say(`${done} · 조절기 화면도 확인해 주세요`, "ok");
  });
  if (getToken()) await refresh(true); // 실패했어도 실제 상태를 다시 읽습니다.
}

// ---------- 로그인 ----------
async function hash(password) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(password)));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function openLogin(message = "") {
  setToken(null);
  data = pending = null;
  $("home").hidden = true;
  $("login").hidden = false;
  $("loginMessage").textContent = message;
}

function openHome() {
  $("login").hidden = true;
  $("home").hidden = false;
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

// ---------- 확인 창 ----------
function ask(title, text, accept) {
  if (busy || asking) return Promise.resolve(false);
  cancel();
  asking = true;
  const box = $("ask"), yes = box.querySelector(".main");
  box.querySelector("h2").textContent = title;
  box.querySelector("p").textContent = text;
  yes.textContent = accept;
  box.returnValue = "no";
  box.showModal();
  return new Promise((resolve) => box.addEventListener("close", () => { asking = false; resolve(box.returnValue === "yes"); }, { once: true }));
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

function step(amount) {
  if (busy || !data || lockReason()) return;
  const key = dialItem(), item = ITEMS[key], saved = data.state[key], before = pending?.temp ?? saved;
  const after = Math.min(item.max, Math.max(item.min, before + amount));
  if (amount > 0 ? after <= before : after >= before) return;
  if (after === saved) return cancel(); // 원래 값으로 돌아오면 보낼 것이 없습니다.
  pending = { item: key, temp: after };
  say(`${item.name} ${temp(saved)} → ${temp(after)} · 확인을 눌러야 전송됩니다`, "changed");
  show();
}

function cancel() {
  if (!pending) return;
  pending = null;
  say("변경을 취소했습니다.");
  show();
}

$("minus").onclick = () => step(-1);
$("plus").onclick = () => step(1);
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
  if (await ask("즉시 시작할까요?", "온돌 50℃로 20분 작동, 50분 멈춤(실내 15℃)을 반복합니다.\n\n자동으로 끝나지 않습니다. 즉시 정지를 눌러야 멈추며, 그동안 켜 둔 예약은 쉽니다.", "시작"))
    command({ action: "start" }, "시작 중... (10초쯤 걸립니다)");
};

$("stop").onclick = async () => {
  if (await ask("모두 정지할까요?", "즉시 시작과 모든 예약을 취소하고 실내난방 15℃로 바꿉니다. 가족 모두에게 적용됩니다.\n\n즐겨찾기 내용은 지워지지 않으며, 안드로이드 앱의 예약 화면에서 다시 켤 수 있습니다.", "모두 정지"))
    command({ action: "stopAll" }, "정지 중... (10초쯤 걸립니다)");
};

$("refresh").onclick = () => refresh();
$("logout").onclick = async () => {
  if (!await ask("로그아웃", "이 기기에서 로그아웃할까요? 예약은 계속 실행됩니다.", "로그아웃")) return;
  request({ action: "logout", token: getToken() }).catch(() => {});
  openLogin();
};

// ---------- 화면 표시 ----------
function say(text, kind = "") {
  $("message").textContent = text || "항목을 고르고 − / + 로 조절";
  $("message").className = "hint " + kind;
}

function show() {
  const s = data?.state;
  $("menu").hidden = !!pending && !busy;
  $("confirm").hidden = !pending || busy;
  for (const id of ["refresh", "start", "stop"]) $(id).disabled = busy;
  $("power").disabled = busy || !s?.online;

  if (s) {
    const off = s.mode === OFF;
    document.body.classList.toggle("cold", off || s.mode === AWAY);
    $("online").textContent = `${s.online ? "연결됨" : "연결 끊김"} · ${clock(toKorea(data.readAt))} 조회`;
    $("online").className = "online " + (s.online ? "on" : "off");
    $("power").lastElementChild.textContent = off ? "켜기" : "끄기";
    $("power").classList.toggle("white", off);
    $("modeHint").textContent = off ? "보일러가 꺼져 있습니다" : isHeating() || s.mode === AWAY ? "누르면 확인 후 바뀝니다" : `현재 ${MODE_NAMES[s.mode] ?? "알 수 없음"}`;
    $("roomNow").textContent = temp(s.roomNow);
    $("heatingNow").textContent = temp(s.heatingNow);
    if (!busy && !pending && lockReason() && !$("message").classList.contains("ok") && !$("message").classList.contains("error")) say(lockReason(), "changed");
  }
  for (const button of $("modes").children) {
    const on = s?.mode === { room: ROOM, ondol: ONDOL, away: AWAY }[button.dataset.mode];
    button.classList.toggle("on", on);
    button.setAttribute("aria-pressed", on);
    button.disabled = !on && (busy || !s?.online || s.mode === OFF);
  }
  showDial();
  showWeather(data?.weather);
  showSchedule();
}

function showDial() {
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
  drawDial(value == null ? 0 : Math.min(1, Math.max(0, (value - item.min) / (item.max - item.min))), item.color);
}

function drawDial(ratio, color) {
  const at = (q, r) => { const a = (225 - 270 * q) * Math.PI / 180; return [80 + r * Math.cos(a), 80 - r * Math.sin(a)]; };
  const add = (tag, values) => { const node = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const k in values) node.setAttribute(k, values[k]); $("dial").append(node); };
  const arc = (q, stroke, width) => { const [x, y] = at(0, 70), [a, b] = at(q, 70); add("path", { d: `M${x} ${y}A70 70 0 ${q * 270 > 180 ? 1 : 0} 1 ${a} ${b}`, stroke, "stroke-width": width }); };
  $("dial").replaceChildren();
  for (let i = 0; i <= 40; i++) {
    const [x1, y1] = at(i / 40, i % 10 ? 56 : 52), [x2, y2] = at(i / 40, 60);
    add("line", { x1, y1, x2, y2, stroke: ratio > 0 && i / 40 <= ratio ? color + "bf" : "#ffffff33", "stroke-width": i % 10 ? 1 : 2 });
  }
  arc(1, "#ffffff24", 7);
  if (ratio <= 0) return;
  arc(ratio, color + "29", 14);
  arc(ratio, color, 7);
  const [cx, cy] = at(ratio, 70);
  add("circle", { cx, cy, r: 6, fill: "#fff" });
  add("circle", { cx, cy, r: 3, fill: color });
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
  $("rows").replaceChildren();
  if (!s) {
    if (data) $("scheduleTitle").textContent = "예약 서버 확인 불가";
    $("scheduleBadge").hidden = $("progress").hidden = $("note").hidden = true;
    $("scheduleIcon").className = "";
    return;
  }
  const card = getCard(s, now), { kind, note } = getOperation(s, now, data.state, toKorea(data.readAt));
  const on = card.badge !== "", running = card.badge === "가동 중";
  const out = on && (kind === "manual" || kind === "resting"); // 예약의 진행 대신 언제 예약으로 돌아가는지 보여 줍니다.

  $("operation").className = `badge ${kind}`;
  $("operation").firstElementChild.textContent = icon(OPERATIONS[kind][0]);
  $("operation").lastElementChild.textContent = OPERATIONS[kind][1];
  $("scheduleIcon").className = on ? "on" : "";
  $("scheduleTitle").textContent = card.title;
  $("scheduleBadge").hidden = !on;
  $("scheduleBadge").textContent = !out ? card.badge : kind === "manual" ? "직접 조작" : "쉬는 중";
  $("scheduleBadge").className = "badge" + (running && !out ? " running" : "");
  $("note").hidden = !out || !note;
  $("note").textContent = note;
  $("note").className = `note ${kind}`;

  const bar = $("progress").children;
  $("progress").hidden = !on || out || card.from === null || card.to === null;
  if (!$("progress").hidden) {
    bar[0].textContent = clock(card.from);
    bar[1].value = Math.min(1, Math.max(0, (now - card.from) / (card.to - card.from)));
    bar[2].textContent = clock(card.to);
    bar[3].textContent = leftText(card, now);
  }
  for (const line of card.steps) {
    const row = document.createElement("div"), mark = document.createElement("i");
    row.className = line.state === 0 ? "step now" : "step";
    mark.textContent = line.state === 0 ? icon("next") : line.state < 0 ? icon("check") : "";
    row.append(mark, ...[line.time, line.mode, line.repeat].map((text) => Object.assign(document.createElement("span"), { textContent: text })));
    $("steps").append(row);
  }
  const today = data.logs && getToday(data.logs, now);
  const rows = [["다음 작동", card.next, "next"], ["마지막", getLastRun(s.logs, now)],
    ["오늘 가동", !today ? "" : today.count ? `${today.count}번 · 모두 ${lengthText(today.minutes)}` : "아직 없음"], ["다음 예약", card.other]];
  for (const [name, text, style = ""] of rows)
    if (text) $("rows").append(Object.assign(document.createElement("dt"), { textContent: name }), Object.assign(document.createElement("dd"), { textContent: text, className: style }));
}

// ---------- 시작 ----------
const autoRefresh = () => { if (!document.hidden && !$("home").hidden && !pending && !asking) refresh(); };
setInterval(autoRefresh, REFRESH);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { if (!busy) cancel(); } // 확인하지 않고 벗어나면 변경을 취소합니다.
  else if (data && Date.now() - data.readAt > 20_000) autoRefresh();
});

for (const node of document.querySelectorAll("[data-icon]")) node.textContent = icon(node.dataset.icon);
for (const node of document.querySelectorAll(".version")) node.textContent = VERSION;
say("");
if (window.top !== window.self) document.body.replaceChildren(); // 다른 사이트 안에 숨겨서 누르게 하는 것을 막습니다.
else if (getToken()) openHome();
else openLogin();
