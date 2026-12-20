import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {resolve} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {createServer} from 'node:net'
import {pathToFileURL} from 'node:url'

process.umask(0o077)
process.env.CULT_STUDY='staged'
process.env.CULT_STUDY_RUN='study-'+new Date().toISOString().replaceAll(':','-')
const {root,filename}=await import('./personal.mjs')
const {models}=await import('./experiment.mjs')
const {ollama}=await import('./measure.mjs')
const check=process.argv.includes('--check')
const port=11459
const host='127.0.0.1'
let daemon
async function start(){
  const probe=createServer()
  probe.listen(port,host)
  try{await once(probe,'listening')}
  catch{throw new Error('Порт 11459 уже занят. Дождись завершения предыдущего сравнения.')}
  await new Promise(done=>probe.close(done))
  daemon=spawn('ollama',['serve'],{stdio:'ignore',env:{...process.env,OLLAMA_HOST:host+':'+port,OLLAMA_NO_CLOUD:'1',OLLAMA_KEEP_ALIVE:'0',OLLAMA_NUM_PARALLEL:'1',OLLAMA_MAX_LOADED_MODELS:'1'}})
  await once(daemon,'spawn')
  for(let n=0;n<40;n++){
    await sleep(250)
    if(daemon.exitCode!==null)break
    const tags=await ollama('tags',null,AbortSignal.timeout(1000)).catch(()=>null)
    if(!tags)continue
    for(const model of models.slice(0,2)){
      if(!tags.models.some(m=>m.name===model))throw new Error('Не найдена локальная модель '+model)
    }
    return
  }
  throw new Error('Не удалось запустить локальную Ollama.')
}
function stop(){
  if(daemon?.pid&&daemon.exitCode===null&&!daemon.killed)daemon.kill('SIGINT')
}
process.once('SIGINT',()=>{stop();process.exit(130)})
process.once('SIGTERM',()=>{stop();process.exit(143)})
try{
  console.log('Культура · 13 ноября – 20 декабря 2026 · без фотографий')
  if(!check)await start()
  await import('./study.mjs')
  if(!check){
    process.argv=[process.execPath,'blind.mjs','--real',...models.slice(0,2).map(m=>filename(m,'verified'))]
    await import('./blind.mjs')
    console.log(pathToFileURL(resolve(root,'comparison','index.html')).href)
  }
}finally{stop()}
