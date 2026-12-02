'use strict';
/* ============================================================
   Jiho 토익공부 - 앱 동작
   화면(Views) / 버튼 동작(Actions) / 키보드 단축키
   ============================================================ */

/* ---------- 문제 데이터 정리 ---------- */
const SETS = {};   // 세트ID → { id, part, title, passage, ko, questions }
const Q = {};      // 문제ID → 문제 (setId, part 포함)
(window.TOEIC_SETS || []).forEach(set => {
  SETS[set.id] = set;
  set.questions.forEach((q, i) => { Object.assign(q, { setId: set.id, part: set.part, no: i + 1 }); Q[q.id] = q; });
});

const PART_INFO = {
  1: { name: 'Part 1', title: '사진 묘사', desc: '사진을 보고 알맞은 묘사 고르기 (문장 4개)', icon: '📷', sec: 20, listen: true },
  2: { name: 'Part 2', title: '질의응답', desc: '질문 듣고 알맞은 응답 고르기 (보기 3개)', icon: '💬', sec: 25, listen: true },
  3: { name: 'Part 3', title: '짧은 대화', desc: '2~3명의 대화 듣고 3문제 (표 문제 포함)', icon: '👥', sec: 40, listen: true, unit: '대화' },
  4: { name: 'Part 4', title: '짧은 담화', desc: '안내방송·메시지·광고 듣고 3문제 (표 문제 포함)', icon: '📢', sec: 40, listen: true, unit: '담화' },
  5: { name: 'Part 5', title: '단문 빈칸 채우기', desc: '한 문장 속 빈칸 – 문법·어휘', icon: '✏️', sec: 30 },
  6: { name: 'Part 6', title: '장문 빈칸 채우기', desc: '지문 속 빈칸 4개 – 문장 삽입 포함', icon: '📄', sec: 45 },
  7: { name: 'Part 7', title: '독해', desc: '이메일·기사·메시지 읽고 답하기', icon: '📰', sec: 60 },
};
const LETTERS = ['A', 'B', 'C', 'D'];
const isListenPart = p => !!(PART_INFO[p] && PART_INFO[p].listen);
const LISTEN_PARTS = [1, 2, 3, 4];
// 문제에 맞는 소리 재생: Part 2 = 질문+응답, Part 3·4 = 대화·담화 세트
/* ---------- 리스닝 문제 묶음 (기본 · 추가 1~3) — data/lc_packs.js ----------
   기본은 바로 사용, 추가 묶음은 내려받은 뒤 사용. 내려받은 음성·사진은 'jiho-media' 캐시에 보관 (sw.js)
   PC 에서 파일로 열 때(file://)는 내려받기가 필요 없어서 모든 묶음을 바로 사용 */
const LC_PACKS = window.TOEIC_LC_PACKS || [];
const MEDIA_CACHE = 'jiho-media';
const canDownload = 'caches' in window && location.protocol.startsWith('http');
function packOf(set) {
  const per = (window.TOEIC_LC_PACK_PER || {})[set.part];
  if (!per) return 0;
  const n = +String(set.part <= 2 ? set.questions[0].id : set.id).match(/(\d+)$/)[1];
  return Math.min(3, Math.floor((n - 1) / per));
}
const lcGot = () => Store.data.settings.lcGot || {};
const packReady = p => p === 0 || !canDownload || !!lcGot()[p];
const curPack = () => { const p = Store.data.settings.lcPack || 0; return packReady(p) ? p : 0; };
const mb = b => (b / 1048576).toFixed(1) + 'MB';
const playFor = (q, from) => { lastQ = q.id; return q.part === 1 ? Listen.part1(q, from) : q.part === 2 ? Listen.part2(q, from) : Listen.talk(SETS[q.setId], from); };
let lastQ = '';   // 지금(마지막으로) 듣는 문제 ID
const LISTEN_SOON = {};

