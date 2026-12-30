/* 자동으로 만든 파일: 2juwon.github.io 저장소 hoola/index.html의 <script id="engine">과 같아야 함 */
/* eslint-disable */
/* 규칙 엔진: 화면과 무관한 JSON 상태 + apply */
const HE=(()=>{
const CAP=20; // 한 사람이 한 판에 내는 칩 상한 = 판돈 x CAP
const rank=c=>c%13+1,suit=c=>c/13|0,pt=c=>rank(c),sum=h=>h.reduce((a,c)=>a+pt(c),0);
function runOrder(cs){ // 이어진 순서로 돌려줌, 아니면 null
  const n=cs.length;if(n>13||cs.some(c=>suit(c)!==suit(cs[0])))return null;
  const by={};for(const c of cs)by[rank(c)-1]=c;
  if(Object.keys(by).length!==n)return null;
  for(let s=0;s<13;s++){if(!(s in by))continue;let k=0;while(k<n&&((s+k)%13) in by)k++;if(k===n)return Array.from({length:n},(_,i)=>by[(s+i)%13])}
  return null}
function order(cs){
  if(!cs.length)return null;
  const has7=cs.some(c=>rank(c)===7);
  if(cs.every(c=>rank(c)===rank(cs[0])))return cs.length>=3||has7?[...cs]:null;
  return cs.length>=3||has7&&cs.length>=2?runOrder(cs):null}
function subsets(h,must){const out=[];
  for(let m=must?0:1;m<1<<h.length;m++){const cs=h.filter((_,i)=>m>>i&1);if(order(must?[...cs,...must]:cs))out.push(cs)}
  return out}
const claimOpts=(s,p)=>s.phase==='claim'&&p!==s.from&&(s.from>=0||p===s.turn)?subsets(s.hands[p],[s.disc.at(-1)]).filter(x=>x.length>=2).sort((a,b)=>b.length-a.length):[];
function claimers(s){const o=[];if(s.phase!=='claim')return o;for(let i=0;i<s.n;i++){const p=(s.turn+i)%s.n;if(p!==s.from&&claimOpts(s,p).length)o.push(p)}return o}
function special(s,p){ // 외칠 수 있는 것
  if(s.turn!==p)return null;const h=s.hands[p];
  if((s.phase==='draw'||s.phase==='play')&&h.filter(c=>rank(c)===7).length===4)return'four';
  if(s.phase!=='draw')return null;
  if(!s.reg[p]&&h.length===7){const t=sum(h);if(t>=83)return'big';if(t<=14)return'small'}
  return s.reg[p]&&sum(h)<=10?'stop':null}
function deal(o,rng=Math.random){ // o:{n,chips,stake,dealer,round}
  const d=Array.from({length:52},(_,i)=>i);for(let i=51;i>0;i--){const j=rng()*(i+1)|0;[d[i],d[j]]=[d[j],d[i]]}
  const hands=Array.from({length:o.n},()=>d.splice(0,7));
  return{n:o.n,chips:[...o.chips],stake:o.stake,round:o.round,dealer:o.dealer,hands,disc:[d.pop()],stock:d,melds:[],mid:1,
    reg:Array(o.n).fill(false),turns:Array(o.n).fill(0),turn:o.dealer,phase:'claim',from:-1,fresh:true,claimed:false,res:null}}
function begin(s,p){s.turn=p;s.phase='play';s.fresh=!s.reg[p];s.turns[p]++}
function finish(s,kind,win,by){
  const pts=s.hands.map(sum);
  if(kind==='stop'){const low=Math.min(...pts.filter((_,i)=>i!==by));
    if(low<=pts[by]){kind='bagaji';for(let i=1;i<s.n;i++){const p=(by+i)%s.n;if(pts[p]===low){win=p;break}}}}
  if(kind==='dry'){const low=Math.min(...pts);for(let i=0;i<s.n;i++){const p=(s.turn+i)%s.n;if(pts[p]===low){win=p;break}}}
  const dokbak=(kind==='hoola'||kind==='out')&&s.claimed&&s.from>=0?s.from:-1;
  const rows=pts.map((pt,p)=>({p,pts:pt,why:[],owe:0,delta:0})),L=rows.filter(r=>r.p!==win);
  for(const r of L){let m=L.filter(x=>x.pts<=r.pts).length*s.stake;const h=s.hands[r.p];
    if(!s.reg[r.p]&&s.turns[r.p]){m*=2;r.why.push('미등록 ×2')}
    const sv=h.filter(c=>rank(c)===7).length;if(sv){m*=2**sv;r.why.push('7 보유 ×'+2**sv)}
    if(kind==='hoola'){m*=2;r.why.push('훌라 ×2')}
    if(kind==='bagaji'){m*=2;r.why.push('바가지 ×2')}
    r.owe=m}
  const payer=kind==='bagaji'?by:dokbak;
  if(payer>=0){const t=L.reduce((a,r)=>a+r.owe,0);for(const r of L){r.owe=r.p===payer?t:0;r.why=r.p===payer?[kind==='bagaji'?'스톱 바가지, 전부 냄':'땡큐박, 전부 냄']:['안 냄']}}
  for(const r of L){if(r.owe>CAP*s.stake){r.owe=CAP*s.stake;r.why.push(CAP+'배까지만')}const a=Math.min(r.owe,s.chips[r.p]);if(a<r.owe)r.why.push('올인');r.delta=-a;s.chips[r.p]-=a;rows[win].delta+=a}
  s.chips[win]+=rows[win].delta;
  s.phase='end';s.res={kind,win,by:by??win,bak:dokbak,rows}}
function chk(s,p){if(!s.hands[p].length){finish(s,s.fresh?'hoola':'out',p);return true}}
const take=(s,p,ids)=>{const h=s.hands[p];if(new Set(ids).size!==ids.length||!ids.every(c=>h.includes(c)))throw Error('없는 카드');s.hands[p]=h.filter(c=>!ids.includes(c))};
function lay(s,p,cs){s.melds.push({id:s.mid++,o:p,cs:order(cs)});s.reg[p]=true}
function apply(s,a){const p=a.p;
  const need=(ph)=>{if(s.phase!==ph||s.turn!==p)throw Error('지금은 안 돼요 '+a.t+s.phase)};
  if(a.t==='claim'){
    if(s.phase!=='claim'||p===s.from||s.from<0&&p!==s.turn||a.ids.length<2||!order([...a.ids,s.disc.at(-1)]))throw Error('땡큐 불가');
    take(s,p,a.ids);const c=s.disc.pop();begin(s,p);s.claimed=true;lay(s,p,[...a.ids,c]);chk(s,p)}
  else if(a.t==='pass'){if(s.phase!=='claim')throw Error();s.claimed=false;if(s.stock.length)s.phase='draw';else finish(s,'dry')}
  else if(a.t==='draw'){need('draw');begin(s,p);s.hands[p].push(s.stock.pop())}
  else if(a.t==='call'){const k=special(s,p);if(!k)throw Error('외칠 수 없음');finish(s,k,p,p)}
  else if(a.t==='meld'){need('play');if(!order(a.ids))throw Error('조합 아님');take(s,p,a.ids);lay(s,p,a.ids);chk(s,p)}
  else if(a.t==='attach'){need('play');const m=s.melds.find(m=>m.id===a.m),o=m&&s.reg[p]&&order([...m.cs,a.c]);if(!o)throw Error('못 붙임');take(s,p,[a.c]);m.cs=o;chk(s,p)}
  else if(a.t==='discard'){need('play');take(s,p,[a.c]);s.disc.push(a.c);if(!chk(s,p)){s.from=p;s.turn=(p+1)%s.n;s.phase='claim'}}
  else throw Error('?');
  return s}
const targets=(s,p,c)=>s.reg[p]?s.melds.filter(m=>order([...m.cs,c])):[];
return{V:1,rank,suit,sum,order,subsets,claimOpts,claimers,special,deal,apply,targets}})();
/* 컴퓨터: 자기 손패와 공개된 카드만 봄. lv 0 느긋 1 보통 2 고수 */
const AI=(()=>{
const{rank,suit,sum,order,subsets}=HE;
function cover(h){const ms=subsets(h);let best={v:-1,ms:[]};
  (function go(rest,pick,v){if(v>best.v)best={v,ms:pick};if(!rest.length)return;
    const f=rest[0];for(const m of ms)if(m.includes(f)&&m.every(c=>rest.includes(c)))go(rest.filter(c=>!m.includes(c)),[...pick,m],v+sum(m)+m.length*6);
    go(rest.slice(1),pick,v)})(h,[],0);
  const used=best.ms.flat();return{ms:best.ms,v:best.v,rest:h.filter(c=>!used.includes(c))}}
function claim(s,p,lv,R=Math.random){const o=HE.claimOpts(s,p);if(!o.length||lv===0&&R()<.35)return null;
  let b=null,bv=-1;for(const ids of o){const v=cover(s.hands[p].filter(c=>!ids.includes(c))).v+sum(ids)+ids.length*6;if(v>bv){bv=v;b=ids}}return b}
function drop(s,p,lv,from,R){const h=s.hands[p],seen=new Set([...h,...s.disc,...s.melds.flatMap(m=>m.cs)]);
  const live=(r,u)=>!seen.has(u*13+(r+12)%13)?1:0;
  const late=s.stock.length<14||s.hands.some((x,i)=>i!==p&&x.length<=3);let b=from[0],bv=-1e9;
  for(const c of from){const r=rank(c),u=suit(c);let keep=0;
    for(const d of h){if(d===c)continue;if(rank(d)===r)keep+=[0,1,2,3].filter(x=>live(r,x)).length*1.6;
      if(suit(d)===u){const g=Math.min((rank(d)-r+13)%13,(r-rank(d)+13)%13);if(g===1)keep+=live(Math.max(r,rank(d))+1,u)*2+live(Math.min(r,rank(d))-1,u)*2+.5;else if(g===2)keep+=2}}
    const k=[0,1,2,3].filter(x=>live(r,x)).length;
    const dg=k*(k-1)/2+live(r-2,u)*live(r-1,u)+live(r-1,u)*live(r+1,u)+live(r+1,u)*live(r+2,u);
    const v=r*(late?1:lv===2?.3:.55)-keep*(lv?1.5:.8)*(late?.5:1)-(lv===2?dg*.3:lv?dg*.3:0)-(r===7?100:0)+(lv===0?R()*9:lv===1?R()*5:0);
    if(v>bv){bv=v;b=c}}
  return b}
function act(s,p,lv,R=Math.random){const h=s.hands[p];
  const k=HE.special(s,p);
  if(k&&k!=='stop')return{t:'call',p};
  if(s.phase==='draw'){
    if(k==='stop'){const t=sum(h),f=lv===0?5.5:lv===1?4:2.2;if(s.hands.every((x,i)=>i===p||x.length*f>t+(x.length<2?1:0)))return{t:'call',p}}
    return{t:'draw',p}}
  const cv=cover(h);
  if(cv.ms.length&&cv.rest.length<=1)return{t:'meld',p,ids:cv.ms[0]};
  if(s.reg[p]){if(cv.ms.length)return{t:'meld',p,ids:cv.ms[0]};
    for(const c of h){const m=HE.targets(s,p,c)[0];if(m)return{t:'attach',p,c,m:m.id}}}
  else if(cv.ms.length){
    return{t:'meld',p,ids:cv.ms[0]}}
  return{t:'discard',p,c:drop(s,p,lv,h,R)}}
return{cover,claim,act}})();
export { HE, AI };
