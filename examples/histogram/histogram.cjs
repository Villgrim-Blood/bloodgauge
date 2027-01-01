'use strict';
// Neutral deterministic workload: 8-bit histogram, exact median and thresholds.
function parse(s,label,min,max){
 if(!/^(0|[1-9][0-9]*)$/.test(s))throw Error('Invalid '+label);
 const n=Number(s);if(!Number.isSafeInteger(n)||n<min||n>max)throw Error('Invalid '+label);return n
}
function generate(n,seed){
 const vals=new Uint32Array(n);
 for(let i=0;i<n;i++){const x=(i*48271+seed*73)%2147483647;vals[i]=x%256}
 return vals;
}
function calculate(vals,threshold){
 let sum=0,above=0,medianTwice=0;
 const hist=new Uint32Array(256);
 for(let i=0;i<vals.length;i++){
  const x=vals[i];sum+=x;if(x>threshold)above++;hist[x]++;
 }
 let count=0,lo=Math.floor((vals.length-1)/2),hi=Math.floor(vals.length/2);
 for(let d=0;d<256;d++){
  const before=count;count+=hist[d];if(before<=lo&&lo<count)medianTwice+=d;if(before<=hi&&hi<count)medianTwice+=d;
 }
 return {sum,above,median_twice:medianTwice};
}
function checksum(s){return s.sum+s.above*31+s.median_twice*7}
function exercise(vals,rounds,clock){
 let warm_checksum=0,round_checksum=0;
 for(let j=0;j<10;j++)warm_checksum+=checksum(calculate(vals,64+j%129));
 const start=clock();
 for(let j=0;j<rounds;j++)round_checksum+=checksum(calculate(vals,64+j%129));
 const compute_ns=Number(clock()-start);
 const last=calculate(vals,127);
 return {result:{count:vals.length,sum:last.sum,above:last.above,median_twice:last.median_twice,warm_checksum,round_checksum},compute_ns};
}
function main(a){
 if(a.length!==3)throw Error('Usage: node histogram.cjs N SEED ROUNDS');
 const n=parse(a[0],'N',1,2000000),seed=parse(a[1],'SEED',1,1000000),rounds=parse(a[2],'ROUNDS',1,200);
 console.log(JSON.stringify(exercise(generate(n,seed),rounds,()=>process.hrtime.bigint())));
}
if(require.main===module){try{main(process.argv.slice(2))}catch(e){console.error(e.message);process.exitCode=2}}
module.exports={generate,calculate,exercise};
