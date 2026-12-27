// 화면 안 꺼짐과 밤에 어둡게. 기기마다 따로 저장합니다.
import { $, current } from "./core.js?v=1.12.1";

const AWAKE = "boiler-awake", DIM = "boiler-dim";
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
const tell = () => dispatchEvent(new Event("awakechange"));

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
      lock = await navigator.wakeLock.request("screen");
      lock.addEventListener("release", tell);
      failed = false;
    } catch { failed = true; } finally { asking = false; }
    if (!wanted()) return update(); // 요청하는 동안 화면이나 설정이 바뀐 경우
  }
  tell();
}
addEventListener("pagechange", () => { update(); showDim(); });
document.addEventListener("visibilitychange", update);
addEventListener("pointerdown", () => { if (wanted() && !isAwake()) update(); }); // 처음 한 번은 눌러야 허용하는 브라우저

// ---------- 밤에 어둡게 ----------
let brightUntil = 0;
function showDim() {
  const hour = (new Date().getUTCHours() + 9) % 24, night = hour >= 22 || hour < 6;
  $("dim").hidden = !(night && getDim() && current() === "monitor" && Date.now() >= brightUntil);
}
addEventListener("pointerdown", () => { brightUntil = Date.now() + 60_000; showDim(); });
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
