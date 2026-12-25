/* 레이팅 → 컴퓨터의 세기. [레이팅, 떠올리는 수의 개수, 좋은 수를 떠올릴 확률, 위험을 알아챌 확률, 읽는 깊이]
   이웃한 단계끼리 200판씩 붙여 잰 차이로 간격을 맞췄고(bench/strength.js), 사이 값은 이어서 쓴다 */
const PW = [[142, 4, .40, .56, 5], [450, 4, .55, .72, 6], [573, 4, .62, .78, 6], [694, 4, .69, .83, 7], [823, 4, .76, .88, 7], [1033, 5, .86, .95, 8], [1153, 5, .94, .985, 9]];
const power = r => {
  if (r > 1153) return { elo: Math.round(2600 + Math.max(0, Math.min(1, (r - 1173) / 560)) * 590), ms: 300, old: { ms: 1500 } }; // 이 위로는 Stockfish의 힘을 조절한다
  let i = 1; while (i < PW.length - 1 && r > PW[i][0]) i++; const [a, b] = [PW[i - 1], PW[i]], t = Math.max(0, Math.min(1, (r - a[0]) / (b[0] - a[0]))), mix = j => a[j] + (b[j] - a[j]) * t;
  return { k: Math.round(mix(1)), find: mix(2), see: mix(3), depth: Math.round(mix(4)), ms: 1000, old: r < 650 ? { depth: 1, noise: 260 } : r < 930 ? { depth: 2, noise: 90 } : { ms: 250, depth: 5 } };
};
