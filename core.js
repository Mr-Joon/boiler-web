// 여러 화면이 함께 쓰는 기능: 서버 통신, 확인 창, 화면 이동, 화면 부품
export const VERSION = "웹 v1.20.0";
const SERVER = "https://dywuixdcpvvqeftsqtzl.supabase.co/functions/v1/boiler-web";
const TOKEN = "boiler-token";

const ICONS = {
  room: 0xF156D, ondol: 0xF1AAF, away: 0xF158C, power: 0xF0425, hot: 0xF09A1, heating: 0xF0438, home: 0xF0F55, water: 0xF1A86, start: 0xF040D, stop: 0xF0667,
  schedule: 0xF16E1, history: 0xF02DA, data: 0xF012A, refresh: 0xF0450, minus: 0xF0374, plus: 0xF0415, check: 0xF012C, close: 0xF0156, logout: 0xF0343, hand: 0xF0741,
  back: 0xF004D, previous: 0xF0141, next: 0xF0142, edit: 0xF0CB6, copy: 0xF018F, remove: 0xF0A7A, save: 0xF0818,
  cold: 0xF0717, good: 0xF01F5, fire: 0xF0238, download: 0xF01DA, settings: 0xF08BB, bill: 0xF19DC, monitor: 0xF0A07, alert: 0xF002A, gas: 0xF1A5A, lpg: 0xF0647, oil: 0xF0EB8,
  sunny: 0xF0599, night: 0xF0594, partly: 0xF0595, partlyNight: 0xF0F31, cloudy: 0xF0590, fog: 0xF0591, rain: 0xF0597, snow: 0xF0598, sleet: 0xF067F, thunder: 0xF067E, none: 0xF0164,
};
export const $ = (id) => document.getElementById(id);
export const icon = (name) => String.fromCodePoint(ICONS[name] ?? ICONS.none);
export const temp = (v) => v == null ? "--" : `${v}℃`;

/** 화면 요소를 만듭니다. 글자는 항상 글자로만 넣으므로 이름에 태그를 적어도 실행되지 않습니다. */
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c != null));
  return node;
}
export const iconEl = (name, className = "") => el("i", { textContent: icon(name), className });
export function button(text, iconName, onclick, className = "", disabled = false) {
  return el("button", { type: "button", className: `button ${className}`, onclick, disabled }, iconName ? iconEl(iconName) : null, text);
}
/** 제목, 값, −/+ 가 한 줄로 있는 카드 */
export const stepRow = (title, value, onstep) => el("div", { className: "card steprow" },
  el("button", { type: "button", className: "round", ariaLabel: `${title} 줄이기`, onclick: () => onstep(-1) }, iconEl("minus")),
  el("div", {}, el("small", { textContent: title }), el("b", { textContent: value })),
  el("button", { type: "button", className: "round", ariaLabel: `${title} 늘리기`, onclick: () => onstep(1) }, iconEl("plus")));
export const toggle = (on, label, onchange, disabled = false) => {
  const input = el("input", { type: "checkbox", className: "switch", checked: on, ariaLabel: label, disabled });
  input.setAttribute("role", "switch");
  input.onchange = () => onchange(input.checked);
  return input;
};
/** 여러 개 중 하나를 고르는 버튼 줄. choices는 [값, 글자, 아이콘] 목록입니다. */
export const choose = (choices, value, onpick, disabled = false) => el("div", { className: "group" }, ...choices.map(([key, text, iconName]) => {
  const node = el("button", { type: "button", className: key === value ? "on" : "", disabled, onclick: () => onpick(key) }, iconName ? iconEl(iconName) : null, text);
  node.setAttribute("aria-pressed", key === value);
  return node;
}));

// ---------- 로그인 열쇠 (저장할 수 없는 브라우저에서는 이번 화면에서만 유지) ----------
let memoryToken = null;
export function getToken() { try { return localStorage.getItem(TOKEN) ?? memoryToken; } catch { return memoryToken; } }
export function setToken(value) {
  memoryToken = value;
  try { value ? localStorage.setItem(TOKEN, value) : localStorage.removeItem(TOKEN); } catch { /* 저장할 수 없는 브라우저 */ }
}

