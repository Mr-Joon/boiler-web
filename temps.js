// 최근 24시간 온도 그래프 (아이패드와 PC의 가로 화면에만 있습니다.)
import { $ } from "./core.js?v=1.22.0";
import { averageOf, MIN, clock, getRuns, lengthText, toKorea } from "./logic.js?v=1.22.0";

const DAY = 1440 * MIN;
let last = null; // 화면 크기가 바뀌면 다시 그릴 내용

export const hasChart = () => $("temps").offsetParent !== null || matchMedia("(min-width: 1000px) and (min-height: 800px) and (orientation: landscape)").matches;

/** 가동 구간 위에 가동한 시간을 적습니다. 바로 앞의 글자와 겹치면 건너뜁니다. */
export function labelRuns(runs, from, now, x, [left, right], y, font, label) {
  let last = left - font;
  for (const [start, end] of runs) {
    const text = `${lengthText(Math.max(1, Math.round((end - start) / MIN)))}${end >= now ? "째" : ""}`, half = [...text].reduce((sum, c) => sum + (/[0-9 ]/.test(c) ? .56 : .95), 0) * font / 2;
    const middle = Math.min(right - half, Math.max(left + half, (x(Math.max(start, from)) + x(end)) / 2));
    if (middle - half < last + font * .3) continue;
    label(middle, y, text, "#FFD9BC", "middle");
    last = middle + half;
  }
}

/** temps: [시각, 실내, 난방수] 목록 */
export function showTemps(temps, logs, readAt) {
  last = { temps, logs, readAt };
  const svg = $("tempsChart"), box = svg.getBoundingClientRect(), W = box.width, H = box.height;
  if (!W || !H) return;
  svg.replaceChildren();
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const now = toKorea(readAt), from = now - DAY;
  const points = (temps ?? []).map(([at, room, water]) => ({ at: toKorea(at), room, water })).filter((p) => p.at >= from && p.at <= now);
  const rooms = points.map((p) => p.room).filter((v) => v !== null);
  $("tempsRange").textContent = rooms.length ? `실내 최저 ${Math.min(...rooms)}℃ · 최고 ${Math.max(...rooms)}℃` : "";
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize), font = rem * .6875;
  const add = (tag, values, text) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in values) node.setAttribute(k, values[k]);
    if (text !== undefined) node.textContent = text;
    svg.append(node);
  };
  const label = (x, y, text, fill, anchor = "start") => add("text", { x, y, fill, "font-size": font, "text-anchor": anchor }, text);
  if (points.length < 2) {
    label(W / 2, H / 2, temps ? "온도를 모으는 중입니다" : "온도 기록을 읽지 못했습니다", "#CBC1D6", "middle");
    return;
  }

  const left = rem * 3.6, right = W - rem * .5, bottom = H - font * 1.6, gap = rem * .75;
  const x = (t) => left + (t - from) / DAY * (right - left);
  // 보일러가 돈 시간
  const runs = getRuns(logs ?? [], now).filter(([, end]) => end > from);
  for (const [start, end] of runs) {
    const x1 = x(Math.max(start, from));
    add("rect", { x: x1, y: 0, width: Math.max(1.5, x(end) - x1), height: bottom, fill: "#FFB27A", opacity: .2 });
  }
  // 세 시간마다 시각
  for (let t = Math.ceil(from / (180 * MIN)) * 180 * MIN; t <= now; t += 180 * MIN) {
    add("line", { x1: x(t), x2: x(t), y1: 0, y2: bottom, stroke: "#ffffff1a" });
    if (x(t) > left + font && x(t) < right - font) label(x(t), H - font * .3, clock(t), "#CBC1D6", "middle");
  }
  labelRuns(runs, from, now, x, [left, right], font * .9, font, label);
  // 실내와 난방수는 변하는 폭이 크게 달라 눈금을 따로 씁니다.
  const roomBottom = (bottom - gap) * .4;
  line("room", "실내", "#7BE0B8", font * 1.2, roomBottom, 2, 4);
  line("water", "난방수", "#FFB27A", roomBottom + gap, bottom, 10, 20);

  function line(key, name, color, top, base, unit, least) {
    const values = points.map((p) => p[key]).filter((v) => v !== null);
    if (!values.length) return;
    let low = Math.floor(Math.min(...values) / unit) * unit, high = Math.ceil(Math.max(...values) / unit) * unit;
    while (high - low < least) { high += unit; if (high - low < least) low -= unit; }
    const y = (v) => base - (v - low) / (high - low) * (base - top - font * .5);
    for (const v of [low, high]) {
      add("line", { x1: left, x2: right, y1: y(v), y2: y(v), stroke: "#ffffff33" });
      label(left - rem * .375, y(v) + (v === high ? font * .7 : 0), `${v}°`, "#CBC1D6", "end");
    }
    // 기록이 오래 비면 선을 잇지 않습니다.
    let d = "", before = null, tail = null;
    for (const p of points) {
      if (p[key] === null) continue;
      d += `${before === null || p.at - before > 35 * MIN ? "M" : "L"}${x(p.at).toFixed(1)} ${y(p[key]).toFixed(1)}`;
      before = p.at;
      tail = p;
    }
    // 24시간 평균. 글자는 위아래 눈금 숫자와 겹치지 않게 조금 옮깁니다.
    const average = averageOf(points.filter((p) => p[key] !== null).map((p) => [p.at, p[key]]), from, 35 * MIN);
    if (average !== null) {
      const middle = y(average), above = y(high) + font * 1.8, below = y(low) - font * 1.1, light = key === "room" ? "#BFF3DF" : "#FFD9BC";
      add("line", { x1: left, x2: right, y1: middle, y2: middle, stroke: light, "stroke-width": 1.5, "stroke-dasharray": "6 5", class: "average" });
      if (above <= below) label(left - rem * .375, Math.min(below, Math.max(above, middle + font * .35)), `평균 ${key === "room" ? average.toFixed(1) : Math.round(average)}°`, light, "end");
    }
    add("path", { d, stroke: color, "stroke-width": 2, "stroke-linejoin": "round" });
    add("circle", { cx: x(tail.at), cy: y(tail[key]), r: 3.5, fill: color });
    label(left + rem * .375, base - font * .5, name, color);
  }
}
new ResizeObserver(() => { if (last) showTemps(last.temps, last.logs, last.readAt); }).observe($("tempsChart"));
