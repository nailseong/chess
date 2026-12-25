// 컴퓨터 단계끼리 붙여 레이팅 차이를 잰다. node bench/strength.js 판수 묶음(0 또는 1)
// sf.js는 Stockfish를 감싼 작은 모듈로, go(fen, 'depth 6', 60)이 [{cp, pv}]를 돌려주면 된다
global.Chess=require('../src/engine.js');const C=require('../src/coach.js'),{Pos}=Chess,mk=require('../../gen/sf.js');
const START='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
// 이름: [k, find, see, depth]
const P={a:[3,.25,.40,4],b:[4,.40,.56,5],c:[4,.55,.72,6],d:[4,.62,.78,6],e:[4,.69,.83,7],f:[4,.76,.88,7],g:[5,.86,.95,8],h:[5,.94,.985,9]};
const N=+process.argv[2]||40,part=+process.argv[3]||0,fs=require('fs');
(async()=>{const sf=mk();const an=async(f,d)=>(await sf.go(f,'depth '+d,60)).filter(Boolean).map(x=>({cp:x.cp,pv:x.pv.split(' ')}));
const K=Object.keys(P),pairs=K.slice(1).map((k,i)=>[K[i],k]).filter((_,i)=>i%2===part);
async function mv(p,last,o){const [k,find,see,d]=o,A=await an(p.fen(),d);return C.human(p.fen(),last,A,{k,find,see})}
for(const [x,y] of pairs){let s=0,n=0;for(let g=0;g<N;g++){const p=new Pos(START),w=g%2?x:y,seen={};let last='',e=null;for(let i=0;i<160&&!(e=p.end());i++){const u=await mv(p,last,P[p.t>0?w:(w===x?y:x)]);p.make(p.parse(u));last=u;const key=p.fen().split(' ').slice(0,4).join(' ');if((seen[key]=(seen[key]||0)+1)>=3){e='rep';break}}
let r=.5;if(e==='mate')r=(p.t>0?(w===x?y:x):w)===y?1:0;else if(!e){const a=((await an(p.fen(),8))[0]?.cp||0)*p.t;r=Math.abs(a)<200?.5:((a>0?w:(w===x?y:x))===y?1:0)}s+=r;n++}
const q=Math.min(.985,Math.max(.015,s/n));fs.appendFileSync('strength.txt',`${x}<${y} ${s}/${n} Δ${Math.round(400*Math.log10(q/(1-q)))}\n`)}
process.exit()})()
