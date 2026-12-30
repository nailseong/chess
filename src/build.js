const fs=require('fs');const C=require(__dirname+'/engine.js');const L=require('./lessons.js');
let T=[0,1,2].flatMap(i=>JSON.parse(fs.readFileSync(__dirname+'/data/tac_'+i+'.json')));
const V=[0,1,3,3,5,9,50];
const themed=[];for(const z of T){if(!z.pre)continue;const p=new C.Pos(z.f),s=p.t,m=p.parse(z.m[0]);if(!m)continue;
 const mat=q=>{let v=0;for(const x of q.b)if(x&&x!==99&&Math.abs(x)!==6)v+=Math.sign(x)*V[Math.abs(x)];return v*s};const m0=mat(p);if(m0>1)continue;const cap=Math.abs(p.b[C.to(m)]),pc=Math.abs(p.b[C.from(m)]);
 p.make(m);const chk=p.inCheck(),rec=p.legal().some(x=>C.to(x)===C.to(m));
 const p2=new C.Pos(p.fen());p2.t=s;p2.ep=0;const hits=new Set(p2.gen(true).filter(x=>C.from(x)===C.to(m)).map(x=>C.to(x)).filter(t=>V[Math.abs(p2.b[t])]>V[pc]||Math.abs(p2.b[t])===6||(!p2.attacked(t,-s)&&V[Math.abs(p2.b[t])]>=3)));if(chk&&p2.gen(true).some(x=>C.from(x)===C.to(m)&&Math.abs(p2.b[C.to(x)])===6))hits.add('k');p.undo();
 if(z.m.length===1&&cap&&!rec)continue; // 그냥 놓인 기물 잡기
 const q=new C.Pos(z.f);let low=0;z.m.forEach((u,i)=>{q.make(q.parse(u));if(i%2)low=Math.min(low,mat(q)-m0)});
 const th=q.end()==='mate'||z.cp>9900?'mate':low<=-2?'sac':hits.size>1?'fork':!cap&&!chk?'quiet':'win';
 themed.push({f:z.f,pre:z.pre,last:z.last,m:z.m,th,cp:z.cp})}
themed.sort((a,b)=>a.m.length-b.m.length);
console.log('tactics',themed.length,themed.reduce((o,z)=>(o[z.th]=(o[z.th]||0)+1,o),{}),themed.map(z=>z.m.length).join());
const tactics=themed.map(({cp,...z})=>z).filter(z=>new C.Pos(z.f).legal().length>1);
const NT=require('./notes.js');for(const x of [...L.openings,...L.endgames]){if(!NT[x.id]||NT[x.id].length!==4)throw x.id;x.note=NT[x.id]}
const B=require(__dirname+'/basics.js');
const RP=require('./repertoire.js');
const EF=JSON.parse(fs.readFileSync(__dirname+'/data/endgames.json','utf8'));for(const x of L.endgames){if(!EF[x.id])throw x.id;x.fens=EF[x.id];delete x.fen}
const D={openings:L.openings,groups:RP.groups,lines:RP.lines.map(({my,...o})=>({...o,my})),drills:JSON.parse(fs.readFileSync(__dirname+'/data/drills.json','utf8')),endgames:L.endgames,tactics,basics:B,theme:B.theme};
// 배우는 글은 명사로 끝내고, 엔드게임과 기초의 핵심만 굵게 한다. 줄이지 못한 문장이 있으면 멈춘다
const NN=require('./noun.js');Object.assign(D,NN.deep({openings:D.openings,groups:D.groups,lines:D.lines,endgames:D.endgames,basics:[...B],theme:B.theme}));
for(const x of D.endgames)x.tip=NN.bold(x.tip);for(const x of D.basics)if(x.note)x.note[1]=NN.bold(x.note[1]);const TREE=require('./tree.js').trim().split('\n').map(l=>l[0]==='>'?l:l.split('|').map((x,i)=>i===2?' '+NN.noun(x.trim()):x).join('|')).join('\n');
if(NN.odd.size||NN.unused().length)throw Error('noun.js: '+[...NN.odd,...NN.unused()].join(' / '));
// 입체 기물은 고른 사람만 받도록 web/p3/에 파일로 둔다. art.json에는 그 주소만 있다
const js='const ARTS = '+fs.readFileSync(__dirname+'/data/art.json','utf8').replace(/,/g,(m,i,t)=>t[i+1]==='"'?',\n':m)+';\nconst D = {\n'+Object.entries(D).map(([k,a])=>Array.isArray(a)?`${k}: [\n${a.map(x=>JSON.stringify(x)).join(',\n')}\n]`:`${k}: ${JSON.stringify(a)}`).join(',\n')+'\n};';
// 모양은 style.css에 두고, 숫자 글꼴은 그 안에 데이터로 넣는다. 홈 그림은 web/에 따로 두어 지금 화면(밝음, 어두움)의 것만 받는다
const uri=(f,t)=>`data:${t};base64,`+fs.readFileSync(__dirname+'/data/'+f).toString('base64');
const css=fs.readFileSync(__dirname+'/style.css','utf8').replace('/*NUM500*/',()=>uri('num-500.woff2','font/woff2')).replace('/*NUM600*/',()=>uri('num-600.woff2','font/woff2'));
const h=fs.readFileSync(__dirname+'/app.html','utf8').replace('/*STYLE*/',()=>css).replace('/*ENGINE*/',()=>fs.readFileSync(__dirname+'/engine.js','utf8')).replace('/*POWER*/',()=>fs.readFileSync(__dirname+'/power.js','utf8')).replace('/*TREE*/',()=>TREE).replace('/*STUDY*/',()=>fs.readFileSync(__dirname+'/study.js','utf8')).replace('/*PUZZLE*/',()=>fs.readFileSync(__dirname+'/puzzle.js','utf8')).replace('/*MORE*/',()=>fs.readFileSync(__dirname+'/more.js','utf8').replace('/*BOOK*/',()=>fs.readFileSync(__dirname+'/data/book.txt','utf8'))).replace('/*COACH*/',()=>fs.readFileSync(__dirname+'/coach.js','utf8')+'\n'+fs.readFileSync(__dirname+'/report.js','utf8')).replace('/*DATA*/',()=>js);
// 주석과 빈칸을 빼서 받는 양을 줄인다(npm i 한 번 필요). esbuild가 없으면 그대로 내보낸다
let small=x=>x;try{const E=require('esbuild'),t=(s,loader)=>E.transformSync(s,{loader,minify:true,charset:'utf8',legalComments:'none',target:'es2022'}).code.trim();
 small=x=>x.replace(/(<style>)([\s\S]*?)(<\/style>)/g,(_,a,b,c)=>a+t(b,'css')+c).replace(/(<script[^>]*>)([\s\S]*?)(<\/script>)/g,(_,a,b,c)=>a+t(b,'js')+c)}catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e;console.log('esbuild 없음: 줄이지 않음')}
const api=/https:\/\/[^'\/]+/.exec(/const API = .*/.exec(h)[0])[0];
fs.writeFileSync(__dirname+'/../web/index.html',small(h).replace('<!--PWA-->',`<link rel="preconnect" href="${api}" crossorigin>`+'<link rel="manifest" href="app.webmanifest"><link rel="icon" type="image/png" href="knight-192.png"><link rel="apple-touch-icon" href="knight-180.png">'));console.log(h.length);

// 문법이 깨진 화면은 내보내지 않는다
for (const m of fs.readFileSync(__dirname+'/../web/index.html','utf8').matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) new Function(m[1]);
