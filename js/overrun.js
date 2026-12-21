// 終端からの水平移動と落下。走行の成績（1200mでの速さ・時間）は固定したまま。
export const EDGE = 4, HEIGHT = 60, NOSE = -1.5, CAR = 25, GAP = 1.1;
export const fronts = [NOSE, CAR+GAP, 2*(CAR+GAP), 3*(CAR+GAP)];
export const SPAN = 28;
const gravity = 9.81, flight = Math.sqrt(2*HEIGHT/gravity);

// 最大張力を全索で出し続けても止まれない時だけ、標識の先から接近を映す。
export function approaching(g, p) {
  const left = p.len-g.s;
  const maxBrake = p.natural+p.capacity*p.breakT*p.force;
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
  const retreat = Math.max(0, (CAR+GAP)/.53-speed);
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
  const spans = fronts.map((_,i)=>retreat ?
    Math.max(0,t-edgeTime-(i*SPAN-EDGE+start)/retreat) : 0);
  const phase = t>=duration ? 'result' : t>=impact ? 'impact' : t>=edgeTime ? 'fall' : 'break';
  return {phase, distance, duration, cars, spans, impact, edgeTime};
}
