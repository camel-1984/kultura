import assert from 'node:assert/strict'
import {compare,context,digest,generate,readResult} from './personal.mjs'
import {models} from './experiment.mjs'
import {data,recorded,notes,measurements,sessions,marks} from './snapshot.mjs'

const task='Напиши самостоятельное исследование для владельца на русском языке в Markdown, около 400–550 слов. Начни с содержательного заголовка и главной находки. Построй связную историю из двух-трёх проверяемых наблюдений. Сопоставь массу, обхваты и фото формы. Проверь одну связь активности со сном или шагами по группам и конкретным дням, найди исключение. Используй важные заметки по смыслу. Остальные источники привлекай только там, где они уточняют вывод. Отделяй предысторию от периода. Различай три полные недели и последние четыре дня. Если данных мало, прямо скажи, что осталось неясным. В конце предложи одну проверку на следующих обычных замерах. Не пересказывай таблицу. Только готовая статья.'
console.log({main:recorded.filter(([,r])=>r.session).length,extras:recorded.filter(([,r])=>r.extras).length,notes:notes.length,important:notes.filter(r=>r[2]==='важно').length,values:measurements.length,marks:marks.length,chars:data.length})
assert.equal(recorded.length,25)
assert.equal(sessions.length,18)
assert.equal(notes.length,19)
assert.equal(measurements.length,43)
const sharedHash=digest(JSON.stringify([context(),data,task]))
await compare(async model=>{
  assert.equal(digest(JSON.stringify([context(),data,task])),sharedHash)
  const visual=Array.from({length:7},(_,i)=>{
    const batch='photo'+i
    const result=readResult(model,batch)
    assert.equal(result.config.model,model)
    for(const candidate of models.slice(0,2)){
      const reference=readResult(candidate,batch)
      assert.equal(result.inputHash,reference.inputHash)
      assert.equal(reference.calls[0].reason,'stop')
    }
    return (i<3?'Форма до периода':i===3?'Форма в периоде':'Еда')+' ('+result.sharedHash+'). '+result.text
  })
  const messages=[{role:'system',content:context()},{role:'user',content:data+'\n\nТвои предварительные визуальные наблюдения. Они могут быть неточными. При расхождениях доверяй датам и замерам из дневника.\n'+visual.join('\n')+'\n\n'+task}]
  await generate(model,'article',messages,false,sharedHash)
})
