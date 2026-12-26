// 엔드게임 주제마다 시작 국면을 여러 개 만들고, 목표가 정말 가능한지 확인한다: node bench/endgames.js easy.json
const fs=require('fs'),C=require('../src/engine.js'),sf=require('../../gen/sf.js')(),{Pos,from,to}=C,V=[0,1,3,3,5,9,0];
let seed=7;const rnd=n=>{seed=seed*16807%2147483647;return seed%n},FL='abcdefgh';
// 칸은 'e4' 꼴. 기물 배치로 FEN을 만든다
const fen=(o,t='w')=>{const g=[...Array(8)].map(()=>Array(8).fill(''));for(const[p,s]of o){const r=8-+s[1],c=FL.indexOf(s[0]);if(g[r][c])return null;g[r][c]=p}return g.map(r=>{let s='',e=0;for(const x of r)if(x){s+=(e||'')+x;e=0}else e++;return s+(e||'')}).join('/')+` ${t} - - 0 1`};
const sq=(f,r)=>FL[f]+(r+1),d=(a,b)=>Math.max(Math.abs(FL.indexOf(a[0])-FL.indexOf(b[0])),Math.abs(a[1]-b[1]));
const legal=f=>{const p=new Pos(f);return d(p.name(p.k[0]),p.name(p.k[1]))>1&&!p.inCheck(-p.t)&&p.legal().length>0};
const ev=async(f,n=1,dp=18)=>(await sf.go(f,'depth '+dp,n)).filter(Boolean);
const any=()=>sq(rnd(8),rnd(8)),mid=()=>sq(2+rnd(4),2+rnd(4));
async function fill(n,make,ok,lim=20000){const S=[];let g=0;while(S.length<n&&g++<lim){const f=make();if(!f||S.includes(f)||!legal(f))continue;if(await ok(f))S.push(f)}console.log('  ',S.length,'개,',g,'번 시도',Math.round(performance.now()/1000)+'초');return S}
const flip=f=>{const[a,...r]=f.split(' ');return[a.split('/').map(x=>[...x].reverse().join('')).join('/'),...r].join(' ')};
const mate=lim=>async f=>{if(new Pos(f).inCheck())return false;const r=await ev(f,1,14);return r[0].cp>=900&&r[0].cp<9995};
const kp=f=>C.kpk(new Pos(f));
(async()=>{const out={};
out.ladder=await fill(6,()=>fen([['R',sq(rnd(8),rnd(2))],['R',sq(rnd(8),rnd(2))],['K',sq(rnd(8),0)],['k',mid()]]),mate(9));
out.kqk=await fill(7,()=>fen([['Q',sq(rnd(8),rnd(3))],['K',sq(rnd(8),0)],['k',mid()]]),mate(11));
out.krk=await fill(7,()=>fen([['R',sq(rnd(8),rnd(3))],['K',sq(rnd(8),rnd(2))],['k',mid()]]),mate(17));
// 킹이 여섯째 줄에서 폰을 앞선 국면
out['opp-win']=await fill(7,()=>{const f=1+rnd(6);return fen([['P',sq(f,3+rnd(2))],['K',sq(Math.max(0,Math.min(7,f-1+rnd(3))),5)],['k',sq(Math.max(0,Math.min(7,f-2+rnd(5))),7)]])},async f=>kp(f)===1);
// 폰을 먼저 밀면 비기고, 킹을 먼저 보내야 이기는 국면
out.lead=await fill(8,()=>{const f=1+rnd(6);return fen([['P',sq(f,1+rnd(3))],['K',sq(Math.max(0,Math.min(7,f-1+rnd(3))),rnd(3))],['k',sq(Math.max(0,Math.min(7,f-2+rnd(5))),5+rnd(3))]])},async f=>{if(kp(f)!==1)return false;const p=new Pos(f),L=p.legal();let push=0,w=0;for(const m of L){const pw=p.b[from(m)]===1;p.make(m);const x=C.kpk(p)===1;p.undo();if(pw){if(x)return false;push++}else if(x)w++}return push>0&&w>0&&w<=2});
// 흑이 비길 수 있는 물러나기가 하나뿐인 국면
out['opp-draw']=await fill(8,()=>{const f=1+rnd(6),r=2+rnd(3);return fen([['P',sq(f,r)],['K',sq(Math.max(0,Math.min(7,f-1+rnd(3))),r+rnd(2))],['k',sq(Math.max(0,Math.min(7,f-1+rnd(3))),r+2+rnd(2))]],'b')},async f=>{const p=new Pos(f);if(kp(f)!==0||p.legal().some(m=>p.b[to(m)]))return false;let n=0;for(const m of p.legal()){p.make(m);if(C.kpk(p)===0)n++;p.undo()}return n===1});
out.square=await fill(8,()=>fen([['P',sq(rnd(8),1+rnd(4))],['K',sq(rnd(8),rnd(2))],['k',any()]]),async f=>{const p=new Pos(f),P=p.name(p.b.findIndex(x=>x===1)),k=p.name(p.k[1]),K=p.name(p.k[0]);if(kp(f)!==1||d(P,K)<4)return false;const q=8-P[1],need=q-(P[1]==='2'?1:0);if(d(k,P[0]+'8')!==need+1)return false;const m=p.legal().filter(m=>p.b[from(m)]===1);let w=0;for(const x of p.legal()){const pw=p.b[from(x)]===1;p.make(x);if(C.kpk(p)===1&&!pw)w++;p.undo()}return m.length&&w===0});
out.break=['8/ppp5/8/PPP5/8/6k1/8/6K1 w - - 0 1'];out.break.push(flip(out.break[0]));
// 폰 수가 많은 쪽에서 패스드 폰 만들기
const pw=(P,p,K,k)=>fen([...P.map(s=>['P',s]),...p.map(s=>['p',s]),['K',K],['k',k]]);
const near=(s,n=1)=>sq(Math.max(0,Math.min(7,FL.indexOf(s[0])-n+rnd(2*n+1))),Math.max(0,Math.min(7,+s[1]-1-n+rnd(2*n+1))));
const won=(lo,hi=99999)=>async f=>{const p=new Pos(f);if(p.inCheck()||(await ev(f,1,9))[0].cp<lo*.6)return false;const r=await ev(f,1,20);return r[0].cp>=lo&&r[0].cp<=hi};
const two=(a,b)=>()=>{const f=(rnd(2)?a:b)();return f&&rnd(2)?flip(f):f};
out.make=await fill(6,two(()=>pw(['f4','g4','h4'],['f6','g7'],near('e3'),near('e6')),()=>pw(['e4','f4','g2'],['e6','g7'],near('d4'),near('d6'))),won(350));
out.outside=await fill(8,two(()=>pw([sq(rnd(2),2+rnd(3)),'f4','g3','h4'],['f5','g6','h5'],near('d4'),near('d6')),()=>pw([sq(rnd(2),2+rnd(3)),'f3','g2','h3'],['f6','g7','h6'],near('e4'),near('d6'))),won(450));
// 룩은 패스드 폰 뒤에
out.behind=await fill(8,two(()=>fen([['P',sq(rnd(2),3+rnd(2))],['R',sq(2+rnd(4),rnd(3))],['P','f2'],['P','g3'],['P','h4'],['p','f7'],['p','g6'],['p','h5'],['r',sq(rnd(8),rnd(8))],['K','g2'],['k','g7']]),()=>fen([['P',sq(rnd(2),4)],['R',sq(1+rnd(5),1)],['P','f2'],['P','g2'],['P','h3'],['p','f7'],['p','g7'],['p','h6'],['r',sq(rnd(8),rnd(8))],['K','h2'],['k','h7']])),async f=>{const p=new Pos(f);if(p.inCheck()||(await ev(f,1,8))[0].cp<180)return false;const q=await ev(f,1,11),z=p.parse(q[0].pv.split(' ')[0]);if(p.b[from(z)]!==4)return false;const r=await ev(f,2,18);if(r.length<2||r[0].cp<250||r[0].cp>900||r[0].cp-r[1].cp<60)return false;const m=p.parse(r[0].pv.split(' ')[0]),P=[...p.b.keys()].find(s=>p.b[s]===1&&(s%10<3||s%10>6)&&![...p.b.keys()].some(x=>p.b[x]===-1&&Math.abs(x%10-s%10)<2));return P&&p.b[from(m)]===4&&to(m)%10===P%10&&to(m)>P&&!p.b[to(m)]});
// 앞선 판 끝내기: 실전에서 나온 국면
console.log('실전');const pool=JSON.parse(fs.readFileSync(process.argv[2])),got={convr:[],convm:[],convx:[],convp:[]},seen=new Set();
for(const z of pool){if(Object.values(got).every(x=>x.length>=10))break;if(!z.t.includes('endgame')||z.t.includes('mate'))continue;const p=new Pos(z.f);for(const u of z.m)p.make(p.parse(u));if(p.end())continue;
 const me=-p.t,n=[1,-1].map(s=>{const a=[0,0,0,0,0,0];for(let i=21;i<99;i++){const x=p.b[i]*s*me;if(x>0&&x<6)a[x]++}return a}),[A,B]=n,sum=a=>a[2]*3+a[3]*3+a[4]*5+a[5]*9,pc=a=>a[2]+a[3]+a[4]+a[5];if(A[5]||B[5]||A[1]<2||B[1]<1||Math.abs(A[1]-B[1])>1)continue;
 const df=sum(A)-sum(B),k=pc(A)===1&&!pc(B)&&A[4]?'convr':pc(A)===1&&!pc(B)?'convm':(pc(A)===2&&pc(B)===1&&A[4]&&B[4]&&df===3)?'convx':!pc(A)&&!pc(B)&&A[1]>B[1]?'convp':0;if(!k||got[k].length>=10)continue;if(B[1]<(k==='convp'?1:2))continue;
 const r=await ev(p.fen(),1,16);p.make(p.parse(r[0].pv.split(' ')[0]));if(p.end()||p.inCheck())continue;const f=p.fen().replace(/\d+ \d+$/,'0 1'),e=(await ev(f,1,18))[0].cp;if(e<(k==='convp'?350:420)||e>9980)continue;
 const key=f.split(' ')[0];if(seen.has(key))continue;seen.add(key);got[k].push(f);console.log(k,got[k].length)}
Object.assign(out,got);
// 나중에: 좌우를 뒤집어 둘로
for(const e of require('../src/lessons.js').endgames)if(e.fen&&!out[e.id])out[e.id]=e.id==='wrong-bishop'?[e.fen,'6k1/8/6K1/7P/8/3B4/8/8 b - - 0 1']:[e.fen,flip(e.fen)];
for(const e of require('../src/lessons.js').endgames)if(e.fen&&!out[e.id].includes(e.fen))out[e.id].unshift(e.fen);
for(const k in out){const E=[];for(const f of out[k])E.push((await ev(f,1,16))[0]?.cp);console.log(k,out[k].length,E.join(' '),'|',out[k].at(-1))}
fs.writeFileSync(__dirname+'/../src/data/endgames.json',JSON.stringify(out));sf.kill()})();