// ---------- 서버 통신 ----------
export class ServerError extends Error {
  constructor(message, code = "") { super(message); this.code = code; }
}
let onLogin = () => {};
export const whenLoggedOut = (action) => { onLogin = action; };

export async function request(body) {
  let res, json;
  try {
    res = await fetch(SERVER, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(90_000), credentials: "omit" });
    json = await res.json();
  } catch (e) {
    throw new ServerError(e.name === "TimeoutError" ? "서버 응답이 너무 늦습니다." : "서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.");
  }
  if (res.ok) return json;
  throw new ServerError(json.error ?? "서버 오류입니다.", json.code);
}
/** 로그인한 상태로 요청합니다. 로그인이 풀렸으면 로그인 화면을 엽니다. */
export async function send(body) {
  try {
    return await request({ ...body, token: getToken() });
  } catch (e) {
    if (e.code === "login") onLogin(e.message);
    throw e;
  }
}

// ---------- 확인 창 ----------
let asking = false;
export const isAsking = () => asking;
/** 오른쪽 버튼은 "yes", 왼쪽 버튼은 "no", 그냥 닫으면 ""를 돌려줍니다. */
export function ask(title, text, accept, reject = "취소") {
  if (asking) return Promise.resolve("");
  asking = true;
  const box = $("ask"), [no, yes] = box.querySelectorAll("button");
  box.querySelector("h2").textContent = title;
  box.querySelector("p").textContent = text;
  no.textContent = reject;
  yes.textContent = accept;
  box.returnValue = "";
  box.showModal();
  return new Promise((resolve) => box.addEventListener("close", () => { asking = false; resolve(box.returnValue); }, { once: true }));
}

// ---------- 화면 이동 (휴대폰의 뒤로 가기로도 닫힙니다) ----------
// 화면마다 { id, url?, canLeave?, closed? }. canLeave가 false를 돌려주면 그 화면에 남습니다. url이 있으면 그 주소로 바로 열 수 있습니다.
const stack = [];
export const current = () => stack.at(-1)?.id;
function reveal() {
  document.body.dataset.page = current(); // PC의 왼쪽 메뉴에서 지금 화면을 표시합니다.
  for (const page of document.querySelectorAll(".page")) page.hidden = page.id !== current();
  scrollTo(0, 0);
  dispatchEvent(new Event("pagechange"));
}
export function startAt(id) {
  stack.length = 0;
  stack.push({ id });
  history.replaceState({ depth: 1 }, "");
  reveal();
}
export function open(page) {
  stack.push(page);
  history.pushState({ depth: stack.length }, "", page.url ?? "");
  reveal();
}
/** 지금 화면을 닫습니다. result가 있으면 확인 없이 닫고 closed에 전달합니다. */
export function close(result) {
  if (stack.length < 2) return;
  stack.at(-1).result = result;
  history.back();
}
let arrived = null;
/** 열린 화면을 모두 닫고 첫 화면으로 갑니다. 편집 중인 화면에 남기로 하면 false를 돌려줍니다. */
export function goHome() {
  if (stack.length < 2) return Promise.resolve(true);
  return new Promise((resolve) => { arrived = resolve; history.go(1 - stack.length); });
}
const finish = (ok) => { arrived?.(ok); arrived = null; };
addEventListener("popstate", async (e) => {
  const depth = e.state?.depth ?? 1;
  if (depth > stack.length) return history.go(stack.length - depth); // 닫은 화면을 "앞으로"로 다시 열지 않습니다.
  if (asking) $("ask").close("");
  while (stack.length > Math.max(1, depth)) {
    const page = stack.at(-1);
    if (page.result === undefined && page.canLeave && !(await page.canLeave())) {
      history.go(stack.length - depth); // 이동하기 전 위치로 되돌립니다.
      return finish(false);
    }
    if (page !== stack.at(-1)) return finish(false); // 묻는 동안 로그아웃된 경우
    stack.pop();
    reveal();
    page.closed?.(page.result);
  }
  finish(true);
});
