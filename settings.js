// 설정 화면: 우리 집 온도 상한. 조절기가 받는 범위 안에서 정하며, 저장하면 앱과 웹에 함께 적용됩니다.
import { $, ask, choose, el, iconEl, open, send, temp, toggle } from "./core.js?v=1.23.0";
import { monthText, toKorea } from "./logic.js?v=1.23.0";
import { awakeText, getAwake, getDim, lostText, setAwake, setDim } from "./awake.js?v=1.23.0";
import { canNear, getNear, getSense, nearText, setNear, setSense } from "./near.js?v=1.23.0";

/**
 * 온도를 정할 수 있는 항목. 서버도 같은 범위로 다시 검사합니다.
 * max: 지금 상한, least~most: 상한으로 정할 수 있는 범위(most는 조절기 최대), advice: 권장 상한
 */
export const ITEMS = {
  room: { name: "실내 온도", title: "실내난방", icon: "room", min: 10, max: 30, least: 15, most: 45, advice: 30, danger: "과열·난방비 주의", color: "#FFB27A" },
  ondol: { name: "온돌 온도", title: "온돌", icon: "ondol", min: 45, max: 65, least: 50, most: 85, advice: 65, danger: "바닥 과열·화상 주의", color: "#FFD27A" },
  heating: { name: "난방수 온도", title: "난방수", icon: "heating", min: 45, max: 65, least: 50, most: 85, advice: 65, danger: "바닥 과열 주의", color: "#FFB27A" },
  hot: { name: "온수 온도", title: "온수", icon: "hot", min: 35, max: 50, least: 40, most: 60, advice: 50, danger: "화상 주의", color: "#8FC4F5" },
};
/** 멈춤 온도의 상한. 실내난방의 상한보다 높을 수 없습니다. */
export const maxStop = () => Math.min(25, ITEMS.room.max);
/** 서버에서 받은 상한을 모든 화면에 적용합니다. */
export function setLimits(limits) {
  for (const key in limits ?? {}) if (ITEMS[key]) ITEMS[key].max = limits[key];
}

let wanted = null; // 고치는 중인 상한. 서버에서 읽기 전에는 null
let busy = false;
const changes = () => Object.keys(ITEMS).filter((key) => wanted && wanted[key] !== ITEMS[key].max);
const isAdvice = () => Object.keys(ITEMS).every((key) => wanted?.[key] === ITEMS[key].advice);

function say(text, kind = "") {
  $("settingsMessage").textContent = text;
  $("settingsMessage").className = "message " + kind;
}

export function openSettings() {
  wanted = null;
  open({
    id: "settings",
    canLeave: async () => !busy && (!changes().length || await ask("설정", "저장하지 않은 변경이 있습니다. 버리고 나갈까요?", "버리기", "계속 편집") === "yes"),
    closed: () => { wanted = null; onClosed(); },
  });
  showScreen();
  work("불러오는 중...", { action: "get" }, "");
}
/** 화면 안 꺼짐과 밤에 어둡게. 고르면 저장 버튼 없이 이 기기에 바로 적용됩니다. */
function showScreen() {
  $("awakeChoice").replaceChildren(choose([["off", "끔"], ["monitor", "모니터만"], ["all", "항상"]], getAwake(), (v) => { setAwake(v); showScreen(); }));
  $("awakeNote").textContent = [awakeText(), lostText()].filter(Boolean).join("\n");
  $("dimToggle").replaceChildren(toggle(getDim(), "모니터 밤에 어둡게", setDim));
  const near = toggle(getNear(), "다가오면 애옹이", (on) => { setNear(on); showNear(); });
  near.disabled = !canNear;
  $("nearToggle").replaceChildren(near);
  showNear();
}
/** 카메라가 지금 잘 보고 있는지 바로 확인할 수 있게, 설정 화면에서도 카메라를 켭니다. */
function showNear() {
  $("senseLine").hidden = canNear && !getNear();
  $("senseChoice").hidden = !canNear;
  $("senseChoice").replaceChildren(choose([["low", "낮음"], ["mid", "보통"], ["high", "높음"]], getSense(), (v) => { setSense(v); showNear(); }));
  $("senseNote").textContent = nearText();
}
addEventListener("nearchange", () => { $("senseNote").textContent = nearText(); });
addEventListener("awakechange", () => { $("awakeNote").textContent = [awakeText(), lostText()].filter(Boolean).join("\n"); });
/** 이번 달 요금을 1일부터 셀지, 청구서의 사용 기간으로 셀지. 고르면 바로 저장합니다. */
let month = null;
function showMonth() {
  const box = choose([["calendar", "월초~월말"], ["bill", "청구서"]], month?.basis, (basis) => { if (basis !== month?.basis) work("저장 중...", { action: "month", basis }, "저장했습니다."); });
  for (const item of box.querySelectorAll("button")) item.disabled = busy || !month;
  $("monthChoice").replaceChildren(box);
  const period = month && monthText(toKorea(Date.now()), month.day);
  $("monthNote").textContent = !month ? "불러오는 중" : month.basis === "calendar" ? "1일부터 말일까지" : period ? `지금 ${period} · 마지막 청구서 다음 날부터` : "마지막 청구서 다음 날부터 · 지금은 1일부터";
}
let onClosed = () => {};
export const whenSettingsClosed = (action) => { onClosed = action; };

