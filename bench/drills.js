// 설명 문구는 2026-12-26에 체스 용어로 고쳐 drills.json에 바로 반영했다. 다시 만들 때는 아래 문구도 맞춰야 한다
// 전술 유형별 예제를 고른다. 원본은 Lichess 퍼즐 모음(CC0)의 실전 문제: node bench/drills.js easy.json
// 이름표만 믿지 않고, 판에서 그 모양(두 기물을 함께 공격, 한 줄에 겹침 등)이 실제로 나오는 문제만 남긴다
const fs=require('fs'),C=require('../src/engine.js'),mk=require('../../gen/sf.js'),{Pos,from,to}=C,V=[0,1,3,3,5,9,20],N=['','폰','나이트','비숍','룩','퀸','킹'];
const J=(k,a,b)=>N[k]+(k===2?b:a),eul=k=>J(k,'을','를'),gwa=k=>J(k,'과','와'),ga=k=>J(k,'이','가'),win=c=>50+50*(2/(1+Math.exp(-.00368208*c))-1);
const D=[[-11,-9,9,11],[-10,-1,1,10]],dirs=k=>k===3?D[0]:k===4?D[1]:k===5?[...D[0],...D[1]]:[];
const ray=(b,s,d)=>{const o=[];let q=s+d;while(b[q]!==99){if(b[q]){o.push(q);if(o.length>1)break}q+=d}return o};
const hits=(p,s)=>{const q=new Pos(p.fen()),t=Math.sign(p.b[s]),k=Math.abs(p.b[s]),r=[];if(k===1){for(const x of[s-10*t-1,s-10*t+1])if(q.b[x]!==99&&q.b[x]*t<0)r.push(x)}else if(k===2){for(const d of[-21,-19,-12,-8,8,12,19,21])if(q.b[s+d]!==99&&q.b[s+d]*t<0)r.push(s+d)}else if(k===6){for(const d of[...D[0],...D[1]])if(q.b[s+d]!==99&&q.b[s+d]*t<0)r.push(s+d)}else for(const d of dirs(k)){const x=ray(q.b,s,d)[0];if(x&&q.b[x]*t<0)r.push(x)}return r};
const look=z=>{const p=new Pos(z.f),mv=[];for(const u of z.m){const m=p.parse(u);if(!m)return null;const x={u,m,f:p.fen(),t:p.t,k:Math.abs(p.b[from(m)]),cap:Math.abs(p.b[to(m)]),bare:!p.attacked(to(m),-p.t),to:to(m)};p.make(m);x.g=p.fen();x.chk=p.inCheck();mv.push(x)}return{mv,end:p.end(),me:-new Pos(z.f).t}};
const best=mv=>{let g=0,t=0;for(const x of mv.slice(1)){t+=(x.t===mv[1].t?1:-1)*V[x.cap]}return t};
const last=mv=>mv.slice(1).filter(x=>x.t===mv[1].t&&x.cap).sort((a,b)=>V[b.cap]-V[a.cap])[0];
const mine=mv=>mv.slice(1).filter(x=>x.t===mv[1].t);
/* 유형마다: 이름표, 모양 확인(설명 문장을 돌려준다) */
const T={
hang:[['hangingPiece'],({mv})=>{const x=mv[1];return x.cap>=2&&x.bare&&V[x.cap]>=3?`지키는 기물이 없던 ${eul(x.cap)} 잡았어요.`:0}],
fork:[['fork'],L=>{for(const x of mine(L.mv)){const p=new Pos(x.g),h=hits(p,x.to).filter(s=>{const v=Math.abs(p.b[s]);return v===6||V[v]>V[x.k]||V[v]>=3&&!p.attacked(s,-x.t)});if(h.length>1){const nx=L.mv[L.mv.indexOf(x)+2];if(!nx||nx.k!==x.k||!nx.cap)continue;const a=h.map(s=>Math.abs(p.b[s])).sort((a,b)=>b-a);L.key=x.k;return`${ga(x.k)} ${gwa(a[0])} ${eul(a[1])} 한꺼번에 공격했어요. 상대는 하나만 피할 수 있어서 ${eul(nx.cap)} 얻었어요.`}}return 0}],
pin:[['pin'],L=>{const x=L.mv[1],p=new Pos(x.f),t=x.t,K=p.k[t>0?1:0];
 const pinned=b=>{const r=[];for(let s=21;s<99;s++){const k=b[s]*t;if(k>=3&&k<=5&&b[s]!==99)for(const d of dirs(k)){const o=ray(b,s,d);if(o.length===2&&b[o[0]]*t<0&&b[o[1]]*t===-6&&V[Math.abs(b[o[0]])]>0)r.push([s,o[0],k])}}return r};
 const a=pinned(p.b),q=new Pos(x.g),b=pinned(q.b),nx=L.mv[3];
 for(const [s,o,k] of b)if(s===x.to&&!a.some(y=>y[1]===o)&&nx&&nx.to===o&&nx.cap)return`${ga(k)} ${eul(Math.abs(q.b[o]))} 핀으로 묶었어요. 킹 때문에 움직일 수 없어서 잡을 수 있었어요.`;
 if(x.cap)for(const [s,o,k] of a){const pk=Math.abs(p.b[o]);if(o===x.to)continue;const w=new Pos(x.g);const fake=new Pos(x.g);fake.b[s]=0;const could=fake.gen().some(m=>from(m)===o&&to(m)===x.to),real=w.legal().some(m=>from(m)===o&&to(m)===x.to);if(could&&!real&&V[x.cap]>=3&&!w.legal().some(m=>to(m)===x.to))return`${eul(x.cap)} 지키는 것처럼 보이던 ${J(pk,'은','는')} 킹 앞에 묶여 있어서 되잡지 못해요.`}
 return 0}],
skew:[['skewer'],L=>{for(const x of mine(L.mv)){if(x.k<3||x.k>5)continue;const p=new Pos(x.g),nx=L.mv[L.mv.indexOf(x)+2];if(!nx||!nx.cap)continue;for(const d of dirs(x.k)){const o=ray(p.b,x.to,d);if(o.length===2&&p.b[o[0]]*x.t<0&&p.b[o[1]]*x.t<0&&nx.to===o[1]&&from(nx.m)===x.to){const a=Math.abs(p.b[o[0]]),b=Math.abs(p.b[o[1]]);if(V[a]>V[b])return`${J(x.k,'으로','로').replace('룩으로','룩으로')} 앞의 ${eul(a)} 공격했어요. 비키자 뒤에 있던 ${eul(b)} 잡을 수 있었어요.`}}}return 0}],
disc:[['discoveredAttack'],L=>{for(const x of mine(L.mv)){const a=new Pos(x.f),b=new Pos(x.g);for(let s=21;s<99;s++){const k=b.b[s]*x.t;if(b.b[s]===99||k<3||k>5||s===x.to)continue;const h=new Set(hits(a,s));for(const o of hits(b,s))if(!h.has(o)){const v=Math.abs(b.b[o]),nx=L.mv[L.mv.indexOf(x)+2];if(v===6||nx&&nx.to===o&&V[v]>=3)return`${ga(x.k)} 비키면서 뒤에 있던 ${J(k,'의','의')} 길이 열려 ${eul(v)} 공격했어요.${best(L.mv)>=3&&last(L.mv)?` 그 틈에 ${eul(last(L.mv).cap)} 얻었어요.`:''}`}}}return 0}],
back:[['backRankMate'],L=>L.end==='mate'&&(()=>{const x=L.mv.at(-1);return`킹이 자기 폰에 갇혀 있어서 맨 끝줄의 ${J(x.k===1?5:x.k,'을','를')} 피하지 못했어요.`})()],
guard:[['deflection','capturingDefender','attraction'],L=>{const l=last(L.mv);if(L.mv.length<4||L.end==='mate'||!l||V[l.cap]<3||l===L.mv[1])return 0;const x=L.mv[1],p=new Pos(x.f);const was=p.attacked(l.to,-x.t);const g=new Pos(l.f);if(!was||g.attacked(l.to,-x.t))return 0;return`지키던 기물을 먼저 떼어 내자 ${eul(l.cap)} 그냥 잡을 수 있게 됐어요.`}],
m1:[['mateIn1'],L=>L.end==='mate'&&`${J(L.mv[1].k,'으로','로')} 외통이에요. 킹이 갈 칸도, 막거나 잡을 방법도 없어요.`],
m2:[['mateIn2'],L=>L.end==='mate'&&L.mv.length===4&&`${L.mv[1].chk?'체크로 갈 곳을 좁힌 다음':'도망갈 길을 먼저 막고'} ${J(L.mv[3].k,'으로','로')} 끝냈어요.`],
};
const pool=JSON.parse(fs.readFileSync(process.argv[2])),NUM=36,out={},used=new Set();
for(const id of['guard','pin','skew','disc','fork','hang','back','m2','m1']){const[tags,chk]=T[id];const c=[];for(const z of pool){if(used.has(z.id)||z.m.length>6||z.r>(id==='guard'||id==='pin'?1300:1100)||!z.t.some(x=>tags.includes(x)))continue;if(id==='back'?z.m.length>4:0)continue;if(['fork','pin','skew','disc','hang','guard'].includes(id)&&z.t.includes('mate'))continue;const L=look(z);if(!L)continue;const w=chk(L);if(w)c.push({...z,w,key:L.mv[1].k,side:L.me})}
 c.sort((a,b)=>a.r-b.r);
 // 같은 기물만 나오지 않게 섞는다: 쉬운 쪽부터 고르되 한 기물이 절반을 넘지 않는다
 const s=[],n={};for(const lim of[NUM*.45,1e9])for(const z of c){if(s.length>=NUM)break;if(s.includes(z)||(n[z.key]||0)>=lim)continue;s.push(z);n[z.key]=(n[z.key]||0)+1}
 s.sort((a,b)=>a.r-b.r);s.forEach(z=>used.add(z.id));out[id]=s;console.log(id,'후보',c.length,'고름',s.length,'난이도',s[0]?.r,s.at(-1)?.r,JSON.stringify(n),'|',s[0]?.w,'|',s.at(-1)?.w)}
