import {test} from 'node:test'
import assert from 'node:assert/strict'
import {formatRPM,exactRPM,format,summarize} from '../src/ui/stats.mjs'

test('RPM has a 1,000 threshold and at most two compact decimal places; TPM and counts keep their formats',()=>{
 for(const [value,label] of [[0,'0'],[87.6,'88'],[999,'999'],[1000,'1K'],[1005,'1.01K'],[2810,'2.81K'],[3600,'3.6K'],[10999,'11K'],[12345,'12.35K'],[123456,'123.46K'],[1200000,'1.2M'],[null,'—'],[NaN,'—'],[Infinity,'—']]){
  assert.equal(formatRPM(value),label,String(value))
 }
 assert.equal(exactRPM(2811.5),'2,811.5')
 assert.equal(exactRPM(null),'—')
 assert.equal(format(3600,true),'3.6k')
 assert.equal(format(3600),'3,600')
})
test('sum raw RPM before compact display, excluding disconnected stations',()=>{
 const sites=[{id:1},{id:2},{id:3}]
 const rows=new Map([[1,{frame:{rpm:1504}}],[2,{frame:{rpm:1304}}],[3,{frame:{rpm:8888,authFailed:true}}]])
 const total=summarize(sites,rows).rpm
 assert.equal(total,2808)
 assert.equal(formatRPM(total),'2.81K')
 assert.equal(exactRPM(total),'2,808')
})

test('shared integer formatter preserves signed zero, half boundaries, grouping and missing values',()=>{
 for(const n of [-0,0,-0.5,0.5,999.49,999.5,1001.49,Number.MAX_SAFE_INTEGER,NaN,Infinity,null,undefined]){
  assert.equal(format(n),Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:0}):'—')
 }
})
