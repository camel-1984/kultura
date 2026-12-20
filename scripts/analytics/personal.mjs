import {homedir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {readFileSync,existsSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {setTimeout as sleep} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {measure,ollama} from './measure.mjs'
import {models} from './experiment.mjs'

process.umask(0o077)
export const staged=process.env.CULT_STUDY==='staged'
const run=process.env.CULT_STUDY_RUN??'real-v3'
assert(/^(real-v3|study-[0-9TZ.-]+)$/.test(run))
export const root=join('test-results/analytics',staged?run:'real-v2')
export const profile=join(homedir(),'Library/Application Support/Культура')
export const digest=data=>createHash('sha256').update(data).digest('hex')
export const context=()=>readFileSync(join(profile,'analytics-context.md'),'utf8')
export const filename=(model,task)=>join(root,model.split(':')[0]+'-'+task+'.json')
export const readResult=(model,task)=>JSON.parse(readFileSync(filename(model,task),'utf8'))

export async function generate(model,task,messages,visual=false,sharedHash=null,settings={}){
  const path=filename(model,task)
  const config={model,timeout:visual?220:450,limit:visual?480:2250,temperature:visual?0.15:0.28,ctx:visual?(model.startsWith("gemma")?2048:4096):8192,think:false,economy:true,plain:true,...settings}
  if(staged&&!visual){
    config.compact=true
    config.ctx=task==='research'?7168:task==='review'?5120:task.startsWith('section')?3584:4096
  }
  const inputHash=digest(JSON.stringify(staged ? messages : {messages,config:{...config,model:null,ctx:visual?4096:config.ctx}}))
  if(existsSync(path)){
    assert.equal(readResult(model,task).inputHash,inputHash)
    return readResult(model,task)
  }
  if(staged){
    if(!visual&&model.startsWith('gemma'))await unload(model)
    const pressure=()=>Number(execFileSync('/usr/sbin/sysctl',['-n','kern.memorystatus_vm_pressure_level'],{encoding:'utf8'}))
    if(pressure()>1){
      await unload(model)
      for(let i=0;i<12&&pressure()>1;i++)await sleep(2000)
    }
  }
  const result=await measure(null,config,ask=>ask({messages}))
  console.log(task,result.pressure,result.peakSwapDeltaMiB,result.error??result.calls[0].reason,result.calls[0]?.prompt,result.calls[0]?.output)
  assert(!result.error&&result.calls[0].reason==='stop'&&result.text)
  assert(result.calls[0].prompt+result.calls[0].output<config.ctx)
  const record={...result,inputHash,sharedHash}
  writeFileSync(path,JSON.stringify(record),{flag:'wx'})
  return record
}
async function unload(model){
  if(!(await ollama('ps')).models.some(m=>m.name===model))return
  await ollama('generate',{model,keep_alive:0,stream:false},AbortSignal.timeout(30000))
  for(let i=0;i<30&&(await ollama('ps')).models.length;i++)await sleep(1000)
  assert.equal((await ollama('ps')).models.length,0)
  if(staged)await sleep(3500)
}
export async function compare(run){
  if(process.argv.includes('--check'))return
  for(const model of models.slice(0,2)){
    if(process.env.CULT_RESUME_MODEL && model!==process.env.CULT_RESUME_MODEL)continue
    assert.equal((await ollama('ps')).models.length,0)
    try{await run(model)}
    finally{await unload(model)}
  }
}
