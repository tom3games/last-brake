// LAST BRAKE の計算の本体。DOM なし（node の sim と画面で同じ物を回す）。
// 1ステップ = 1/60 秒固定。入力は左右それぞれ「指が触れているか」だけ。

export const DT = 1 / 60;
export const P = {
  v0: 300 / 3.6,        // 83.33 m/s
  len: 1200,            // 終端までの距離
  natural: 0.3,         // 自然減速 m/s²
  maxSide: 3.6,         // 片側の最大の減速寄与 m/s²
  fireTime: 0.2,        // 射出から接続まで
  t0: 0.2,              // 接続直後の張力
  rampTo1: 1.0,         // 長押し 1 秒で T=1.0
  creep: 0.12,          // 以降 毎秒 +0.12
  tMax: 1.3,
  breakT: 1.12,         // これを超えて
  breakHold: 0.35,      // この秒数続くと破断
  breakRecover: 1.2,
  heatK: 32,            // 接続中 毎秒 32×T²
  coolK: 30,            // 解除中 毎秒 30
  heatLock: 40,         // 強制解除後 40 以下で再使用
  balK: 0.9,            // 左右差の積算
  balReturn: 0.25,      // 中央への復帰
  balWarn: 0.65,
  stumbleTime: 0.8,
  stopV: 0.3,
};

// 制動レール。列車の先頭の位置 s（m）で接続できる区間。左右で継ぎ目をずらす。
// 0〜300 長いレール / 300〜750 継ぎ目 / 750〜1050 カーブ / 1050〜1200 緊急レール
export const RAILS = {
  L: [[0, 318], [330, 440], [452, 556], [568, 668], [680, 760], [772, 1046], [1054, 1200]],
  R: [[0, 292], [304, 392], [404, 506], [518, 616], [628, 724], [736, 1036], [1046, 1200]],
};
// 右へ曲がるカーブ（外側＝左）。curv は 0〜1
export function curveAt(s) {
  const a = 760, b = 1040;
  if (s <= a || s >= b) return 0;
  const u = (s - a) / (b - a);
  return Math.sin(Math.PI * u);
}
export const CURVE_DIR = 1; // +1 = 右カーブ（左が外側）

export function railAt(side, s) {
  for (const [a, b] of RAILS[side]) if (s >= a && s < b) return [a, b];
  return null;
}
// 次の区間の始まり（予告用）
export function nextRail(side, s) {
  for (const [a, b] of RAILS[side]) if (a > s) return [a, b];
  return null;
}

function mkSide(name) {
  return {
    name,
    st: 'idle',       // idle aim fire conn broken hot
    t: 0,             // 状態の経過
    T: 0,             // 張力
    held: 0,          // 接続してから押している秒数
    H: 0,             // 熱
    over: 0,          // breakT を超えている秒数
    needLift: false,  // 強制解除の後は指を一度離すまで反応しない
    seg: null,        // 接続しているレール区間
    shoe: 0,          // 制動シューの位置（列車と一緒に滑る）
    eff: 0,
    angle: 0.85,
    ev: [],           // このステップの出来事（画面と音へ）
  };
}

export function newGame() {
  return {
    s: 0, v: P.v0, time: 0, a: 0,
    B: 0, down: 0,
    L: mkSide('L'), R: mkSide('R'),
    over: false, win: false, endTime: 0,
    stats: { wires: 0, breaks: 0, heats: 0, maxT: 0, maxB: 0, stumbles: 0,
             onTime: { L: 0, R: 0 }, idleRail: { L: 0, R: 0 }, warnTime: 0,
             heatsBy: { L: 0, R: 0 }, breaksBy: { L: 0, R: 0 }, lateRelease: 0, sumT: 0 },
    ev: [],
  };
}

function release(g, sd, why) {
  sd.st = why === 'broken' ? 'broken' : why === 'hot' ? 'hot' : 'idle';
  sd.t = 0; sd.T = 0; sd.held = 0; sd.over = 0; sd.seg = null; sd.eff = 0;
  if (why !== 'lift') sd.needLift = true;
  g.ev.push({ k: why === 'lift' ? 'release' : why, side: sd.name });
}

