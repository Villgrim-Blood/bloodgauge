'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const core=require('../lib/core.cjs');
const runner=path.resolve(__dirname,'../bloodgauge.cjs');
const skip=process.platform!=='linux'&&process.platform!=='darwin';
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bloodgauge-test-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const put=(name,data)=>fs.writeFileSync(path.join(dir,name),typeof data==='string'?data:JSON.stringify(data));
 put('good.cjs','console.log(JSON.stringify({result:{count:1},compute_ns:5}))');
 put('bad.cjs','console.log(JSON.stringify({result:{count:2},compute_ns:5}))');
 put('sleep.cjs','setTimeout(()=>console.log(JSON.stringify({result:{count:1}})),2000)');
 put('large.cjs','process.stdout.write("x".repeat(2*1024*1024))');
 const fixture={schema:1,suite:'test',repeats:3,warmups:1,timeout_ms:1500,engines:[{id:'a',version:process.version,argv:[process.execPath,'good.cjs']},{id:'b',version:process.version,argv:[process.execPath,'good.cjs']}],cases:[{id:'one',args:[],expected:{count:1}}]};
 put('manifest.json',fixture);
 const cli=(...args)=>spawnSync(process.execPath,[runner,...args],{cwd:dir,encoding:'utf8',timeout:20000,maxBuffer:4*1024*1024});
 const read=name=>JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'));
 return {put,fixture,cli,exists:name=>fs.existsSync(path.join(dir,name)),read,dir};
}
test('validate and explicit trust required',{skip},t=>{
 const s=setup(t);assert.equal(s.cli('validate','manifest.json').status,0);
 assert.equal(s.cli('run','manifest.json','a.json').status,2);assert.equal(s.exists('a.json'),false);
});
test('CLI produces valid report, verifies, compares, and refuses overwrite',{skip},t=>{
 const s=setup(t);
 const result=s.cli('run','manifest.json','a.json','--execute-trusted');
 assert.equal(result.status,0,result.stderr);
 const r=s.read('a.json');assert.equal(r.runs.length,6);assert.match(r.fingerprints.runner_sha256,/^[a-f0-9]{64}$/);assert.equal(r.engine_identity.length,2);
 assert(r.runs.every(x=>x.rss_kib===null));
 assert.equal(s.cli('verify','a.json').status,0);
 assert.equal(s.cli('compare','a.json','a.json').status,0);
 assert.equal(s.cli('run','manifest.json','a.json','--execute-trusted').status,2);
 assert.deepEqual(s.read('a.json'),r);
});
test('wrong results never produce passing reports',{skip},t=>{
 const s=setup(t);s.fixture.engines[1].argv[1]='bad.cjs';s.put('manifest.json',s.fixture);
 const r=s.cli('run','manifest.json','a.json','--execute-trusted');
 assert.equal(r.status,2);assert.match(r.stderr,/Result mismatch/);assert.equal(s.exists('a.json'),false);
});
test('timeout and output cap do not leave reports',{skip},t=>{
 const s=setup(t);s.fixture.engines[1].argv[1]='sleep.cjs';s.fixture.timeout_ms=400;
 s.put('manifest.json',s.fixture);let r=s.cli('run','manifest.json','slow.json','--execute-trusted');assert.equal(r.status,2);assert.match(r.stderr,/timed out/);assert.equal(s.exists('slow.json'),false);
 s.fixture.engines[1].argv[1]='large.cjs';s.fixture.timeout_ms=1500;s.put('manifest.json',s.fixture);
 r=s.cli('run','manifest.json','large.json','--execute-trusted');assert.equal(r.status,2);assert.match(r.stderr,/output limit/);assert.equal(s.exists('large.json'),false);
});
test('regression exit 3, tampered summary and incomparable environment exit 2',{skip},t=>{
 const s=setup(t);const result=s.cli('run','manifest.json','base.json','--execute-trusted');assert.equal(result.status,0,result.stderr);
 const r=s.read('base.json');
 // Only this synthetic fixture alters durations; actual measured reports are never edited.
 r.runs=r.runs.map(x=>x.engine_id==='a'?{...x,wall_ns:x.wall_ns*2}:x);r.summary=core.aggregate(r.runs,r.manifest);
 s.put('candidate.json',r);assert.equal(s.cli('compare','base.json','candidate.json','--threshold','10','--out','diff.json').status,3);
 assert.equal(s.read('diff.json').regression,true);
 r.summary[0].stats.wall_ns.median=1;s.put('tampered.json',r);assert.equal(s.cli('verify','tampered.json').status,2);
 r.summary=core.aggregate(r.runs,r.manifest);r.environment.cpu_model='different';r.fingerprints.environment_sha256=core.fingerprint(r.environment);s.put('foreign.json',r);assert.equal(s.cli('compare','base.json','foreign.json').status,2);
});

