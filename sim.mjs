// 操作の型ごとに通しで回して、止まれるか・どこで止まるかを数える（原文24章の8つ＋人の速さ）
// node sim.mjs [回数]
import { newGame, step, record, analyze, curveAt, railAt, nextRail, P, DT } from './js/core.js';

function run(bot, seed = 1) {
  const g = newGame();
  let rnd = seed * 9301 + 49297;
  const R = () => ((rnd = (rnd * 9301 + 49297) % 233280) / 233280);
  const st = { L: false, R: false, mem: {} };
  let n = 0;
  while (!g.over && n < 60 * 120) { const inp = bot(g, st, R, n); step(g, inp); n++; }
  return { ...record(g), why: analyze(g) };
}

// 片側の判断（観測は view = 遅れた状態）
function sideCtl(view, sd, cfg, g, mem, R) {
  const k = sd.name;
  const s = view[k];
  const other = view[k === 'L' ? 'R' : 'L'];
  // 押しているか
  let want = mem[k] ?? false;
  if (s.st === 'conn') {
    const relT = cfg.relT + (cfg.noise ? (R() - 0.5) * 0.12 : 0);
    if (s.T >= relT) want = false;
    if (s.H >= cfg.relH) want = false;
    // 片側に寄りすぎたら強い側を離す
    if (cfg.bal && Math.abs(view.B) > cfg.bal && Math.sign(view.B) === (k === 'R' ? 1 : -1)) want = false;
  } else if (s.st === 'idle' || s.st === 'aim' || s.st === 'fire') {
    if (s.H <= cfg.reH) want = true; else want = false;
    // 継ぎ目の直前は張り直さない（すぐ外れる）
    if (cfg.seam) { const seg = railAt(k, view.s); if (seg && seg[1] - view.s < view.v * 0.6) want = false; }
    if (cfg.bal && Math.abs(view.B) > cfg.bal && Math.sign(view.B) === (k === 'R' ? 1 : -1)) want = false;
  } else want = false; // broken / hot は離して待つ
  if (s.st === 'broken' || s.st === 'hot') want = false;
  mem[k] = want;
  return want;
}

function snap(g) {
  return { s: g.s, v: g.v, B: g.B,
    L: { st: g.L.st, T: g.L.T, H: g.L.H }, R: { st: g.R.st, T: g.R.T, H: g.R.H } };
}

function smart(cfg, delay = 0) {
  return (g, st, R, n) => {
    const hist = st.mem.hist || (st.mem.hist = []);
    hist.push(snap(g));
    const d = Math.round(delay * 60);
    const view = hist[Math.max(0, hist.length - 1 - d)];
    if (hist.length > 200) hist.shift();
    return { L: sideCtl(view, g.L, cfg, g, st.mem, R), R: sideCtl(view, g.R, cfg, g, st.mem, R) };
  };
}

const bots = {
  '1 なにもしない': () => ({ L: false, R: false }),
  '2 両側押しっぱなし': () => ({ L: true, R: true }),
  '3 片側だけ（離して張り直す）': smart({ relT: 1.05, relH: 95, reH: 999, single: 1 }),
  '4 連打': (g, st, R, n) => { const on = (n % 8) < 3; return { L: on, R: on }; },
  '5 左右交互 1.5秒': (g, st, R, n) => { const ph = Math.floor(n / 90) % 2; return { L: ph === 0, R: ph === 1 }; },
  '6 張力警告で離す': smart({ relT: 1.05, relH: 101, reH: 999 }),
  '7 熱も見る': smart({ relT: 1.05, relH: 80, reH: 50, bal: 0.55 }),
  '8 上手い人': smart({ relT: 1.08, relH: 80, reH: 50, bal: 0.5, seam: 1 }),
  '人の速さ（0.5秒遅れ・熱も見る）': smart({ relT: 1.0, relH: 70, reH: 45, bal: 0.5, noise: 1 }, 0.5),
  '人の速さ（0.5秒遅れ・警告で離す）': smart({ relT: 1.02, relH: 101, reH: 999, noise: 1 }, 0.5),
  '初見（0.6秒遅れ・離すのが遅い）': smart({ relT: 1.1, relH: 101, reH: 999, noise: 1 }, 0.6),
  '初見（0.6秒遅れ・早めに離す）': smart({ relT: 0.9, relH: 101, reH: 999, noise: 1 }, 0.6),
};
// 片側だけ: 右は使わない
const one = bots['3 片側だけ（離して張り直す）'];
bots['3 片側だけ（離して張り直す）'] = (g, st, R, n) => { const o = one(g, st, R, n); return { L: o.L, R: false }; };

const N = +(process.argv[2] || 12);
for (const [name, b] of Object.entries(bots)) {
  const rs = []; for (let i = 0; i < N; i++) rs.push(run(b, i + 1));
  const wins = rs.filter(r => r.win);
  const avgLeft = wins.length ? (wins.reduce((a, r) => a + r.left, 0) / wins.length).toFixed(0) : '-';
  const avgV = rs.filter(r => !r.win).map(r => r.vEnd);
  const why = {}; rs.forEach(r => r.why.forEach(w => why[w] = (why[w] || 0) + 1));
  const r0 = rs[0];
  console.log(`${name.padEnd(22)} 成功 ${wins.length}/${N}  残り平均 ${avgLeft}m  失敗時の速さ ${avgV.length ? Math.min(...avgV) + '〜' + Math.max(...avgV) + 'km/h' : '-'}  破断${r0.breaks} 熱${r0.heats} 最大B${r0.maxB} 時間${r0.time}s  理由${JSON.stringify(why)}`);
}
