// 요금 화면과 청구서 편집 화면. 예상 요금은 서버가 계산합니다. (금액은 원, 사용량은 LPG ㎥)
import { $, ask, close, el, open, send } from "./core.js?v=1.22.2";
import { dateOf, lengthText, shortTime, toKorea } from "./logic.js?v=1.22.2";

const won = (n) => `${Math.round(n).toLocaleString("ko-KR")}원`;
/** 예상값은 100원 단위로 보여 줍니다. */
const about = (n) => n == null ? "--" : `약 ${won(Math.round(n / 100) * 100)}`;
const volume = (n) => `${n.toLocaleString("ko-KR", { maximumFractionDigits: 3 })}㎥`;
const short = (date) => { const [, month, day] = date.split("-").map(Number); return `${month}/${day}`; };
const today = () => dateOf(toKorea(Date.now())).value;
const moveDay = (date, days) => new Date(Date.parse(date) + days * 86400_000).toISOString().slice(0, 10);
const NOTES = {
  exact: "청구 기간의 가동 시간으로 계산했습니다.",
  partial: "참고용 · 청구 기간의 일부만 가동 시간이 기록되어 있습니다.",
  guess: "참고용 · 청구 기간의 가동 기록이 없어 최근 가동 시간으로 짐작했습니다.",
};

let data = null, busy = false;
const mix = $("costMix"), [mixKnown, mixGuess] = mix.querySelectorAll("small"); // 그릴 때마다 "이번 달" 칸으로 옮깁니다.

export function openBills() {
  open({ id: "bills" });
  run("", { action: "bills" });
}

async function run(success, body) {
  if (busy) return false;
  busy = true;
  say("처리 중...");
  show();
  let ok = false;
  try {
    data = await send(body);
    say(success, "ok");
    ok = true;
  } catch (e) {
    say(e.message, "error");
  }
  busy = false;
  show();
  return ok;
}
/** 두 화면에 같은 문구를 넣습니다. 보이는 화면은 하나뿐입니다. */
function say(text, kind = "") {
  for (const id of ["billsMessage", "billMessage"]) {
    $(id).textContent = text;
    $(id).className = "message " + kind;
  }
}

