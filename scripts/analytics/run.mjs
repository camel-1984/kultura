import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { withDiary } from './diary.mjs'
import { experiment, models, validateSelection } from './experiment.mjs'
import { measure, navigation, ollama } from './measure.mjs'

const [candidate, ...selection] = process.argv.slice(2)
const modes = ['probe','warm','raw','compact','tools','vision']
const output = 'test-results/analytics'
mkdirSync(output,{recursive:true,mode:0o700})
const save = (path,value)=>writeFileSync(join(output,path),JSON.stringify(value,null,2)+'\n',{mode:0o600,flag:'wx'})
const write = message=>console.log(new Date().toISOString(),message)

async function unload(model) {
  await ollama('generate',{model,keep_alive:0,stream:false}, AbortSignal.timeout(30000))
  for (let i=0;i<30;i++) {
    if (!(await ollama('ps')).models.length) return
    await sleep(1000)
  }
  throw new Error('Модель не выгружена')
}

async function test(model, selected) {
  assert.equal((await ollama('ps')).models.length,0)
  const show = await ollama('show',{model})
  const name = model.replace(':','-')
  const run = join(name,new Date().toISOString().replaceAll(':','-'))
  mkdirSync(join(output,run),{recursive:true})
  const oss = model.startsWith('gpt-oss')
  const think = oss ? 'low' : process.env.REASONING==='1'
  const {details,capabilities,model_info:info} = show
  const server = await ollama('version')
  const tag = (await ollama('tags')).models.find(t=>t.name===model)
  save(join(run,'model.json'),{model,details,capabilities,server,tag,info:Object.fromEntries(
    Object.entries(info ?? {}).filter(([k,v])=>/architecture|count|context_length|quantization/.test(k) && typeof v!=='object'))})
  let loaded = false
  try {
    await withDiary(async (diary,page)=>{
      const baseline = await navigation(page)
      save(join(run,'baseline.json'),{baseline,counts:diary.counts,summary:diary.summary})
      for (const mode of selected) {
        if (mode==='vision' && !capabilities.includes('vision')) continue
        if (mode==='tools' && !capabilities.includes('tools')) continue
        const probe = mode==='probe' || mode==='warm'
        const economy = process.env.ECONOMY==='1'
        const config = {
          model,mode,think,economy,plain:probe && process.env.PLAIN==='1',
          temperature:['timeline','monthly'].includes(mode) ? 0.28 : mode==='article' ? 0.35 : oss ? 0.6 : 0.5,
          ctx:probe && (oss || economy) ? 4096 : Number(process.env.CONTEXT ?? 8192),
          timeout:probe ? 100 : ['vision','preview','lookup'].includes(mode) ? 180 : 430,
          limit:mode==='timeline' ? 2600 : mode==='article' ? 3800 : oss || think ? 2500 : 1700,
        }
        loaded=true
        write('Начало '+mode)
        if (mode==='sources' && process.env.SELECTION) {
          const saved = JSON.parse(readFileSync(process.env.SELECTION,'utf8'))
          assert(saved.config.model===model && saved.config.mode==='select' && !saved.error)
          diary.selection = {content:saved.text}
          config.selectionMs = saved.ms
        }
        const data = await measure(page,config,ask=>experiment(probe ? 'probe' : mode,diary,ask))
        if (mode==='select') data.validation = validateSelection(diary,data.text)
        if (probe && !config.plain) {
          try {
            const object = JSON.parse(data.text)
            data.schemaOK = object.count===1 && typeof object.finding==='string'
          } catch { data.schemaOK = false }
        }
        save(join(run,mode+'.json'),data)
        write({mode,ms:data.ms,pressure:data.pressure,swap:data.peakSwapDeltaMiB,
          tokens:data.calls.map(c=>[c.prompt,c.output,c.reason]),schema:data.schemaOK,
          ui:data.navigation ?? data.navigationError,error:data.error})
        if (data.error && /давление|swap|памят|memory|load model/i.test(data.error)) break
        if (data.error && probe && !/format|schema|think/i.test(data.error)) break
        if (data.navigationError) break
      }
    })
  } finally {
    if (loaded) await unload(model)
  }
}

if (candidate==='check') {
  await withDiary(async (diary,page)=>{
    console.log(diary.counts,await navigation(page))
    const data = await measure(page,{mode:'check',timeout:10},async ()=>{
      await sleep(6500)
      return {content:'ok'}
    })
    assert(!data.error && data.navigation,data.error ?? data.navigationError)
    console.log(data)
  })
} else {
  assert(models.includes(candidate) || candidate==='all')
  assert(selection.every(mode=>modes.includes(mode) || ['article','preview','lookup','timeline','monthly','select','sources','study'].includes(mode)))
  for (const model of candidate==='all' ? models : [candidate]) {
    const started = Date.now()
    while (!(await ollama('tags')).models.some(t=>t.name===model)) {
      if (candidate!=='all' || Date.now()-started>3*3600000) throw new Error('Модель не загружена')
      await sleep(15000)
    }
    await test(model,selection.length ? selection : modes)
  }
}
