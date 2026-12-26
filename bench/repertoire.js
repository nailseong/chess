// 내 오프닝의 수순을 확인한다: 규칙에 맞는지, 설명 수가 맞는지, 한 묶음에서 내 답이 하나인지, 엔진이 보기에 내 수가 괜찮은지
const C=require('../src/engine.js'),R=require('../src/repertoire.js'),mk=require('../../gen/sf.js'),START='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',win=c=>50+50*(2/(1+Math.exp(-.00368208*c))-1);
(async()=>{const sf=mk(),ans={};let bad=0;const memo={},ev=async f=>memo[f]??=(await sf.go(f,'depth 15',3)).filter(Boolean);
for(const o of R.lines){const p=new C.Pos(START),me=R.groups.find(g=>g.id===o.g).side==='w'?1:-1;let k=0;for(const s of o.line.split(' ')){const m=p.parse(s),f=p.fen();if(!m){console.log('둘 수 없음',o.id,s);bad++;break}const u=p.uci(m),mine=p.t===me;if(p.san(m).replace(/[+#]/,'')!==s){console.log('표기',o.id,s,p.san(m));bad++}
if(mine){k++;const key=o.g+f.split(' ').slice(0,3).join(' ');if(ans[key]&&ans[key]!==s){console.log('답이 둘',o.id,s,ans[key]);bad++}ans[key]=s}
const top=await ev(f);p.make(m);const r=(await ev(p.fen()))[0],d=win(top[0].cp)-win(-r.cp);if(d>(mine?5:12)){const q=new C.Pos(f);console.log(mine?'내 수':'상대 수',o.id,s,'-'+d.toFixed(1),'추천',top.map(x=>q.san(q.parse(x.pv.split(' ')[0]))+':'+x.cp).join(' '));if(mine)bad++}}
if(k!==o.my.length){console.log('설명 수',o.id,k,o.my.length);bad++}const e=(await ev(p.fen()))[0].cp*p.t*me;console.log(o.id,o.name,'끝 평가',e)}
console.log('문제',bad);process.exit(bad?1:0)})();