async function work(before, body, after) {
  if (busy) return;
  busy = true;
  say(before);
  build();
  try {
    const { limits, month: next } = await send(body);
    if (next) month = next;
    setLimits(limits);
    if (!wanted || body.action !== "month") wanted = Object.fromEntries(Object.keys(ITEMS).map((key) => [key, ITEMS[key].max]));
    say(after, "ok");
  } catch (e) {
    say(e.message, "error");
  } finally {
    busy = false;
    build();
  }
}

/** 항목마다 카드를 만듭니다. 막대를 미는 동안에는 다시 만들지 않고 show로 글자만 바꿉니다. */
let shows = [];
function build() {
  showMonth();
  shows = [];
  $("limits").replaceChildren(...Object.entries(ITEMS).map(([key, item]) => {
    const value = el("b"), note = el("small"), range = el("input", { type: "range", className: "range", min: item.least, max: item.most, step: 1, ariaLabel: `${item.title} 상한` });
    const choose = (next) => {
      if (!wanted || busy) return;
      wanted[key] = Math.min(item.most, Math.max(item.least, next));
      say("");
      show();
    };
    const round = (name, label, step) => el("button", { type: "button", className: "round", ariaLabel: `${item.title} 상한 ${label}`, onclick: () => choose(wanted[key] + step) }, iconEl(name));
    const minus = round("minus", "내리기", -1), plus = round("plus", "올리기", 1);
    range.oninput = () => choose(+range.value);
    range.style.setProperty("--color", item.color);
    shows.push(() => {
      const v = wanted?.[key], high = v > item.advice, locked = busy || v == null;
      value.textContent = temp(v);
      value.className = v != null && v !== item.max ? "changed" : "";
      note.textContent = high ? item.danger : `권장 ${item.advice}℃`;
      note.className = high ? "warn" : "";
      range.value = v ?? item.least;
      range.style.setProperty("--ratio", v == null ? 0 : (v - item.least) / (item.most - item.least));
      range.setAttribute("aria-valuetext", temp(v));
      range.disabled = locked;
      minus.disabled = locked || v <= item.least;
      plus.disabled = locked || v >= item.most;
    });
    return el("section", { className: "card limit" },
      el("div", { className: "line" }, iconEl(item.icon), el("span", { className: "grow" }, el("b", { textContent: item.title }), note), minus, value, plus),
      el("div", { className: "slider" }, el("small", { textContent: `${item.least}°` }), el("div", {}, range), el("small", { textContent: `최대 ${item.most}°` })));
  }));
  show();
}
function show() {
  for (const item of shows) item();
  $("settingsAdvice").disabled = busy || !wanted || isAdvice();
  $("settingsSave").disabled = busy || !changes().length;
}

$("settingsAdvice").onclick = () => {
  if (!wanted || busy) return;
  for (const key in ITEMS) wanted[key] = ITEMS[key].advice;
  say("저장을 눌러야 적용됩니다.", "changed");
  show();
};
$("settingsSave").onclick = async () => {
  const keys = changes(), limits = Object.fromEntries(keys.map((key) => [key, wanted[key]])); // 고친 항목만 보내 다른 기기의 변경을 덮지 않습니다.
  if (!keys.length || busy) return;
  const lines = keys.map((key) => `${ITEMS[key].title} 상한: ${ITEMS[key].max} → ${wanted[key]}℃`);
  const dangers = keys.filter((key) => wanted[key] > ITEMS[key].advice).map((key) => `${ITEMS[key].title} ${wanted[key]}℃: 권장 ${ITEMS[key].advice}℃보다 높음, ${ITEMS[key].danger}`);
  if (await ask(dangers.length ? "권장보다 높은 상한" : "온도 상한 변경", `${lines.join("\n")}${dangers.length ? `\n\n${dangers.join("\n")}` : ""}\n\n가족의 앱과 웹에 모두 적용됩니다. 지금 설정된 온도는 바뀌지 않습니다.`, "저장") !== "yes") return;
  work("저장 중...", { action: "limits", limits }, "저장했습니다.");
};