/* ---------- 도우미 ---------- */
const $view = document.getElementById('view');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fmtTime = s => { const neg = s < 0; s = Math.abs(Math.round(s)); return (neg ? '-' : '') + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const today = () => Store.dayKey(Date.now());
const qidsOfPart = p => Object.values(Q).filter(q => q.part === p).map(q => q.id);
function go(hash) { if (location.hash === hash) router(); else location.hash = hash; }

function overallAcc() {
  let n = 0, c = 0;
  Object.values(Store.data.attempts).forEach(a => { n += a.n; c += a.c; });
  return n ? Math.round(c / n * 100) : '-';
}
function streak() {
  const daily = Store.data.daily;
  let t = Date.now(), count = 0;
  if (!daily[Store.dayKey(t)]) t -= 86400000;          // 오늘 아직 안 했으면 어제부터 계산
  while (daily[Store.dayKey(t)]) { count++; t -= 86400000; }
  return count;
}
function partStat(p) {
  const ids = qidsOfPart(p);
  let solved = 0, n = 0, c = 0;
  ids.forEach(id => { const a = Store.data.attempts[id]; if (a) { solved++; n += a.n; c += a.c; } });
  return { total: ids.length, solved, acc: n ? Math.round(c / n * 100) : null };
}
function userName() { return (Store.data.settings.userName || '').trim() || '학습자'; }
// Today's Quote: 날짜마다 1,000개 중 하나 (같은 날엔 같은 명언)
function todaysQuote() {
  const Qs = window.TOEIC_QUOTES, QA = window.TOEIC_QUOTE_AUTHORS;
  if (!Qs || !Qs.length) return '';
  const d = new Date(), day = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
  const [text, ai] = Qs[(day * 7) % Qs.length], [en, ko, bio] = QA[ai];
  return `<section class="card quote-card">
      <div class="quote-head"><span class="quote-label">💬 Today's Quote</span><span class="muted small">${cheer()}</span></div>
      <p class="quote-line en">“${esc(text)}” <span class="quote-by">by ${esc(en)}</span></p>
      <p class="quote-bio small"><b>${esc(ko)}</b>: ${esc(bio)}</p>
    </section>`;
}
// 명언 한 줄 맞추기: 넘치면 글자를 줄여 한 줄에 들어가게
function fitQuote() {
  const el = document.querySelector('.quote-line'); if (!el) return;
  el.style.fontSize = '';
  let fs = parseFloat(getComputedStyle(el).fontSize);
  const min = innerWidth <= 800 ? 999 : 11;  // 폰(800px 이하)은 글자를 줄이지 않고 줄바꿈
  while (el.scrollWidth > el.clientWidth && fs > min) { fs -= 0.5; el.style.fontSize = fs + 'px'; }
  el.classList.toggle('wrap', el.scrollWidth > el.clientWidth);
}
window.addEventListener('resize', fitQuote);
function cheer() {
  const list = ['오늘도 한 문제씩, 꾸준함이 점수를 만듭니다!', '틀린 문제가 곧 실력이 됩니다 💪', '10분만 집중해봐요!', '어제의 나보다 한 문제 더!', '목표 점수까지 화이팅! 🔥'];
  return list[new Date().getDate() % list.length];
}

/* ---------- 라우터 ---------- */
const Views = {};
const NAV_MAP = { setup: 'reading', session: 'reading', result: 'reading', flash: 'words', vocab: 'words', wordquiz: 'words', wordresult: 'words' };
let timerId = null;
function currentRoute() { return location.hash.replace(/^#\/?/, '').split('/')[0] || 'home'; }
function router() {
  clearInterval(timerId); timerId = null;
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  const name = Views[parts[0]] ? parts[0] : 'home';
  if (window.Listen) Listen.stop();
  let navKey = NAV_MAP[name] || name;
  if (['setup', 'session', 'result'].includes(name) && isListenPart(name === 'setup' ? +parts[1] : S && S.part)) navKey = 'listening';
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('active', a.dataset.nav === navKey));
  $view.innerHTML = '';
  Views[name](parts[1]);
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => { if (window.Sound) Sound.beep(); router(); });

/* ============================================================
   홈
   ============================================================ */
Views.home = () => {
  const d = Store.data;
  const todayN = (d.daily[today()] || { n: 0 }).n;
  const goal = d.settings.goal;
  const pct = Math.min(100, Math.round(todayN / goal * 100));
  const wrongN = d.wrong.filter(id => Q[id]).length;
  const wd = getWordDay(), wDone = wd.ids.filter(id => id in wd.results).length;
  $view.innerHTML = `
    <header class="page-head"><h1>안녕하세요, ${esc(userName())}님 👋</h1>
      <button class="btn ghost small mobile-only" data-act="nav" data-arg="#/settings">⚙️ 설정 (테마·글꼴·백업)</button></header>
    ${isIOS && !isStandalone && !Store.data.settings.iosTipHidden ? `<section class="card ios-tip">
      <div class="label-row"><b>📱 아이폰에 앱으로 설치하기</b><button class="btn ghost small" data-act="hideIosTip">닫기</button></div>
      <ol class="small"><li><b>Safari</b>로 이 페이지를 열어 주세요 (크롬 앱에서는 안 될 수 있어요)</li>
        <li>화면 아래 <b>공유 버튼(□↑)</b>을 누르고</li><li><b>'홈 화면에 추가'</b> → <b>추가</b>를 누르면 끝!</li></ol>
      <p class="small muted">홈 화면의 아이콘으로 열면 주소창 없이 앱처럼 쓰이고, 인터넷 없이도 열려요. 소리가 안 나면 측면 무음 스위치를 확인해 주세요.</p>
    </section>` : ''}
    ${todaysQuote()}
    <section class="grid3 home-stats">
      <div class="card stat"><div class="label">오늘 푼 문제</div><div class="big">${todayN}<small> / ${goal}</small></div>
        <div class="bar"><i style="width:${pct}%"></i></div>${todayN >= goal ? '<div class="ok-text">🎉 오늘 목표 달성!</div>' : ''}</div>
      <div class="card stat"><div class="label">연속 학습</div><div class="big">${streak()}<small>일</small></div></div>
      <div class="card stat"><div class="label">전체 정답률</div><div class="big">${overallAcc()}<small>%</small></div></div>
    </section>
    <h2>바로 시작</h2>
    <section class="grid2 home-quick">
      <button class="card action" data-act="quick" data-arg="p5"><span class="ico">✏️</span><b>Part 5 · 10문제</b><span>가볍게 문법·어휘 연습</span></button>
      <button class="card action" data-act="quick" data-arg="mock"><span class="ico">⏱️</span><b>미니 모의고사</b><span>Part 5·6·7 섞어서 실전처럼</span></button>
      <button class="card action" data-act="quick" data-arg="wrong" ${wrongN ? '' : 'disabled'}><span class="ico">❌</span><b>오답 복습</b><span>${wrongN ? wrongN + '문제 남음' : '오답이 없어요'}</span></button>
      <button class="card action" data-act="nav" data-arg="#/words"><span class="ico">🔤</span><b>오늘의 단어 · ${WORD_LEVELS[Store.data.wordSettings.level]}</b><span>${wDone >= wd.ids.length && wd.ids.length ? '🎉 오늘 완료!' : `${wDone} / ${wd.ids.length}개 학습`}</span></button>
    </section>
    <section class="grid2 home-quick"><button class="card action full-row" data-act="quick" data-arg="p2"><span class="ico">🎧</span><b>리스닝 Part 2 · 10문제</b><span>질문을 듣고 알맞은 응답 고르기</span></button></section>`;
  fitQuote();
};

/* ============================================================
   리딩 메뉴
   ============================================================ */
Views.reading = () => {
  const cards = [5, 6, 7].map(p => {
    const info = PART_INFO[p], st = partStat(p);
    const prog = st.total ? Math.round(st.solved / st.total * 100) : 0;
    return `<button class="card part" data-act="setup" data-arg="${p}">
      <div class="part-top"><span class="ico">${info.icon}</span><span class="badge">${info.name}</span></div>
      <b>${info.title}</b><span class="muted">${info.desc}</span>
      <div class="bar"><i style="width:${prog}%"></i></div>
      <span class="small muted">${st.solved} / ${st.total}문제 풀이 · 정답률 ${st.acc == null ? '-' : st.acc + '%'}</span>
    </button>`;
  }).join('');
  $view.innerHTML = `
    <header class="page-head"><h1>📖 리딩</h1><p class="muted">파트를 골라 연습하세요. 연습 모드는 바로 해설이, 실전 모드는 끝나고 채점됩니다.</p></header>
    <section class="grid3">${cards}</section>
    <h2>실전 연습</h2>
    <section class="grid2">
      <button class="card action" data-act="quick" data-arg="mock"><span class="ico">⏱️</span><b>미니 모의고사</b><span>Part 5 10문제 + Part 6 1지문 + Part 7 2지문 · 타이머</span></button>
      <button class="card action" data-act="quick" data-arg="wrong"><span class="ico">❌</span><b>오답만 다시 풀기</b><span>틀린 문제를 맞힐 때까지</span></button>
    </section>`;
};

/* ---------- 세션 설정 ---------- */
Views.setup = arg => {
  const p = +arg;
  if (!PART_INFO[p]) return go('#/reading');
  const info = PART_INFO[p];
  const pool = poolSets(p), total = pool.reduce((n, s) => n + s.questions.length, 0), left = pool.reduce((n, s) => n + setLeft(s).length, 0);
  const counts = p === 1 ? [['6', '6문제'], ['10', '10문제'], ['all', '전체']]
    : p === 5 || p === 2
    ? [['10', '10문제'], ['20', '20문제'], ['all', '전체']]
    : info.unit ? [['3', `${info.unit} 3개`], ['5', `${info.unit} 5개`], ['all', `전체 ${info.unit}`]]
    : [['1', '지문 1개'], ['2', '지문 2개'], ['all', '전체 지문']];
  $view.innerHTML = `
    <header class="page-head"><h1>${info.icon} ${info.name} · ${info.title}</h1><p class="muted">${info.desc}</p></header>
    <section class="card form">
      <div class="field"><div class="label">문제 수</div>
        <div class="seg">${counts.map(([v, t], i) => `<label><input type="radio" name="cnt" value="${v}" ${i === 0 ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>
      </div>
      <div class="field"><div class="label">모드</div>
        <div class="seg">
          <label><input type="radio" name="mode" value="practice" checked><span>📘 연습 모드<small>한 문제마다 정답·해설</small></span></label>
          <label><input type="radio" name="mode" value="test"><span>⏱️ 실전 모드<small>타이머 · 끝나고 채점</small></span></label>
        </div>
      </div>
      <p class="small muted">🔄 이번 바퀴에 남은 문제 <b>${left || total} / ${total}</b> · 다 풀 때까지 같은 문제가 다시 나오지 않아요. 남은 수가 더 적으면 남은 만큼만 나옵니다. ('전체'는 처음부터 모두)</p>
      ${info.listen && LC_PACKS.length ? `<p class="small muted">📦 문제 묶음: <b>${LC_PACKS[curPack()].name}</b> (리스닝 메뉴에서 바꿀 수 있어요)</p>` : ''}
      ${info.listen ? '<p class="small muted">🔊 소리를 켜 주세요. 기기에 있는 영어 목소리로 읽어 줍니다. (연습 모드: 정답 확인 후 대본·해석 공개)</p>' : ''}
      <button class="btn primary big" data-act="start" data-arg="${p}">시작하기 →</button>
    </section>`;
};

/* ---------- 출제: 한 바퀴(전체 문제) 동안 중복 없이 ----------
   - 이번 바퀴에 안 푼 문제만 무작위로 냄. 지문을 풀다 말았으면 남은 문제만 이어서 냄
   - 남은 문제가 고른 수보다 적으면 남은 만큼만 내고 바퀴를 끝냄 (섞어서 채우지 않음)
   - 다 풀었으면 새 바퀴. 최근에 푼 문제일수록 뒤쪽에 나오게 해서 바로 다시 나오지 않음
   - fill: 미니 모의고사처럼 문제 수를 꼭 채울 때만, 푼 지 오래된 문제로 채움 */
const poolSets = part => Object.values(SETS).filter(s => s.part === part && (!isListenPart(part) || packOf(s) === curPack()));
const setLeft = s => s.questions.map(q => q.id).filter(id => !Store.data.round[id]);
const lastAt = s => Math.max(...s.questions.map(q => (Store.data.attempts[q.id] || { at: 0 }).at || 0));
function pickQids(part, count, fill) {
  const sets = poolSets(part), ids = s => s.questions.map(q => q.id);
  if (count === 'all') return shuffle(sets).flatMap(ids);
  let fresh = shuffle(sets.filter(s => setLeft(s).length));
  if (!fresh.length) {
    Store.startRound(sets.flatMap(ids));
    const old = sets.slice().sort((a, b) => lastAt(a) - lastAt(b)), cut = Math.ceil(old.length * 0.6);
    fresh = [...shuffle(old.slice(0, cut)), ...shuffle(old.slice(cut))];
  }
  const out = fresh.slice(0, +count).flatMap(setLeft);
  if (fill && fresh.length < +count) {
    const rest = sets.filter(s => !fresh.includes(s)).sort((a, b) => lastAt(a) - lastAt(b));
    out.push(...rest.slice(0, +count - fresh.length).flatMap(ids));
  }
  return out;
}

/* ============================================================
   문제 풀이 세션
   ============================================================ */
let S = null;  // 현재 세션

function startSession({ title, part, qids, mode }) {
  if (!qids.length) { alert('풀 문제가 없습니다.'); return; }
  S = {
    title, part, mode, qids, idx: 0, picks: {}, checked: {}, startAt: Date.now(), done: false,
    limit: qids.reduce((s, id) => s + PART_INFO[Q[id].part].sec, 0),
  };
  go('#/session');
}
const curId = () => S.qids[S.idx];

Views.session = () => {
  if (!S) return go('#/reading');
  if (S.done) return go('#/result');
  renderSession();
  timerId = setInterval(updateTimer, 1000);
};

function renderPassage(set, q) {
  return esc(set.passage).replace(/\[\[(\d+)\]\]/g, (m, n) =>
    `<span class="blank ${q && q.blank == n ? 'current' : ''}">(${n}) ________</span>`);
}

function vocabChips(vocab, src) {
  if (!vocab || !vocab.length) return '';
  return `<div class="chips"><span class="small muted">단어장에 추가:</span>${vocab.map(([w, m]) => {
    const has = Store.hasVocab(w);
    return `<button class="chip ${has ? 'on' : ''}" data-act="addvocab" data-arg="${esc(w)}|${esc(m)}|${esc(src || '')}">${has ? '✓' : '+'} ${esc(w)} <small>${esc(m)}</small></button>`;
  }).join('')}</div>`;
}

function explainBox(q, pick) {
  const ok = pick === q.answer;
  const set = SETS[q.setId];
  return `<div class="explain ${ok ? 'ok' : 'no'}">
    <div class="verdict">${ok ? '⭕ 정답입니다!' : (pick == null ? '⚪ 풀지 않은 문제 · 정답은 (' + LETTERS[q.answer] + ')' : '❌ 아쉬워요! 정답은 (' + LETTERS[q.answer] + ')')}</div>
    ${q.type ? `<span class="tag">${esc(q.type)}</span>` : ''}
    <p>${esc(q.explain)}</p>
    ${q.ko && !isListenPart(q.part) ? `<p class="ko">🇰🇷 ${esc(q.ko)}</p>` : ''}
    ${set.ko ? `<details><summary>지문 해석 보기</summary><p class="ko pre">${esc(set.ko)}</p></details>` : ''}
    ${vocabChips(q.vocab, q.id)}
  </div>`;
}

function renderSession() {
  const id = curId(), q = Q[id], set = SETS[q.setId];
  const test = S.mode === 'test', n = S.qids.length;
  // 실전 모드 리스닝: 각 파트 첫 문제 전에 시험장처럼 안내(Directions)
  S.onDir = false;
  if (test && isListenPart(q.part) && !(S.dirDone || {})[q.part]) return renderDirections(q);
  const checked = S.checked[id], pick = S.picks[id];
  const answered = Object.keys(test ? S.picks : S.checked).length;

  const listen = isListenPart(q.part), reveal = listen && !test && checked;
  const hideChoices = listen && q.part <= 2;   // Part 1·2 는 보기도 소리로만   // Part 2 는 보기도 소리로만 (Part 3·4 는 문제·보기가 글로 보임)
  // Part 3·4 대본은 그 대화의 문제를 모두 푼 뒤에 공개 (먼저 보이면 나머지 답이 보이니까)
  const setDone = !test && set.questions.every(x => S.checked[x.id] || !S.qids.includes(x.id));
  const choices = q.choices.map((c, i) => {
    let cls = 'choice';
    if (!test && checked) { if (i === q.answer) cls += ' correct'; else if (i === pick) cls += ' wrong'; }
    else if (pick === i) cls += ' picked';
    const label = hideChoices && !reveal ? `<span class="muted">${q.part === 1 ? '문장' : '응답'} (${LETTERS[i]})</span>` : `<span>${esc(c)}</span>`;
    return `<button class="${cls}" data-act="pick" data-arg="${i}" ${!test && checked ? 'disabled' : ''}><span class="letter">${LETTERS[i]}</span>${label}</button>`;
  }).join('');

  const passage = set.passage
    ? `<article class="card passage">${set.title ? `<div class="passage-title">${esc(set.title)}</div>` : ''}<div class="passage-body">${renderPassage(set, q)}</div></article>`
    : '';

  let nav;
  if (test) {
    nav = `<div class="row">
        <button class="btn" data-act="prev" ${S.idx === 0 ? 'disabled' : ''}>← 이전</button>
        ${S.idx < n - 1 ? '<button class="btn primary" data-act="next">다음 →</button>' : '<button class="btn primary" data-act="submit">제출하기 ✔</button>'}
      </div>
      <div class="qgrid">${S.qids.map((x, i) => `<button class="${i === S.idx ? 'cur' : ''} ${S.picks[x] != null ? 'done' : ''}" data-act="goto" data-arg="${i}">${i + 1}</button>`).join('')}</div>
      ${S.idx < n - 1 ? '<button class="btn ghost small" data-act="submit">답안 제출하기</button>' : ''}`;
  } else {
    nav = checked
      ? `<button class="btn primary" data-act="next">${S.idx < n - 1 ? '다음 문제 →' : '결과 보기 ✔'}</button> <span class="small muted">Enter</span>`
      : `<p class="small muted">보기를 클릭하거나 키보드 <kbd>1</kbd>~<kbd>4</kbd> 또는 <kbd>A</kbd>~<kbd>D</kbd>를 누르세요.</p>`;
  }

  $view.innerHTML = `
    <div class="session-head">
      <div><b>${esc(S.title)}</b> <span class="pill">${test ? '실전 모드' : '연습 모드'}</span></div>
      <div class="timer" data-timer></div>
      <button class="btn ghost small" data-act="quit">그만하기</button>
    </div>
    <div class="bar thin"><i style="width:${answered / n * 100}%"></i></div>
    <div class="${passage ? 'split' : 'single'}">
      ${passage}
      <section class="card qpanel">
        <div class="qnum">${PART_INFO[q.part].name} · 문제 ${S.idx + 1} / ${n}</div>
        ${!listen ? `<div class="qtext">${esc(q.q)}</div>` : q.part <= 2 ? listenBox(q, reveal) : talkBox(set, q, setDone, checked && !test)}
        <div class="choices">${choices}</div>
        ${!test && checked ? explainBox(q, pick) : ''}
        <div class="qnav">${nav}</div>
      </section>
    </div>`;
  updateTimer();
  // 리스닝: 새 문제로 넘어오면 자동 재생 (같은 문제를 다시 그릴 때는 재생 안 함)
  // (Part 3·4 는 같은 대화의 다음 문제로 넘어갈 때 다시 재생하지 않음)
  const playKey = q.part <= 2 ? id : q.setId;
  if (listen && S.playedId !== playKey) { S.playedId = playKey; playFor(q); }
  const cur = document.querySelector('.blank.current');
  if (cur) cur.scrollIntoView({ block: 'nearest' });
}

/* ---------- 설정: 리스닝 목소리 고르기 (기기에 있는 영어 목소리, 좋은 것부터) ---------- */
function fillVoiceSelect() {
  const sel = document.getElementById('listenVoice'); if (!sel || !window.Listen) return;
  const cur = Store.data.settings.listenVoice || '';
  const list = Listen.voices();
  sel.innerHTML = `<option value="">자동 (가장 좋은 목소리)</option>` + list.map(v =>
    `<option value="${esc(v.voiceURI)}" ${v.voiceURI === cur ? 'selected' : ''}>${esc(v.name)} · ${esc(v.lang)}</option>`).join('');
}
if ('speechSynthesis' in window) speechSynthesis.addEventListener('voiceschanged', fillVoiceSelect);

/* ---------- 실전 모드 리스닝 안내(Directions) ---------- */
function renderDirections(q) {
  S.onDir = true;
  const D = window.TOEIC_LC_DIR || {}, p = q.part;
  const withIntro = !Object.keys(S.dirDone || {}).length;    // 이 세션의 첫 리스닝 파트면 전체 안내도
  // 영어 안내문은 단어마다 <span> — 읽는 단어를 실시간으로 표시 (data/listen_timing.js)
  const words = (k, text) => text.split(' ').map((w, i) => `<span class="rw" data-k="dir-${k === 'intro' ? 'intro' : 'p' + k}" data-i="${i}">${esc(w)}</span>`).join(' ');
  const block = k => D[k] ? `<p class="dir-en">${words(k, D[k].en)}</p><p class="ko small">${esc(D[k].ko)}</p>` : '';
  $view.innerHTML = `
    <div class="session-head">
      <div><b>${esc(S.title)}</b> <span class="pill">실전 모드</span></div>
      <div class="timer" data-timer></div>
      <button class="btn ghost small" data-act="quit">그만하기</button>
    </div>
    <section class="card directions">
      <div class="qnum">📢 ${PART_INFO[p].name} · ${PART_INFO[p].title} — 안내 (Directions)</div>
      <p class="small muted">실제 시험장에서는 문제 전에 이 안내가 방송으로 나옵니다. 안내가 끝나면 문제가 시작돼요.</p>
      ${withIntro ? block('intro') : ''}
      ${block(p)}
      <div class="listen-ctrl">
        <button class="btn" data-act="ldir">${dirBtnLabel()}</button>
        <button class="btn ghost" data-act="ldirRestart">⏮ 처음부터</button>
        <button class="btn primary" data-act="dirgo">문제 시작 → <kbd>Enter</kbd></button>
      </div>
    </section>`;
  updateTimer();
  const dkey = 'dir' + p;
  if (S.playedId !== dkey) { S.playedId = dkey; S.dirIntro = withIntro; Listen.directions(p, withIntro); }
}

/* ---------- 리스닝: 재생 버튼 · 속도 · (정답 후) 대본 ---------- */
const RATES = [[0.8, '0.8배'], [1, '1.0배'], [1.2, '1.2배']];
function listenBox(q, reveal) {
  const r = Store.data.settings.listenRate || 1;
  return `<div class="listen-box">
    <div class="listen-guide">🎧 ${q.part === 1 ? '사진을 보고 문장 4개를 들은 뒤, 사진을 가장 잘 묘사한 것을 고르세요.' : '질문과 응답 3개를 듣고 가장 알맞은 응답을 고르세요.'}</div>
    ${q.img ? `<img class="p1-img" src="${esc(q.img)}" alt="Part 1 사진">` : ''}
    <div class="listen-ctrl">
      <span class="play-btns"><button class="btn primary" data-act="lplay">${dirBtnLabel()}</button><button class="btn ghost" data-act="lrestart" title="처음부터">⏮ 처음부터</button></span>
      <div class="tabs small-tabs">${RATES.map(([v, t]) => `<button class="${v === r ? 'on' : ''}" data-act="lrate" data-arg="${v}">${t}</button>`).join('')}</div>
    </div>
    ${reveal ? scriptPanel(q) : ''}
  </div>`;
}
function ctrlRow() {
  const r = Store.data.settings.listenRate || 1;
  return `<div class="listen-ctrl">
      <span class="play-btns"><button class="btn primary" data-act="lplay">${dirBtnLabel()}</button><button class="btn ghost" data-act="lrestart" title="처음부터">⏮ 처음부터</button></span>
      <div class="tabs small-tabs">${RATES.map(([v, t]) => `<button class="${v === r ? 'on' : ''}" data-act="lrate" data-arg="${v}">${t}</button>`).join('')}</div>
    </div>`;
}
function graphicTable(g) {
  if (!g) return '';
  return `<div class="graphic"><div class="graphic-title">${esc(g.title)}</div><table class="tbl">${g.rows.map((r, i) =>
    `<tr>${r.map(c => i === 0 ? `<th>${esc(c)}</th>` : `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>`;
}
const SPK = { W: '여자', M: '남자', W2: '여자 2', M2: '남자 2' };
/* ---------- 대본 상자: 재생 · 멈춤 · 다시 듣기 + 지금 읽는 줄 표시 + 줄 누르면 그 부분부터 ----------
   줄 시간표 = data/line_timing.js (TOEIC_LINES[음성키]) */
const audioKey = q => (q.part <= 2 ? q.id : q.setId && SETS[q.setId].id);
const scriptBtnLabel = qid => (qid === lastQ ? ({ playing: '⏸ 멈춤', paused: '▶ 이어 듣기', idle: '▶ 재생' })[Listen.state()] : '▶ 재생');
function scriptPanel(q) {
  const set = SETS[q.setId], key = audioKey(q);
  const qid = q.part <= 2 ? q.id : set.questions[0].id;   // Part 3·4 는 세트 전체가 한 음성
  const lines = q.part === 1 ? q.choices.map((c, i) => [`(${LETTERS[i]})`, c, (q.choicesKo || [])[i], i === q.answer])
    : q.part === 2 ? [['Q.', q.q, q.ko, false]].concat(q.choices.map((c, i) => [`(${LETTERS[i]})`, c, (q.choicesKo || [])[i], i === q.answer]))
    : set.script.map(([who, t], i) => [(SPK[who] || who) + ':', t, (set.ko || [])[i], false]);
  return `<div class="script">
    <div class="script-head"><span class="small muted">📜 대본${q.part >= 3 && set.title ? ' · ' + esc(set.title) : ''}</span>
      <span class="play-btns"><button class="btn small" data-act="lsplay" data-arg="${qid}">${scriptBtnLabel(qid)}</button><button class="btn ghost small" data-act="lsrestart" data-arg="${qid}">⏮ 다시 듣기</button></span></div>
    <div class="small muted script-tip">줄을 누르면 그 부분부터 들려줘요</div>
    ${lines.map(([lab, t, ko, ans], i) => `<div class="script-a sl ${ans ? 'ans' : ''}" data-k="${key}" data-l="${i}" data-act="lseek" data-arg="${qid}|${i}"><b>${esc(lab)}</b> ${esc(t)}<div class="ko small">${esc(ko || '')}</div></div>`).join('')}
  </div>`;
}
// Part 3·4: 재생 버튼 · 표(있으면) · 문제 글 · (모두 풀면) 대본
function talkBox(set, q, setDone, showKo) {
  const no = set.questions.indexOf(q) + 1;
  return `<div class="listen-box">
    <div class="listen-guide">🎧 ${q.part === 3 ? '대화' : '담화'}를 듣고 문제에 답하세요. <span class="muted small">(이 ${q.part === 3 ? '대화' : '담화'}의 ${no} / ${set.questions.length}번째 문제)</span></div>
    ${ctrlRow()}
    ${graphicTable(set.graphic)}
    ${setDone ? scriptPanel(q) : ''}
  </div>
  <div class="qtext">${esc(q.q)}${showKo && q.ko ? `<div class="ko small">${esc(q.ko)}</div>` : ''}</div>`;
}
const dirBtnLabel = () => ({ playing: '⏸ 멈추기', paused: '▶ 이어 듣기', idle: '▶ 다시 듣기' })[Listen.state()];
if (window.Listen) Listen.onChange(() => { const d = document.querySelector('[data-act="ldir"]'); if (d) d.textContent = dirBtnLabel(); });
// 대본에서 지금 읽는 줄 표시 (줄 사이 쉼에서도 직전 줄 유지, 끝나면 해제)
let lineEl = null;
if (window.Listen) Listen.onTick((key, t) => {
  const T = (window.TOEIC_LINES || {})[key];
  let el = null;
  if (T && t >= 0 && t <= T[T.length - 1][1] + 0.6) {
    let i = -1;
    T.forEach(([a], k) => { if (t >= a - 0.15) i = k; });
    if (i >= 0) el = document.querySelector(`.sl[data-k="${key}"][data-l="${i}"]`);
  }
  if (el === lineEl) return;
  if (lineEl) lineEl.classList.remove('playing-line');
  lineEl = el;
  if (el) {
    el.classList.add('playing-line');
    const r = el.getBoundingClientRect();
    if (r.top < 60 || r.bottom > innerHeight - 90) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
});
// 읽는 단어 표시: 지금 읽는 단어 하나만 강조, 지나가면 원래대로
let readingEl = null;
if (window.Listen) Listen.onTick((key, t) => {
  const T = (window.TOEIC_TIMING || {})[key];
  let el = null;
  if (T && t >= 0) {
    const i = T.findIndex(([a, b]) => t >= a && t < b);
    if (i >= 0) el = document.querySelector(`.rw[data-k="${key}"][data-i="${i}"]`);
  }
  if (el === readingEl) return;
  if (readingEl) readingEl.classList.remove('reading');
  readingEl = el;
  if (el) {
    el.classList.add('reading');
    const r = el.getBoundingClientRect();   // 화면 밖이면 보이도록 스크롤
    if (r.top < 60 || r.bottom > innerHeight - 90) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
});
if (window.Listen) Listen.onChange(() => {
  const b = document.querySelector('[data-act="lplay"]'); if (b) b.textContent = dirBtnLabel();
  // 결과 화면의 문제별 듣기 버튼: 지금 듣는 문제만 멈추기/이어 듣기 표시
  document.querySelectorAll('[data-act="lsplay"]').forEach(x => { x.textContent = scriptBtnLabel(x.dataset.arg); });
  document.querySelectorAll('[data-act="lplayq"]').forEach(x => {
    x.textContent = x.dataset.arg === lastQ && Listen.state() !== 'idle' ? (Listen.state() === 'playing' ? '⏸ 멈추기' : '▶ 이어 듣기') : '🔊 듣기';
  });
});

function updateTimer() {
  const el = document.querySelector('[data-timer]');
  if (!el || !S) return;
  const elapsed = (Date.now() - S.startAt) / 1000;
  if (S.mode === 'test') {
    const remain = S.limit - elapsed;
    el.textContent = remain >= 0 ? '⏱ 남은 시간 ' + fmtTime(remain) : '⏰ 시간 초과 ' + fmtTime(-remain);
    el.classList.toggle('over', remain < 0);
  } else {
    el.textContent = '⏱ ' + fmtTime(elapsed);
  }
}

function finishSession() {
  if (S.mode === 'test') S.qids.forEach(id => Store.recordAnswer(id, S.picks[id] === Q[id].answer, S.picks[id]));
  S.correct = S.qids.filter(id => S.picks[id] === Q[id].answer).length;
  S.done = true; S.endAt = Date.now();
  Store.addHistory({ at: S.endAt, title: S.title, mode: S.mode, total: S.qids.length, correct: S.correct, sec: Math.round((S.endAt - S.startAt) / 1000) });
  go('#/result');
}

/* ---------- 결과 ---------- */
Views.result = () => {
  if (!S || !S.done) return go('#/reading');
  const n = S.qids.length, c = S.correct, pct = Math.round(c / n * 100);
  const sec = Math.round((S.endAt - S.startAt) / 1000);
  const wrongIds = S.qids.filter(id => S.picks[id] !== Q[id].answer);
  const msg = pct >= 90 ? '훌륭해요! 🎉' : pct >= 70 ? '잘했어요! 👍' : pct >= 50 ? '조금만 더! 💪' : '오답노트로 복습해봐요 📚';
  const rows = S.qids.map((id, i) => {
    const q = Q[id], set = SETS[q.setId], p = S.picks[id], ok = p === q.answer;
    return `<details class="card review ${ok ? 'ok' : 'no'}">
      <summary><span>${ok ? '⭕' : '❌'}</span> <b>${i + 1}.</b> ${PART_INFO[q.part].name} <span class="muted small">내 답 ${p != null ? LETTERS[p] : '-'} · 정답 ${LETTERS[q.answer]}</span></summary>
      <div class="review-body">
        ${set.passage ? `<details><summary>지문 보기</summary><div class="passage-body">${renderPassage(set, q)}</div></details>` : ''}
        ${q.img ? `<img class="p1-img" src="${esc(q.img)}" alt="Part 1 사진">` : ''}
        <div class="qtext">${esc(q.q)}${isListenPart(q.part) && q.ko ? `<div class="ko small">${esc(q.ko)}</div>` : ''}</div>
        ${isListenPart(q.part) ? `<button class="btn ghost small" data-act="lplayq" data-arg="${q.id}">🔊 듣기</button>` : ''}
        ${set.script ? `<details><summary>대본 보기</summary>${graphicTable(set.graphic)}${scriptPanel(q)}</details>` : ''}
        ${q.part <= 2 && isListenPart(q.part) ? `<details><summary>대본 보기</summary>${scriptPanel(q)}</details>` : ''}
        <ol class="opts">${q.choices.map((ch, j) => `<li class="${j === q.answer ? 'ans' : j === p ? 'mine' : ''}">(${LETTERS[j]}) ${esc(ch)}</li>`).join('')}</ol>
        ${explainBox(q, p)}
      </div></details>`;
  }).join('');
  $view.innerHTML = `
    <header class="page-head"><h1>결과 · ${esc(S.title)}</h1></header>
    <section class="card result-top">
      <div class="score">${c}<small> / ${n}</small></div>
      <div><div class="big-msg">${msg}</div><div class="muted">정답률 ${pct}% · 걸린 시간 ${fmtTime(sec)}</div></div>
    </section>
    <div class="row wrap">
      ${wrongIds.length ? `<button class="btn primary" data-act="retrySession">❌ 틀린 ${wrongIds.length}문제 다시 풀기</button>` : ''}
      ${S.part ? `<button class="btn" data-act="setup" data-arg="${S.part}">같은 파트 더 풀기</button>` : ''}
      ${isListenPart(S.part) ? '<button class="btn" data-act="nav" data-arg="#/listening">리스닝 메뉴</button>' : '<button class="btn" data-act="nav" data-arg="#/reading">리딩 메뉴</button>'}
    </div>
    <h2>문제별 해설 <span class="small muted">(눌러서 펼치기)</span></h2>
    ${rows}`;
};

/* ============================================================
   오답노트
   ============================================================ */
Views.wrong = () => {
  const ids = Store.data.wrong.filter(id => Q[id]);
  if (!ids.length) {
    $view.innerHTML = `<header class="page-head"><h1>❌ 오답노트</h1></header>
      <section class="card empty">오답이 없어요 🎉<br><span class="muted">문제를 틀리면 자동으로 여기에 모이고, 다시 맞히면 사라집니다.</span></section>`;
    return;
  }
  const groups = [1, 2, 3, 4, 5, 6, 7].map(p => {
    const list = ids.filter(id => Q[id].part === p);
    if (!list.length) return '';
    return `<h2>${PART_INFO[p].name} · ${PART_INFO[p].title} <span class="muted small">${list.length}문제</span>
        <button class="btn small" data-act="retryWrong" data-arg="${p}">이 파트만 다시 풀기</button></h2>
      ${list.map(id => {
        const q = Q[id], set = SETS[q.setId], a = Store.data.attempts[id] || { n: 0, c: 0 };
        return `<div class="card wrong-row">
          <div class="grow">${set.title ? `<div class="small muted">${esc(set.title)}</div>` : ''}<div>${esc(q.q)}</div>
          <div class="small muted">${q.type ? esc(q.type) + ' · ' : ''}${a.n}번 풀어 ${a.c}번 맞힘</div></div>
          <button class="btn ghost small" data-act="removeWrong" data-arg="${id}" title="오답노트에서 빼기">빼기</button>
        </div>`;
      }).join('')}`;
  }).join('');
  $view.innerHTML = `
    <header class="page-head"><h1>❌ 오답노트</h1><p class="muted">틀린 문제 ${ids.length}개 · 다시 풀어서 맞히면 자동으로 빠집니다.</p></header>
    <button class="btn primary big" data-act="retryWrong" data-arg="all">오답 전체 다시 풀기 →</button>
    ${groups}`;
};

/* ============================================================
   단어장
   ============================================================ */
let vocabFilter = 'learning';
Views.vocab = () => {
  const all = Store.data.vocab;
  const learning = all.filter(v => !v.known);
  const list = vocabFilter === 'learning' ? learning : vocabFilter === 'known' ? all.filter(v => v.known) : all;
  const ko2en = Store.data.settings.vocabDir === 'ko2en';   // 목록 배열: 영→한 / 한→영
  $view.innerHTML = `
    <button class="btn ghost small" data-act="nav" data-arg="#/words">← 단어 외우기</button>
    <header class="page-head"><h1>📒 내 단어장</h1><p class="muted">해설 화면의 단어 버튼을 누르거나 직접 추가하세요.</p></header>
    <section class="card form-inline">
      <input id="vw" placeholder="영어 단어 (예: deadline)" autocomplete="off">
      <input id="vm" placeholder="뜻 (예: 마감일)" autocomplete="off">
      <button class="btn primary" data-act="vadd">추가</button>
    </section>
    <div class="row wrap">
      <div class="tabs">
        <button class="${vocabFilter === 'learning' ? 'on' : ''}" data-act="vfilter" data-arg="learning">외우는 중 ${learning.length}</button>
        <button class="${vocabFilter === 'known' ? 'on' : ''}" data-act="vfilter" data-arg="known">외웠음 ${all.length - learning.length}</button>
        <button class="${vocabFilter === 'all' ? 'on' : ''}" data-act="vfilter" data-arg="all">전체 ${all.length}</button>
      </div>
      <div class="tabs">
        <button class="${ko2en ? '' : 'on'}" data-act="vdir" data-arg="en2ko">영 → 한</button>
        <button class="${ko2en ? 'on' : ''}" data-act="vdir" data-arg="ko2en">한 → 영</button>
      </div>
      <button class="btn primary" data-act="nav" data-arg="#/flash" ${all.length ? '' : 'disabled'}>🃏 플래시카드 시작</button>
    </div>
    ${list.length ? `<div class="vocab-list">${list.map(v => `
      <div class="card vocab-row ${v.known ? 'known' : ''}">
        ${ko2en ? `<b>${esc(v.m)}</b><span class="grow">${esc(v.w)}</span>` : `<b>${esc(v.w)}</b><span class="grow">${esc(v.m)}</span>`}
        <button class="btn small" data-act="vknown" data-arg="${v.id}">${v.known ? '↩ 다시 외우기' : '✓ 외웠음'}</button>
        <button class="btn ghost small" data-act="vdel" data-arg="${v.id}" title="삭제">🗑</button>
      </div>`).join('')}</div>`
      : '<section class="card empty">단어가 없어요.</section>'}`;
};

/* ---------- 플래시카드 ---------- */
// 발음기호(data/word_ipa.js) — 사전에 없는 단어(직접 추가한 단어 등)는 빈칸
const ipaOf = w => (window.TOEIC_IPA || {})[String(w).toLowerCase().trim()] || '';
let F = null;
Views.flash = () => {
  const all = Store.data.vocab;
  if (!all.length) return go('#/vocab');
  const learning = all.filter(v => !v.known);
  F = { deck: shuffle(learning.length ? learning : all), i: 0, flipped: false, know: 0, dont: 0 };
  renderFlash();
};
function renderFlash() {
  if (F.i >= F.deck.length) {
    $view.innerHTML = `<header class="page-head"><h1>🃏 플래시카드 완료!</h1></header>
      <section class="card result-top"><div class="score">${F.know}<small> / ${F.deck.length}</small></div>
      <div><div class="big-msg">알아요 ${F.know} · 몰라요 ${F.dont}</div><div class="muted">'알아요' 단어는 '외웠음'으로 옮겨졌어요.</div></div></section>
      <div class="row"><button class="btn primary" data-act="nav" data-arg="#/flash">한 번 더</button><button class="btn" data-act="nav" data-arg="#/vocab">단어장으로</button></div>`;
    return;
  }
  const v = F.deck[F.i];
  const ipa = ipaOf(v.w);
  $view.innerHTML = `
    <div class="session-head"><b>🃏 플래시카드</b><span class="muted">${F.i + 1} / ${F.deck.length}</span><button class="btn ghost small" data-act="nav" data-arg="#/vocab">그만하기</button></div>
    <div class="flashcard ${F.flipped ? 'flipped' : ''}" data-act="flip" role="button" tabindex="0">
      <div class="fw">${esc(v.w)}</div>
      ${F.flipped
        ? `<div class="f-ipa">${ipa ? `<span>/${esc(ipa)}/</span>` : ''}<button class="speak sm" data-act="speak" data-arg="${esc(v.w)}" title="발음 듣기">🔊</button></div>
           <div class="fm">${esc(v.m)}</div>`
        : `<button class="btn f-listen" data-act="speak" data-arg="${esc(v.w)}">🔊 듣기</button>
           <div class="small muted">카드를 클릭(또는 Space)해서 뜻 보기</div>`}
    </div>
    <div class="row center">
      <button class="btn big" data-act="fdont">😅 몰라요 <kbd>←</kbd></button>
      <button class="btn primary big" data-act="fknow">😎 알아요 <kbd>→</kbd></button>
    </div>`;
}

/* ============================================================
   통계
   ============================================================ */
Views.stats = () => {
  const d = Store.data;
  let n = 0, c = 0;
  Object.values(d.attempts).forEach(a => { n += a.n; c += a.c; });
  const days = Object.keys(d.daily).length;

  const partBars = [1, 2, 3, 4, 5, 6, 7].map(p => {
    const st = partStat(p);
    return hbar(`${PART_INFO[p].name} ${PART_INFO[p].title}`, st.acc, `${st.solved}/${st.total}문제`);
  }).join('');

  const types = {};
  Object.entries(d.attempts).forEach(([id, a]) => {
    const q = Q[id]; if (!q || !q.type) return;
    const t = types[q.type] || (types[q.type] = { n: 0, c: 0 });
    t.n += a.n; t.c += a.c;
  });
  typeRows = Object.entries(types).map(([t, v]) => [t, Math.round(v.c / v.n * 100), v.n]);


  $view.innerHTML = `
    <header class="page-head"><h1>📊 통계</h1></header>
    <section class="grid4">
      <div class="card stat"><div class="label">총 풀이</div><div class="big">${n}<small>회</small></div></div>
      <div class="card stat"><div class="label">정답률</div><div class="big">${n ? Math.round(c / n * 100) : '-'}<small>%</small></div></div>
      <div class="card stat"><div class="label">공부한 날</div><div class="big">${days}<small>일</small></div></div>
      <div class="card stat"><div class="label">단어</div><div class="big">${d.vocab.length}<small>개</small></div></div>
    </section>
    <section class="grid2">
      ${recentCard()}
      <div class="card"><h3>파트별 정답률</h3>${partBars}</div>
    </section>
    ${typeCard()}
    ${histCard()}`;
};
/* ---------- 최근 풀이량: 1주일(막대) / 1개월(달력) + 날짜 누르면 정답·오답 ---------- */
let recentRange = 'week', recentDay = null;
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
function recentCard() {
  const d = Store.data, goal = d.settings.goal;
  const day = k => d.daily[k] || { n: 0, c: 0 };
  let body;
  if (recentRange === 'week') {
    const week = [];
    for (let i = 6; i >= 0; i--) { const t = Date.now() - i * 86400000, k = Store.dayKey(t); week.push({ k, label: DOW[new Date(t).getDay()], n: day(k).n }); }
    const max = Math.max(goal, ...week.map(w => w.n));
    body = `<div class="cols">${week.map(w => `<button class="col ${w.k === recentDay ? 'on' : ''}" data-act="rday" data-arg="${w.k}"><span class="small">${w.n || ''}</span><i style="height:${w.n / max * 100}%"></i><span class="small muted">${w.label}</span></button>`).join('')}</div>`;
  } else {
    // 이번 달 달력 (요일은 맨 윗줄)
    const now = new Date(), y = now.getFullYear(), m = now.getMonth();
    const first = new Date(y, m, 1).getDay(), last = new Date(y, m + 1, 0).getDate(), todayD = now.getDate();
    const keys = []; for (let i = 1; i <= last; i++) keys.push(Store.dayKey(new Date(y, m, i).getTime()));
    const max = Math.max(goal, ...keys.map(k => day(k).n));
    let cells = DOW.map((w, i) => `<div class="cal-dow ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</div>`).join('');
    for (let i = 0; i < first; i++) cells += '<div></div>';
    keys.forEach((k, i) => {
      const v = day(k), future = i + 1 > todayD;
      cells += future ? `<div class="cal-cell future"><span class="cal-date">${i + 1}</span></div>`
        : `<button class="cal-cell ${k === recentDay ? 'on' : ''}" data-act="rday" data-arg="${k}"><span class="cal-date">${i + 1}</span>
            <span class="cal-bar"><i style="height:${v.n / max * 100}%"></i></span><span class="cal-n">${v.n || ''}</span></button>`;
    });
    body = `<div class="cal-title small muted">${y}년 ${m + 1}월</div><div class="cal">${cells}</div>`;
  }
  return `<div class="card" id="recent"><div class="recent-head"><h3>최근 풀이량</h3>
      <div class="tabs small-tabs"><button class="${recentRange === 'week' ? 'on' : ''}" data-act="rrange" data-arg="week">1주일</button><button class="${recentRange === 'month' ? 'on' : ''}" data-act="rrange" data-arg="month">1개월</button></div></div>
    ${body}${recentDetail()}</div>`;
}
// 날짜를 눌렀을 때 아래 정답·오답 부분 (막대는 다시 그리지 않음)
function recentDetail() {
  const d = Store.data, goal = d.settings.goal, day = k => d.daily[k] || { n: 0, c: 0 };
  let detail = '<div class="small muted">막대를 누르면 그날의 정답·오답을 볼 수 있어요. · 하루 목표 ' + goal + '문제</div>';
  if (recentDay) {
    const v = day(recentDay), wrong = v.n - v.c, mx = Math.max(v.n, 1);
    const [yy, mm, dd] = recentDay.split('-').map(Number);
    detail = `<div class="day-detail"><div class="small"><b>${mm}월 ${dd}일 (${DOW[new Date(yy, mm - 1, dd).getDay()]})</b> · ${v.n}문제</div>
      <div class="dd-row"><span>정답</span><div class="dd-bar ok"><i style="width:${v.c / mx * 100}%"></i></div><b>${v.c}</b></div>
      <div class="dd-row"><span>오답</span><div class="dd-bar no"><i style="width:${wrong / mx * 100}%"></i></div><b>${wrong}</b></div></div>`;
  }
  return `<div id="recent-detail">${detail}</div>`;
}
/* ---------- 유형별 정답률: Top 5 + 정렬(▲ 높은 순 / ▼ 낮은 순) + 펼치기/접기 ---------- */
let typeRows = [], typeSort = 'down', typeOpen = false;
function typeCard() {
  const rows = typeRows.slice().sort((a, b) => typeSort === 'up' ? b[1] - a[1] || b[2] - a[2] : a[1] - b[1] || b[2] - a[2]);
  const shown = typeOpen ? rows : rows.slice(0, 5);
  const sortBtn = (k, t, tip) => `<button class="${typeSort === k ? 'on' : ''}" data-act="tsort" data-arg="${k}" title="${tip}">${t}</button>`;
  return `<section class="card" id="typecard"><div class="recent-head"><h3>유형별 정답률</h3>
      <div class="row-inline"><span class="small muted">달성률</span><div class="tabs small-tabs">${sortBtn('up', '▲', '높은 순')}${sortBtn('down', '▼', '낮은 순 (약점 먼저)')}</div></div></div>
    <div class="small muted" style="margin:4px 0 10px">${typeSort === 'up' ? '정답률 높은 순' : '정답률 낮은 순 = 약점'} · ${typeOpen ? `전체 ${rows.length}개` : 'Top 5'}</div>
    ${shown.length ? shown.map(([t, acc, cnt]) => hbar(t, acc, `${cnt}회`)).join('') : '<p class="muted">아직 기록이 없어요.</p>'}
    ${rows.length > 5 ? `<div class="fold-row"><button class="btn ghost small" data-act="topen">${typeOpen ? '접기 ▴' : `펼치기 ▾ (${rows.length - 5}개 더)`}</button></div>` : ''}
  </section>`;
}
/* ---------- 최근 학습 기록: 최근 5회 + 펼치기(나머지 전체) / 접기 ---------- */
let histOpen = false;
function histCard() {
  const all = Store.data.history.slice().reverse();
  const shown = histOpen ? all : all.slice(0, 5);
  const rows = shown.map(h => {
    const dt = new Date(h.at);
    return `<tr><td>${dt.getMonth() + 1}/${dt.getDate()} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}</td><td>${esc(h.title)}</td><td>${h.correct}/${h.total}</td><td>${fmtTime(h.sec)}</td></tr>`;
  }).join('');
  return `<section class="card" id="histcard"><h3>최근 학습 기록</h3>
    <div class="small muted" style="margin:-4px 0 10px">${histOpen ? `전체 ${all.length}회` : '최근 5회'}</div>
    ${rows ? `<table class="tbl"><thead><tr><th>시간</th><th>내용</th><th>점수</th><th>시간</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="muted">아직 기록이 없어요.</p>'}
    ${all.length > 5 ? `<div class="fold-row"><button class="btn ghost small" data-act="hopen">${histOpen ? '접기 ▴' : `펼치기 ▾ (${all.length - 5}개 더)`}</button></div>` : ''}
  </section>`;
}
function refreshTypes() { const el = document.getElementById('typecard'); if (el) el.outerHTML = typeCard(); }
function refreshRecent() { const el = document.getElementById('recent'); if (el) el.outerHTML = recentCard(); }

function hbar(label, acc, sub) {
  const cls = acc == null ? '' : acc >= 80 ? 'good' : acc >= 60 ? 'mid' : 'low';
  return `<div class="hbar"><div class="hbar-label"><span>${esc(label)}</span><span class="muted small">${acc == null ? '-' : acc + '%'} · ${sub}</span></div>
    <div class="bar ${cls}"><i style="width:${acc || 0}%"></i></div></div>`;
}

/* ============================================================
   리스닝 (2단계 예정) / 설정
   ============================================================ */
Views.listening = () => {
  const cards = LISTEN_PARTS.map(p => {
    if (!PART_INFO[p]) {
      const [ico, title, desc] = LISTEN_SOON[p];
      return `<div class="card part soon-part"><div class="part-top"><span class="ico">${ico}</span><span class="badge">Part ${p}</span></div>
        <b>${title}</b><span class="muted">${desc}</span><span class="small muted">🛠 준비 중</span></div>`;
    }
    const info = PART_INFO[p], st = partStatPack(p, curPack());
    const prog = st.total ? Math.round(st.solved / st.total * 100) : 0;
    return `<button class="card part" data-act="setup" data-arg="${p}">
      <div class="part-top"><span class="ico">${info.icon}</span><span class="badge">${info.name}</span></div>
      <b>${info.title}</b><span class="muted">${info.desc}</span>
      <div class="bar"><i style="width:${prog}%"></i></div>
      <span class="small muted">${st.solved} / ${st.total}문제 풀이 · 정답률 ${st.acc == null ? '-' : st.acc + '%'}</span>
    </button>`;
  }).join('');
  $view.innerHTML = `
    <header class="page-head"><h1>🎧 리스닝</h1><p class="muted">AI 음성(미국·영국 발음)으로 들려줍니다. 소리를 켜 주세요.</p></header>
    ${packCard()}
    <section class="grid2">${cards}</section>`;
};
function partStatPack(p, pack) {
  const sets = Object.values(SETS).filter(s => s.part === p && packOf(s) === pack);
  let solved = 0, n = 0, c = 0, total = 0;
  sets.forEach(s => s.questions.forEach(q => { total++; const a = Store.data.attempts[q.id]; if (a) { solved++; n += a.n; c += a.c; } }));
  return { total, solved, acc: n ? Math.round(c / n * 100) : null };
}
function packCard() {
  if (!LC_PACKS.length) return '';
  const cur = curPack();
  const tabs = LC_PACKS.map((pk, i) => {
    const ready = packReady(i), total = Object.values(pk.counts).reduce((a, b) => a + b, 0);
    const state = !canDownload ? `${total}문제` : i === 0 ? (lcGot()[0] ? '✓ 저장됨' : '바로 사용') : ready ? '✓ 받음' : `⬇ ${mb(pk.bytes)}`;
    return `<button class="pack-tab ${i === cur ? 'on' : ''} ${ready ? '' : 'locked'}" data-act="lcpack" data-arg="${i}">
      <b>${i === 0 ? '문제 ' : ''}${pk.name}</b><small>${state}</small></button>`;
  }).join('');
  const pk = LC_PACKS[cur];
  const note = !canDownload ? 'PC 에서는 모든 묶음을 바로 쓸 수 있어요.'
    : cur === 0 && !lcGot()[0] ? `기본 묶음은 인터넷으로 바로 들을 수 있어요. <button class="btn ghost small" data-act="lcget" data-arg="0">⬇ 폰에 저장 (${mb(pk.bytes)})</button> 하면 인터넷 없이도 들을 수 있어요.`
    : `지금 <b>${pk.name}</b> 묶음으로 공부 중 · Part 1 ${pk.counts[1]} · Part 2 ${pk.counts[2]} · Part 3 ${pk.counts[3]} · Part 4 ${pk.counts[4]}문제`;
  return `<section class="card pack-card">
    <div class="label-row"><b>📦 문제 묶음</b><span class="muted small">추가 묶음은 내려받은 뒤 풀 수 있어요</span></div>
    <div class="pack-tabs">${tabs}</div>
    <p class="small muted pack-note">${note}</p>
  </section>`;
}

/* ---------- 팝업 (확인 창) ---------- */
function modal({ title, html, buttons }) {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    wrap.innerHTML = `<div class="modal card" role="dialog" aria-modal="true"><h3>${title}</h3><div class="modal-body">${html}</div>
      <div class="modal-btns">${buttons.map((b, i) => `<button class="btn ${b.primary ? 'primary' : ''}" data-i="${i}">${b.label}</button>`).join('')}</div></div>`;
    wrap.addEventListener('click', e => {
      const b = e.target.closest('[data-i]');
      if (b) { wrap.remove(); resolve(buttons[+b.dataset.i].value); }
    });
    document.body.appendChild(wrap);
    wrap.querySelector('.btn.primary, .btn').focus();
  });
}
// 연결 종류: 'wifi' / 'cellular'(LTE·5G) / '' (알 수 없음 — PC 등)
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  || localStorage.getItem('jiho-test-ios') === '1';   // (PC 에서 아이폰 화면을 시험할 때만 쓰는 스위치)
const isStandalone = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
/* ---------- 짧은 알림 (화면 아래 잠깐 표시) ---------- */
function toast(msg) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove('show'), 2600);
}
if (window.Listen && Listen.onBlocked) Listen.onBlocked(() => toast('🔈 소리를 들으려면 ▶ 버튼을 눌러 주세요'));
const netType = () => (navigator.connection && navigator.connection.type) || '';

/* ---------- 묶음 내려받기 ---------- */
let lcDownloading = false;
async function downloadPack(i) {
  const pk = LC_PACKS[i];
  if (!pk || lcDownloading) return;
  const total = Object.values(pk.counts).reduce((a, b) => a + b, 0);
  const ok = await modal({
    title: `📦 ${i === 0 ? '문제 ' : ''}${pk.name} 묶음 내려받기`,
    html: `<p>리스닝 ${total}문제의 음성·사진을 폰에 저장합니다.</p>
      <p class="modal-size">용량: <b>${mb(pk.bytes)}</b> <span class="muted small">(파일 ${pk.files.length}개)</span></p>
      <p class="modal-warn">📶 <b>Wi-Fi 연결을 권장합니다.</b></p>`,
    buttons: [{ label: '취소', value: false }, { label: '내려받기', primary: true, value: true }],
  });
  if (!ok) return;
  // 아이폰은 Wi-Fi/모바일 데이터를 알려 주지 않음 → 직접 물어봄
  let cellular = netType() === 'cellular';
  if (!netType() && isIOS) {
    const how = await modal({
      title: '📶 지금 어떤 인터넷에 연결되어 있나요?',
      html: '<p>아이폰은 앱이 연결 종류를 알 수 없어서 여쭤봐요.</p>',
      buttons: [{ label: '취소', value: '' }, { label: '모바일 데이터 (LTE/5G)', value: 'cell' }, { label: 'Wi-Fi', primary: true, value: 'wifi' }],
    });
    if (!how) return;
    cellular = how === 'cell';
  }
  if (cellular) {
    const again = await modal({
      title: '📱 모바일 데이터로 연결되어 있어요',
      html: `<p>지금 Wi-Fi가 아닌 <b>LTE/5G 모바일 데이터</b>로 연결되어 있어요.<br>${mb(pk.bytes)}를 받으면 데이터 요금이 나올 수 있습니다.</p><p><b>그래도 받으시겠습니까?</b></p>`,
      buttons: [{ label: '취소', value: false }, { label: '그래도 받기', primary: true, value: true }],
    });
    if (!again) return;
  }
  lcDownloading = true;
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal card"><h3>⬇ ${pk.name} 묶음 받는 중…</h3>
    <div class="bar dl-bar"><i style="width:0%"></i></div><p class="small muted dl-text">준비 중</p>
    <div class="modal-btns"><button class="btn" data-stop>중지</button></div></div>`;
  document.body.appendChild(wrap);
  let stop = false, done = 0, bytes = 0, failed = 0;
  wrap.querySelector('[data-stop]').onclick = () => { stop = true; };
  const cache = await caches.open(MEDIA_CACHE);
  const queue = pk.files.slice();
  const work = async () => {
    while (queue.length && !stop) {
      const f = queue.shift();
      try {
        if (!(await cache.match(f))) {
          const res = await fetch(f, { cache: 'no-cache' });
          if (!res.ok) throw new Error(res.status);
          await cache.put(f, res);
        }
      } catch (e) { failed++; }
      done++;
      bytes = pk.bytes * done / pk.files.length;
      wrap.querySelector('.dl-bar i').style.width = (done / pk.files.length * 100) + '%';
      wrap.querySelector('.dl-text').textContent = `${done} / ${pk.files.length}개 · 약 ${mb(bytes)} / ${mb(pk.bytes)}`;
    }
  };
  await Promise.all([work(), work(), work(), work()]);   // 4개씩 동시에
  wrap.remove();
  lcDownloading = false;
  if (stop) { await modal({ title: '중지했어요', html: '<p>받은 파일은 남아 있어요. 다시 누르면 이어서 받습니다.</p>', buttons: [{ label: '확인', primary: true }] }); }
  else if (failed) { await modal({ title: '일부 파일을 받지 못했어요', html: `<p>${failed}개 파일을 받지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요. (받은 파일은 남아 있어요)</p>`, buttons: [{ label: '확인', primary: true }] }); }
  else {
    Store.setSetting('lcGot', Object.assign({}, lcGot(), { [i]: true }));
    Store.setSetting('lcPack', i);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});   // 저장 공간이 부족해도 지우지 않게 요청
    if (window.Sound) Sound.correct();
    await modal({ title: '✓ 내려받기 완료', html: `<p><b>${pk.name}</b> 묶음을 저장했어요. 이제 이 묶음 문제로 공부합니다.</p>`, buttons: [{ label: '확인', primary: true }] });
  }
  if (currentRoute() === 'listening') Views.listening();
}

Views.settings = () => {
  const d = Store.data, s = d.settings;
  const themeOpts = [['light', '☀️ 라이트', '밝은 화면'], ['dark', '🌙 다크', '어두운 화면'], ['system', '💻 시스템', '기기 설정 따라가기']];
  $view.innerHTML = `
    <header class="page-head"><h1>⚙️ 설정</h1></header>
    <section class="card form">
      <h3>👤 사용자 이름</h3>
      <div class="form-inline"><input id="userName" type="text" maxlength="20" placeholder="이름을 입력하세요" value="${esc(s.userName || '')}"><button class="btn primary" data-act="saveName">저장</button></div>
      <p class="small muted">홈 화면 인사말 "안녕하세요, ○○님"에 표시됩니다.</p>
    </section>
    <section class="card form">
      <h3>🎨 화면</h3>
      <div class="pref-row"><div class="label">테마</div>
        <div class="seg">${themeOpts.map(([k, t, sub]) =>
          `<label><input type="radio" name="theme" value="${k}" ${s.theme === k ? 'checked' : ''}><span>${t}<small>${sub}</small></span></label>`).join('')}</div>
      </div>
      <div class="pref-row font-row"><div class="label">한글 글꼴</div>
        <select id="fontKo" class="font-select" title="화면 글자·한글에 쓰는 글꼴">${fontOptions(KO_FONTS, s.fontKo)}</select>
        <span class="font-preview" id="fontKoPreview" style="font-family:${esc(KO_FONTS[s.fontKo].stack)}">가나다라 한글 미리보기</span>
      </div>
      <div class="pref-row font-row"><div class="label">영어 글꼴</div>
        <select id="fontEn" class="font-select" title="영어 문제·지문·예문에 쓰는 글꼴">${fontOptions(EN_FONTS, s.fontEn)}</select>
        <span class="font-preview" id="fontEnPreview" style="font-family:${esc(enStack(s.fontEn, s.fontKo))}">The quick brown fox</span>
      </div>
      <div class="pref-row"><div class="label">글자 크기</div>
        <div class="range-row">
          <button class="btn small" data-act="fontSmaller" title="작게">가−</button>
          <input type="range" id="fsize" class="range" min="13" max="22" step="1" value="${s.fontSize}">
          <button class="btn small" data-act="fontBigger" title="크게">가+</button>
          <b class="pri" id="fsizeVal">${fontSizeLabel(s.fontSize)}</b>
          <button class="btn ghost small" data-act="fontReset">기본값</button>
        </div>
      </div>
      <div class="font-sample">
        <div>미리보기: 오늘도 한 문제씩, 꾸준함이 점수를 만듭니다.</div>
        <div class="en">The quarterly report must be approved by the manager.</div>
      </div>
      <p class="small muted">사이드바는 왼쪽 위 <b>접기 버튼</b>이나 <kbd>Ctrl</kbd>+<kbd>B</kbd>로 접고 펼 수 있어요. (PC)</p>
    </section>
    <section class="card form">
      <h3>효과음</h3>
      <div class="seg center">${[[true, '켜기'], [false, '끄기']].map(([v, t]) => `<label><input type="radio" name="sound" value="${v}" ${(s.sound !== false) === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>
      <p class="small muted">정답: 도-미-솔-도 · 오답: 내려가는 단조 · 메뉴 이동: 짧은 삑</p>
    </section>
    <section class="card form">
      <h3>🎧 리스닝 목소리</h3>
      <div class="form-inline"><select id="listenVoice" class="font-select"></select><button class="btn" data-act="voiceSample">▶ 미리 듣기</button></div>
      <p class="small muted">AI 음성 파일이 있는 문제는 파일로 재생하고, 없을 때만 이 기기 목소리를 씁니다. 목소리가 기계적이면 폰 설정 → 일반 → 텍스트 음성 변환에서 엔진을 <b>Google 음성 서비스</b>로 바꾸고 영어 음성을 내려받아 보세요.</p>
    </section>
    <section class="card form">
      <h3>하루 목표</h3>
      <div class="form-inline"><input id="goal" type="number" min="5" max="300" value="${d.settings.goal}"><span>문제</span><button class="btn primary" data-act="saveGoal">저장</button></div>
    </section>
    <section class="card form">
      <h3>백업 · 옮기기</h3>
      <p class="small muted">학습 기록은 이 컴퓨터의 앱 안에 저장됩니다. 다른 기기(갤럭시 S24 등)로 옮기거나 안전하게 보관하려면 백업 파일을 저장하세요.</p>
      <div class="row wrap">
        <button class="btn primary" data-act="export">💾 백업 파일 저장</button>
        <label class="btn">📂 백업 불러오기<input type="file" id="importFile" accept=".json,application/json" hidden></label>
      </div>
    </section>
    <section class="card form">
      <h3>앱 정보</h3>
      <p class="small">문제 수: Part 5 ${qidsOfPart(5).length} · Part 6 ${qidsOfPart(6).length} · Part 7 ${qidsOfPart(7).length} (총 ${Object.keys(Q).length}문제)</p>
      <button class="btn danger small" data-act="reset">학습 기록 전체 초기화</button>
      ${Store.stashInfo() ? `<button class="btn small" data-act="unstash">🛟 초기화 전 기록 되살리기 (${new Date(Store.stashInfo()).toLocaleString('ko-KR')})</button>` : ''}
      <button class="copyleft" data-act="refs">2026 Copyleft by 지호 abba</button>
    </section>`;
  document.getElementById('importFile').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try { Store.importJSON(r.result); alert('백업을 불러왔습니다!'); go('#/home'); }
      catch (err) { alert('불러오기 실패: ' + err.message); }
    };
    r.readAsText(f);
  });
  document.querySelectorAll('input[name=theme]').forEach(r => r.addEventListener('change', () => { Store.setSetting('theme', r.value); applyPrefs(); }));
  fillVoiceSelect();
  document.getElementById('listenVoice').addEventListener('change', e => { Store.setSetting('listenVoice', e.target.value); Listen.sample(e.target.value); });
  document.querySelectorAll('input[name=sound]').forEach(r => r.addEventListener('change', () => { Store.setSetting('sound', r.value === 'true'); if (r.value === 'true') Sound.correct(); }));
  const koSel = document.getElementById('fontKo'), enSel = document.getElementById('fontEn');
  const syncFontPreview = () => {
    const st = Store.data.settings;
    document.getElementById('fontKoPreview').style.fontFamily = KO_FONTS[st.fontKo].stack;
    document.getElementById('fontEnPreview').style.fontFamily = enStack(st.fontEn, st.fontKo);
  };
  koSel.addEventListener('change', () => { Store.setSetting('fontKo', koSel.value); applyPrefs(); syncFontPreview(); });
  enSel.addEventListener('change', () => { Store.setSetting('fontEn', enSel.value); applyPrefs(); syncFontPreview(); });
  const fs = document.getElementById('fsize');
  fs.addEventListener('input', () => setFontSize(+fs.value, false));   // 끌면서 바로 미리보기
  fs.addEventListener('change', () => setFontSize(+fs.value, true));   // 놓으면 저장
};

/* ============================================================
   화면 설정: 테마 · 글꼴 · 글자 크기 · 사이드바 접기
   ============================================================ */
// 한글 글꼴(화면 전체·한글)과 영어 글꼴(영어 문제·지문·예문)을 따로 고름
// Windows 기본 글꼴이라 갤럭시 S24 등에는 없을 수 있음 → 비슷한 기본 글꼴로 대체됨
const KO_FONTS = {
  malgun: { name: '맑은 고딕 (기본)', stack: "'Pretendard', 'Malgun Gothic', 'Apple SD Gothic Neo', system-ui, sans-serif" },
  gulim: { name: '굴림', stack: "'Gulim', 'Malgun Gothic', sans-serif" },
  dotum: { name: '돋움', stack: "'Dotum', 'Malgun Gothic', sans-serif" },
  batang: { name: '바탕', stack: "'Batang', 'Noto Serif KR', 'Nanum Myeongjo', serif" },
  gungsuh: { name: '궁서', stack: "'Gungsuh', 'Batang', serif" },
  system: { name: '시스템 기본', stack: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
};
const EN_FONTS = {
  georgia: { name: 'Georgia (기본)', stack: 'Georgia' },
  times: { name: 'Times New Roman', stack: "'Times New Roman'" },
  arial: { name: 'Arial', stack: 'Arial' },
  segoe: { name: 'Segoe UI', stack: "'Segoe UI'" },
  calibri: { name: 'Calibri', stack: 'Calibri' },
  cambria: { name: 'Cambria', stack: 'Cambria' },
  verdana: { name: 'Verdana', stack: 'Verdana' },
  tahoma: { name: 'Tahoma', stack: 'Tahoma' },
  trebuchet: { name: 'Trebuchet MS', stack: "'Trebuchet MS'" },
  courier: { name: 'Courier New', stack: "'Courier New'" },
  consolas: { name: 'Consolas', stack: 'Consolas' },
  same: { name: '한글 글꼴과 같게', stack: '' },
};
// 영어 글꼴 뒤에 한글 글꼴을 붙여, 영어 문장 속 한글도 고른 한글 글꼴로 보이게 함
function enStack(enKey, koKey) {
  const en = (EN_FONTS[enKey] || EN_FONTS.georgia).stack, ko = (KO_FONTS[koKey] || KO_FONTS.malgun).stack;
  return en ? `${en}, ${ko}` : ko;
}
function fontOptions(list, current) {
  return Object.entries(list).map(([k, f]) =>
    `<option value="${k}" ${k === current ? 'selected' : ''} style="font-family:${esc(f.stack || 'inherit')}">${f.name}</option>`).join('');
}
// 예전 한 가지 글꼴 설정(settings.font) → 한글/영어 두 설정으로 옮기기
(function migrateFont() {
  const st = Store.data.settings;
  if (!('font' in st)) return;
  const map = { gothic: ['malgun', 'segoe'], serif: ['batang', 'georgia'], system: ['system', 'same'],
    malgun: ['malgun', 'same'], gulim: ['gulim', 'same'], dotum: ['dotum', 'same'], batang: ['batang', 'same'], gungsuh: ['gungsuh', 'same'],
    times: ['batang', 'times'], georgia: ['batang', 'georgia'], cambria: ['batang', 'cambria'], courier: ['batang', 'courier'] };
  if (map[st.font]) { st.fontKo = map[st.font][0]; st.fontEn = map[st.font][1]; }
  else if (EN_FONTS[st.font]) { st.fontKo = 'malgun'; st.fontEn = st.font; }
  delete st.font;
  Store.save();
})();
const darkMQ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
function fontSizeLabel(px) { return px + 'px' + (px === 16 ? ' (보통)' : px < 16 ? ' (작게)' : ' (크게)'); }

function applyPrefs() {
  const s = Store.data.settings, root = document.documentElement;
  const dark = s.theme === 'dark' || (s.theme === 'system' && !!(darkMQ && darkMQ.matches));
  root.dataset.theme = dark ? 'dark' : 'light';
  if (!KO_FONTS[s.fontKo]) s.fontKo = 'malgun';
  if (!EN_FONTS[s.fontEn]) s.fontEn = 'georgia';
  root.style.setProperty('--font-ui', KO_FONTS[s.fontKo].stack);
  root.style.setProperty('--font-en', enStack(s.fontEn, s.fontKo));
  root.style.fontSize = (s.fontSize || 16) + 'px';
  document.getElementById('app').classList.toggle('nav-folded', !!s.navFolded);
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = dark ? '#191c24' : '#4f46e5';
  const fb = document.getElementById('navFold');
  if (fb) {
    fb.title = s.navFolded ? '사이드바 펼치기 (Ctrl+B)' : '사이드바 접기 (Ctrl+B)';
    fb.setAttribute('aria-label', fb.title);
    fb.setAttribute('aria-expanded', String(!s.navFolded));
  }
}
function setFontSize(px, save) {
  px = Math.max(13, Math.min(22, px));
  if (save) Store.setSetting('fontSize', px); else Store.data.settings.fontSize = px;
  applyPrefs();
  const slider = document.getElementById('fsize'), label = document.getElementById('fsizeVal');
  if (slider) slider.value = px;
  if (label) label.textContent = fontSizeLabel(px);
}
function toggleNav() { Store.setSetting('navFolded', !Store.data.settings.navFolded); applyPrefs(); }

// 사이드바 위쪽에 접기 버튼 넣기 (Claude Code 사이드바 버튼과 같은 모양)
(function setupNavFold() {
  const nav = document.getElementById('nav'), brand = nav.querySelector('.brand');
  const row = document.createElement('div');
  row.className = 'brand-row';
  brand.replaceWith(row);
  row.appendChild(brand);
  const btn = document.createElement('button');
  btn.id = 'navFold'; btn.className = 'fold-btn'; btn.type = 'button';
  btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/></svg>';
  btn.addEventListener('click', toggleNav);
  row.appendChild(btn);
  nav.querySelectorAll('a').forEach(a => { a.title = a.textContent.trim(); });  // 접혔을 때 아이콘에 이름 표시
})();
if (darkMQ) darkMQ.addEventListener('change', () => { if (Store.data.settings.theme === 'system') applyPrefs(); });
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'b') { e.preventDefault(); toggleNav(); }
});
applyPrefs();

/* ============================================================
   버튼 동작
   ============================================================ */
const Actions = {
  nav: h => go(h),
  setup: p => go('#/setup/' + p),
  quick(kind) {
    if (kind === 'p2') return startSession({ title: 'Part 2 · 10문제', part: 2, qids: pickQids(2, 10), mode: 'practice' });
    if (kind === 'p5') startSession({ title: 'Part 5 · 10문제', part: 5, qids: pickQids(5, 10), mode: 'practice' });
    else if (kind === 'mock') startSession({ title: '미니 모의고사', part: 0, qids: [...pickQids(5, 10, true), ...pickQids(6, 1, true), ...pickQids(7, 2, true)], mode: 'test' });
    else if (kind === 'wrong') Actions.retryWrong('all');
    else if (kind === 'flash') go('#/flash');
  },
  start(p) {
    p = +p;
    const cnt = document.querySelector('input[name=cnt]:checked').value;
    const mode = document.querySelector('input[name=mode]:checked').value;
    startSession({ title: `${PART_INFO[p].name} · ${PART_INFO[p].title}`, part: p, qids: pickQids(p, cnt), mode });
  },
  lplay() {   // 멈추기 ↔ 이어 듣기 (다 끝났으면 처음부터)
    const st = Listen.state();
    if (st === 'playing') Listen.pause();
    else if (st === 'paused') Listen.resume();
    else playFor(Q[curId()]);
  },
  lrestart() { playFor(Q[curId()]); },
  ldir() {   // 멈추기 ↔ 이어 듣기 (다 끝났으면 처음부터)
    const st = Listen.state();
    if (st === 'playing') Listen.pause();
    else if (st === 'paused') Listen.resume();
    else Listen.directions(Q[curId()].part, S.dirIntro);
  },
  ldirRestart() { Listen.directions(Q[curId()].part, S.dirIntro); },
  dirgo() { const q = Q[curId()]; Listen.stop(); (S.dirDone = S.dirDone || {})[q.part] = true; renderSession(); window.scrollTo(0, 0); },
  lcpack(i) {
    i = +i;
    if (!packReady(i)) return downloadPack(i);
    Store.setSetting('lcPack', i); Views.listening();
  },
  lcget(i) { downloadPack(+i); },
  hideIosTip() { Store.setSetting('iosTipHidden', true); Views.home(); },
  voiceSample() { Listen.sample(document.getElementById('listenVoice').value); },
  lsplay(qid) {   // 대본 상자: 재생 ↔ 멈춤 ↔ 이어 듣기
    const st = Listen.state();
    if (qid === lastQ && st === 'playing') Listen.pause();
    else if (qid === lastQ && st === 'paused') Listen.resume();
    else playFor(Q[qid]);
  },
  lsrestart(qid) { playFor(Q[qid]); },
  lseek(arg) {    // 대본 줄을 누르면 그 줄부터
    const [qid, i] = arg.split('|'), q = Q[qid];
    const T = (window.TOEIC_LINES || {})[audioKey(q)];
    playFor(q, T && T[+i] ? Math.max(0, T[+i][0] - 0.1) : 0);
  },
  lplayq(id) {
    const st = Listen.state();
    if (id === lastQ && st === 'playing') Listen.pause();
    else if (id === lastQ && st === 'paused') Listen.resume();
    else playFor(Q[id]);
  },
  lrate(v) { Store.setSetting('listenRate', +v); Listen.applyRate(); document.querySelectorAll('[data-act="lrate"]').forEach(b => b.classList.toggle('on', +b.dataset.arg === +v)); },
  pick(i) {
    i = +i;
    const id = curId(), q = Q[id];
    if (i >= q.choices.length) return;
    if (S.mode === 'test') { S.picks[id] = i; renderSession(); return; }
    if (S.checked[id]) return;
    S.picks[id] = i; S.checked[id] = true;
    Store.recordAnswer(id, i === q.answer, i);
    if (window.Sound) (i === q.answer ? Sound.correct : Sound.wrong)();
    renderSession();
    const ex = document.querySelector('.explain');
    if (ex && window.innerWidth < 800) ex.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  next() {
    if (S.idx < S.qids.length - 1) { S.idx++; renderSession(); window.scrollTo(0, 0); }
    else if (S.mode === 'test') Actions.submit();
    else finishSession();
  },
  prev() { if (S.idx > 0) { S.idx--; renderSession(); } },
  goto(i) { S.idx = +i; renderSession(); },
  submit() {
    const un = S.qids.filter(id => S.picks[id] == null).length;
    if (un && !confirm(`아직 ${un}문제를 풀지 않았어요. 그래도 제출할까요?`)) return;
    finishSession();
  },
  quit() {
    if (S.mode === 'test') {
      if (confirm('실전 모드를 그만두면 이번 기록은 저장되지 않아요. 그만할까요?')) { S = null; go('#/reading'); }
      return;
    }
    const done = S.qids.filter(id => S.checked[id]);
    if (!confirm('여기까지만 풀고 결과를 볼까요?')) return;
    if (!done.length) { S = null; go('#/reading'); return; }
    S.qids = done; finishSession();
  },
  retrySession() {
    const ids = S.qids.filter(id => S.picks[id] !== Q[id].answer);
    startSession({ title: '틀린 문제 다시 풀기', part: S.part, qids: ids, mode: 'practice' });
  },
  retryWrong(p) {
    const ids = Store.data.wrong.filter(id => Q[id] && (p === 'all' || Q[id].part === +p));
    if (!ids.length) { alert('오답이 없어요!'); return; }
    startSession({ title: '오답노트 복습', part: p === 'all' ? 0 : +p, qids: ids, mode: 'practice' });
  },
  removeWrong(id) { Store.removeWrong(id); Views.wrong(); },
  addvocab(arg, el) {
    const [w, m, src] = arg.split('|');
    if (Store.addVocab(w, m, src)) {
      el.classList.add('on');
      el.innerHTML = el.textContent.includes('담기') ? '✓ 담음' : `✓ ${esc(w)} <small>${esc(m)}</small>`;
    }
  },
  vadd() {
    const w = document.getElementById('vw'), m = document.getElementById('vm');
    if (!w.value.trim()) { w.focus(); return; }
    if (!Store.addVocab(w.value, m.value, '직접 추가')) { alert('이미 단어장에 있는 단어예요.'); return; }
    vocabFilter = 'learning'; Views.vocab(); document.getElementById('vw').focus();
  },
  hopen() { histOpen = !histOpen; const el = document.getElementById('histcard'); el.outerHTML = histCard(); if (!histOpen) document.getElementById('histcard').scrollIntoView({ block: 'nearest' }); },
  tsort(k) { typeSort = k; refreshTypes(); },
  topen() { typeOpen = !typeOpen; refreshTypes(); if (!typeOpen) document.getElementById('typecard').scrollIntoView({ block: 'nearest' }); },
  rrange(r) { recentRange = r; refreshRecent(); },
  rday(k) {
    recentDay = recentDay === k ? null : k;
    document.querySelectorAll('#recent [data-act="rday"]').forEach(b => {
      b.classList.toggle('on', b.dataset.arg === recentDay);
      // 누른 막대만 잠깐 번쩍 (칸 전체가 아니라 막대 크기만큼)
      const bar = b.dataset.arg === k && b.querySelector('i');
      if (bar && bar.animate) bar.animate([{ filter: 'brightness(1)' }, { filter: 'brightness(1.8)' }, { filter: 'brightness(1)' }], { duration: 350, easing: 'ease-out' });
    });
    document.getElementById('recent-detail').outerHTML = recentDetail();
  },
  vfilter(f) { vocabFilter = f; Views.vocab(); },
  vdir(d) { Store.setSetting('vocabDir', d); Views.vocab(); },
  vknown(id) { Store.setKnown(id); Views.vocab(); },
  vdel(id) { if (confirm('이 단어를 삭제할까요?')) { Store.removeVocab(id); Views.vocab(); } },
  flip() { F.flipped = !F.flipped; renderFlash(); },
  fknow() { Store.setKnown(F.deck[F.i].id, true); F.know++; F.i++; F.flipped = false; renderFlash(); },
  fdont() { Store.setKnown(F.deck[F.i].id, false); F.dont++; F.i++; F.flipped = false; renderFlash(); },
  saveName() {
    const v = document.getElementById('userName').value.trim().slice(0, 20);
    Store.setSetting('userName', v); alert(v ? `이름을 '${v}'(으)로 저장했어요.` : '이름을 지웠어요.');
  },
  saveGoal() {
    const v = Math.max(5, Math.min(300, parseInt(document.getElementById('goal').value, 10) || 30));
    Store.setGoal(v); alert(`하루 목표를 ${v}문제로 저장했어요.`);
  },
  export() {
    const blob = new Blob([Store.exportJSON()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `jiho-toeic-backup-${today()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  fontSmaller() { setFontSize(Store.data.settings.fontSize - 1, true); },
  fontBigger() { setFontSize(Store.data.settings.fontSize + 1, true); },
  fontReset() { setFontSize(16, true); },
  reset() {
    askReset();
  },
  async unstash() {
    const ok = await modal({ title: '🛟 되살리기', html: '<p>초기화하기 전 기록으로 돌아갑니다. <b>초기화한 뒤 새로 쌓은 기록은 사라져요.</b></p>',
      buttons: [{ label: '취소', value: false, primary: true }, { label: '되살리기', value: true }] });
    if (!ok) return;
    try { Store.restoreStash(); applyPrefs(); go('#/home'); } catch (e) { alert('백업을 읽지 못했어요.'); }
  },
  refs() { showRefs(); },
};

/* ---------- 학습 기록 전체 초기화: 5번 묻기 (4번째 Yes 에서 조용히 백업, 5번째에 고백 후 초기화) ---------- */
let resetting = false;
async function askReset() {
  if (resetting) return;
  resetting = true;
  try {
    const n = Object.keys(Store.data.attempts).length, w = Object.keys(Store.data.words).length;
    const asks = [
      ['🧹 어라, 진심이세요?', `<p>문제 <b>${n}개</b>, 단어 <b>${w}개</b>의 기록을 몽땅 지우시려고요?<br>혹시 손가락이 미끄러진 거라면 모른 척해 드릴게요.</p>`],
      ['🥺 정말요?', '<p>오답노트가 구석에서 훌쩍이고 있어요.<br>"우리 그동안 같이 틀려 왔잖아요…" 라는데요?</p>'],
      ['😳 정말정말요?', '<p>단어장은 벌써 짐을 싸고 있어요.<br>지금이라도 붙잡으면 못 이기는 척 돌아올 겁니다.</p>'],
      ['😱 정말정말정말요?', '<p>토익 시험지도 세 번은 안 물어보는데 저는 네 번째예요.<br>이 정도면 거의 말리는 겁니다. 그래도 지울까요?</p>'],
      ['🫡 마지막으로 묻습니다', '<p>좋습니다, 그 결단력이면 900점도 거뜬하겠네요.<br>이번에 Yes를 누르면 <b>진짜로 지웁니다.</b> 뒤돌아보기 없기!</p>'],
    ];
    let saved = false;
    for (let i = 0; i < 5; i++) {
      const yes = await modal({ title: asks[i][0], html: asks[i][1] + `<p class="small muted">(${i + 1} / 5)</p>`,
        buttons: [{ label: 'No, 살려 둘게요', value: false, primary: true }, { label: 'Yes', value: true }] });
      if (!yes) return;
      if (i === 3) saved = Store.stashBackup();
    }
    if (!saved) {   // 기기 안에 저장할 공간이 없으면 파일로
      Actions.export();
    }
    await modal({ title: '🙊 고백할 게 있어요…', html: saved
      ? '<p>사실 네 번째 Yes 때 <b>몰래 백업해 뒀어요.</b> 사람 일은 모르는 거니까요.</p><p>마음이 바뀌면 <b>설정 맨 아래 → 🛟 초기화 전 기록 되살리기</b>를 누르세요. 그럼 약속대로 깨끗이 지우겠습니다!</p>'
      : '<p>몰래 백업하려다 저장 공간이 없어서 들켰어요. 대신 <b>백업 파일 저장</b>을 시작했습니다.</p><p><b>파일이 저장됐는지 확인한 뒤</b> 아래 버튼을 눌러 주세요. 그럼 약속대로 지우겠습니다!</p>',
      buttons: [{ label: '용서하고 초기화', primary: true, value: true }] });
    const lp = Store.data.settings.lcGot;   // 내려받은 리스닝 묶음 표시는 유지 (파일은 폰에 그대로 있음)
    Store.reset(); Store.setSetting('lcGot', lp || {}); applyPrefs(); go('#/home');
  } finally { resetting = false; }
}

/* ---------- 참고 자료 팝업 (저작권 표시를 누르면) ---------- */
const REFS = [
  ['단어·어휘 문제', [
    ['New General Service List (NGSL) 1.2', 'https://www.newgeneralservicelist.com/new-general-service-list', 'CC BY-SA 4.0'],
    ['TOEIC Service List (TSL) 1.2', 'https://www.newgeneralservicelist.com/toeic-service-list', 'CC BY-SA 4.0'],
    ['New Academic Word List (NAWL) 1.2', 'https://www.newgeneralservicelist.com/new-academic-word-list', 'CC BY-SA 4.0'],
    ['Business Service List (BSL) 1.20', 'https://www.newgeneralservicelist.com/business-service-list', 'CC BY-SA 4.0'],
    ['ipa-dict (en_US)', 'https://github.com/open-dict-data/ipa-dict', 'MIT License'],
  ]],
  ['리딩 지문 (미국 정부 공개 자료)', [
    ['National Park Service – Yosemite: Operating Hours & Seasons', 'https://www.nps.gov/yose/planyourvisit/hours.htm', 'U.S. Government Work'],
    ['National Park Service – Muir Woods: Fees & Passes', 'https://www.nps.gov/muwo/planyourvisit/fees.htm', 'U.S. Government Work'],
    ['National Park Service – Volunteer', 'https://www.nps.gov/subjects/volunteer/index.htm', 'U.S. Government Work'],
    ['National Weather Service – Lightning Safety Tips', 'https://www.weather.gov/safety/lightning-tips', 'U.S. Government Work'],
    ['U.S. Small Business Administration – Plan Your Business', 'https://www.sba.gov/business-guide/plan-your-business/write-your-business-plan', 'U.S. Government Work'],
    ['USA.gov – Moving', 'https://www.usa.gov/moving', 'U.S. Government Work'],
    ['USA.gov – Job Search', 'https://www.usa.gov/job-search', 'U.S. Government Work'],
    ['USA.gov – Consumer Complaints', 'https://www.usa.gov/consumer-complaints', 'U.S. Government Work'],
    ['USA.gov – Passports', 'https://www.usa.gov/passport', 'U.S. Government Work'],
  ]],
  ['리스닝 사진·음성', [
    ['StockSnap', 'https://stocksnap.io', 'CC0 1.0 · Part 1 사진 140장'],
    ['Openverse', 'https://openverse.org', '사진 검색'],
    ['Kokoro-82M', 'https://huggingface.co/hexgrad/Kokoro-82M', 'Apache License 2.0 · AI 음성'],
    ['kokoro-onnx', 'https://github.com/thewh1teagle/kokoro-onnx', 'AI 음성 실행 도구'],
  ]],
  ["Today's Quote", [['Quotable Data', 'https://github.com/quotable-io/data', '명언 1,000개']]],
];
function showRefs() {
  let no = 0;
  const list = REFS.map(([g, items]) => `<h4>${g}</h4>` + items.map(([name, url, note]) =>
    `<div class="ref-item"><b>${++no}. ${esc(name)}</b><a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a><span class="small muted">${esc(note)}</span></div>`).join('')).join('');
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal card refs" role="dialog" aria-modal="true" aria-label="참고 자료"><h3>📚 참고 자료</h3>
    <div class="refs-main"><div class="refs-list" tabindex="0"><p class="small muted">문제·단어·음성을 만들 때 참고한 공개 자료입니다. 문제와 해설은 새로 썼으며 실제 시험 문제를 옮기지 않았습니다.</p>${list}</div>
      <div class="refs-scroll"><button class="btn" data-d="-1" aria-label="위로">▲</button><button class="btn" data-d="1" aria-label="아래로">▼</button></div></div>
    <div class="refs-close"><button class="btn primary" data-close>닫기</button></div></div>`;
  const box = wrap.querySelector('.refs-list'), up = wrap.querySelector('[data-d="-1"]'), dn = wrap.querySelector('[data-d="1"]');
  const sync = () => { up.disabled = box.scrollTop <= 1; dn.disabled = box.scrollTop + box.clientHeight >= box.scrollHeight - 2; };
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', close); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  wrap.addEventListener('click', e => {
    const d = e.target.closest('[data-d]');
    if (d) box.scrollBy({ top: +d.dataset.d * box.clientHeight * 0.8, behavior: 'smooth' });
    else if (e.target === wrap || e.target.closest('[data-close]')) close();
  });
  box.addEventListener('scroll', sync);
  document.addEventListener('keydown', onKey); window.addEventListener('hashchange', close);
  document.body.appendChild(wrap); sync(); box.focus();
}

$view.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = Actions[el.dataset.act];
  if (fn) fn(el.dataset.arg, el, e);
});

/* ---------- 키보드 단축키 (PC) ---------- */
document.addEventListener('keydown', e => {
  if (!e.target.matches) return;
  if (e.target.matches('input, textarea')) {
    if (e.key === 'Enter' && (e.target.id === 'vw' || e.target.id === 'vm')) Actions.vadd();
    return;
  }
  if (e.target.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) return; // 버튼 기본 동작에 맡김
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  const r = currentRoute(), k = e.key.toLowerCase();
  if (r === 'session' && S && !S.done && S.onDir) { if (k === 'enter') { e.preventDefault(); Actions.dirgo(); } return; }
  if (r === 'session' && S && !S.done) {
    const map = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3 };
    if (k in map) { e.preventDefault(); Actions.pick(map[k]); }
    else if (k === 'enter') { if (S.mode === 'test' || S.checked[curId()]) { e.preventDefault(); Actions.next(); } }
    else if (S.mode === 'test' && k === 'arrowright') Actions.next();
    else if (S.mode === 'test' && k === 'arrowleft') Actions.prev();
  } else if (r === 'flash' && F && F.i < F.deck.length) {
    if (k === ' ') { e.preventDefault(); Actions.flip(); }
    else if (k === 'arrowright') Actions.fknow();
    else if (k === 'arrowleft') Actions.fdont();
  }
});

/* ---------- 시작 (모든 스크립트를 읽은 뒤) ---------- */
document.addEventListener('DOMContentLoaded', router);
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
