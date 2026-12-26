// 예약 카드와 운전 방식 계산. 안드로이드 앱(BoilerServer.cs)과 같은 규칙입니다.
// 시각은 모두 "한국 시각의 밀리초"로 다룹니다. (휴대폰의 시간대와 관계없이 같은 결과)
const MIN = 60_000, DAY = 1440 * MIN;
const SHORT_STOP = 10; // 다른 단계가 이 시간(분) 안에 시작하면 서버가 멈추지 않고 이어 갑니다.
const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];
export const OFF = "0101", ROOM = "0102", ONDOL = "0104", AWAY = "0106";

export const toKorea = (time) => (typeof time === "number" ? time : Date.parse(time)) + 9 * 60 * MIN;
const dayOf = (t) => Math.floor(t / DAY) * DAY;
const weekday = (t) => (Math.floor(t / DAY) + 4) % 7;
const minuteOf = (t) => Math.floor((t - dayOf(t)) / MIN);
const two = (n) => String(n).padStart(2, "0");
export const clock = (t) => `${two(Math.floor(minuteOf(t) / 60))}:${two(minuteOf(t) % 60)}`;
const minuteText = (m) => `${two(Math.floor(m / 60))}:${two(m % 60)}`;
export const lengthText = (m) => m < 60 ? `${m}분` : m % 60 === 0 ? `${m / 60}시간` : `${Math.floor(m / 60)}시간 ${m % 60}분`;

function dayText(t, now) {
  const days = (dayOf(t) - dayOf(now)) / DAY, name = DAY_NAMES[weekday(t)];
  if (days < -1) { const d = new Date(t); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; }
  return days === -1 ? "어제" : days === 0 ? "오늘" : days === 1 ? "내일" : days === 7 ? `다음 주 ${name}요일` : `${name}요일`;
}

// ---------- 단계 ----------
const isRepeat = (b) => b.run > 0 && b.pause > 0;
const shortText = (b) => `${b.mode === "ondol" ? "온돌" : "실내"} ${b.temp}℃`;
const repeatText = (b) => !isRepeat(b) ? "계속 가동"
  : b.every ? `${lengthText(b.run + b.pause)}마다 ${lengthText(b.run)}` : `${lengthText(b.run)} 가동 / ${lengthText(b.pause)} 멈춤`;
const timeText = (start, end) => `${minuteText(start)} – ${end > 1440 ? "다음 날 " + minuteText(end - 1440) : minuteText(end)}`;

function stepRuns(b) {
  if (!isRepeat(b)) return [[b.start, b.end]];
  const runs = [], wait = !b.waitFirst ? 0 : b.every ? b.run + b.pause : b.pause;
  for (let at = b.start + wait; at < b.end; at += b.run + b.pause) runs.push([at, Math.min(at + b.run, b.end)]);
  return runs;
}

const enabled = (s) => s.enabled ? s.favorites.filter((f) => f.enabled) : [];
const isActive = (s) => enabled(s).length > 0;
const firstStart = (s, day) => Math.min(...enabled(s).flatMap((f) => f.steps).filter((b) => b.days.includes(day)).map((b) => b.start));
/** 그날 시작한 단계가 늦어도 끝나는 시각: 다음 날 첫 단계의 시작 */
const cutOf = (s, day) => 1440 + firstStart(s, (day + 1) % 7);

/** 전날부터 일주일 뒤까지의 가동 시간 */
function allRuns(s, now) {
  const runs = [];
  for (let i = -1; i <= 8; i++) {
    const day = dayOf(now) + i * DAY, cut = cutOf(s, weekday(day));
    for (const favorite of enabled(s))
      for (const step of favorite.steps.filter((b) => b.days.includes(weekday(day))))
        for (const [start, end] of stepRuns(step))
          if (start < cut) runs.push({ start: day + start * MIN, end: day + Math.min(end, cut) * MIN, step, favorite });
  }
  return runs.sort((a, b) => a.start - b.start);
}

/** 지금 속한 단계. 어제 시작해 자정을 넘긴 단계도 찾습니다. */
function findStep(s, now) {
  const back = firstStart(s, weekday(now)) <= minuteOf(now) ? 0 : 1;
  const minute = minuteOf(now) + back * 1440, day = (weekday(now) + 7 - back) % 7;
  for (const favorite of enabled(s)) {
    const step = favorite.steps.find((b) => b.days.includes(day) && b.start <= minute && minute < b.end);
    if (step) return { favorite, step };
  }
  return null;
}