(async()=>{const sf=mk();let bad=0;
for(const id in out)for(const z of [...out[id]]){const p=new Pos(z.f);p.make(p.parse(z.m[0]));const r=(await sf.go(p.fen(),'depth 14',2)).filter(Boolean),u=r[0].pv.split(' ')[0];if(u!==z.m[1]&&!(r[1]&&r[1].pv.split(' ')[0]===z.m[1]&&win(r[0].cp)-win(r[1].cp)<6)){bad++;out[id].splice(out[id].indexOf(z),1);continue}
 if(r[1]&&r[0].cp<9000&&win(r[0].cp)-win(r[1].cp)<8){bad++;out[id].splice(out[id].indexOf(z),1)}}
console.log('엔진 확인에서 뺀 문제',bad);
// 막기: 상대가 지금 기물을 거저 잡거나 외통을 노리는 실전 국면. 안전한 수를 모두 적어 두고, 위험한 수에는 벌을 적는다
const S=[];for(const z of pool.filter(z=>z.r<900&&!used.has(z.id)).sort((a,b)=>a.r-b.r)){if(S.length>=NUM)break;const p=new Pos(z.f),t=p.t;if(p.inCheck())continue;const q=new Pos(z.f);q.t=-t;q.ep=0;if(q.inCheck(t))continue;
 const th=(await sf.go(q.fen(),'depth 10'))[0];if(!th)continue;const m=q.parse(th.pv.split(' ')[0]),cap=Math.abs(q.b[to(m)]),k=Math.abs(q.b[from(m)]),free=!q.attacked(to(m),t);let w;
 if(th.cp>=9998)w=`상대는 ${(s=>s+(/[36]$/.test(s)?"으로":"로"))(q.san(m).replace(/[+#]/g,""))} 한 수 만에 외통을 노리고 있었어요.`;else if(cap>=2&&V[cap]>=3&&(free||V[k]<V[cap]))w=`상대 ${ga(k)} ${free?'지켜지지 않은 ':''}내 ${eul(cap)} 노리고 있었어요.`;else continue;
 const leg=p.legal(),r=(await sf.go(z.f,'depth 13',leg.length)).filter(Boolean),b=r[0].cp;if(b<-250||b>9000||r.length<8)continue;const ok=r.filter(x=>win(b)-win(x.cp)<=9).map(x=>x.pv.split(' ')[0]);if(ok.length<2||ok.length>r.length*.45)continue;
 // 가장 좋은 수가 그냥 기물을 따는 수면 막기 연습이 아니다
 const bm=p.parse(ok[0]);if(V[Math.abs(p.b[to(bm)])]>=3)continue;
 const no={};for(const x of r)if(!ok.includes(x.pv.split(' ')[0]))no[x.pv.split(' ')[0]]=x.pv.split(' ')[1]||'';
 const kind=th.cp>=9998?'m':cap;if(S.filter(x=>x.kind===kind).length>=NUM*.4)continue;S.push({f:z.f,ok,no,w,th:th.pv.split(' ')[0],r:z.r,kind,id:z.id})}
console.log('막기',S.length,S.map(x=>x.kind).join(''),S[0]?.w);
const pack={};for(const id of['safe','hang','fork','pin','skew','disc','guard','back','m1','m2'])pack[id]=id==='safe'?S.map(({f,ok,no,w,th,id})=>({i:id,f,ok:ok.join(' '),no:Object.entries(no).map(x=>x.join('')).join(' '),w,th})):out[id].map(z=>({i:z.id,f:z.f,m:z.m.join(' '),w:z.w}));
fs.writeFileSync(__dirname+'/../src/data/drills.json',JSON.stringify(pack));console.log(Object.entries(pack).map(([k,v])=>k+':'+v.length).join(' '),fs.statSync(__dirname+'/../src/data/drills.json').size);sf.kill()})();