function sideStep(g, sd, down, dt) {
  sd.t += dt;
  if (!down) sd.needLift = false;
  const pressed = down && !sd.needLift && g.down <= 0;
  const curv = curveAt(g.s);
  const outer = (CURVE_DIR > 0 ? 'L' : 'R') === sd.name;

  switch (sd.st) {
    case 'idle':
      if (pressed) { sd.st = 'aim'; sd.t = 0; }
      break;
    case 'aim':
      if (!pressed) { sd.st = 'idle'; sd.t = 0; break; }
      if (railAt(sd.name, g.s + 4)) { sd.st = 'fire'; sd.t = 0; g.ev.push({ k: 'fire', side: sd.name }); }
      break;
    case 'fire':
      if (!pressed) { sd.st = 'idle'; sd.t = 0; break; }
      if (sd.t >= P.fireTime) {
        const seg = railAt(sd.name, g.s);
        if (!seg) { sd.st = 'aim'; sd.t = 0; break; }
        sd.st = 'conn'; sd.t = 0; sd.T = P.t0; sd.held = 0; sd.over = 0; sd.seg = seg; sd.shoe = g.s;
        g.stats.wires++;
        g.ev.push({ k: 'connect', side: sd.name });
      }
      break;
    case 'conn': {
      if (!pressed) { release(g, sd, 'lift'); break; }
      // シューがレールの終わりに来たら外れる（指が触れていれば次の区間を狙う）
      if (g.s >= sd.seg[1] - 0.5) {
        sd.st = 'aim'; sd.t = 0; sd.T = 0; sd.held = 0; sd.over = 0; sd.seg = null; sd.eff = 0;
        g.ev.push({ k: 'railEnd', side: sd.name });
        break;
      }
      sd.held += dt;
      sd.shoe = g.s;
      // 張力: 1 秒で 1.0 まで、その後は毎秒 +0.12。カーブの外側は遠心力で上がりやすい
      const ramp = (1 - P.t0) / P.rampTo1;
      let dT = sd.T < 1 ? ramp : P.creep;
      if (outer) dT += 0.18 * curv;
      sd.T = Math.min(P.tMax, sd.T + dT * dt);
      // 熱
      sd.H += P.heatK * sd.T * sd.T * (outer ? 1 + 0.35 * curv : 1) * dt;
      if (sd.T > g.stats.maxT) g.stats.maxT = sd.T;
      g.stats.onTime[sd.name] += dt;
      g.stats.sumT += sd.T * dt;
      if (sd.T > P.breakT) {
        sd.over += dt;
        if (sd.over >= P.breakHold) {
          g.stats.breaks++; g.stats.breaksBy[sd.name]++;
          // 反動: 切れた側と逆へ体が振られる
          g.B += (sd.name === 'L' ? 0.28 : -0.28);
          release(g, sd, 'broken');
          break;
        }
      } else sd.over = 0;
      if (sd.T > 1.0) g.stats.lateRelease += dt;
      if (sd.H >= 100) {
        sd.H = 100; g.stats.heats++; g.stats.heatsBy[sd.name]++;
        release(g, sd, 'hot');
        break;
      }
      break;
    }
    case 'broken':
      if (sd.t >= P.breakRecover) { sd.st = 'idle'; sd.t = 0; g.ev.push({ k: 'recover', side: sd.name }); }
      break;
    case 'hot':
      if (sd.H <= P.heatLock) { sd.st = 'idle'; sd.t = 0; g.ev.push({ k: 'cooled', side: sd.name }); }
      break;
  }
  if (sd.st !== 'conn') {
    sd.H = Math.max(0, sd.H - P.coolK * dt);
    sd.eff = 0;
    if (railAt(sd.name, g.s) && sd.st === 'idle') g.stats.idleRail[sd.name] += dt;
  } else {
    // 角度係数: 普段 0.85。カーブの内側はワイヤーが斜めになり 0.68 まで落ちる
    sd.angle = outer ? 0.85 + 0.15 * curv : 0.85 - 0.17 * curv;
    const tensionF = Math.min(1, sd.T);
    const posture = 1 - 0.4 * Math.max(0, Math.abs(g.B) - 0.35);
    // 熱が 60 を超えると制動シューが焼けて効きが落ちる（フェード）
    const fade = 1 - 0.45 * Math.max(0, (sd.H - 60) / 40);
    sd.eff = tensionF * sd.angle * posture * fade;
  }
}

