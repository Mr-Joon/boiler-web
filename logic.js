// 예약 카드와 운전 방식 계산. 안드로이드 앱(BoilerServer.cs)과 같은 규칙입니다.
// 시각은 모두 "한국 시각의 밀리초"로 다룹니다. (휴대폰의 시간대와 관계없이 같은 결과)
export const MIN = 60_000;
const DAY = 1440 * MIN;
const SHORT_STOP = 10; // 다른 단계가 이 시간(분) 안에 시작하면 서버가 멈추지 않고 이어 갑니다.
export const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];
export const OFF = "0101", ROOM = "0102", ONDOL = "0104", AWAY = "0106";

export const toKorea = (time) => (typeof time === "number" ? time : Date.parse(time)) + 9 * 60 * MIN;
const dayOf = (t) => Math.floor(t / DAY) * DAY;
const weekday = (t) => (Math.floor(t / DAY) + 4) % 7;
const minuteOf = (t) => Math.floor((t - dayOf(t)) / MIN);
const two = (n) => String(n).padStart(2, "0");
export const clock = (t) => `${two(Math.floor(minuteOf(t) / 60))}:${two(minuteOf(t) % 60)}`;
export const minuteText = (m) => `${two(Math.floor(m / 60))}:${two(m % 60)}`;
export const lengthText = (m) => m < 60 ? `${m}분` : m % 60 === 0 ? `${m / 60}시간` : `${Math.floor(m / 60)}시간 ${m % 60}분`;

function dayText(t, now) {
  const days = (dayOf(t) - dayOf(now)) / DAY, name = DAY_NAMES[weekday(t)];
  if (days < -1) { const d = new Date(t); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; }
  return days === -1 ? "어제" : days === 0 ? "오늘" : days === 1 ? "내일" : days === 7 ? `다음 주 ${name}요일` : `${name}요일`;
}

// ---------- 단계 ----------
export const isRepeat = (b) => b.run > 0 && b.pause > 0;
const shortText = (b) => `${b.mode === "ondol" ? "온돌" : "실내"} ${b.temp}℃`;
const repeatText = (b) => !isRepeat(b) ? "계속 가동"
  : `${lengthText(b.run)} 작동 / ${lengthText(b.pause)} 멈춤`; // 예전의 "몇 시간마다"도 실제로 작동하고 쉬는 시간으로 적습니다.
export const timeText = (start, end) => `${minuteText(start)} – ${end > 1440 ? "다음 날 " + minuteText(end - 1440) : minuteText(end)}`;

/** 실제로 가동하는 시간대 목록 [시작, 끝] */
export function stepRuns(b) {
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
  // 예약표에 없는 가동은 기록에서 가져옵니다.
  for (const real of realRuns(s, now)) {
    const next = runs.reduce((first, r) => r.start >= real.end && (!first || r.start < first.start) ? r : first, null);
    if (!runs.some((r) => r.start < real.end && r.end > real.start) && (!next || (next.start - real.end) / MIN > SHORT_STOP)) runs.push(real);
  }
  return runs.sort((a, b) => a.start - b.start);
}

/**
 * 기록에 남은, 이미 끝난 가동들. 끝난 AI 추천이나 즉시 시작은 예약표에서 사라지므로, 언제부터 멈췄는지 알려면 기록을 봐야 합니다.
 * logs는 최근 것부터입니다.
 */