const isJoined = (last, next) => next.step !== last.step && (next.start - last.end) / MIN <= SHORT_STOP;

// ---------- 즉시 시작 ----------
function quickOf(s, now) {
  if (!s.quick) return null;
  const started = toKorea(s.quick.started), until = s.quick.until === null ? null : toKorea(s.quick.until);
  return until === null || now < until ? { ...s.quick, started, until } : null;
}
function cycleOf(q, now) {
  if (!isRepeat(q)) return { from: q.started, to: q.until, running: true };
  const length = q.run + q.pause, passed = Math.max(0, Math.floor((now - q.started) / MIN));
  const from = q.started + Math.floor(passed / length) * length * MIN, stop = from + q.run * MIN;
  return now < stop ? { from, to: stop, running: true } : { from: stop, to: from + length * MIN, running: false };
}

const nextText = (start, end, b, now) => `${dayText(start, now)} ${clock(start)} – ${clock(end)} · ${shortText(b)}`;

/** 예약 카드의 내용. 예약이 없거나 꺼져 있으면 badge가 빈 문자열입니다. steps의 state는 -1 끝남, 0 지금, 1 앞으로입니다. */
export function getCard(s, now) {
  const empty = (title) => ({ title, badge: "", from: null, to: null, steps: [], next: "", other: "" });
  const q = quickOf(s, now);
  if (q) {
    const { from, to, running } = cycleOf(q, now), start = running ? from + (q.run + q.pause) * MIN : to;
    return {
      title: "즉시 시작", badge: running ? "가동 중" : "멈춤 중", from, to,
      steps: [{ state: 0, time: `${dayText(q.started, now)} ${clock(q.started)}부터`, mode: shortText(q), repeat: repeatText(q) }],
      next: !isRepeat(q) || (q.until !== null && q.until <= start) ? "" : nextText(start, start + q.run * MIN, q, now), other: "",
    };
  }
  if (!s.enabled) return empty("예약 꺼짐");
  if (!isActive(s)) return empty("켜진 예약 없음");
  const runs = allRuns(s, now), following = runs.find((r) => r.start > now);
  if (!following) return empty("예정된 작동 없음");

  const last = runs.findLast((r) => r.start <= now);
  const running = !!last && (now < last.end || isJoined(last, following));
  const current = findStep(s, now), inStep = !!current || running;
  const { favorite, step } = current ?? (running ? last : following);

  // 이 단계가 시작한 날의 단계를 늘어놓고, 많으면 지금 단계 앞뒤로 3개만 남깁니다.
  let day = dayOf(inStep ? now : following.start);
  if (!step.days.includes(weekday(day)) || (day + step.start * MIN > now && inStep)) day -= DAY;
  const steps = favorite.steps.filter((b) => b.days.includes(weekday(day))).sort((a, b) => a.start - b.start);
  const first = Math.min(Math.max(steps.indexOf(step) - 1, 0), Math.max(0, steps.length - 3));
  const cut = cutOf(s, weekday(day)), other = runs.find((r) => r.start > now && r.favorite !== favorite);
  return {
    title: favorite.name, badge: running ? "가동 중" : current ? "멈춤 중" : "대기 중",
    from: running ? last.start : last?.end ?? null, to: running && now < last.end ? last.end : following.start,
    steps: steps.slice(first, first + 3).map((b) => {
      const end = Math.min(b.end, cut); // 다음 날 예약으로 일찍 바뀌면 그 시각까지만
      return { state: b === step && inStep ? 0 : day + end * MIN <= now ? -1 : 1, time: timeText(b.start, end), mode: shortText(b), repeat: repeatText(b) };
    }),
    next: nextText(following.start, following.end, following.step, now),
    other: other ? `${dayText(other.start, now)} ${clock(other.start)} ${other.favorite.name}` : "",
  };
}

export function leftText(card, now) {
  return card.to === null ? "" : lengthText(Math.max(1, Math.ceil((card.to - now) / MIN))) + (card.badge === "가동 중" ? " 남음" : " 뒤 작동");
}

