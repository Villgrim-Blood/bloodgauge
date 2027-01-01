// BloodGauge core: pure validation, canonical result equality and statistics.
'use strict';
const VERSION='0.1.0-rc.1';
const {createHash}=require('node:crypto');
const PROTOCOL='fresh-process-positional-json-v1';
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const obj=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
function fail(s){throw new Error(s)}
function integer(n,min,max,label){if(!Number.isSafeInteger(n)||n<min||n>max)fail('Invalid '+label);return n}
function str(v,label,{min=1,max=256,pattern=null}={}){if(typeof v!=='string'||v.length<min||v.length>max||(pattern&&!pattern.test(v)))fail('Invalid '+label);return v}
function keys(o,required,optional,label){if(!obj(o))fail('Invalid '+label);for(const k of required)if(!own(o,k))fail('Missing '+label+'.'+k);for(const k of Object.keys(o))if(!required.includes(k)&&!optional.includes(k))fail('Unknown '+label+'.'+k)}
function id(s,label){return str(s,label,{max:64,pattern:/^[A-Za-z][A-Za-z0-9_.-]*$/})}
function unique(xs,label){if(new Set(xs).size!==xs.length)fail('Duplicate '+label)}
// Exact result semantics: allow only null, booleans, strings, safe integers, arrays, plain dictionaries.
// Sorting keys makes dictionary order irrelevant. Arrays remain order-sensitive.
function canonical(value, {allowDecimal=false}={}) {
 let budget=100000;
 function walk(v,depth){
  if(--budget<0||depth>64)fail('Result structure too large');
  if(v===null||typeof v==='boolean'||typeof v==='string')return JSON.stringify(v);
  if(typeof v==='number'){
   if(!Number.isFinite(v)||Math.abs(v)>Number.MAX_SAFE_INTEGER||(!allowDecimal&&!Number.isSafeInteger(v)))fail('Result number outside exact safe-integer protocol');
   return JSON.stringify(v);
  }
  if(Array.isArray(v))return '['+v.map(x=>walk(x,depth+1)).join(',')+']';
  if(obj(v)){
   const p=Object.getPrototypeOf(v);
   if(p!==Object.prototype&&p!==null)fail('Invalid result object');
   return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+walk(v[k],depth+1)).join(',')+'}';
  }
  fail('Invalid JSON result');
 }
 return walk(value,0);
}
// Validate strict JSON syntax and reject duplicate dictionary keys before native parsing.
// Limits are enforced before recursive processing to bound hostile-file work.
function parseJSON(text,label='JSON',numbers='integer'){
 if(typeof text!=='string'||text.length>32*1024*1024)fail(label+' exceeds size limit');
 let p=0,nodes=0;
 const num=/-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;
 const bad=()=>fail(label+' is not a single valid JSON value');
 function ws(){while(p<text.length&&(' \t\r\n'.includes(text[p])))p++}
 function string(){
  if(text[p]!=='"')bad();const start=p++;
  while(p<text.length){const ch=text[p++];if(ch==='"'){try{return JSON.parse(text.slice(start,p))}catch{bad()}}if(ch==='\\')p++}
  bad();
 }
 function value(depth,decimalAllowed=false){
  if(++nodes>1000000||depth>80)fail(label+' structure too large');
  ws();const ch=text[p];
  if(ch==='"'){string();return}
  if(ch==='{'){
   p++;ws();if(text[p]==='}'){p++;return}
   const seen=new Set();
   for(;;){ws();const k=string();if(seen.has(k))fail(label+' has duplicate key '+JSON.stringify(k.slice(0,80)));seen.add(k);
    ws();if(text[p++]!==':')bad();value(depth+1,decimalAllowed||(numbers==='report'&&depth===0&&k==='summary'));ws();
    if(text[p]==='}'){p++;return}if(text[p++]!==',')bad();
   }
  }
  if(ch==='['){p++;ws();if(text[p]===']'){p++;return}for(;;){value(depth+1,decimalAllowed);ws();if(text[p]===']'){p++;return}if(text[p++]!==',')bad()}}
  for(const token of ['true','false','null'])if(text.startsWith(token,p)){p+=token.length;return}
  num.lastIndex=p;const m=num.exec(text);if(!m)bad();if(!decimalAllowed&&/[.eE]/.test(m[0]))fail(label+' requires integer-form numbers outside report summaries');p=num.lastIndex;
 }
 value(0);ws();if(p!==text.length)bad();
 try{return JSON.parse(text)}catch{bad()}
}
function fingerprint(value,allowDecimal=false){
 return createHash('sha256').update(canonical(value,{allowDecimal}),'utf8').digest('hex');
}
function firstDifference(expected,actual,label='$'){
 if(canonical(expected)===canonical(actual))return null;
 if(Array.isArray(expected)&&Array.isArray(actual)){
  if(expected.length!==actual.length)return {path:label+'.length',expected:expected.length,actual:actual.length};
  for(let i=0;i<expected.length;i++){const r=firstDifference(expected[i],actual[i],label+'['+i+']');if(r)return r}
 }else if(obj(expected)&&obj(actual)){
  for(const k of [...new Set([...Object.keys(expected),...Object.keys(actual)])].sort()){
   const name=label+'['+JSON.stringify(k)+']';
   if(!own(expected,k)||!own(actual,k))return {path:name,expected:own(expected,k)?expected[k]:'<missing>',actual:own(actual,k)?actual[k]:'<missing>'};
   const r=firstDifference(expected[k],actual[k],name);if(r)return r
  }
 }
 return {path:label,expected,actual};
}
function compact(x){const out=JSON.stringify(x);return out.length>1000?out.slice(0,1000)+'…':out}
function manifest(m) {
 keys(m,['schema','suite','repeats','warmups','timeout_ms','engines','cases'],['host_label','suite_timeout_ms'],'manifest');
 if(m.schema!==1)fail('Unsupported manifest schema');
 id(m.suite,'suite'); integer(m.repeats,3,100,'repeats');integer(m.warmups,0,20,'warmups');integer(m.timeout_ms,100,3600000,'timeout_ms');
 if(own(m,'suite_timeout_ms'))integer(m.suite_timeout_ms,100,3600000,'suite_timeout_ms');
 if(own(m,'host_label'))str(m.host_label,'host_label',{max:128});
 if(!Array.isArray(m.engines)||m.engines.length<2||m.engines.length>16)fail('Provide 2–16 engines');
 for(const e of m.engines){
  keys(e,['id','version','argv'],['build','artifact_paths'],'engine');id(e.id,'engine ID');str(e.version,'engine version');
  if(own(e,'build'))str(e.build,'build',{max:4096});
  if(own(e,'artifact_paths')){
   if(!Array.isArray(e.artifact_paths)||e.artifact_paths.length>8)fail('Invalid artifact_paths');
   for(const a of e.artifact_paths){str(a,'artifact path',{max:512});if(a.startsWith('/')||a.includes('\\')||a.includes('\0')||a.split('/').includes('..'))fail('Artifact path must remain under manifest directory')}
   unique(e.artifact_paths,'artifact path');
  }
  if(!Array.isArray(e.argv)||e.argv.length<1||e.argv.length>32)fail('Invalid engine argv');
  e.argv.forEach((a,i)=>str(a,'argv',{min:i===0?1:0,max:4096}));if(e.argv.some(a=>a.includes('\0')))fail('NUL in argv');
 }
 unique(m.engines.map(e=>e.id),'engine id');
 if(!Array.isArray(m.cases)||m.cases.length<1||m.cases.length>128)fail('Provide 1–128 cases');
 let resultBytes=0;
 for(const c of m.cases){
  keys(c,['id','args','expected'],['seed'],'case');if(own(c,'seed'))integer(c.seed,0,Number.MAX_SAFE_INTEGER,'seed');id(c.id,'case ID');if(!Array.isArray(c.args)||c.args.length>32)fail('Invalid case args');
  c.args.forEach(a=>str(a,'case arg',{min:0,max:4096}));if(c.args.some(a=>a.includes('\0')))fail('NUL in case arg');
  const encoded=canonical(c.expected);if(encoded.length>65536)fail('Expected result too large');resultBytes+=encoded.length*3;
 }
 if(resultBytes*m.engines.length*m.repeats>24000000)fail('Estimated report payload too large');
 unique(m.cases.map(c=>c.id),'case id');
 if(m.engines.length*m.cases.length*(m.warmups+m.repeats)>10000)fail('Too many process invocations');
 return m;
}
function workload(m){
 manifest(m);
 return {schema:1,protocol:PROTOCOL,suite:m.suite,repeats:m.repeats,warmups:m.warmups,timeout_ms:m.timeout_ms,suite_timeout_ms:m.suite_timeout_ms??600000,engine_order:m.engines.map(e=>e.id),cases:m.cases};
}
function output(s,c){
 if(typeof s!=='string'||s.length>1048576)fail('Benchmark stdout exceeds protocol limit');
 const o=parseJSON(s,'Benchmark stdout');
 keys(o,['result'],['compute_ns'],'benchmark stdout');
 if(canonical(o.result)!==canonical(c.expected)){const d=firstDifference(c.expected,o.result);fail('Result mismatch in case '+c.id+' at '+d.path+': expected '+compact(d.expected)+', got '+compact(d.actual));}
 return {result:o.result,compute_ns:own(o,'compute_ns')?integer(o.compute_ns,1,Number.MAX_SAFE_INTEGER,'compute_ns'):null};
}
function summary(xs){
 if(!Array.isArray(xs)||xs.length===0)fail('Empty sample list');
 if(xs.every(v=>v===null))return null;
 if(xs.some(v=>v===null))fail('Mixed missing and present metric in one series');
 const sorted=xs.map(v=>integer(v,0,Number.MAX_SAFE_INTEGER,'sample')).sort((a,b)=>a-b);
 const n=sorted.length;
 return {count:n,min:sorted[0],median:sorted[Math.floor((n-1)/2)]+(sorted[Math.floor(n/2)]-sorted[Math.floor((n-1)/2)])/2,p90:sorted[Math.ceil(0.9*n)-1],max:sorted[n-1]};
}
const METRICS=['wall_ns','compute_ns','rss_kib'];
function aggregate(runs,m){
 manifest(m);
 if(!Array.isArray(runs)||runs.length!==m.cases.length*m.engines.length*m.repeats)fail('Missing or extra measured samples');
 const grouped=new Map();
 for(const r of runs){
  keys(r,['case_id','engine_id','sample','wall_ns','compute_ns','rss_kib','result'],[],'run');
  const c=m.cases.find(c=>c.id===r.case_id);
  if(!c||!m.engines.some(e=>e.id===r.engine_id))fail('Unexpected run id');
  integer(r.sample,0,m.repeats-1,'sample index');integer(r.wall_ns,1,Number.MAX_SAFE_INTEGER,'wall duration');
  for(const f of ['compute_ns','rss_kib'])if(r[f]!==null)integer(r[f],1,Number.MAX_SAFE_INTEGER,f);
  if(canonical(r.result)!==canonical(c.expected))fail('Bad result in report '+c.id);
  const k=r.case_id+'\0'+r.engine_id;
  if(!grouped.has(k))grouped.set(k,[]);
  grouped.get(k).push(r);
 }
 const out=[];
 for(const c of m.cases)for(const e of m.engines){
  const g=grouped.get(c.id+'\0'+e.id)||[];
  if(g.length!==m.repeats)fail('Missing or extra measured samples');
  unique(g.map(r=>r.sample),'sample index');
  const stats={};for(const f of METRICS)stats[f]=summary(g.map(r=>r[f]));
  out.push({case_id:c.id,engine_id:e.id,engine_version:e.version,stats});
 }
 return out;
}
function verifyReport(r){
 keys(r,['schema','runner_version','protocol','environment','manifest','runs','summary','fingerprints','engine_identity'],['completed_at'],'report');
 if(r.schema!==1||r.runner_version!==VERSION||r.protocol!==PROTOCOL)fail('Incompatible report');
 if(!obj(r.environment))fail('Missing report environment');
 const m=manifest(r.manifest);
 keys(r.fingerprints,['workload_sha256','environment_sha256','runner_sha256','identity_sha256'],[],'fingerprints');
 for(const v of Object.values(r.fingerprints))if(typeof v!=='string'||!(/^[0-9a-f]{64}$/.test(v)))fail('Invalid fingerprint');
 if(!Array.isArray(r.engine_identity)||r.engine_identity.length!==m.engines.length)fail('Invalid engine identities');
 for(let i=0;i<m.engines.length;i++){
  const x=r.engine_identity[i],e=m.engines[i];
  keys(x,['engine_id','executable_sha256','artifacts'],[],'engine identity');
  if(x.engine_id!==e.id||typeof x.executable_sha256!=='string'||!(/^[0-9a-f]{64}$/.test(x.executable_sha256))||!Array.isArray(x.artifacts)||x.artifacts.length!==(e.artifact_paths??[]).length)fail('Invalid engine identity');
  for(let j=0;j<x.artifacts.length;j++){const a=x.artifacts[j];keys(a,['path','sha256'],[],'artifact identity');if(a.path!==e.artifact_paths[j]||typeof a.sha256!=='string'||!(/^[0-9a-f]{64}$/.test(a.sha256)))fail('Invalid artifact identity')}
 }
 if(r.fingerprints.workload_sha256!==fingerprint(workload(m))||r.fingerprints.environment_sha256!==fingerprint(r.environment)||r.fingerprints.identity_sha256!==fingerprint(r.engine_identity))fail('Report fingerprint does not reconcile');
 if(canonical(r.summary,{allowDecimal:true})!==canonical(aggregate(r.runs,m),{allowDecimal:true}))fail('Report summary does not reconcile');
 return r;
}
function compare(base,candidate,threshold=10){
 if(!Number.isFinite(threshold)||threshold<0||threshold>1000)fail('Threshold must be between 0 and 1000');
 for(const r of [base,candidate])verifyReport(r);
 if(base.fingerprints.runner_sha256!==candidate.fingerprints.runner_sha256)fail('Runner code differs; cannot compare');
 if(canonical(workload(base.manifest))!==canonical(workload(candidate.manifest)))fail('Workload differs; cannot compare');
 if(canonical(base.environment)!==canonical(candidate.environment))fail('Measured environments differ; cannot compare');
 const oldIds=base.manifest.engines.map(e=>e.id).sort(),newIds=candidate.manifest.engines.map(e=>e.id).sort();
 if(canonical(oldIds)!==canonical(newIds))fail('Engine IDs differ; cannot compare');
 let regression=false;
 const rows=[];
 for(const row of base.summary){
  const next=candidate.summary.find(r=>r.case_id===row.case_id&&r.engine_id===row.engine_id);
  const deltas={};
  for(const f of METRICS){
   const a=row.stats[f]?.median??null,b=next.stats[f]?.median??null;
   const pct=a===null||b===null||a===0?null:(b/a-1)*100;
   const state=pct===null?'unknown':pct>threshold+1e-9?'regression':pct < -threshold-1e-9?'improvement':'within_threshold';
   if(state==='regression')regression=true;
   deltas[f]={baseline:a,candidate:b,delta_percent:pct,state};
  }
  const from=base.engine_identity.find(x=>x.engine_id===row.engine_id),to=candidate.engine_identity.find(x=>x.engine_id===row.engine_id);
  rows.push({case_id:row.case_id,engine_id:row.engine_id,from_version:row.engine_version,to_version:next.engine_version,from_executable_sha256:from.executable_sha256,to_executable_sha256:to.executable_sha256,identity_changed:canonical(from)!==canonical(to),deltas});
 }
 return {schema:1,threshold_percent:threshold,regression,rows};
}
module.exports={VERSION,PROTOCOL,METRICS,canonical,parseJSON,fingerprint,manifest,workload,output,summary,aggregate,verifyReport,compare};
