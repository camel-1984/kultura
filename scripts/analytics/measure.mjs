import { execFileSync } from 'node:child_process'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'

const api = 'http://127.0.0.1:11459/api/'
export async function ollama(route, body, signal = AbortSignal.timeout(15000)) {
  const response = await fetch(api+route,{signal,...(body ? {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
  } : {})})
  if (!response.ok) throw new Error((await response.text()).slice(0,500))
  return route==='chat' ? response : response.json()
}

const round = n=>Math.round(n*100)/100
function memory() {
  const metrics = execFileSync('/usr/sbin/sysctl',['kern.memorystatus_vm_pressure_level','vm.swapusage'],{encoding:'utf8'})
  const rss = execFileSync('/bin/ps',['-axo','rss,comm'],{encoding:'utf8'}).split('\n')
    .filter(line=>/(^|[ /])ollama(-runner|-llama-server)?$/.test(line)).reduce((sum,line)=>sum+parseInt(line),0)
  const vm = execFileSync('/usr/bin/vm_stat',{encoding:'utf8'})
  const wired = Number(vm.match(/Pages wired down:\s+(\d+)/)[1])*Number(vm.match(/page size of (\d+)/)[1])/1048576
  return {pressure:Number(metrics.match(/level: (\d+)/)[1]),swap:Number(metrics.match(/used =\s*([.\d]+)M/)[1]),rss:round(rss/1024),wired}
}

export async function navigation(page) {
  const results = []
  for (const name of ['Тренировки','Профиль','Дневник']) {
    const link = page.getByRole('link',{name,exact:true})
    const start = performance.now()
    await link.click({timeout:5000})
    await page.waitForFunction(n=>[...document.querySelectorAll('nav a')].some(a=>
      a.textContent.trim()===n && a.getAttribute('aria-current')==='page'),name,{timeout:5000})
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
    results.push([name,Math.round(performance.now()-start)])
  }
  return results
}

export async function measure(page,config,run) {
  const cancel = new AbortController()
  const start = performance.now()
  const elapsed = ()=>Math.round(performance.now()-start)
  const base = memory()
  const data = {config,base,peakRSSMiB:base.rss,peakSwapDeltaMiB:0,pressure:base.pressure,calls:[]}
  let high = 0
  const sample = ()=>{
    const {pressure,swap,rss,wired} = memory()
    data.peakWiredMiB = Math.max(data.peakWiredMiB ?? 0,wired)
    data.peakRSSMiB = Math.max(data.peakRSSMiB,rss)
    data.peakSwapDeltaMiB = round(Math.max(data.peakSwapDeltaMiB,swap-base.swap))
    data.pressure = Math.max(data.pressure,pressure)
    high = pressure>1 ? high+1 : 0
    const warningLimit = config.compact && swap-base.swap<512 ? 15 : 5
    if (pressure>=4 || high>=warningLimit || swap-base.swap>1024) cancel.abort(new Error('Давление памяти или прирост swap'))
  }
  const monitor = setInterval(()=>{
    try { sample() } catch(error) { cancel.abort(error) }
  },2000)
  const timeout = setTimeout(()=>cancel.abort(new Error('Лимит времени')),config.timeout*1000)
  let navigationPromise
  const testUI = page && setTimeout(()=>{
    navigationPromise = navigation(page).then(values=>{data.navigation=values}).catch(e=>{data.navigationError=e.message.slice(0,160)})
  },config.mode==='probe' ? 1000 : 5000)
  async function ask({messages,limit=config.limit,temperature=config.temperature,tools,format}) {
    const t = elapsed()
    const call = {input:messages.map(m=>m.content.length),tools:[],toolResults:messages.filter(m=>m.role==='tool').map(m=>m.content.slice(0,55))}
    data.calls.push(call)
    const response = await ollama('chat',{
      model:config.model,stream:true,keep_alive:'5m',think:config.think,tools,format:config.plain ? undefined : format,messages,
      options:{...(config.economy ? {draft_num_predict:0,num_batch:config.compact?32:128} : {}),num_ctx:config.ctx,num_predict:limit,temperature,seed:4817},
    },cancel.signal)
    const lines = createInterface({input:Readable.fromWeb(response.body),crlfDelay:Infinity})
    let content = ''
    for await (const line of lines) {
      if (!line) continue
      const event = JSON.parse(line)
      if (event.error) throw new Error(event.error)
      const message = event.message
      if (message?.content || message?.thinking || message?.tool_calls?.length) call.firstMs ??= elapsed()-t
      if (message?.content) {
        call.textMs ??= elapsed()-t
        content+=message.content
      }
      if (message?.tool_calls) call.tools.push(...message.tool_calls)
      if (event.done) {
        Object.assign(call,{reason:event.done_reason,ms:elapsed()-t,loadMs:round(event.load_duration/1e6),
          prompt:event.prompt_eval_count,output:event.eval_count,
          promptTPS:round(event.prompt_eval_count*1e9/event.prompt_eval_duration),
          outputTPS:round(event.eval_count*1e9/event.eval_duration)})
      }
    }
    if (!call.ms) throw new Error('Ответ прерван')
    if (call.prompt>=config.ctx) throw new Error('Исчерпан контекст')
    return {role:'assistant',content,...(call.tools.length ? {tool_calls:call.tools} : {})}
  }
  try {
    sample()
    if (base.pressure>1) throw new Error('Давление памяти до запуска')
    const message = await run(ask)
    data.ms=elapsed()
    data.text=message.content.trim()
    if (!data.text) throw new Error('Пустой ответ')
    const loaded = (await ollama('ps')).models[0]
    if (loaded) data.loaded = {bytes:loaded.size,gpuBytes:loaded.size_vram,ctx:loaded.context_length}
    sample()
    cancel.signal.throwIfAborted()
  } catch(error) {
    data.ms ??= elapsed()
    data.error = (cancel.signal.reason ?? error).message
  } finally {
    clearInterval(monitor)
    clearTimeout(timeout)
    clearTimeout(testUI)
    await navigationPromise
  }
  return data
}