// ---------- 요금 ----------
function show() {
  $("billAdd").disabled = busy || !data;
  $("billSave").disabled = $("billDelete").disabled = busy;
  $("billsBody").hidden = !data;
  if (!data) return;
  const { bills, minutes, costs, rate, lastYear } = data;
  $("billsEmpty").hidden = bills.length > 0;
  $("costs").hidden = $("units").hidden = $("meterCard").hidden = $("billCard").hidden = !bills.length;
  if (!bills.length) return;

  $("costRate").textContent = rate ? `1시간 가동 = 약 ${rate.perHour.toFixed(2)}㎥` : "";
  const reads = data.meter?.reads ?? [], start = data.meter?.start, metered = costs.monthUsage != null;
  $("costNote").textContent = metered ? `계량기 숫자로 계산했습니다 · 마지막 ${reads.length ? shortTime(toKorea(reads[0].at)) : short(start.date)}\n오늘과 이번 주는 가동한 시간만큼 나눈 어림값입니다.` : rate ? NOTES[rate.level] : "가동 시간이 하루 넘게 쌓이면 오늘 요금도 계산합니다.";
  if (costs.yearMissing) $("costNote").textContent += `\n올해 청구서가 없는 ${costs.yearMissing}일은 뺐습니다.`;
  $("costNote").className = rate?.level === "exact" ? "lines" : "lines orange";
  const box = (title, cost, note) => el("div", {}, el("small", { textContent: title }), el("b", { textContent: about(cost) }), el("small", { textContent: note }));
  const year = Number(today().slice(0, 4)), from = (date) => date.endsWith("-01-01") ? "" : ` (${short(date)}부터)`;
  const end = `${costs.monthTo && !costs.monthFrom.endsWith("-01") ? short(costs.monthTo) : "말일"}까지 ${about(costs.monthEnd)}`, cubic = (v) => `${v.toFixed(1)}㎥`;
  mix.hidden = !metered; // 온수와 가스레인지도 계량기에 들어 있습니다.
  $("costHint").hidden = metered;
  if (metered) {
    const all = Math.max(costs.monthUsage / (costs.month || 1) * costs.monthEnd, costs.monthUsage, .001), part = (v) => `${v / all * 100}%`, guess = Math.max(0, costs.monthUsage - costs.monthMetered);
    const [known, added] = mix.querySelectorAll(".bar i");
    known.style.width = part(costs.monthMetered);
    added.style.width = part(guess);
    mixKnown.textContent = `계량기 ${cubic(costs.monthMetered)}`;
    mixGuess.textContent = `그 뒤 추정 ${cubic(guess)}`;
  }
  showMeter(start, reads);
  $("costBoxes").replaceChildren(
    box(`이번 달${costs.monthFrom && !costs.monthFrom.endsWith("-01") ? ` (${short(costs.monthFrom)}부터)` : ""}`, costs.month, `${metered ? `${cubic(costs.monthUsage)} · ` : ""}${end}`),
    box("오늘", costs.today, lengthText(minutes.today) + (costs.todayUsage == null ? "" : ` · ${cubic(costs.todayUsage)}`)),
    box("이번 주", costs.week, `가동 ${lengthText(minutes.week)}${costs.weekUsage == null ? "" : ` · ${cubic(costs.weekUsage)}`}`),
    box("올해" + from(costs.yearFrom), costs.year, lastYear ? `${year - 1}년${from(lastYear.from)} ${about(lastYear.cost)}` : "청구서 + 그 뒤 예상"));
  $("costBoxes").firstElementChild.append(mix);

  const [now, before] = bills, change = before ? Math.round(now.unit - before.unit) : 0;
  $("unitChange").textContent = !before ? "" : change ? `지난 청구보다 ${change > 0 ? "+" : "−"}${Math.abs(change).toLocaleString("ko-KR")}원` : "지난 청구와 같음";
  $("unitChange").className = change > 0 ? "orange" : change < 0 ? "green" : "";
  const shown = bills.slice(0, 6).reverse(), units = shown.map((b) => b.unit), low = Math.min(...units), high = Math.max(...units);
  $("unitBars").replaceChildren(...shown.map((b) => {
    const bar = el("i");
    bar.style.height = `${high === low ? 60 : 35 + (b.unit - low) / (high - low) * 65}%`; // 작은 변동도 보이게 합니다.
    return el("div", { className: b === now ? "on" : "" }, el("span", {}, el("small", { textContent: Math.round(b.unit).toLocaleString("ko-KR") }), bar), el("small", { textContent: `${Number(b.end.slice(5, 7))}월` }));
  }));
  $("baseChange").textContent = !before || before.base === now.base ? `기본요금 ${won(now.base)}` : `기본요금 ${won(before.base)} → ${won(now.base)}`;

  $("billList").replaceChildren(...bills.map((b) => el("li", {}, el("button", { type: "button", disabled: busy, onclick: () => edit(b) },
    el("span", { className: "grow" }, el("b", { textContent: `${b.start.slice(2, 4)}년 ${short(b.start)} – ${short(b.end)}` }), el("small", { textContent: `${b.days}일 · 1㎥당 ${won(b.unit)}` })),
    el("span", { className: "right" }, el("b", { textContent: won(b.amount) }), el("small", { textContent: volume(b.usage) }))))));
}
// ---------- 계량기 ----------
/** 이번 청구 기간의 숫자를 최근 것부터. 차이는 바로 앞 숫자와의 사용량입니다. */
function showMeter(start, reads) {
  $("meterSave").disabled = $("meterValue").disabled = busy;
  const from = start ? Date.parse(`${moveDay(start.date, 1)}T00:00:00+09:00`) : 0, rows = reads.filter((r) => Date.parse(r.at) > from);
  const line = (text, value, more, kind, onclick) => el("li", {}, el("button", { type: "button", disabled: busy || !onclick, onclick }, el("span", { className: "grow", textContent: text }), el("b", { textContent: value.toLocaleString("ko-KR", { maximumFractionDigits: 3 }) }), el("small", { className: kind, textContent: more })));
  $("meterList").replaceChildren(
    ...rows.slice(0, 5).map((r, i) => { const before = rows[i + 1] ?? start; return line(shortTime(toKorea(r.at)), r.value, before ? `+${(r.value - before.value).toFixed(2)}㎥` : "", "orange", () => remove(r)); }),
    ...(start ? [line(`청구서 ${short(start.date)} 검침`, start.value, "시작", "green")] : []));
  $("meterNote").textContent = start ? "지금 계량기의 숫자를 적으면 추정이 실제 값으로 바뀝니다. 빨간 칸은 소수점 아래입니다." : "청구서의 금월검침을 몰라 아직 요금 계산에는 쓰지 못합니다.";
}
async function remove(r) {
  if (busy || await ask("계량기 숫자 지우기", `${shortTime(toKorea(r.at))}에 적은 ${r.value}을(를) 지울까요?`, "지우기") !== "yes") return;
  run("지웠습니다.", { action: "billSave", bill: { kind: "meterDelete", id: r.id } });
}
$("meterForm").onsubmit = async (e) => {
  e.preventDefault();
  const value = read("meterValue");
  if (busy || !data) return;
  if (value === null) return say("계량기 숫자를 적어 주세요. 예: 963.25", "error");
  $("meterValue").blur(); // 저장하면 자판을 닫습니다.
  if (await run("계량기 숫자를 저장했습니다.", { action: "billSave", bill: { kind: "meter", value } })) $("meterValue").value = "";
};