// 1 ステップ進める。inp = { L: bool, R: bool }
export function step(g, inp) {
  if (g.over) { g.ev = []; return g; }
  const dt = DT;
  g.ev = [];
  g.time += dt;
  if (g.down > 0) {
    g.down -= dt;
    if (g.down <= 0) g.ev.push({ k: 'standUp' });
  }
  sideStep(g, g.L, !!inp.L, dt);
  sideStep(g, g.R, !!inp.R, dt);

  // 左右バランス（+ が右へ傾く）
  const diff = g.R.eff - g.L.eff;
  g.B += P.balK * diff * dt;
  // カーブでは外側（左）へ体を持っていかれる
  g.B += -CURVE_DIR * 0.22 * curveAt(g.s) * dt;
  if (Math.abs(g.B) > 0) {
    const r = Math.min(Math.abs(g.B), P.balReturn * dt);
    g.B -= Math.sign(g.B) * r;
  }
  g.B = Math.max(-1, Math.min(1, g.B));
  const ab = Math.abs(g.B);
  if (ab > g.stats.maxB) g.stats.maxB = ab;
  if (ab >= P.balWarn) g.stats.warnTime += dt;
  if (ab >= 1 && g.down <= 0) {
    g.stats.stumbles++;
    if (g.L.st === 'conn' || g.L.st === 'fire' || g.L.st === 'aim') release(g, g.L, 'stumble');
    if (g.R.st === 'conn' || g.R.st === 'fire' || g.R.st === 'aim') release(g, g.R, 'stumble');
    g.L.needLift = true; g.R.needLift = true;
    g.down = P.stumbleTime;
    g.B = Math.sign(g.B) * 0.45;
    g.ev.push({ k: 'stumble' });
  }

  // 減速と距離
  const a = P.natural + P.maxSide * (g.L.eff + g.R.eff);
  g.a = a;
  g.v = Math.max(0, g.v - a * dt);
  g.s += g.v * dt;

  if (g.s >= P.len) {
    g.s = P.len; g.over = true; g.win = false; g.endTime = g.time;
    g.ev.push({ k: 'fail' });
  } else if (g.v <= P.stopV) {
    g.v = 0; g.over = true; g.win = true; g.endTime = g.time;
    g.ev.push({ k: 'win' });
  }
  return g;
}

// 失敗・成功の理由を記録から決める（実際の履歴だけを見る）
export function analyze(g) {
  const st = g.stats, out = [];
  if (g.win) return out;
  const hb = st.heatsBy, bb = st.breaksBy;
  if (hb.L + hb.R >= 2) out.push(hb.R > hb.L ? 'heatR' : hb.L > hb.R ? 'heatL' : 'heat');
  if (bb.L + bb.R >= 2 || st.lateRelease > g.time * 0.3) out.push('late');
  if (st.stumbles >= 1 || st.warnTime > 2.5) out.push('balance');
  const on = (st.onTime.L + st.onTime.R) / 2;
  if (on > 0 && st.sumT / (st.onTime.L + st.onTime.R) < 0.78) out.push('weak');
  if (on < g.time * 0.45) out.push('short');
  if (st.idleRail.L + st.idleRail.R > g.time * 0.8) out.push('idle');
  if (!out.length) out.push(g.v < 12 ? 'close' : 'short');
  return out.slice(0, 2);
}

// 記録の比べ方: 残り距離（多いほど良い）→破断が少ない→熱が少ない→左右差が小さい
export function better(a, b) {
  if (!b) return true;
  if (a.win !== b.win) return a.win;
  if (!a.win) return a.vEnd < b.vEnd;
  if (Math.abs(a.left - b.left) > 0.05) return a.left > b.left;
  if (a.breaks !== b.breaks) return a.breaks < b.breaks;
  if (a.heats !== b.heats) return a.heats < b.heats;
  return a.maxB < b.maxB;
}
export function record(g) {
  return { win: g.win, left: +(P.len - g.s).toFixed(1), vEnd: +(g.v * 3.6).toFixed(1),
    time: +g.endTime.toFixed(2), wires: g.stats.wires, breaks: g.stats.breaks, heats: g.stats.heats,
    maxT: +g.stats.maxT.toFixed(2), maxB: +g.stats.maxB.toFixed(2) };
}
