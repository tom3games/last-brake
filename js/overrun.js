// 終端からの水平移動と落下。走行の成績（終端での速さ・時間）は固定したまま。
export const EDGE = 4, HEIGHT = 60, NOSE = -1.5, CAR = 25, GAP = 1.1;
export const fronts = [NOSE, CAR+GAP, 2*(CAR+GAP), 3*(CAR+GAP)];
export const SPAN = 28;
const gravity = 9.81, flight = Math.sqrt(2*HEIGHT/gravity);

// 最大張力を全索で出し続けても止まれない時だけ、標識の先から接近を映す。
export function approaching(g, p) {
  const left = p.len-g.s;
  const maxBrake = p.natural+p.limit;
  return left <= g.v*.52 && 2*maxBrake*left < g.v*g.v;
}

function timeToEdge(speed) {
  return Math.min(.48, EDGE/speed);
}

export function beyondSign(speed) {
  return speed*(timeToEdge(speed)+flight);
}

export function overrun(speed, t) {
  const edgeTime = timeToEdge(speed);
  const impact = edgeTime + flight;
  const distance = speed*Math.min(t,impact);
  // 低速で後続車が橋上に残る場合、端の桁から順に支持を失う。
  // 遅くても、先に落ちた車両の重みで後続は 25m/s ほどで端へ引きずり込まれる。
  const retreat = Math.max(0, 25-speed);
  const duration = impact + (fronts.at(-1)-NOSE)/(speed+retreat) + .32;
  const start = edgeTime*speed;
  const age = offset => Math.max(0,t-edgeTime-offset/(speed+retreat));
  const drop = seconds => Math.min(HEIGHT, gravity*.5*seconds**2);
  const cars = fronts.map(z=>{
    const offset = z-NOSE;
    const a = age(offset), down = drop(a);
    // 前後端の落差からピッチを出す。先頭を支点に剛体のまま回す。
    const length = CAR-(z===NOSE ? NOSE : 0);
    const pitch = -Math.atan2(down-drop(age(offset+length)),length);
    return {down,pitch};
  });
  // 橋は崩さない。低速でも先頭の重みで後続ごと端へ引きずり込む（映像の位置 slide）。
  const spans = fronts.map(()=>0);
  // 端までの映像は、遅くても edgeTime で端に届く速さで滑らせる（成績の distance は別）。
  const creep = EDGE/edgeTime, pulled = Math.max(creep, speed+retreat);
  const slide = t<edgeTime ? creep*t : EDGE+pulled*Math.min(t-edgeTime, duration-.32-edgeTime);
  const phase = t>=duration ? 'result' : t>=impact ? 'impact' : t>=edgeTime ? 'fall' : 'break';
  return {phase, distance, slide, duration, cars, spans, impact, edgeTime};
}