// ---------- 운전 방식 ----------
/** 서버가 마지막으로 보낸 모드와 온도 */
function lastSent(s) {
  for (const log of s.logs) {
    const m = log.message.match(/(온돌|실내난방) (\d+)℃ 시작|난방 멈춤 \(실내 (\d+)℃\)/);
    if (!m) continue;
    return m[3] ? { at: toKorea(log.at), mode: ROOM, temp: +m[3] } : { at: toKorea(log.at), mode: m[1] === "온돌" ? ONDOL : ROOM, temp: +m[2] };
  }
  return null;
}

/** 지금 무엇으로 움직이는지: schedule, quick, manual, resting(꺼짐·외출). note는 예약으로 언제 돌아가는지에 대한 설명입니다. */
export function getOperation(s, now, state, readAt) {
  const q = quickOf(s, now);
  if (!q && !isActive(s)) return { kind: "manual", note: "" };
  if (state.mode === OFF || state.mode === AWAY) return { kind: "resting", note: `${state.mode === OFF ? "꺼짐" : "외출"} 상태 · 난방으로 바꾸면 다음 작동부터 예약대로` };
  const sent = lastSent(s), value = sent?.mode === ONDOL ? state.ondol : state.room;
  if (!sent || sent.at > readAt || (state.mode === sent.mode && value === sent.temp)) return { kind: q ? "quick" : "schedule", note: "" };
  let at = null;
  if (q) at = cycleOf(q, now).to;
  else {
    const runs = allRuns(s, now), following = runs.find((r) => r.start > now), last = runs.findLast((r) => r.start <= now);
    if (following) at = last && now < last.end && !isJoined(last, following) ? last.end : following.start;
  }
  return { kind: "manual", note: at === null ? "" : `${dayText(at, now)} ${clock(at)}까지 유지 후 ${q ? "즉시 시작" : "예약"}대로` };
}

// ---------- 기록 ----------
/** 마지막 작동. logs는 최근 것부터입니다. */
export function getLastRun(logs, now) {
  let end = null;
  for (const log of logs) {
    const at = toKorea(log.at), m = log.message.match(/(온돌|실내난방) (\d+)℃ 시작/);
    if (log.message.includes("난방 멈춤")) end = at;
    if (!m) continue;
    const mode = `${m[1] === "온돌" ? "온돌" : "실내"} ${m[2]}℃`, start = `${dayText(at, now)} ${clock(at)}`;
    return end === null ? `${start} 시작 · ${mode}` : `${start} – ${clock(end)} · ${mode} · ${lengthText(Math.round((end - at) / MIN))}`;
  }
  return "";
}

/** 오늘 예약과 즉시 시작으로 가동한 횟수와 합계(분). logs는 이틀치입니다. */
export function getToday(logs, now) {
  let count = 0, total = 0, started = null;
  const finish = (end) => {
    if (started !== null && end > dayOf(now)) { count++; total += end - Math.max(started, dayOf(now)); } // 어제 시작한 작동은 0시부터
    started = null;
  };
  for (const log of [...logs].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    const at = toKorea(log.at), app = log.source === "app";
    if (!app && /(온돌|실내난방) \d+℃ 시작/.test(log.message)) started ??= at;
    else if (app ? log.ok && /→ (꺼짐|외출)/.test(log.message) : /난방 멈춤|건너뛰었습니다/.test(log.message)) finish(at);
  }
  finish(now);
  return { count, minutes: Math.round(total / MIN) };
}

/** 노르웨이 기상청의 날씨 기호를 이름과 아이콘으로 바꿉니다. */
export function weatherLook(symbol) {
  const kind = symbol.split("_")[0], night = symbol.endsWith("_night");
  const strength = kind.startsWith("light") ? "약한 " : kind.startsWith("heavy") ? "강한 " : "";
  if (kind === "clearsky") return { name: "맑음", icon: night ? "night" : "sunny" };
  if (kind === "fair" || kind === "partlycloudy") return { name: kind === "fair" ? "대체로 맑음" : "구름 조금", icon: night ? "partlyNight" : "partly" };
  if (kind === "fog") return { name: "안개", icon: "fog" };
  if (kind.includes("thunder")) return { name: "천둥번개", icon: "thunder" };
  if (kind.includes("sleet")) return { name: "진눈깨비", icon: "sleet" };
  if (kind.includes("snow")) return { name: strength + "눈", icon: "snow" };
  if (kind.includes("rain")) return { name: strength + "비", icon: "rain" };
  return { name: kind === "cloudy" ? "흐림" : "", icon: "cloudy" };
}
