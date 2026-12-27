// 2D 기물(Gioco)을 우리 기물 틀(48x72)에 맞춰 src/data/art.json에 넣는다. 모양과 색은 그대로 두고 크기와 자리만 맞춘다
// node bench/gioco.js <lichess public/piece/gioco 폴더>
const fs = require('fs'), dir = process.argv[2], f = __dirname + '/../src/data/art.json', a = JSON.parse(fs.readFileSync(f, 'utf8')), N = { 1: 'P', 2: 'N', 3: 'B', 4: 'R', 5: 'Q', 6: 'K' };
for (const c of 'wb') for (const n in N) {
  const s = fs.readFileSync(`${dir}/${c}${N[n]}.svg`, 'utf8').trim().replace(/ width="50mm" height="50mm"/, ' x="2.95" y="27.8" width="42.1" height="42.1"');
  if (!s.includes('x="2.95"') || !s.includes('viewBox="0 0 50 50"')) throw Error('형식이 달라요: ' + c + N[n]);
  a.two[c + n] = 'data:image/svg+xml;base64,' + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 72">${s}</svg>`).toString('base64');
}
fs.writeFileSync(f, JSON.stringify(a));