function realRuns(s, now) {
  const minute = (log) => Math.floor(toKorea(log.at) / MIN) * MIN, list = [];
  let end = null;
  for (const log of s.logs ?? []) {
    const m = log.message.match(/^(?:\[(.+?)\] )?(온돌|실내난방) (\d+)℃ 시작/);
    if (log.message.includes("난방 멈춤")) end = { at: minute(log), temp: +(log.message.match(/실내 (\d+)℃/)?.[1] ?? 10) };
    if (!m) continue;
    const start = minute(log);
    if (end && end.at <= now && end.at > start) {
      const step = { days: [], start: 0, end: 0, mode: m[2] === "온돌" ? "ondol" : "room", temp: +m[3], heatingTemp: null, run: null, pause: null, stopTemp: end.temp };
      list.push({ real: true, start, end: end.at, step, favorite: { name: m[1] ?? "즉시 시작", enabled: true, steps: [step] } });
    }
    end = null; // 이보다 앞의 가동은 그 앞의 멈춤에서 끝났습니다.
  }
  return list;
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
      return { state: b === step && inStep ? 0 : day + end * MIN <= now ? -1 : 1, time: timeText(b.start, end).replace("다음 날 ", ""), mode: shortText(b), repeat: repeatText(b).replace(" 작동 /", " /") }; // 좁은 카드라 짧게 적습니다.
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
    return m[3] ? { at: toKorea(log.at), mode: ROOM, temp: +m[3], stop: true } : { at: toKorea(log.at), mode: m[1] === "온돌" ? ONDOL : ROOM, temp: +m[2] };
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

// ---------- 응답 기다리기 ----------
/**
 * 예약 시각이 됐지만 보일러가 아직 바뀌지 않았으면 { kind: "start" | "stop", title, note }, 확인됐거나 해당 없으면 null입니다.
 * 확인: 서버가 명령의 반영을 확인하고 남긴 기록이 있거나, 그 시각 뒤에 읽은(readAt) 보일러의 설정이 예약과 같을 때
 */
export function getPending(s, now, state, readAt) {
  if (!state || state.mode === OFF || state.mode === AWAY) return null;
  const sent = lastSent(s), skipped = s.logs.find((l) => l.message.includes("건너뛰었습니다")), sentAt = Math.max(sent?.at ?? 0, skipped ? toKorea(skipped.at) : 0);
  let kind, from, want;
  if (!quickOf(s, now) && !isActive(s)) { // 즉시 정지를 눌렀는데 아직 멈추지 않았을 때
    const off = s.logs.find((l) => l.message.startsWith("즉시 정지"));
    if (!off) return null;
    [kind, from, want] = ["stop", toKorea(off.at), [ROOM, 10]];
  } else {
    const x = getStages(s, now).now;
    if (!x || (!x.run && (!sent || sent.stop))) return null; // 켠 적이 없으면 끌 것도 없습니다.
    [kind, from, want] = x.run ? ["start", x.start, [x.step.mode === "ondol" ? ONDOL : ROOM, x.step.temp]] : ["stop", x.start, [ROOM, x.step.stopTemp ?? s.stopTemp]];
  }
  if (sentAt >= from || (readAt >= from && state.mode === want[0] && (want[0] === ONDOL ? state.ondol : state.room) === want[1])) return null;
  const last = s.logs.find((l) => isFail(l) || l.message.startsWith("10초 뒤 다시")), failed = last && toKorea(last.at) >= from;
  return { kind, title: kind === "stop" ? "끄는 중" : state.mode === ONDOL ? "바꾸는 중" : "켜는 중", note: failed ? "전송 실패 · 다시 보내는 중" : "보일러 응답을 기다리는 중" };
}

// ---------- 연속 전송 실패 ----------
const FAILS = 3; // 이만큼 이어서 실패하면 알립니다. 정각의 짧은 오류는 알리지 않습니다.
const isFail = (log) => log.message.startsWith("전송 실패");

/**
 * 예약 명령이 이어서 실패하는 중이면 { failing: true, title, reason }, 그 뒤 30분 안에 성공했으면 { failing: false, text }, 아니면 null입니다.
 * 서버는 1분마다 다시 시도하므로, 기록 사이가 3분 넘게 비면 이어진 실패로 보지 않습니다.
 */
export function getAlert(s, now, online) {
  const logs = s.logs.filter((l) => isFail(l) || /(온돌|실내난방) \d+℃ 시작|난방 멈춤|건너뛰었습니다/.test(l.message));
  const done = logs.length && !isFail(logs[0]) ? logs[0] : null, end = done ? toKorea(done.at) : now;
  let since = end, count = 0;
  for (const log of logs.slice(done ? 1 : 0)) {
    const at = toKorea(log.at);
    if (!isFail(log) || since - at > 3 * MIN) break;
    since = at;
    count++;
  }
  if (count < FAILS) return null;
  const late = Math.max(1, Math.round((end - since) / MIN));
  if (done) {
    if (now - end > 30 * MIN) return null;
    return { failing: false, text: `${clock(end)} · ${lengthText(late)} 늦게 ${done.message.includes("시작") ? "시작했습니다" : done.message.includes("멈춤") ? "멈췄습니다" : "처리했습니다"}` };
  }
  const reason = !online ? "조절기 연결이 끊겨 있습니다" : logs[0].message.replace(/^전송 실패, 1분 뒤 다시 시도합니다\.\s*/, "").replace(/\.$/, "") || "명령이 전달되지 않았습니다";
  return { failing: true, title: `난방 ${getCard(s, now).badge === "가동 중" ? "시작이" : "멈춤이"} ${lengthText(late)}째 안 됩니다`, reason: `${reason} · 1분마다 다시 시도 중` };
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

/**
 * [시각, 값] 목록의 시간 평균. 가동 중에는 기록이 촘촘하고 쉴 때는 드물어서, 기록 사이의 길이까지 넣어 계산합니다.
 * from 이전과 limit보다 오래 빈 구간은 뺍니다. 계산할 것이 없으면 null입니다.
 */
export function averageOf(points, from, limit) {
  let sum = 0, time = 0;
  for (let i = 1; i < points.length; i++) {
    const [a, before] = points[i - 1], [b, after] = points[i];
    if (b - a > limit || b <= from || b <= a) continue;
    const start = Math.max(a, from), first = before + (after - before) * (start - a) / (b - a);
    sum += (first + after) / 2 * (b - start);
    time += b - start;
  }
  return time ? sum / time : null;
}

/** 예약과 즉시 시작으로 가동한 시간들 [시작, 끝]. logs는 이틀치이고, 가동 중이면 지금까지입니다. */
export function getRuns(logs, now) {
  const runs = [];
  let started = null;
  const finish = (end) => { if (started !== null) runs.push([started, end]); started = null; };
  for (const log of [...logs].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    const at = toKorea(log.at), app = log.source === "app";
    if (!app && /(온돌|실내난방) \d+℃ 시작/.test(log.message)) started ??= at;
    else if (app ? log.ok && /→ (꺼짐|외출)/.test(log.message) : /난방 멈춤|건너뛰었습니다/.test(log.message)) finish(at);
  }
  finish(now);
  return runs;
}

/** 오늘 가동한 횟수와 합계(분) */
export function getToday(logs, now) {
  const today = getRuns(logs, now).filter(([, end]) => end > dayOf(now)); // 어제 시작한 작동은 0시부터
  return { count: today.length, minutes: Math.round(today.reduce((sum, [start, end]) => sum + end - Math.max(start, dayOf(now)), 0) / MIN) };
}

/**
 * 오늘, 이번 주(월요일부터), 이번 달의 가동 시간. days는 서버가 계산한 날짜별 합계이고, 오늘은 방금 읽은 기록으로 다시 셉니다.
 * week와 month의 days는 그 기간의 모든 날짜이고, 아직 오지 않은 날의 minutes는 null입니다.
 */
export function getTotals(days, logs, now) {
  if (!days || !logs) return null;
  const today = dayOf(now), d = new Date(today), saved = new Map(days.map((x) => [x.day, x]));
  const period = (from, to) => {
    const list = [];
    for (let t = from; t < to; t += DAY) {
      const { minutes, count } = t > today ? { minutes: null, count: 0 } : t === today ? getToday(logs, now) : saved.get(new Date(t).toISOString().slice(0, 10)) ?? { minutes: 0, count: 0 };
      list.push({ at: t, today: t === today, minutes, count });
    }
    return { days: list, minutes: list.reduce((sum, x) => sum + x.minutes, 0) };
  };
  const monday = today - (d.getUTCDay() + 6) % 7 * DAY;
  return {
    today: getToday(logs, now).minutes, week: period(monday, monday + 7 * DAY),
    month: period(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1), Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)),
  };
}

