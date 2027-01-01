// 새 버전 안내: 열려 있는 화면의 버전과 서버에 올린 버전(version.json)을 비교합니다.
import { $, VERSION } from "./core.js?v=1.21.0";

const LATER = "boiler-update-later", DAY = 86_400_000;
const mine = VERSION.replace("웹 v", "");
let latest = null; // { version, least }
let checked = 0;

/** a가 b보다 새 버전이면 true */
export function isNewer(a, b) {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}
function readLater() { try { return JSON.parse(localStorage.getItem(LATER)); } catch { return null; } }

/** 10분에 한 번만 실제로 확인합니다. 확인하지 못해도 보일러 조작에는 영향이 없습니다. */
export async function checkUpdate() {
  if (Date.now() - checked < 10 * 60_000) return;
  checked = Date.now();
  try {
    const res = await fetch(`version.json?t=${checked}`, { cache: "no-store" });
    const next = await res.json();
    if (res.ok && [next.version, next.least].every((v) => /^\d+\.\d+\.\d+$/.test(v))) latest = next;
  } catch { /* 다음에 다시 확인합니다. */ }
  showUpdate();
}

function showUpdate() {
  const has = !!latest && isNewer(latest.version, mine);
  const must = has && isNewer(latest.least, mine); // 옛 화면으로는 작동하지 않을 때만
  const later = readLater(), hidden = !must && later?.version === latest?.version && Date.now() - later.at < DAY;
  $("update").hidden = !has || hidden;
  $("weather").hidden = has && !hidden;
  $("updateBadge").hidden = !has || !hidden;
  $("version").hidden = has && hidden;
  $("monitorUpdate").hidden = !has;
  $("updateLater").hidden = must;
  $("updateText").textContent = has ? `v${mine} → v${latest.version}` : "";
}

const update = () => location.replace(`${location.pathname}?v=${latest.version}${location.hash}`); // 주소가 달라야 저장된 옛 화면이 열리지 않습니다.
$("updateNow").onclick = $("updateBadge").onclick = $("monitorUpdate").onclick = update;
$("updateLater").onclick = () => {
  try { localStorage.setItem(LATER, JSON.stringify({ version: latest.version, at: Date.now() })); } catch { /* 저장할 수 없는 브라우저 */ }
  showUpdate();
};
