// 화면 안 꺼짐과 밤에 어둡게. 기기마다 따로 저장합니다.
import { $, current } from "./core.js?v=1.23.0";
import { clock, shortTime, toKorea } from "./logic.js?v=1.23.0";

const AWAKE = "boiler-awake", DIM = "boiler-dim", LOST = "boiler-awake-lost";
const memory = {}; // 저장할 수 없는 브라우저에서는 이번 화면에서만 유지
const read = (key, basic) => { try { return localStorage.getItem(key) ?? memory[key] ?? basic; } catch { return memory[key] ?? basic; } };
const write = (key, value) => { memory[key] = value; try { localStorage.setItem(key, value); } catch { /* 저장할 수 없는 브라우저 */ } };

/** off 끔, monitor 모니터 화면에서만, all 모든 화면 */
export const getAwake = () => { const v = read(AWAKE, "monitor"); return ["off", "monitor", "all"].includes(v) ? v : "monitor"; };
export const setAwake = (value) => { write(AWAKE, value); update(); };
export const getDim = () => read(DIM, "on") === "on";
export const setDim = (on) => { write(DIM, on ? "on" : "off"); showDim(); };

let lock = null, asking = false, failed = false;
const wanted = () => getAwake() === "all" ? current() !== "login" : getAwake() === "monitor" && current() === "monitor";
export const canAwake = "wakeLock" in navigator;
export const isAwake = () => !!lock && !lock.released;
export function awakeText() {
  if (!canAwake) return "이 브라우저는 지원하지 않습니다";
  if (failed) return "기기가 허용하지 않음 · 절전 모드 확인";
  return isAwake() ? "지금 켜짐 유지 중" : { off: "기기 설정대로 꺼짐", monitor: "모니터 화면에서 유지", all: "모든 화면에서 유지" }[getAwake()];
}
/** 가장 최근에 우리가 끄지 않았는데 풀린 기록. 다시 켜진 시각까지 보여 줍니다. */
export function lostText() {
  let lost = null;
  try { lost = JSON.parse(read(LOST, "null")); } catch { /* 잘못 저장된 값 */ }
  if (!lost?.at) return "";
  return `최근 풀림 ${shortTime(toKorea(lost.at))} · ${lost.hidden ? "화면이 가려지거나 꺼짐" : "기기가 해제함"}${lost.back ? ` · ${clock(toKorea(lost.back))} 다시 켜짐` : ""}`;
}
const tell = () => dispatchEvent(new Event("awakechange"));

let retriedAt = 0;
/** 우리가 끄지 않았는데 풀리면 기록하고, 화면이 보이는 중이면 바로 다시 요청합니다. */
function whenReleased(released) {
  if (released !== lock) return; // 우리가 직접 끈 경우
  write(LOST, JSON.stringify({ at: Date.now(), hidden: document.hidden }));
  tell();
  // 기기가 계속 풀어 버리면 되풀이하지 않고 15초마다의 확인에 맡깁니다.
  if (document.hidden || Date.now() - retriedAt < 5_000) return;
  retriedAt = Date.now();
  update();
}
function markBack() {
  try {
    const lost = JSON.parse(read(LOST, "null"));
    if (lost && !lost.back) write(LOST, JSON.stringify({ ...lost, back: Date.now() }));
  } catch { /* 잘못 저장된 값 */ }
}

/** 다른 앱으로 넘어가면 브라우저가 스스로 풀므로, 돌아올 때마다 다시 요청합니다. */
async function update() {
  if (!canAwake || asking) return tell();
  if (!wanted()) {
    failed = false;
    const old = lock;
    lock = null;
    await old?.release().catch(() => {});
  } else if (!isAwake() && !document.hidden) {
    asking = true;
    try {
      const next = await navigator.wakeLock.request("screen");
      lock = next;
      next.addEventListener("release", () => whenReleased(next));
      markBack();
      failed = false;
    } catch { failed = true; } finally { asking = false; }
    if (!wanted()) return update(); // 요청하는 동안 화면이나 설정이 바뀐 경우
  }
  tell();
}
addEventListener("pagechange", () => { update(); showDim(); });
document.addEventListener("visibilitychange", update);
for (const name of ["focus", "pageshow"]) addEventListener(name, update); // 화면을 덮던 알림이나 전화가 사라졌을 때
document.addEventListener("resume", update);
addEventListener("pointerdown", () => { if (wanted() && !isAwake()) update(); }); // 처음 한 번은 눌러야 허용하는 브라우저

// ---------- 밤에 어둡게 ----------
let brightUntil = 0;
/** 밤에 어둡게 하는 시간인지 */
export const isDimTime = () => { const hour = (new Date().getUTCHours() + 9) % 24; return getDim() && (hour >= 22 || hour < 6); };
export const brighten = () => { brightUntil = Date.now() + 60_000; showDim(); };
function showDim() {
  $("dim").hidden = !(isDimTime() && current() === "monitor" && Date.now() >= brightUntil);
}
addEventListener("pointerdown", brighten);
setInterval(() => {
  showDim();
  if (wanted() && !isAwake()) update();
}, 15_000);
// 같은 자리에 오래 켜 두어도 자국이 남지 않게 3분마다 몇 픽셀씩 옮깁니다.
const MOVES = [[0, 0], [3, 1], [1, 3], [-2, 2], [-3, -1], [-1, -3], [2, -2]];
setInterval(() => {
  const [x, y] = MOVES[Math.floor(Date.now() / 180_000) % MOVES.length];
  $("monitor").style.translate = `${x}px ${y}px`;
}, 30_000);
