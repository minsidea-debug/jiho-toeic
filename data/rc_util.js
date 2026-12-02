/* 리딩 추가 문제 묶음용 도우미 (data/part5_02.js 등보다 먼저 로드)
   - 정답은 항상 첫 보기로 적고, 화면에는 문제 번호에 따라 고르게 섞어 놓음 (항상 같은 결과)
   - RC.p5(시작번호, 글)      : 한 줄 = 문장|정답|오답|오답|오답|유형|해설|해석
   - RC.passages(part, 시작번호, 글) : Part 6·7 지문 묶음 (형식은 data/part6_02.js 상단) */
window.RC = (function () {
  const pad = n => String(n).padStart(3, '0');
  const push = s => (window.TOEIC_SETS = window.TOEIC_SETS || []).push(s);
  function mix(choices, seed) {
    let x = Math.imul(seed + 17, 2654435761) >>> 0;
    const rnd = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x; };
    for (let i = 0; i < 8; i++) rnd();
    const a = choices.map((c, i) => [c, i]);
    for (let i = a.length - 1; i > 0; i--) { const j = (rnd() >>> 9) % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return { choices: a.map(c => c[0]), answer: a.findIndex(c => c[1] === 0) };
  }
  function p5(start, text) {
    text.trim().split('\n').forEach((line, i) => {
      const f = line.trim().split('|'), id = 'p5-' + pad(start + i);
      const q = Object.assign({ id, q: f[0].replace('___', '-------') }, mix(f.slice(1, 5), start + i), { type: f[5], explain: f[6], ko: f[7] });
      push({ id, part: 5, questions: [q] });
    });
  }
  // 지문 하나: "# 제목" / 영어 지문 / "== " 해석 / "? " 문제 줄들, 지문 사이는 "----" 줄
  function passages(part, start, text) {
    text.trim().split(/\n----\n/).forEach((block, k) => {
      const no = start + k, id = 'p' + part + '-' + pad(no);
      const lines = block.trim().split('\n');
      const title = lines[0].replace(/^# /, '');
      const eq = lines.indexOf('=='), fq = lines.findIndex(l => l.startsWith('? '));
      const passage = lines.slice(1, eq).join('\n').trim(), ko = lines.slice(eq + 1, fq).join('\n').trim();
      const questions = lines.slice(fq).filter(l => l.startsWith('? ')).map((l, i) => {
        const f = l.slice(2).split('|'), qid = id + '-' + (i + 1);
        if (part === 6) return Object.assign({ id: qid, blank: i + 1, q: `빈칸 (${i + 1})에 들어갈 가장 알맞은 ${f[4] === '문장 삽입' ? '문장은' : '것은'}?` }, mix(f.slice(0, 4), no * 10 + i), { type: f[4], explain: f[5] });
        return Object.assign({ id: qid, q: f[0] }, mix(f.slice(1, 5), no * 10 + i), { type: f[5], explain: f[6], ko: f[7] });
      });
      push({ id, part, title, passage, ko, questions });
    });
  }
  return { p5, passages };
})();