// ---------- 요금의 "이번 달" ----------
/** day일부터 세는 이번 달의 기간("12/16~1/15"). 1일부터면 빈 글자입니다. 시작하는 날이 없는 달은 말일부터 셉니다. */
export function monthText(now, day) {
  if (day === 1) return "";
  const today = dayOf(now), d = new Date(today), y = d.getUTCFullYear(), m = d.getUTCMonth();
  const startOf = (month) => Date.UTC(y, month, Math.min(day, new Date(Date.UTC(y, month + 1, 0)).getUTCDate()));
  const month = startOf(m) <= today ? m : m - 1, text = (t) => `${new Date(t).getUTCMonth() + 1}/${new Date(t).getUTCDate()}`;
  return `${text(startOf(month))}~${text(startOf(month + 1) - DAY)}`;
}

// ---------- 예상 가동 시간 ----------
/** 단계 하나가 시작해서 끝날 때까지 가동하는 시간(분) */
export const stepMinutes = (b) => stepRuns(b).reduce((sum, [start, end]) => sum + end - start, 0);

/** 하루에 가동하는 시간(분). 요일마다 다르면 평균이고 name이 "하루 평균"입니다. */
export function dayExpect(steps) {
  const days = [0, 1, 2, 3, 4, 5, 6].map((d) => steps.filter((b) => b.days.includes(d))).filter((list) => list.length)
    .map((list) => list.reduce((sum, b) => sum + stepMinutes(b), 0));
  return { minutes: days.length ? Math.round(days.reduce((a, b) => a + b) / days.length) : 0, name: new Set(days).size > 1 ? "하루 평균" : "하루 예상" };
}

