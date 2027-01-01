#!/usr/bin/env node
'use strict';
// Run only manifests whose programs you trust. This runner is NOT a sandbox.
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {spawn}=require('node:child_process');
const {randomBytes,createHash}=require('node:crypto');
const {constants:C}=require('node:fs');
const fatalUTF8=new TextDecoder('utf-8',{fatal:true});
const core=require('./lib/core.cjs');
const MAX_JSON=32*1024*1024;
const STDOUT_LIMIT=1024*1024;
const STDERR_LIMIT=64*1024;
const META_LIMIT=1024;
async function readJSON(file,numbers="integer"){
 const f=await fs.open(file,C.O_RDONLY|(C.O_NONBLOCK||0)|(C.O_NOFOLLOW||0));
 try{
  const st=await f.stat();
  if(!st.isFile()||st.size>MAX_JSON)throw Error('JSON file too large or not a regular file');
  const buf=Buffer.alloc(st.size+1);let total=0;
  while(total<buf.length){const r=await f.read(buf,total,buf.length-total,null);if(!r.bytesRead)break;total+=r.bytesRead}
  if(total!==st.size)throw Error('JSON file changed during read');
  return core.parseJSON(fatalUTF8.decode(buf.subarray(0,total)),path.basename(file),numbers);
 }finally{await f.close()}
}
async function assertNewOutput(file){
 try{await fs.lstat(file);throw Error('Output already exists; choose a new path')}catch(e){if(e.code!=='ENOENT')throw e}
}
async function hashFile(file){
 const f=await fs.open(file,C.O_RDONLY|(C.O_NONBLOCK||0));
 try{
  const st=await f.stat();if(!st.isFile()||st.size>512*1024*1024)throw Error('Fingerprint input must be a regular file of at most 512 MiB');
  const h=createHash('sha256'),buf=Buffer.alloc(1024*1024);let n=0;
  for(;;){const v=await f.read(buf,0,buf.length,null);if(!v.bytesRead)break;n+=v.bytesRead;if(n>st.size)throw Error('Fingerprint input grew');h.update(buf.subarray(0,v.bytesRead))}
  if(n!==st.size)throw Error('Fingerprint input changed');return h.digest('hex');
 }finally{await f.close()}
}
const exePath=process.env.PATH||'/usr/bin:/bin';
async function resolveExecutable(name,cwd){
 const candidates=name.includes('/')?[path.resolve(cwd,name)]:exePath.split(path.delimiter).map(p=>path.resolve(cwd,p,name));
 for(const candidate of candidates){try{const real=await fs.realpath(candidate);if(!(await fs.stat(real)).isFile())continue;await fs.access(real,C.X_OK);return real}catch{}}
 throw Error('Executable not found: '+JSON.stringify(name));
}
async function identity(manifest,cwd){
 const root=await fs.realpath(cwd),executables=[],engine_identity=[],exeHashes=new Map();
 for(const e of manifest.engines){
  const executable=await resolveExecutable(e.argv[0],cwd);executables.push(executable);
  if(!exeHashes.has(executable))exeHashes.set(executable,await hashFile(executable));
  const artifacts=[];
  for(const p of e.artifact_paths??[]){
   const real=await fs.realpath(path.resolve(cwd,p)),rel=path.relative(root,real);
   if(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))throw Error('Artifact escapes manifest directory: '+p);
   artifacts.push({path:p,sha256:await hashFile(real)});
  }
  engine_identity.push({engine_id:e.id,executable_sha256:exeHashes.get(executable),artifacts});
 }
 return {executables,engine_identity};
}
async function runnerHash(){
 return core.fingerprint([await hashFile(__filename),await hashFile(path.join(__dirname,'lib/core.cjs'))]);
}
async function writeJSON(file,o){
 const destination=path.resolve(file),temp=path.join(path.dirname(destination),'.bloodgauge-'+randomBytes(10).toString('hex')+'.tmp');
 const data=JSON.stringify(o,null,2)+'\n';
 if(Buffer.byteLength(data)>MAX_JSON)throw Error('Report exceeds maximum size');
 // Publish a complete file without overwriting an existing report.
 let created=false;
 try {const f=await fs.open(temp,'wx',0o600);created=true;try{await f.writeFile(data)}finally{await f.close()}await fs.link(temp,destination)}
 finally{if(created)await fs.rm(temp,{force:true})}
}
function envSnapshot(launcher,hostLabel,launcherHash){
 return {platform:process.platform,arch:process.arch,kernel_release:os.release(),cpu_model:os.cpus()[0]?.model??'unknown',
  logical_cpu_count:os.cpus().length,total_memory_bytes:os.totalmem(),host_label:hostLabel??null,
  runner_node:process.version,wall_measurement:launcher?'linux-wait4':'node-hrtime',
  rss_measurement:launcher?'linux-wait4-process-peak':'unavailable',launcher_sha256:launcherHash};
}
function runProcess(argv,{cwd,home,timeout,launcher}){
 return new Promise((resolve,reject)=>{
  const started=process.hrtime.bigint(),actual=launcher?[launcher,...argv]:argv;
  const env={PATH:exePath,HOME:home,TMPDIR:home,XDG_CACHE_HOME:home,LANG:'C',LC_ALL:'C',TZ:'UTC'};
  let child;
  try{child=spawn(actual[0],actual.slice(1),{cwd,env,shell:false,detached:true,stdio:['ignore','pipe','pipe','pipe']})}
  catch(e){reject(e);return}
  let failure=null,settled=false,timer,grace;
  const logs=[[],[],[]],sizes=[0,0,0],limits=[STDOUT_LIMIT,STDERR_LIMIT,META_LIMIT];
  const kill=()=>{if(!child.pid)return;try{process.kill(-child.pid,'SIGKILL')}catch(e){if(e.code!=='ESRCH'){try{child.kill('SIGKILL')}catch{}}}};
  const onInterrupt=()=>stop('Interrupted; process group terminated');
  const cleanup=()=>{clearTimeout(timer);clearTimeout(grace);process.removeListener('SIGINT',onInterrupt);process.removeListener('SIGTERM',onInterrupt)};
  const settle=(err,result)=>{if(settled)return;settled=true;cleanup();if(err)reject(err);else resolve(result)};
  const stop=msg=>{
   if(failure||settled)return;failure=msg;kill();
   // Never wait indefinitely for a pipe inherited by an escaped descendant.
   grace=setTimeout(()=>{for(const st of child.stdio)st?.destroy();child.unref();settle(Error(failure+' (cleanup deadline reached)'))},750);
  };
  process.once('SIGINT',onInterrupt);process.once('SIGTERM',onInterrupt);
  for(let i=0;i<3;i++){
   const stream=child.stdio[i+1];
   stream.on('data',b=>{if(failure)return;sizes[i]+=b.length;if(sizes[i]>limits[i])stop('Subprocess output limit exceeded');else logs[i].push(b)});
   stream.on('error',()=>stop('Subprocess pipe error'));
  }
  timer=setTimeout(()=>stop('Subprocess timed out'),timeout);
  child.once('error',e=>settle(e));
  child.once('close',(code,signal)=>{
   if(settled)return;
   if(failure||code!==0){settle(Error(failure??('Subprocess failed: exit '+code+' signal '+signal)));return}
   let stdout,wall_ns=Number(process.hrtime.bigint()-started),rss_kib=null;
   try{
    stdout=fatalUTF8.decode(Buffer.concat(logs[0]));
    if(launcher){
     const meta=core.parseJSON(fatalUTF8.decode(Buffer.concat(logs[2])),'Native launcher metadata');
     if(!meta||Object.keys(meta).length!==2||!Number.isSafeInteger(meta.wall_ns)||meta.wall_ns<=0||!Number.isSafeInteger(meta.rss_kib)||meta.rss_kib<0)throw Error('Invalid native launcher measurement');
     wall_ns=meta.wall_ns;rss_kib=meta.rss_kib===0?null:meta.rss_kib;
    }
    if(!Number.isSafeInteger(wall_ns)||wall_ns<=0)throw Error('Invalid wall duration');
   }catch(e){settle(e);return}
   settle(null,{stdout,wall_ns,rss_kib});
  });
 });
}
function options(args,allowed){
 const result={};
 while(args.length){
  const name=args.shift();
  if(!Object.hasOwn(allowed,name)||Object.hasOwn(result,name))throw Error('Unknown or repeated option '+name);
  if(allowed[name]==='flag')result[name]=true;
  else{if(!args.length||args[0].startsWith('--'))throw Error('Missing value for '+name);result[name]=args.shift()}
 }
 return result;
}
async function prepare(manifestFile,opts){
 if(!opts['--execute-trusted'])throw Error('Running a manifest executes local programs. Confirm trust with --execute-trusted.');
 if(process.platform!=='linux'&&process.platform!=='darwin')throw Error('Runner requires Linux/macOS; Windows verification is pending.');
 const manifestPath=path.resolve(manifestFile),cwd=path.dirname(manifestPath);
 const manifest=core.manifest(await readJSON(manifestPath));
 const launcher=opts['--rss-launcher']?await resolveExecutable(path.resolve(cwd,opts['--rss-launcher']),cwd):null;
 if(launcher&&process.platform!=='linux')throw Error('Native RSS measurement is Linux-only');
 const launcherHash=launcher?await hashFile(launcher):null;
 const info=await identity(manifest,cwd),home=await fs.mkdtemp(path.join(os.tmpdir(),'bloodgauge-'));
 return {manifestPath,cwd,manifest,launcher,launcherHash,info,home};
}
function diagnostic(error,manifestPath,c,e,launcher){
 const replay=['node','bloodgauge.cjs','replay',manifestPath,c.id,e.id,'--execute-trusted'];if(launcher)replay.push('--rss-launcher',launcher);
 return Error('Engine '+e.id+', case '+c.id+(c.seed===undefined?'':', seed '+c.seed)+', args '+JSON.stringify(c.args)+': '+error.message+'\nReplay argv (not a shell command): '+JSON.stringify(replay));
}
async function run(manifestFile,outFile,opts){
 if(!opts['--execute-trusted'])throw Error('Running a manifest executes local programs. Confirm trust with --execute-trusted.');
 await assertNewOutput(outFile);
 const p=await prepare(manifestFile,opts);const {manifestPath,cwd,manifest,launcher,launcherHash,info,home}=p;
 try{
  const environment=envSnapshot(launcher,manifest.host_label,launcherHash);
  const runs=[];let accumulatedBytes=0;
  const start=process.hrtime.bigint(),suiteLimit=manifest.suite_timeout_ms??600000;
  for(const c of manifest.cases){
   for(let k=-manifest.warmups;k<manifest.repeats;k++){
    const rotation=((k%manifest.engines.length)+manifest.engines.length)%manifest.engines.length;
    const ordered=[...manifest.engines.slice(rotation),...manifest.engines.slice(0,rotation)];
    for(const e of ordered){
     const left=suiteLimit-Number((process.hrtime.bigint()-start)/1000000n);
     if(left<1)throw Error('Suite time limit exceeded');
     let measured,checked;
     try{
      measured=await runProcess([info.executables[manifest.engines.indexOf(e)],...e.argv.slice(1),...c.args],{cwd,home,timeout:Math.min(manifest.timeout_ms,left),launcher});
      checked=core.output(measured.stdout,c);
     }catch(error){throw diagnostic(error,manifestPath,c,e,launcher)}
     if(k>=0){const row={case_id:c.id,engine_id:e.id,sample:k,wall_ns:measured.wall_ns,compute_ns:checked.compute_ns,rss_kib:measured.rss_kib,result:checked.result};accumulatedBytes+=Buffer.byteLength(JSON.stringify(row));if(accumulatedBytes>24000000)throw Error('Measured report payload too large');runs.push(row);}
    }
   }
  }
  const next=await identity(manifest,cwd);
  if(core.canonical(next.engine_identity)!==core.canonical(info.engine_identity)||core.canonical(next.executables)!==core.canonical(info.executables)||(launcher&&await hashFile(launcher)!==launcherHash))throw Error('Benchmark inputs changed during run');
  const engine_identity=info.engine_identity;
  const fingerprints={workload_sha256:core.fingerprint(core.workload(manifest)),environment_sha256:core.fingerprint(environment),runner_sha256:await runnerHash(),identity_sha256:core.fingerprint(engine_identity)};
  const result={schema:1,runner_version:core.VERSION,protocol:core.PROTOCOL,completed_at:new Date().toISOString(),environment,manifest,engine_identity,fingerprints,runs,summary:core.aggregate(runs,manifest)};
  core.verifyReport(result);await writeJSON(outFile,result);
  console.log(JSON.stringify({status:'passed',report:path.basename(outFile),samples:runs.length,fingerprints,summary:result.summary},null,2));
 }finally{await fs.rm(home,{recursive:true,force:true})}
}
async function replay(manifestFile,caseId,engineId,opts){
 const p=await prepare(manifestFile,opts);const {manifestPath,cwd,manifest,launcher,info,home}=p;
 try{
  const c=manifest.cases.find(x=>x.id===caseId),e=manifest.engines.find(x=>x.id===engineId);
  if(!c||!e)throw Error('Unknown case or engine id');
  try{
   const measured=await runProcess([info.executables[manifest.engines.indexOf(e)],...e.argv.slice(1),...c.args],{cwd,home,timeout:manifest.timeout_ms,launcher});
   const checked=core.output(measured.stdout,c);
   console.log(JSON.stringify({status:'passed',case_id:c.id,engine_id:e.id,args:c.args,result:checked.result,compute_ns:checked.compute_ns,wall_ns:measured.wall_ns,rss_kib:measured.rss_kib},null,2));
  }catch(error){throw diagnostic(error,manifestPath,c,e,launcher)}
 }finally{await fs.rm(home,{recursive:true,force:true})}
}
function usage(){return [
 'BloodGauge '+core.VERSION,
 '  node bloodgauge.cjs validate MANIFEST.json',
 '  node bloodgauge.cjs run MANIFEST.json REPORT.json --execute-trusted [--rss-launcher PATH]',
 '  node bloodgauge.cjs replay MANIFEST.json CASE ENGINE --execute-trusted [--rss-launcher PATH]',
 '  node bloodgauge.cjs verify REPORT.json',
 '  node bloodgauge.cjs compare BASE.json CANDIDATE.json [--threshold PERCENT] [--out DIFF.json]',
 'Threshold defaults to 10%; exit 3 = regression; exit 2 = invalid input or failed benchmark.'
].join('\n')}
async function main(argv){
 const cmd=argv.shift();
 if(!cmd||cmd==='--help'||cmd==='-h'){console.log(usage());return 0}
 if(cmd==='--version'){console.log(core.VERSION);return 0}
 if(cmd==='validate'&&argv.length===1){const m=core.manifest(await readJSON(argv[0]));console.log(JSON.stringify({status:'valid',suite:m.suite,estimated_processes:m.cases.length*m.engines.length*(m.repeats+m.warmups)}));return 0}
 if(cmd==='run'&&argv.length>=3){const m=argv.shift(),o=argv.shift();if(m===o)throw Error('Manifest and report paths must differ');await run(m,o,options(argv,{'--execute-trusted':'flag','--rss-launcher':'value'}));return 0}
 if(cmd==='replay'&&argv.length>=4){const m=argv.shift(),c=argv.shift(),e=argv.shift();await replay(m,c,e,options(argv,{'--execute-trusted':'flag','--rss-launcher':'value'}));return 0}
 if(cmd==='verify'&&argv.length===1){const r=await readJSON(argv[0],'report');core.verifyReport(r);console.log(JSON.stringify({status:'verified',samples:r.runs.length}));return 0}
 if(cmd==='compare'&&argv.length>=2){
  const a=argv.shift(),b=argv.shift(),opts=options(argv,{'--threshold':'value','--out':'value'});
  if(opts['--threshold']!==undefined&&!/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(opts['--threshold']))throw Error('Threshold must be a nonnegative decimal');
  const delta=core.compare(await readJSON(a,'report'),await readJSON(b,'report'),opts['--threshold']===undefined?10:Number(opts['--threshold']));
  if(opts['--out'])await writeJSON(opts['--out'],delta);
  console.log(JSON.stringify(delta,null,2));return delta.regression?3:0
 }
 console.error(usage());return 2;
}
if(require.main===module)main(process.argv.slice(2)).then(status=>process.exitCode=status).catch(e=>{console.error('BloodGauge: '+e.message);process.exitCode=2});
module.exports={main,run,replay,runProcess,readJSON,writeJSON};
