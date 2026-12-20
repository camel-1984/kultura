import {execFileSync} from 'node:child_process'
import {readFileSync,readdirSync,lstatSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {context,compare,profile,generate,root,staged} from './personal.mjs'

function library(name){
  const base=join(profile,name)
  return readdirSync(join(base,'Entries')).filter(id=>!id.startsWith('.')).map(id=>{
    assert(/^[0-9a-f-]{36}$/i.test(id))
    const r=JSON.parse(readFileSync(join(base,'Entries',id,'metadata.json')))
    const path=join(base,'Previews',id+'.png')
    assert(r.id===id&&lstatSync(path).isFile())
    const date=r.date??new Date((r.addedAt+978307200)*1000).toLocaleDateString('sv-SE',{timeZone:'Europe/Moscow'})
    return {date,path}
  }).sort((a,b)=>a.date.localeCompare(b.date)||a.path.localeCompare(b.path))
}
const pose=library('progress-photos'), food=library('bludo')
assert.equal(pose.length,14)
assert.equal(food.length,12)
const batches=[pose.slice(0,4),pose.slice(4,8),pose.slice(8,11),pose.slice(11),food.slice(0,4),food.slice(4,8),food.slice(8)]
const photos=batches.map(batch=>execFileSync(join(root,'vision-input'),batch.map(r=>r.path),{encoding:'base64'}))
console.log('Фото',pose.length,food.length,photos.map(p=>p.length))
await compare(async model=>{
  for(const [i,batch] of batches.entries()){
    const system=context().split('\n').find(line=>line.startsWith('- Фотографирую'))
    assert(system)
    const dates=batch.map(r=>r.date).join(', ')
    const layout=batch.length===3?'В один ряд слева направо':'Сначала верхний ряд слева направо, затем нижний слева направо'
    const task=i<4?'Один и тот же человек. Кратко сравни видимые контуры по датам и факторы съёмки. Не придумывай изменения, если их нельзя различить. Замеры будут доступны позже.':'Для каждого кадра в порядке дат назови только уверенно различимые продукты или тип блюда. Если неясно, так и напиши. Не делай выводов о питании за день.'
    const rules=staged?' Ограничься различимыми деталями. Не суди об отёках, здоровье, количестве мышц, жира или жидкости. Не объясняй разницу единственной причиной. До 45 слов.':''
    const messages=[{role:'system',content:'Дай только визуальные наблюдения на русском, максимум 80 слов. '+system},{role:'user',content:layout+': '+dates+'. '+task+rules,images:[photos[i]]}]
    await generate(model,'photo'+i,messages,true,dates)
  }
})