$("billAdd").onclick = $("billAddFirst").onclick = () => edit(null);

// ---------- 청구서 추가, 고치기 ----------
let editing = null, first = "", typed = "usage"; // typed: 사용량과 1㎥당 요금 중 직접 입력한 쪽
const FIELDS = ["billStart", "billEnd", "billAmount", "billBase", "billUsage", "billUnit"];
const values = () => FIELDS.map((id) => $(id).value).join("|");
/** 쉼표가 있어도 읽습니다. 숫자가 아니면 null입니다. */
const read = (id) => { const text = $(id).value.replaceAll(",", "").trim(); return /^\d+(\.\d+)?$/.test(text) ? Number(text) : null; };

function edit(bill) {
  if (busy || !data) return;
  editing = bill;
  typed = "usage";
  const last = data.bills[0], start = last ? moveDay(last.end, 1) : "";
  $("billTitle").textContent = bill ? "청구서 고치기" : "청구서 추가";
  $("billDelete").hidden = !bill;
  $("billStart").value = bill?.start ?? (start <= today() ? start : "");
  $("billEnd").value = bill?.end ?? "";
  $("billStart").max = $("billEnd").max = today();
  $("billAmount").value = bill?.amount.toLocaleString("ko-KR") ?? "";
  $("billBase").value = (bill ?? last)?.base.toLocaleString("ko-KR") ?? "";
  $("billUsage").value = bill?.usage ?? "";
  calculate();
  first = values();
  say("");
  show();
  open({ id: "bill", canLeave: async () => !busy && (values() === first || await ask("청구서", "저장하지 않은 내용이 있습니다. 버리고 나갈까요?", "버리기", "계속 편집") === "yes") });
}

/** 사용량과 1㎥당 요금 중 하나를 적으면 나머지를 계산해 채웁니다. */
function calculate() {
  const cost = read("billAmount") - read("billBase"), known = read("billAmount") && read("billBase") !== null && cost > 0;
  const source = read(typed === "usage" ? "billUsage" : "billUnit"), result = known && source ? cost / source : null;
  if (typed === "usage") $("billUnit").value = result ? +result.toFixed(1) : "";
  else $("billUsage").value = result ? +result.toFixed(3) : "";
  const usage = read("billUsage"), days = (Date.parse($("billEnd").value) - Date.parse($("billStart").value)) / 86400_000 + 1;
  $("billSum").textContent = result && days > 0 ? `${days}일 · 하루 평균 ${(usage / days).toFixed(1)}㎥, ${won(cost / days)}` : "";
}
for (const id of FIELDS) $(id).oninput = () => {
  if (id === "billUsage" || id === "billUnit") typed = id === "billUsage" ? "usage" : "unit";
  calculate();
};

$("billForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (busy) return;
  const bill = { id: editing?.id ?? null, start: $("billStart").value, end: $("billEnd").value, usage: read("billUsage"), amount: read("billAmount"), base: read("billBase") };
  if (!bill.start || !bill.end) return say("사용 기간을 골라 주세요.", "error");
  if (!bill.amount) return say("청구 금액을 숫자로 입력해 주세요.", "error");
  if (bill.base === null) return say("기본요금을 입력해 주세요. 없으면 0을 적어 주세요.", "error");
  if (!bill.usage) return say("사용량이나 1㎥당 요금 중 하나를 입력해 주세요.", "error");
  if (await run("저장했습니다.", { action: "billSave", bill })) close(true);
});
$("billCancel").onclick = () => history.back();
$("billDelete").onclick = async () => {
  if (busy || await ask("청구서 삭제", `${short(editing.start)} – ${short(editing.end)} ${won(editing.amount)}\n이 청구서를 지울까요?`, "삭제") !== "yes") return;
  if (await run("청구서를 지웠습니다.", { action: "billDelete", id: editing.id })) close(true);
};