/** 켜 둔 예약이 일주일 동안 가동하는 시간(분). 다음 날 예약으로 일찍 바뀌는 시간은 뺍니다. */
export function weekExpect(s) {
  let sum = 0;
  for (let day = 0; day < 7; day++) {
    const cut = cutOf(s, day);
    for (const step of enabled(s).flatMap((f) => f.steps).filter((b) => b.days.includes(day)))
      for (const [start, end] of stepRuns(step)) sum += Math.max(0, Math.min(end, cut) - start);
  }
  return sum;
}

/** 지금부터 오늘 자정까지 남은 가동 시간(분). 보일러가 꺼짐이나 외출이면 예약이 건너뛰므로 0입니다. */
export function getRemaining(s, now, mode) {
  if (mode === OFF || mode === AWAY) return 0;
  const midnight = dayOf(now) + DAY, q = quickOf(s, now), runs = [];
  let from = now;
  if (q) {
    const until = Math.min(q.until ?? Infinity, midnight);
    if (!isRepeat(q)) runs.push([now, until]);
    else for (let at = cycleOf(q, now).running ? cycleOf(q, now).from : cycleOf(q, now).to; at < until; at += (q.run + q.pause) * MIN) runs.push([at, Math.min(at + q.run * MIN, until)]);
    from = until; // 즉시 시작이 끝난 뒤에는 예약대로
  }
  let sum = runs.reduce((total, [start, end]) => total + end - Math.max(start, now), 0);
  if (isActive(s)) for (const r of allRuns(s, now)) sum += Math.max(0, Math.min(r.end, midnight) - Math.max(r.start, from));
  return Math.round(sum / MIN);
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

// ---------- 예약 편집 ----------
export const MAX_NAME = 20, MAX_STEPS = 20;
const sorted = (steps) => [...steps].sort((a, b) => a.start - b.start);
export const summaryText = (b) => b.mode === "ondol" ? `온돌 ${b.temp}℃` : b.heatingTemp != null ? `실내 ${b.temp}℃ · 난방수 ${b.heatingTemp}℃` : `실내 ${b.temp}℃`;
export const fullRepeatText = (b) => repeatText(b) + (isRepeat(b) && b.waitFirst ? " · 멈춤부터" : "");
export const stepTimeText = (b) => timeText(b.start, b.end);
const weekText = (minute) => `${DAY_NAMES[Math.floor(minute / 1440)]}요일 ${minuteText(minute % 1440)}`;

export function daysText(days) {
  const set = new Set(days), is = (...list) => set.size === list.length && list.every((d) => set.has(d));
  if (set.size === 7) return "매일";
  if (is(1, 2, 3, 4, 5)) return "평일";
  if (is(0, 6)) return "주말";
  return [1, 2, 3, 4, 5, 6, 0].filter((d) => set.has(d)).map((d) => DAY_NAMES[d]).join("·");
}
export const favoriteDays = (f) => daysText(f.steps.flatMap((b) => b.days));

/** 이름을 비워 두면 "토 14:25 예약"처럼 붙입니다. */
export function fillName(f) {
  f.name = f.name.trim();
  if (!f.name && f.steps.length) f.name = `${favoriteDays(f)} ${minuteText(sorted(f.steps)[0].start)} 예약`;
  f.name = f.name.slice(0, MAX_NAME);
}

/** 단계가 끝난 뒤에 일어날 일 */
export function afterText(f, step) {
  const stop = `멈춤 실내 ${step.stopTemp ?? 10}℃`, last = stepRuns(step).at(-1);
  if (!last || last[1] < step.end) return stop;
  const joined = step.days.every((d) => f.steps.some((n) => stepRuns(n)[0]?.[0] === step.end % 1440 && n.days.includes((d + Math.floor(step.end / 1440)) % 7)));
  return !joined ? stop : isRepeat(step) ? stop + " · 끝나면 다음 단계로" : "다음 단계로 바로 이어짐";
}

/** 같은 날 시작하는 단계끼리 겹치는 첫 시각. 자정을 넘겨 다음 날과 겹치는 것은 자동으로 전환되므로 문제가 아닙니다. */
export function findOverlap(steps) {
  for (let day = 0; day < 7; day++) {
    let end = 0;
    for (const b of sorted(steps.filter((s) => s.days.includes(day)))) {
      if (b.start < end) return day * 1440 + b.start;
      end = b.end;
    }
  }
  return null;
}

/** 문제가 있으면 이유를, 없으면 빈 문자열을 돌려줍니다. */
export function checkFavorite(f) {
  if (!f.steps.length) return "단계를 하나 이상 추가해 주세요.";
  if (f.steps.length > MAX_STEPS) return `단계는 ${MAX_STEPS}개까지 만들 수 있습니다.`;
  if (f.steps.some((b) => !b.days.length)) return "요일을 하나 이상 선택해 주세요.";
  const at = findOverlap(f.steps);
  return at === null ? "" : `${weekText(at)}에 단계가 겹칩니다. 시간을 고쳐 주세요.`;
}
export function checkSchedule(s) {
  for (const f of s.favorites) { const problem = checkFavorite(f); if (problem) return `${f.name}: ${problem}`; }
  const at = findOverlap(s.favorites.filter((f) => f.enabled).flatMap((f) => f.steps));
  return at === null ? "" : `켜 둔 즐겨찾기가 ${weekText(at)}에 겹칩니다.`;
}
/** favorite을 켜면 겹치는, 이미 켜져 있는 즐겨찾기 */
export const conflictsOf = (s, favorite) => s.favorites.filter((f) => f !== favorite && f.enabled && findOverlap([...f.steps, ...favorite.steps]) !== null);

/** 전날 밤 예약이 정한 끝보다 일찍 다음 날 예약으로 바뀌는 곳 */
export function getHandovers(s) {
  const on = s.favorites.filter((f) => f.enabled).flatMap((f) => f.steps.map((step) => ({ f, step }))), result = [];
  for (const day of [1, 2, 3, 4, 5, 6, 0]) {
    const today = on.filter((x) => x.step.days.includes(day)).sort((a, b) => a.step.start - b.step.start)[0];
    if (!today) continue;
    for (const from of on.filter((x) => x.step.days.includes((day + 6) % 7) && x.step.end > 1440 + today.step.start))
      result.push(`${DAY_NAMES[day]}요일 ${minuteText(today.step.start)}  ${from.f.name} → ${today.f.name}`);
  }
  return result;
}
/** 저장한 뒤 보여 줄 한 줄 설명 */
export function describe(s, now) {
  const card = getCard({ ...s, quick: null }, now);
  return card.next ? `다음 작동 ${card.next}` : card.title;
}
/** 단계 하나의 끝 시각을 정합니다. 시작보다 이르거나 같으면 다음 날로 봅니다. */
export const setEnd = (b, minute) => { b.end = minute > b.start ? minute : minute + 1440; };
/** "몇 월 며칠 (요일)"과 서버에 보낼 날짜. days는 오늘부터 며칠 전인지입니다. */
export function dateOf(now, days = 0) {
  const t = dayOf(now) - days * DAY, d = new Date(t);
  return { text: `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${DAY_NAMES[weekday(t)]})`, value: d.toISOString().slice(0, 10) };
}
export const shortTime = (t) => { const d = new Date(t); return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${clock(t)}`; };

/**
 * 난방 상태. 귀뚜라미가 불꽃 신호를 주지 않아 온도로 판단합니다. 알 수 없으면 null입니다.
 * 온돌은 설정보다 3℃ 낮은 온도부터 도달로 보고, 보일러가 그 뒤로 켜짐과 쉼을 반복하므로 그 난방이 끝날 때까지 도달로 둡니다.
 * reached: 서버 기록에서 찾은 도달 시각과 그때의 설정 { at, set }
 */
export function getHeat(s, reached) {
  if (!s?.online) return null;
  if (s.mode === ONDOL && s.ondol != null) {
    const at = reached?.set === s.ondol ? `${clock(toKorea(reached.at))} 도달` : "";
    if (at || s.heatingNow >= s.ondol - 3) return { kind: "reached", text: "설정 온도 도달", note: at };
    return { kind: "heating", text: "데우는 중", note: s.heatingNow == null ? "" : `설정까지 ${s.ondol - s.heatingNow}℃` };
  }
  if (s.mode === ROOM && s.room != null && s.roomNow != null) {
    if (s.roomNow >= s.room) return { kind: "rest", text: "난방 쉼", note: `${s.room}℃보다 낮아지면 난방` };
    return { kind: "heating", text: "데우는 중", note: `설정까지 ${s.room - s.roomNow}℃` };
  }
  return null;
}

/**
 * 첫 화면의 현재 온도. kind가 "old"이면 지금 값이 아니므로 흐리게 보여 줍니다.
 * - 조절기 연결이 끊기면 귀뚜라미가 끊기기 전의 값을 계속 보냅니다.
 * - 난방수가 아주 차가우면(약 10℃ 미만) 귀뚜라미가 0을 보냅니다. 직전 온도도 낮았을 때만 차가운 것으로 보고,
 *   아니면 잠시 잘못 읽은 것이므로 30분 안에 정상으로 읽은 온도와 시각을 보여 줍니다.
 * time은 귀뚜라미 서버에서 읽은 시각(HH:mm)입니다. 언제 온도인지 알 수 없거나 label에 시각이 있으면 비웁니다.
 */
export function getNows(s, lastWater, lastAt, now, readAt) {
  const time = s.online ? clock(toKorea(readAt)) : "";
  const old = s.online ? "" : "old", name = "현재 난방수";
  const room = { label: s.online ? "현재 실내" : "실내 (끊김)", text: `${s.roomNow}℃`, kind: old, time };
  const heating = s.heatingZero && lastWater != null && lastWater <= 15 ? { label: name, text: "10℃ 미만", kind: "cold", time }
    : s.heatingNow != null ? { label: s.online ? name : "난방수 (끊김)", text: `${s.heatingNow}℃`, kind: old, time }
    : lastWater != null && lastAt && now - Date.parse(lastAt) <= 30 * 60_000 ? { label: `난방수 (${clock(toKorea(lastAt))})`, text: `${lastWater}℃`, kind: "old", time: "" }
    : { label: name, text: "--", kind: "", time: "" };
  return { room, heating };
}

// ==================== 모니터 화면 ====================
/** 체감 온도 (기상청 겨울철 식). 춥지 않거나 바람이 약하면 기온 그대로입니다. wind는 m/s */
export function feelsLike(temp, wind) {
  const v = (wind * 3.6) ** .16;
  return temp > 10 || wind * 3.6 < 4.8 ? temp : 13.12 + .6215 * temp - 11.37 * v + .3965 * temp * v;
}
export const windName = (degree) => degree == null ? "" : ["북", "북동", "동", "남동", "남", "남서", "서", "북서"][Math.round(degree / 45) % 8] + "풍";

/** 예약이나 즉시 시작의 가동과 멈춤을 시간순으로 늘어놓습니다. { run, start, end, step } */
function segments(s, now) {
  const q = quickOf(s, now), list = [];
  if (q) {
    if (!isRepeat(q)) return [{ run: true, start: q.started, end: q.until, step: q }];
    const length = (q.run + q.pause) * MIN, n = Math.floor(Math.max(0, now - q.started) / length);
    for (let i = Math.max(0, n - 1); i <= n + 2; i++) {
      const start = q.started + i * length, stop = start + q.run * MIN;
      list.push({ run: true, start, end: stop, step: q }, { run: false, start: stop, end: start + length, step: q });
    }
    return q.until === null ? list : list.filter((x) => x.start < q.until).map((x) => ({ ...x, end: Math.min(x.end, q.until) }));
  }
  if (!isActive(s)) return list;
  const runs = allRuns(s, now);
  runs.forEach((r, i) => {
    const next = runs[i + 1], joined = next && isJoined(r, next); // 곧 이어지는 단계는 멈추지 않습니다.
    list.push({ run: true, start: r.start, end: joined ? next.start : r.end, step: r.step, name: r.favorite.name });
    if (next && !joined && next.start > r.end) list.push({ run: false, start: r.end, end: next.start, step: r.step, name: (r.real ? next : r).favorite.name });
  });
  return list;
}
/** 이전, 지금, 다음, 그 다음 단계. 켜진 예약이 없으면 모두 null입니다. */
export function getStages(s, now) {
  const list = segments(s, now), at = list.findIndex((x) => x.start <= now && (x.end === null || now < x.end));
  if (at < 0) return { before: null, now: null, next: list.find((x) => x.start > now) ?? null, after: null };
  return { before: list[at - 1] ?? null, now: list[at], next: list[at + 1] ?? null, after: list.slice(at + 2).find((x) => x.run) ?? null };
}
export const stepMode = (b) => b.mode === "ondol" ? "온돌" : "난방";
export const stageName = (x) => x.run ? `${stepMode(x.step)} ${x.step.temp}℃` : "멈춤";

/** 그 시간 동안 난방수가 몇 도에서 몇 도로 바뀌었는지. points는 [시각, 실내, 난방수] */
export function waterChange(points, from, to) {
  const list = points.filter(([at, , water]) => water != null && toKorea(at) >= from - 5 * MIN && toKorea(at) <= to + 2 * MIN);
  const first = list.findLast(([at]) => toKorea(at) <= from + MIN) ?? list[0]; // 시작할 때와 가장 가까운 값
  return list.at(-1) !== first ? [first[2], list.at(-1)[2]] : null;
}

/** 전송 실패 문장을 짧고 알기 쉽게 바꿉니다. */
function failText(message) {
  const text = message.replace(/^전송 실패, 1분 뒤 다시 시도합니다\.\s*/, "");
  if (/error sending|connection/i.test(text)) return "귀뚜라미 서버 연결이 끊김";
  if (/timed out|너무 늦/i.test(text)) return "귀뚜라미 서버 응답이 늦음";
  if (text.startsWith("명령이 반영되지")) return "명령이 반영되지 않음";
  return text.replace(/\.$/, "") || "전송 실패";
}
/**
 * 모니터에 보여 줄 기록. 이어진 전송 실패는 한 줄로 묶고, 다시 시도해서 성공했는지 함께 적습니다.
 * kind: run 가동, stop 멈춤, fail 실패, user 직접 조작, info 그 밖. logs는 최근 것부터입니다.
 */
export function getLines(logs, now) {
  const lines = [];
  let group = null; // 묶는 중인 실패
  for (const log of logs) {
    const at = toKorea(log.at), app = log.source === "app";
    if (!app && isFail(log)) {
      if (group && group.from - at <= 3 * MIN) { group.from = at; group.count++; continue; }
      const next = lines.findLast((x) => x.kind === "run" || x.kind === "stop" || x.text.includes("건너뛰")), done = next && next.at - at <= 3 * MIN ? next.at : null;
      group = { kind: "fail", at, from: at, count: 1, done, text: failText(log.message), name: "", source: "schedule" };
      lines.push(group);
      continue;
    }
    if (!app) group = null;
    const name = log.message.match(/^\[(.+?)\] /)?.[1] ?? "", text = name ? log.message.slice(name.length + 3) : log.message;
    const kind = !log.ok ? "fail" : app ? "user" : /℃ 시작/.test(text) ? "run" : text.startsWith("난방 멈춤") ? "stop" : "info";
    lines.push({ kind, at, from: at, count: 1, done: null, text, name: app ? (name || "앱") : name, source: app ? "app" : "schedule" });
  }
  return lines.map((x) => ({
    ...x, time: x.count > 1 ? `${clock(x.from)}~${clock(x.at)}` : clock(x.at), day: dayText(x.at, now),
    text: x.count > 1 ? `실패 ${x.count}번 · ${x.text}` : x.text,
    result: x.source === "app" || x.kind !== "fail" ? "" : x.done !== null ? `${lengthText(Math.max(1, Math.round((x.done - x.from) / MIN)))} 뒤 성공` : now - x.at <= 3 * MIN ? "다시 시도 중" : "",
  }));
}
/** 오늘 실패한 횟수와 마지막 시각 */
export function getFails(logs, now) {
  const list = logs.filter((l) => !l.ok && toKorea(l.at) >= dayOf(now));
  return { count: list.length, last: list.length ? clock(toKorea(list[0].at)) : "" };
}
export const startOfDay = dayOf;

/**
 * 모니터가 귀뚜라미에 새로 물어볼 때인지. 조절기는 5분마다 값을 보내므로, 그때(reportPhase)가 지난 뒤의 상태를 아직 모를 때만 묻습니다.
 * 보내는 때를 모르면 가동 중에는 2분, 그 외에는 5분이 지나야 묻습니다.
 * 예약 서버가 저장한 상태도 stateAt에 반영되므로, 그것으로 충분하면 따로 묻지 않습니다. 단계가 바뀐 뒤의 상태를 아직 모르면 바로 묻습니다.
 */
export function isReadDue(data, now) {
  if (!data?.state) return true;
  const log = (data.logs ?? []).find((l) => l.source !== "app" && l.ok && /℃ 시작|난방 멈춤/.test(l.message)), changed = log && Date.parse(log.at) > data.stateAt;
  if (changed) return true;
  const phase = data.schedule?.reportPhase;
  if (phase != null) return data.stateAt < now - (now - phase * MIN) % (5 * MIN) - 5000; // 서버는 몇 초 이르게 읽기도 합니다.
  const running = !!data.schedule && !!getStages(data.schedule, toKorea(now)).now?.run;
  return now - data.stateAt >= (running ? 2 : 5) * MIN - 5000;
}

/** 시간 띠에 그릴 범위와 가동 시간들: 바로 앞의 가동부터 앞으로 두 번째 가동까지 (지난 3시간 ~ 앞으로 7시간 안에서). 없으면 null */
export function getTrack(s, now) {
  const runs = segments(s, now).filter((x) => x.run), last = runs.findLast((x) => x.start <= now), next = runs.filter((x) => x.start > now).slice(0, 2);
  const on = last && (last.end === null || now < last.end), past = on ? runs[runs.indexOf(last) - 1] : last;
  if (!last && !next.length) return null;
  const from = Math.max(now - 180 * MIN, Math.min(past?.start ?? Infinity, on ? last.start : Infinity, now - 30 * MIN));
  const to = Math.min(now + 420 * MIN, Math.max(next.at(-1)?.end ?? 0, on ? last.end ?? now + 60 * MIN : 0, now + 30 * MIN));
  const items = runs.map((x) => ({ ...x, end: x.end ?? to })).filter((x) => x.end > from && x.start < to);
  return { from, to, items, prior: runs.findLast((x) => x.end !== null && x.end <= from) ?? null }; // prior: 그리는 범위보다 앞에서 끝난 가동
}

/**
 * 온도가 어느 쪽으로 움직이는지. points는 [시각, 실내, 난방수], index는 볼 값, back은 비교할 시간(분), since보다 앞의 값은 쓰지 않습니다.
 * { diff, minutes } 를 돌려주며, 비교할 값이 없으면 null입니다.
 */
export function getTrend(points, index, back, since = 0) {
  const list = points.filter((p) => p[index] != null), last = list.at(-1);
  if (!last) return null;
  const from = Math.max(last[0] - back * 1.4 * MIN, since - 9 * 60 * MIN), old = list.filter((p) => p[0] >= from && last[0] - p[0] >= 4 * MIN);
  if (!old.length) return null;
  const want = last[0] - back * MIN, first = old.reduce((a, b) => Math.abs(b[0] - want) < Math.abs(a[0] - want) ? b : a);
  return { diff: last[index] - first[index], minutes: Math.round((last[0] - first[0]) / MIN) };
}
