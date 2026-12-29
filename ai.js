// AI 추천 스케줄: 표정, 카드, 적용과 원래대로
import { $, ask, el } from "./core.js?v=1.16.0";
import { lengthText, shortTime, toKorea } from "./logic.js?v=1.16.0";

export const AI_NAME = "AI 추천"; // 서버가 추천으로 넣은 가동에 붙이는 이름

/** 표정: new 새 추천, on 적용 중, low 난방수 부족, sleep 추천 없음. small은 작은 크기에서도 알아보게 귀와 별을 빼고 눈과 입을 크게 그린 것입니다. */
export function face(kind, small = false) {
  const node = $("faces").content.querySelector(small ? ".small" : ".large").cloneNode(true);
  for (const part of [...node.querySelectorAll("[data-face]")]) if (part.dataset.face !== kind) part.remove();
  node.classList.add(kind);
  return node;
}

/** 서버가 보낸 예약에서, 추천까지 넣어 지금 실제로 실행할 예약을 화면의 기준으로 씁니다. 직접 만든 예약은 예약 화면에서만 고칩니다. */
export const adopt = (schedule) => schedule && { ...schedule, favorites: schedule.running ?? schedule.favorites };

/** 화면에 보여 줄 추천. 새 추천이 먼저이고, 기한이 지난 것은 뺍니다. */
export const plansOf = (schedule, now) => (schedule?.ai ?? []).filter((p) => now < toKorea(p.status === "new" ? p.expires : p.ends)).sort((a, b) => (a.status === "on") - (b.status === "on"));
export const faceOf = (plan) => plan.status === "on" ? "on" : plan.mood === "low" ? "low" : "new";
const isStarted = (plan, now) => now >= toKorea(plan.starts);
const periodText = (plan) => `${shortTime(toKorea(plan.starts))} ~ ${shortTime(toKorea(plan.ends))}`;
const changeText = (plan) => plan.minutes ? `가동 ${plan.minutes > 0 ? "+" : "−"}${lengthText(Math.abs(plan.minutes))}` : "가동 시간 같음";

const QUESTIONS = {
  aiApply: ["AI 추천 적용", "이 기간에만 추천대로 움직이고, 끝나면 원래 예약으로 돌아갑니다. 가족 모두에게 적용됩니다.", "적용"],
  aiSkip: ["이번엔 안 함", "이번 추천을 지울까요? 원래 예약대로 움직입니다.", "지우기"],
  aiUndo: ["원래대로", "추천을 취소하고 바로 원래 예약으로 돌아갈까요? 가족 모두에게 적용됩니다.", "원래대로"],
};
/** 내용을 보여 주고 확인을 받습니다. */
export async function confirmPlan(plan, action) {
  const [title, text, accept] = QUESTIONS[action];
  const lines = plan.lines.map((l) => `${l.name}: ${l.from} → ${l.to}`);
  return await ask(title, [`${plan.title} (${periodText(plan)})`, ...plan.reasons, "", ...lines, changeText(plan), "", text].join("\n"), accept) === "yes";
}

const opened = new Set(); // 휴대폰에서 펼쳐 둔 추천. 새로 그려도 펼친 채로 둡니다.
/** 추천 카드. act(plan, action)은 확인을 받은 뒤 서버에 보내는 일을 합니다. */
export function planCard(plan, now, act, disabled = false) {
  const isNew = plan.status === "new", kind = faceOf(plan);
  const button = (text, action, className = "") => el("button", { type: "button", className: `button ${className}`, textContent: text, disabled, onclick: async (e) => { e.stopPropagation(); if (await confirmPlan(plan, action)) act(plan, action); } });
  return el("section", { className: `ai ${kind}${opened.has(plan.id) ? " open" : ""}`, onclick: (e) => { e.stopPropagation(); if (!opened.delete(plan.id)) opened.add(plan.id); e.currentTarget.classList.toggle("open", opened.has(plan.id)); } }, face(kind),
    el("div", { className: "head" }, el("b", { textContent: "AI 추천 스케줄" }), el("span", { className: "badge", textContent: isNew ? "새 추천" : isStarted(plan, now) ? "적용 중" : "적용 예정" })),
    el("small", { className: "why", textContent: isNew ? plan.reasons.join(" · ") : `${plan.title} · ${periodText(plan)}` }),
    el("dl", {}, ...plan.lines.flatMap((l) => [el("dt", { textContent: l.name }), el("dd", {}, `${l.from} → `, el("b", { textContent: l.to }))]), ...(isNew ? [] : [el("dt", { textContent: "이유" }), el("dd", { textContent: plan.reasons.join(" · ") })]), el("dt", { textContent: "전체" }), el("dd", { textContent: changeText(plan) })),
    el("div", { className: "actions" }, ...(isNew ? [button("적용", "aiApply", "white"), button("이번엔 안 함", "aiSkip")] : [button("원래대로", "aiUndo")])));
}
