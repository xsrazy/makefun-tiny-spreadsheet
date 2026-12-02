import*as fs from'node:fs';
const I=process.env.MAKEFUN_INPUT_DIR??'/input',O=process.env.MAKEFUN_OUTPUT_DIR??'/output';
const E=v=>v!==null&&typeof v==='object';
const[EV,ED,ER,EN,EU,EA,EC]='VALUE! DIV/0! REF! N/A NUM! NAME? CIRC!'.split(' ').map(s=>({e:'#'+s}));
function N(v){if(v===null)return 0;if(typeof v==='number')return v;if(typeof v==='boolean')return v?1:0;if(E(v))return v;const m=/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?(%)?$/.exec(v.trim());return m?+m[0].replace('%','')/(m[4]?100:1):EV;}
function X(v){if(v===null)return'';if(typeof v==='string')return v;if(typeof v==='boolean')return v?'TRUE':'FALSE';if(E(v))return v;return''+Number(v.toPrecision(15));}
function B(v){if(E(v)||typeof v==='boolean')return v;if(v===null)return false;if(typeof v==='number')return v!==0;const u=v.toUpperCase();return u==='TRUE'?true:u==='FALSE'?false:EV;}
function C(a,b){const D=(v,w)=>v===null?(w===null?0:typeof w==='number'?0:typeof w==='string'?'':false):v;a=D(a,b);b=D(b,a);const ta=typeof a,tb=typeof b;if(ta!==tb)return(ta==='number'?0:ta==='string'?1:2)<(tb==='number'?0:tb==='string'?1:2)?-1:1;if(ta==='string'){a=a.toLowerCase();b=b.toLowerCase();}return a<b?-1:a>b?1:0;}
let DP=[];
function P(s){
const t=s.match(/"([^"]|"")*"|\d+(\.\d+)?|\$?[A-Za-z]\$?\d+|[A-Za-z]+|<=|>=|<>|\S/g)||[];
let p=0;const nx=()=>t[p++];
function prim(){
const k=nx();
if(!k)return[7];
if(k[0]==='"')return[1,k.slice(1,-1).replace(/""/g,'"')];
if(/\d/.test(k[0]))return[0,+k];
if(k==='('){const e=ex(0);if(t[p]===')')nx();return e;}
if(/^[A-Za-z$]/.test(k)){
const u=k.toUpperCase();
if(t[p]==='('){nx();const a=[];if(t[p]!==')'){a.push(ex(0));while(t[p]===','&&nx())a.push(ex(0));}if(t[p]===')')nx();return[6,u,a];}
const m=/^\$?([A-Za-z])\$?(\d+)$/.exec(k);
if(m){const a=m[1].toUpperCase()+ +m[2];if(t[p]===':'){nx();const m2=/^\$?([A-Za-z])\$?(\d+)$/.exec(nx()||'');if(m2){const b=m2[1].toUpperCase()+ +m2[2];const g=G([4,a,b]);for(let r=g[1];r<=g[3];r++)for(let c=g[0];c<=g[2];c++)DP.push(RF(c,r));return[4,a,b];}}DP.push(a);return[3,a];}
if(u==='TRUE')return[2,true];
if(u==='FALSE')return[2,false];
}
return[7];
}
function sgn(){if(t[p]==='-'){nx();return[8,sgn()];}if(t[p]==='+'){nx();return sgn();}let x=prim();while(t[p]==='%'){nx();x=[9,x];}return x;}
const OPS=[['=','<>','<','>','<=','>='],['&'],['+','-'],['*','/'],['^']];
function ex(l){const z=()=>l===4?sgn():ex(l+1);let x=z();while(OPS[l].includes(t[p])){const o=nx();x=[5,o,x,z()];}return x;}
return ex(0);
}
let CL={},AS={},ME={},CI={};
const RC=r=>[r.charCodeAt(0)-64,+r.slice(1)];
const RF=(c,r)=>String.fromCharCode(64+c)+r;
function G(n){if(n[0]===3){const[c,r]=RC(n[1]);return[c,r,c,r];}if(n[0]===4){const[a,b]=RC(n[1]),[c,d]=RC(n[2]);return[Math.min(a,c),Math.min(b,d),Math.max(a,c),Math.max(b,d)];}return null;}
function R(n){const g=G(n);if(!g)return null;const o=[];for(let r=g[1];r<=g[3];r++)for(let c=g[0];c<=g[2];c++)o.push(V(RF(c,r)));return o;}
function V(r){const m=ME[r];if(m!==undefined)return m;if(CI[r])return EC;if(AS[r]){const v=W(AS[r]);ME[r]=v;return v;}return CL[r]??null;}
function W(n){const t=n[0];if(t<3)return n[1];if(t===7)return EA;if(t===3)return V(n[1]);if(t===4)return EV;if(t===5)return BO(n[1],n[2],n[3]);if(t===6)return FN(n[1],n[2]);const v=W(n[1]);if(E(v))return v;const x=N(v);return E(x)?x:t===8?-x:x/100;}
function BO(o,ln,rn){const l=W(ln);if(E(l))return l;const r=W(rn);if(E(r))return r;if(o==='&')return X(l)+X(r);if(!'+-*/^'.includes(o)){const c=C(l,r);return{'=':c===0,'<>':c!==0,'<':c<0,'>':c>0,'<=':c<=0,'>=':c>=0}[o];}const a=N(l);if(E(a))return a;const b=N(r);if(E(b))return b;if(o==='+')return a+b;if(o==='-')return a-b;if(o==='*')return a*b;if(o==='/')return b===0?ED:a/b;if(a===0&&b===0)return EU;if(a===0&&b<0)return ED;const v=Math.pow(a,b);return isFinite(v)?v:EU;}
function A(n){const v=W(n);if(E(v))return v;const x=N(v);return E(x)?x:Math.trunc(x);}
function L(list,v,ty){let b=-1;for(let i=0;i<list.length;i++){const c=list[i];if(c===null||E(c)||typeof c!==typeof v)continue;const r=C(c,v);if(ty===0){if(r===0)return i;}else if(r*ty>0)break;else b=i;}return b;}
function H(a,f){for(const g of a){const vs=R(g);if(!vs){const r=f(W(g),0);if(r)return r;}else for(const v of vs){const r=f(v,1);if(r)return r;}}}
function lk(a){const v=W(a[0]);if(E(v))return v;if(v===null)return EN;const g=G(a[1]);return g?[v,g]:EV;}
function FN(f,a){
switch(f){
case'SUM':case'AVERAGE':case'MIN':case'MAX':{
if(!a.length)return EV;
let s=0,c=0,mn=Infinity,mx=-Infinity;
const r=H(a,(v,cell)=>{if(E(v))return v;const x=cell?v:N(v);if(E(x))return x;if(typeof x==='number'){c++;s+=x;if(x<mn)mn=x;if(x>mx)mx=x;}});
if(r)return r;
if(f==='MIN')return c?mn:0;
if(f==='MAX')return c?mx:0;
if(!isFinite(s))return EU;
return f==='SUM'?s:c?s/c:ED;
}
case'COUNT':{if(!a.length)return EV;let c=0;H(a,(v,cell)=>{if(cell?typeof v==='number':!E(N(v)))c++;});return c;}
case'CONCAT':{if(!a.length)return EV;let s='';const r=H(a,v=>{if(E(v))return v;s+=X(v);});return r||s;}
case'IF':{if(!a[1]||a[3])return EV;const c=W(a[0]);if(E(c))return c;const b=B(c);if(E(b))return b;return b?W(a[1]):a[2]?W(a[2]):false;}
case'VLOOKUP':{
if(!a[2]||a[4])return EV;
const q=lk(a);if(q.e)return q;
const[v,g]=q;
const col=A(a[2]);if(E(col))return col;
let ap=true;
if(a[3]){const x=W(a[3]);if(E(x))return x;const b=B(x);if(E(b))return b;ap=b;}
if(col<1)return EV;
const w=g[2]-g[0]+1;
if(col>w)return ER;
const all=R(a[1]);
const hit=L(all.filter((_,i)=>i%w===0),v,ap?1:0);
return hit<0?EN:all[hit*w+col-1];
}
case'MATCH':{
if(!a[1]||a[3])return EV;
const q=lk(a);if(q.e)return q;
const[v,g]=q;
let ty=1;
if(a[2]){const x=A(a[2]);if(E(x))return x;ty=Math.sign(x);}
if(g[3]>g[1]&&g[2]>g[0])return EN;
const hit=L(R(a[1]),v,ty);
return hit<0?EN:hit+1;
}
case'INDEX':{
if(!a[1]||a[3])return EV;
const g=G(a[0]);if(!g)return EV;
let row=A(a[1]);if(E(row))return row;
let col=1;const h=g[3]-g[1]+1,w=g[2]-g[0]+1;
if(a[2]){col=A(a[2]);if(E(col))return col;}else if(h===1&&w>1){col=row;row=1;}
if(row<1||col<1)return EV;
if(row>h||col>w)return ER;
return V(RF(g[0]+col-1,g[1]+row-1));
}
case'LEFT':case'RIGHT':case'LEN':{
if(!a[0]||a[2]||(f==='LEN'&&a[1]))return EV;
const v=W(a[0]);if(E(v))return v;
const s=X(v);
if(f==='LEN')return s.length;
let n=1;
if(a[1]){const x=A(a[1]);if(E(x))return x;n=x;}
if(n<0)return EV;
return f==='LEFT'?s.slice(0,n):n?s.slice(-n):'';
}
case'DATE':{
if(!a[2]||a[3])return EV;
const ns=a.map(g=>A(g)),e=ns.find(E);
if(e)return e;
const[y,m,d]=ns;
if(y<1900||y>9999)return EU;
const s=Date.UTC(y,m-1,d)/864e5+25569;
return s<61||s>2958465?EU:s;
}
case'YEAR':case'MONTH':case'DAY':{
if(!a[0]||a[1])return EV;
const v=W(a[0]);if(E(v))return v;
const x=N(v);if(E(x))return x;
const s=Math.floor(x);
if(s<61||s>2958465)return EU;
const d=new Date((s-25569)*864e5);
return f==='YEAR'?d.getUTCFullYear():f==='MONTH'?d.getUTCMonth()+1:d.getUTCDate();
}
}
return EA;
}
function Z(s,g){const seen=new Set(),st=[...(g[s]||[])];while(st.length){const x=st.pop();if(x===s)return true;if(seen.has(x))continue;seen.add(x);for(const y of g[x]||[])st.push(y);}return false;}
function F(v){if(v===null)return'0';if(typeof v==='number')return''+v;if(typeof v==='string')return JSON.stringify(v);if(typeof v==='boolean')return v?'TRUE':'FALSE';return v.e;}
for(const id of fs.readdirSync(I)){
CL={};AS={};ME={};CI={};
const graph={};
for(const line of fs.readFileSync(I+'/'+id+'/workbook.txt','utf8').split('\n')){
if(!line)continue;
const t=line.indexOf('\t'),ref=line.slice(0,t),raw=line.slice(t+1);
if(raw[0]==='='){DP=[];AS[ref]=P(raw.slice(1));graph[ref]=DP;}
else CL[ref]=raw[0]==="'"?raw.slice(1):raw==='TRUE'?true:raw==='FALSE'?false:/^-?\d+(\.\d+)?$/.test(raw)?+raw:raw;
}
for(const ref in AS)if(Z(ref,graph))CI[ref]=1;
fs.mkdirSync(O+'/'+id,{recursive:true});
fs.writeFileSync(O+'/'+id+'/values.txt',Object.keys(AS).map(r=>r+'\t'+F(V(r))+'\n').join(''));
}