test('replay success and actionable mismatch includes seed/argument/context',{skip},t=>{
 const s=setup(t);s.fixture.cases[0].args=['sample arg'];s.fixture.cases[0].seed=42;s.put('manifest.json',s.fixture);
 const a=s.cli('replay','manifest.json','one','a','--execute-trusted');assert.equal(a.status,0,a.stderr);assert.equal(JSON.parse(a.stdout).result.count,1);
 s.fixture.engines[1].argv[1]='bad.cjs';s.put('manifest.json',s.fixture);const b=s.cli('replay','manifest.json','one','b','--execute-trusted');
 assert.equal(b.status,2);assert.match(b.stderr,/Engine b, case one, seed 42/);assert.match(b.stderr,/expected 1, got 2/);assert.match(b.stderr,/Replay argv/);
});
test('argv is literal and parent secrets removed',{skip},t=>{
 const s=setup(t);s.put('literal.cjs','console.log(JSON.stringify({result:{arg:process.argv[2],secret:process.env.BLOODGAUGE_TEST_SECRET??null}}))');
 const payload='literal; touch UNWANTED';
 s.fixture.engines[0].argv[1]='literal.cjs';s.fixture.cases[0].args=[payload];s.fixture.cases[0].expected={arg:payload,secret:null};s.put('manifest.json',s.fixture);
 process.env.BLOODGAUGE_TEST_SECRET='not-for-child';try{
  const a=s.cli('replay','manifest.json','one','a','--execute-trusted');assert.equal(a.status,0,a.stderr);assert.equal(JSON.parse(a.stdout).result.arg,payload);assert.equal(s.exists('UNWANTED'),false);
 }finally{delete process.env.BLOODGAUGE_TEST_SECRET}
});
test('untrusted manifest validation does not execute and rejects duplicate keys',{skip},t=>{
 const s=setup(t);s.put('side.cjs','require("fs").writeFileSync("UNWANTED","1"); console.log(JSON.stringify({result:{count:1}}))');
 s.fixture.engines[0].argv[1]='side.cjs';s.put('manifest.json',s.fixture);
 assert.equal(s.cli('validate','manifest.json').status,0);assert.equal(s.exists('UNWANTED'),false);
 s.put('duplicate.json','{"schema":1,"schema":1}');assert.equal(s.cli('validate','duplicate.json').status,2);
});
test('artifact mutation and symlink escape fail closed',{skip},t=>{
 const s=setup(t);s.put('artifact.txt','original');s.put('mutate.cjs','require("fs").appendFileSync("artifact.txt","x");console.log(JSON.stringify({result:{count:1}}))');
 s.fixture.engines[0].argv[1]='mutate.cjs';s.fixture.engines[0].artifact_paths=['artifact.txt'];s.put('manifest.json',s.fixture);
 const r=s.cli('run','manifest.json','x.json','--execute-trusted');assert.equal(r.status,2);assert.match(r.stderr,/inputs changed/);assert.equal(s.exists('x.json'),false);
 fs.symlinkSync('/etc/passwd',path.join(s.dir,'outside'));s.fixture.engines[0].artifact_paths=['outside'];s.put('manifest.json',s.fixture);const q=s.cli('run','manifest.json','y.json','--execute-trusted');assert.equal(q.status,2);assert.match(q.stderr,/Artifact escapes/);
});
test('native Linux launcher separates metadata and passes process failure',{skip:process.platform!=='linux'},async t=>{
 const s=setup(t);const cc=spawnSync('cc',['-O2','-Wall','-Wextra','-Werror',path.resolve(__dirname,'../native/measure.c'),'-o',path.join(s.dir,'measure')],{encoding:'utf8',timeout:10000});assert.equal(cc.status,0,cc.stderr);
 const {runProcess}=require('../bloodgauge.cjs');
 const config={cwd:s.dir,home:s.dir,launcher:path.join(s.dir,'measure'),timeout:1500};
 const result=await runProcess([process.execPath,'good.cjs'],config);
 assert.equal(JSON.parse(result.stdout).result.count,1);assert(result.wall_ns>0);assert(result.rss_kib>0);
 s.put('exit.cjs','process.exit(7)');await assert.rejects(runProcess([process.execPath,'exit.cjs'],config),/exit 7/);
 await assert.rejects(runProcess([process.execPath,'sleep.cjs'],{...config,timeout:300}),/timed out/);
});

test('timeout kills ordinary child process group, including descendants',{skip},async t=>{
 const s=setup(t);
 s.put('grandchild.cjs','setTimeout(()=>require("node:fs").writeFileSync("ESCAPED_MARKER","1"),1000)');
 s.put('parent.cjs','require("node:child_process").spawn(process.execPath,["grandchild.cjs"],{stdio:"ignore"});setInterval(()=>{},1000)');
 const {runProcess}=require('../bloodgauge.cjs');
 await assert.rejects(runProcess([process.execPath,'parent.cjs'],{cwd:s.dir,home:s.dir,launcher:null,timeout:300}),/timed out/);
 await new Promise(r=>setTimeout(r,1300));assert.equal(s.exists('ESCAPED_MARKER'),false);
});
