// 기록 화면과 난방 데이터 화면
import { $, button, choose, el, iconEl, open, send, temp } from "./core.js?v=1.22.0";
import { DAY_NAMES, clock, dateOf, lengthText, minuteText, shortTime, toKorea } from "./logic.js?v=1.22.0";

// ==================== 기록 ====================
const KEEP_DAYS = 90; // 서버의 보관 기간
const FILTERS = [["all", "전체"], ["schedule", "예약"], ["direct", "직접"], ["fail", "실패"]];
let logs = [], ago = 0, filter = "all", loading = false;

export function openLog() {
  open({ id: "log" });
  ago = 0;
  loadLogs();
}

async function loadLogs() {
  if (loading) return;
  loading = true;
  logs = [];
  showLogs("불러오는 중...");
  let message = "";
  try {
    logs = (await send({ action: "logs", date: dateOf(toKorea(Date.now()), ago).value })).logs;
    if (!logs.length) message = "이 날짜의 기록이 없습니다.";
  } catch (e) {
    message = e.message;
  }
  loading = false;
  showLogs(message);
}

function showLogs(message = "") {
  $("logDate").textContent = dateOf(toKorea(Date.now()), ago).text;
  $("logPrevious").disabled = loading || ago >= KEEP_DAYS;
  $("logNext").disabled = loading || ago === 0;
  $("logFilter").replaceChildren(choose(FILTERS, filter, (key) => { filter = key; showLogs(message); }));
  const shown = logs.filter((l) => filter === "all" || (filter === "fail" ? !l.ok : (l.source === "app") === (filter === "direct")));
  $("logMessage").textContent = message || (shown.length ? "" : "해당하는 기록이 없습니다.");
  $("logList").replaceChildren(...shown.map((l) => logRow(l, clock(toKorea(l.at)))));
}
/** 기록 한 줄: 시각, 앱/웹/예약, 성공 여부, 내용 */
export function logRow(l, time) {
  const web = l.message.startsWith("[웹] "), app = l.source === "app";
  return el("li", {}, el("span", { textContent: time }), el("span", { className: app ? "direct" : "auto", textContent: web ? "웹" : app ? "앱" : "예약" }),
    iconEl(l.ok ? "check" : "close", l.ok ? "green" : "error"), el("span", { className: l.ok ? "grow" : "grow error", textContent: web ? l.message.slice(4) : l.message }));
}
$("logPrevious").onclick = () => { ago++; loadLogs(); };
$("logNext").onclick = () => { ago--; loadLogs(); };

// ==================== 난방 데이터 ====================
const FEELS = { "-1": "추움", 0: "적당함", 1: "더움" };
let data = null, busy = false;

/** totals: logic.js의 getTotals. 읽지 못했으면 null입니다. */
export function openData(totals, shown = "week") {
  open({ id: "data" });
  runs = totals;
  period = shown;
  picked = null;
  showRuns();
  run("", { action: "data" });
}

// ---------- 가동 시간 ----------
let runs = null, period = "week", picked = null; // picked: 막대를 눌러 고른 날

function showRuns() {
  $("runs").hidden = !runs;
  if (!runs) return;
  $("runsPeriod").replaceChildren(choose([["week", "이번 주"], ["month", "이번 달"]], period, (key) => { period = key; picked = null; showRuns(); }));
  const { days, minutes } = runs[period], most = Math.max(60, ...days.map((d) => d.minutes ?? 0)), day = days.find((d) => d.at === picked);
  $("runsTotal").textContent = lengthText(minutes);
  $("runsHint").textContent = day ? `${dateOf(day.at).text} · ${day.minutes ? `${lengthText(day.minutes)}, ${day.count}번` : "가동 없음"}` : "막대를 누르면 그날의 시간이 나옵니다. 예약과 즉시 시작으로 난방을 켠 시간입니다.";
  $("runsBars").className = `bars ${period}`;
  $("runsBars").replaceChildren(...days.map((d) => {
    const date = new Date(d.at).getUTCDate(), bar = el("i");
    bar.style.height = `${(d.minutes ?? 0) / most * 100}%`;
    return el("button", { type: "button", className: (d.today ? "today " : "") + (d === day ? "on" : ""), disabled: d.minutes === null, ariaLabel: `${dateOf(d.at).text} ${d.minutes === null ? "" : lengthText(d.minutes)}`, onclick: () => { picked = d === day ? null : d.at; showRuns(); } },
      el("span", {}, el("small", { textContent: period === "week" && d.minutes ? minuteText(d.minutes).replace(/^0/, "") : "" }), bar),
      el("small", { textContent: period === "week" ? DAY_NAMES[new Date(d.at).getUTCDay()] : date === 1 || date % 5 === 0 ? date : "" }));
  }));
}

async function run(success, body) {
  if (busy) return false;
  busy = true;
  say("처리 중...");
  showData();
  let ok = false;
  try {
    data = await send(body);
    say(success, "ok");
    ok = true;
  } catch (e) {
    say(e.message, "error");
  }
  busy = false;
  showData();
  return ok;
}

function say(text, kind = "") {
  $("dataMessage").textContent = text;
  $("dataMessage").className = "message " + kind;
}

function showData() {
  const off = busy || !data;
  $("feelButtons").replaceChildren(...[[-1, "cold"], [0, "good"], [1, "fire"]].map(([feel, icon]) =>
    button(FEELS[feel], icon, () => run("느낌을 기록했습니다.", { action: "comfort", feel }), icon, off)));
  if (!data) return;

  const last = data.last, day = data.since && dateOf(toKorea(data.since)).text;
  $("collect").textContent = !last ? "아직 기록이 없습니다. 몇 분 뒤 다시 확인해 주세요."
    : `${day}부터 ${data.samples.toLocaleString("ko-KR")}개\n마지막 ${shortTime(toKorea(last.at))} · ${last.online ? `실내 ${temp(last.room_temp)} · 난방수 ${temp(last.water_temp || null)}` : "조절기 연결 끊김"}`;
  $("feelLast").textContent = data.comfort ? `마지막 ${shortTime(toKorea(data.comfort.at))} · ${FEELS[data.comfort.feel]}` : "생각날 때마다 눌러 주시면 원하시는 온도를 찾는 데 씁니다.";
}
