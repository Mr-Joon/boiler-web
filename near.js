// 누가 다가오면 알려 줍니다. 앞 카메라의 작은 장면을 이 기기 안에서 비교만 하고 바로 버립니다. 저장하거나 보내지 않습니다.
import { current } from "./core.js?v=1.23.0";

const NEAR = "boiler-near", SENSE = "boiler-near-sense";
const memory = {}; // 저장할 수 없는 브라우저에서는 이번 화면에서만 유지
const read = (key, basic) => { try { return localStorage.getItem(key) ?? memory[key] ?? basic; } catch { return memory[key] ?? basic; } };
const write = (key, value) => { memory[key] = value; try { localStorage.setItem(key, value); } catch { /* 저장할 수 없는 브라우저 */ } };

const W = 32, H = 24, EVERY = 250, LEAVE = 20_000; // 장면 크기, 보는 간격, 떠난 것으로 보는 시간
const DIFF = 18, DARK = 12; // 달라졌다고 보는 밝기 차이, 너무 어두운 밝기 (0~255)
const LEVEL = { low: .16, mid: .08, high: .035 }; // 화면에서 이만큼 달라지면 다가온 것

export const canNear = !!navigator.mediaDevices?.getUserMedia;
export const getNear = () => read(NEAR, "off") === "on";
export const getSense = () => { const v = read(SENSE, "mid"); return v in LEVEL ? v : "mid"; };
export const setSense = (value) => { write(SENSE, value); tell(); };
export function setNear(on) {
  write(NEAR, on ? "on" : "off");
  problem = "";
  update();
}

let stream = null, asking = false, problem = ""; // problem: "deny" 허용 안 함, "none" 카메라 없음, "busy" 잠시 못 씀
let timer = 0, frames = [], hits = 0, dark = false, movedAt = 0;
let present = true, seenAt = 0; // 지금 앞에 사람이 있는지, 마지막으로 움직인 때
const tell = () => dispatchEvent(new Event("nearchange"));
const wanted = () => canNear && getNear() && !document.hidden && ["monitor", "settings"].includes(current());

export function nearText() {
  if (!canNear) return "이 브라우저는 지원하지 않습니다";
  if (!getNear()) return "꺼짐";
  if (problem === "deny") return "카메라가 막혀 있음 · 주소창 왼쪽 단추에서 카메라 허용";
  if (problem === "none") return "카메라를 찾지 못했습니다";
  if (problem === "busy") return "다른 앱이 카메라를 쓰는 중 · 잠시 뒤 다시 시도";
  if (!stream) return "카메라 켜는 중";
  if (dark) return "너무 어두워서 못 봅니다";
  return Date.now() - movedAt < 1500 ? "움직임이 보여요!" : "잘 보고 있어요 · 앞에서 움직여 보세요";
}

const video = Object.assign(document.createElement("video"), { muted: true, playsInline: true });
const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
const paper = canvas.getContext("2d", { willReadFrequently: true });

function stop() {
  clearInterval(timer);
  for (const track of stream?.getTracks() ?? []) track.stop();
  video.srcObject = stream = null;
  [timer, frames, hits, dark, movedAt] = [0, [], 0, false, 0];
}
async function update() {
  if (asking) return;
  if (!wanted()) { stop(); return tell(); }
  if (stream || ["deny", "none"].includes(problem)) return tell();
  asking = true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "user", width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 10, max: 15 } } });
    stream.getTracks()[0].addEventListener("ended", () => { stop(); problem = "busy"; tell(); }); // 기기가 카메라를 끊은 경우
    video.srcObject = stream;
    await video.play();
    problem = "";
    [present, seenAt] = [true, Date.now()]; // 방금 화면을 연 사람에게는 인사하지 않습니다.
    timer = setInterval(look, EVERY);
  } catch (e) {
    stop();
    problem = { NotAllowedError: "deny", SecurityError: "deny", NotFoundError: "none", OverconstrainedError: "none" }[e.name] ?? "busy";
  } finally { asking = false; }
  if (!wanted()) return update(); // 묻는 동안 화면이나 설정이 바뀐 경우
  tell();
}

/** 0.5초 전 장면과 비교해 달라진 넓이(0~1). 불을 켜거나 카메라가 밝기를 맞춘 것은 빼고 셉니다. */
function change() {
  paper.drawImage(video, 0, 0, W, H);
  const { data } = paper.getImageData(0, 0, W, H), now = new Float32Array(W * H);
  let sum = 0;
  for (let i = 0; i < now.length; i++) sum += now[i] = .3 * data[i * 4] + .59 * data[i * 4 + 1] + .11 * data[i * 4 + 2];
  const mean = sum / now.length, old = frames.length > 1 ? frames.shift() : null;
  frames.push({ now, mean });
  dark = mean < DARK;
  if (!old || dark || old.mean < DARK) return 0;
  const rate = mean / old.mean;
  if (rate > 1.5 || rate < .67) return 0;
  let count = 0;
  for (let i = 0; i < now.length; i++) if (Math.abs(now[i] - old.now[i] * rate) > DIFF) count++;
  return count / now.length;
}
function look() {
  if (video.readyState < 2) return;
  const part = change(), level = LEVEL[getSense()], time = Date.now();
  hits = part >= level ? hits + 1 : 0;
  if (part >= level / 2) seenAt = time;
  if (hits >= 2) { // 한 번 번쩍인 것은 넘어갑니다.
    movedAt = time;
    if (!present) {
      present = true;
      if (current() === "monitor") dispatchEvent(new Event("near"));
    }
  }
  if (present && time - seenAt > LEAVE) {
    present = false;
    dispatchEvent(new Event("away"));
  }
  if (current() === "settings") tell();
}
// 화면을 누르고 있는 사람은 이미 앞에 있는 사람입니다.
addEventListener("pointerdown", () => { [present, seenAt] = [true, Date.now()]; }, true);
addEventListener("pagechange", update);
document.addEventListener("visibilitychange", update);
setInterval(() => { if (wanted() && !stream) update(); }, 15_000);
