/* 자동으로 만든 파일: 2juwon.github.io 저장소 hoola/index.html의 <script id="engine">과 같아야 함 */
/* eslint-disable */
/* 규칙 엔진: 화면과 무관한 JSON 상태 + apply */
const HE=(()=>{
const ANTE=100,START=10000,ANTES=[50,100,200,500,1000]; // 판마다 내는 칩. 손패 1점은 그 10분의 1
const rank=c=>c%13+1,suit=c=>c/13|0,pt=c=>rank(c)===7?14:rank(c),sum=h=>h.reduce((a,c)=>a+pt(c),0),raw=h=>h.reduce((a,c)=>a+rank(c),0);
const same=cs=>cs.every(c=>rank(c)===rank(cs[0]));
function runOrder(cs){ // 이어진 순서로 돌려줌(K-A-2도 이어짐), 아니면 null
  const n=cs.length;if(n>13||cs.some(c=>suit(c)!==suit(cs[0])))return null;
  const by={};for(const c of cs)by[rank(c)-1]=c;
  if(Object.keys(by).length!==n)return null;
  for(let s=0;s<13;s++){if(!(s in by))continue;let k=0;while(k<n&&((s+k)%13) in by)k++;if(k===n)return Array.from({length:n},(_,i)=>by[(s+i)%13])}
  return null}
// 등록: 7 한 장, 같은 숫자 3장 이상, 같은 무늬로 이어진 3장 이상
const order=cs=>cs.length===1?(rank(cs[0])===7?[...cs]:null):cs.length<3?null:same(cs)?[...cs].sort((a,b)=>a-b):runOrder(cs);
// 붙이기: 같은 숫자 묶음에는 같은 숫자, 나머지(한 장짜리 7 포함)는 이어지는 카드
const ext=(cs,c)=>cs.length>1&&same(cs)?(rank(c)===rank(cs[0])?[...cs,c]:null):runOrder([...cs,c]);
function subsets(h){const out=[];for(let m=1;m<1<<h.length;m++){const cs=h.filter((_,i)=>m>>i&1);if(order(cs))out.push(cs)}return out}
// 땡큐: 손패 두 장 + 버린 카드 = 세 장. 정통은 바로 다음 사람만, 전투는 버린 사람 말고 누구나
function claimOpts(s,p){if(s.phase!=='claim'||p===s.from||s.mode!=='battle'&&p!==s.turn)return[];
  const h=s.hands[p],c=s.disc.at(-1),o=[];for(let i=0;i<h.length;i++)for(let j=i+1;j<h.length;j++)if(order([h[i],h[j],c]))o.push([h[i],h[j]]);return o}
function claimers(s){const o=[];if(s.phase!=='claim')return o;for(let i=0;i<s.n;i++){const p=(s.turn+i)%s.n;if(claimOpts(s,p).length)o.push(p)}return o}
const limit=n=>n>3?15:10;
function special(s,p){ // 카드를 받기 전에 외칠 수 있는 것
  if(s.turn!==p||s.phase!=='draw')return null;const h=s.hands[p];
  if(s.reg[p])return sum(h)<=limit(s.n)?'stop':null;
  if(h.length!==7)return null;
  return h.filter(c=>rank(c)===7).length===4?'four':runOrder(h)?'run':sum(h)<=15?'low':raw(h)>=80?'high':null}
function deal(o,rng=Math.random){ // o:{n,chips,dealer,round,mode,ante}
  const d=Array.from({length:52},(_,i)=>i);for(let i=51;i>0;i--){const j=rng()*(i+1)|0;[d[i],d[j]]=[d[j],d[i]]}
  const hands=Array.from({length:o.n},()=>d.splice(0,7));
  const ante=ANTES.includes(o.ante)?o.ante:ANTE;
  return{n:o.n,mode:o.mode||'classic',ante,chips:o.chips.map(c=>c-ante),pot:ante*o.n,had:Array(o.n).fill(false),round:o.round,dealer:o.dealer,hands,disc:[],stock:d,melds:[],mid:1,
    reg:Array(o.n).fill(false),turn:o.dealer,phase:'draw',from:-1,fresh:true,other:false,claimed:false,res:null}}
function begin(s,p){s.had[p]=true;s.turn=p;s.phase='play';s.fresh=!s.reg[p];s.other=false}
function finish(s,kind,win,by=win){
  const pts=s.hands.map(sum),all=pts.map((_,p)=>p);let last=-1,perfect=false;
  const cmp=(a,b)=>(kind==='dry'?0:s.reg[b]-s.reg[a])||pts[a]-pts[b]||s.hands[a].length-s.hands[b].length||a-b;
  if(kind==='stop'){const lower=all.filter(p=>p!==by&&s.reg[p]&&pts[p]<pts[by]).sort(cmp);if(lower.length){kind='stopbak';win=lower[0];last=by}}
  if(kind==='dry')win=all.sort(cmp)[0];
  if((kind==='hoola'||kind==='out')&&s.claimed)last=s.from;
  if(kind==='hoola')perfect=!s.other;if(kind==='high')pts[win]=raw(s.hands[win]);
  const A=s.ante,ord=[win,...all.filter(p=>p!==win&&p!==last).sort(cmp),...(last>=0?[last]:[])];let pot=s.pot;
  // 추가 칩 = 남은 점수 × (판당 칩의 10분의 1) × 배수. 배수는 모두 곱함: 7을 든 장수만큼 2배씩, 미등록 2배(둘 다 차례가 한 번이라도 왔던 사람만), 훌라 2배·퍼펙트 3배
  const big=perfect?3:kind==='hoola'?2:1,rows=all.map(p=>p).sort((a,b)=>a-b).map(p=>{const r={p,pts:pts[p],mul:1,sv:0,un:false,big:1,owe:0,extra:0,back:0,delta:0,rank:ord.indexOf(p)+1};
    if(p!==win){if(s.had[p]){r.sv=s.hands[p].filter(c=>rank(c)===7).length;r.un=!s.reg[p]}r.big=big;r.mul=2**r.sv*(r.un?2:1)*big;r.owe=pts[p]*A/10*r.mul}return r});
  const pay=(r,x)=>{r.extra=Math.min(x,s.chips[r.p]);s.chips[r.p]-=r.extra;pot+=r.extra;r.delta=-A-r.extra};
  if(last>=0){ // 땡큐박·스톱박: 꼴찌가 모두의 몫을 혼자 내고 나머지는 판돈까지 돌려받음. 둘이 할 때는 대신 낼 사람이 없으니 2배
    const o=rows.filter(r=>r.p!==win&&r.p!==last),L=rows[last];if(!o.length){L.mul*=2;L.owe*=2;L.two=true}
    for(const r of o){r.back=A;s.chips[r.p]+=A;pot-=A}
    pay(L,L.owe+o.reduce((a,r)=>a+r.owe+A,0))}
  else for(const r of rows)if(r.p!==win)pay(r,r.owe);
  rows[win].delta=pot-A;s.chips[win]+=pot;
  s.phase='end';s.res={kind,win,by,last,perfect,pot,ord,rows}}
function chk(s,p){if(!s.hands[p].length){finish(s,s.fresh?'hoola':'out',p);return true}}
const take=(s,p,ids)=>{const h=s.hands[p];if(new Set(ids).size!==ids.length||!ids.every(c=>h.includes(c)))throw Error('없는 카드');s.hands[p]=h.filter(c=>!ids.includes(c))};
function lay(s,p,cs){s.melds.push({id:s.mid++,o:p,cs:order(cs)});s.reg[p]=true}
function apply(s,a){const p=a.p;
  const need=ph=>{if(s.phase!==ph||s.turn!==p)throw Error('지금은 안 돼요 '+a.t+s.phase)};
  if(a.t==='claim'){
    if(!claimOpts(s,p).some(o=>o.length===a.ids.length&&o.every(c=>a.ids.includes(c))))throw Error('땡큐 불가');
    take(s,p,a.ids);const c=s.disc.pop();begin(s,p);s.claimed=true;lay(s,p,[...a.ids,c]);chk(s,p)}
  else if(a.t==='pass'){if(s.phase!=='claim')throw Error('넘길 수 없음');s.phase='draw'}
  else if(a.t==='draw'){need('draw');begin(s,p);s.claimed=false;s.hands[p].push(s.stock.pop())}
  else if(a.t==='call'){const k=special(s,p);if(!k)throw Error('외칠 수 없음');finish(s,k,p,p)}
  else if(a.t==='meld'){need('play');if(!order(a.ids))throw Error('조합 아님');take(s,p,a.ids);lay(s,p,a.ids);chk(s,p)}
  else if(a.t==='attach'){need('play');const m=s.melds.find(m=>m.id===a.m),o=m&&s.reg[p]&&ext(m.cs,a.c);if(!o)throw Error('못 붙임');take(s,p,[a.c]);m.cs=o;if(m.o!==p)s.other=true;chk(s,p)}
  else if(a.t==='discard'){need('play');take(s,p,[a.c]);s.disc.push(a.c);if(!chk(s,p)){if(!s.stock.length)finish(s,'dry');else{s.from=p;s.turn=(p+1)%s.n;s.phase='claim'}}}
  else throw Error('?');
  return s}
const targets=(s,p,c)=>s.reg[p]?s.melds.filter(m=>ext(m.cs,c)):[];
return{V:3,ANTE,ANTES,START,rank,suit,pt,sum,order,subsets,claimOpts,claimers,limit,special,deal,apply,targets}})();
/* 컴퓨터: 자기 손패와 공개된 카드만 봄. lv 0 입문 1 보통 2 고수 */
const AI=(()=>{
const{rank,suit,pt,sum,order,subsets}=HE;
function cover(h){const ms=subsets(h);let best={v:-1,ms:[]};
  (function go(rest,pick,v){if(v>best.v)best={v,ms:pick};if(!rest.length)return;
    const f=rest[0];for(const m of ms)if(m.includes(f)&&m.every(c=>rest.includes(c)))go(rest.filter(c=>!m.includes(c)),[...pick,m],v+sum(m)+m.length*6);
    go(rest.slice(1),pick,v)})(h,[],0);
  const used=best.ms.flat();return{ms:best.ms,v:best.v,rest:h.filter(c=>!used.includes(c))}}
function claim(s,p,lv,R=Math.random){const o=HE.claimOpts(s,p);if(!o.length||lv===0&&R()<.4)return null;
  let b=null,bv=-1;for(const ids of o){const v=cover(s.hands[p].filter(c=>!ids.includes(c))).v+sum(ids)+ids.length*6-(ids.some(c=>rank(c)===7)?6:0);if(v>bv){bv=v;b=ids}}return b}
function drop(s,p,lv,from,R){const h=s.hands[p],seen=new Set([...h,...s.disc,...s.melds.flatMap(m=>m.cs)]);
  const live=(r,u)=>!seen.has(u*13+(r+12)%13)?1:0;
  const late=s.stock.length<12||s.hands.some((x,i)=>i!==p&&x.length<=3);let b=from[0],bv=-1e9;
  for(const c of from){const r=rank(c),u=suit(c);let keep=0;
    for(const d of h){if(d===c)continue;if(rank(d)===r)keep+=[0,1,2,3].filter(x=>live(r,x)).length*1.6;
      if(suit(d)===u){const g=Math.min((rank(d)-r+13)%13,(r-rank(d)+13)%13);if(g===1)keep+=live(Math.max(r,rank(d))+1,u)*2+live(Math.min(r,rank(d))-1,u)*2+.5;else if(g===2)keep+=2}}
    const k=[0,1,2,3].filter(x=>live(r,x)).length;
    const dg=k*(k-1)/2+live(r-2,u)*live(r-1,u)+live(r-1,u)*live(r+1,u)+live(r+1,u)*live(r+2,u);
    const v=r*(late?1:lv===2?.3:.55)-keep*(lv?1.5:.8)*(late?.5:1)-(lv?dg*.3:0)-(r===7?100:0)+(lv===0?R()*9:lv===1?R()*5:0);
    if(v>bv){bv=v;b=c}}
  return b}
function act(s,p,lv,R=Math.random){const h=s.hands[p];
  if(s.phase==='draw'){const k=HE.special(s,p);if(k&&k!=='stop')return{t:'call',p};
    // 스톱: 등록한 사람 중 나보다 낮을 만한 사람이 없을 때만
    if(k==='stop'){const t=sum(h),f=lv===0?6:lv===1?4.5:3.2;if(s.hands.every((x,i)=>i===p||!s.reg[i]||x.length*f>=t))return{t:'call',p}}
    return{t:'draw',p}}
  const cv=cover(h);if(cv.ms.length)return{t:'meld',p,ids:cv.ms[0]};
  for(const c of h){const m=HE.targets(s,p,c).sort((a,b)=>(b.o===p)-(a.o===p))[0];if(m)return{t:'attach',p,c,m:m.id}}
  return{t:'discard',p,c:drop(s,p,lv,h,R)}}
return{cover,claim,act}})();
export { HE, AI };
