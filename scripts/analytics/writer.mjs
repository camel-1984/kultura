import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

export function validate(text,facts){
  const errors=[]
  const used=[]
  const prose=text.replace(/\[([A-Z]+\d*)\]/g,(_,id)=>{
    if(!Object.hasOwn(facts,id))errors.push('Неизвестный код '+id)
    used.push(id)
    return ''
  })
  if(/\d|%|(?:январ|феврал|марта|апрел|мая\b|июн|июл|август|сентябр|октябр|ноябр|декабр)/iu.test(prose))errors.push('В авторском тексте есть числа или календарные даты вне кодов. Удали их, включая нумерацию и заголовки.')
  if(/\[|\]|<|>|https?:|ollama|gemma|qwen|gpt|full body/i.test(prose))errors.push('Неверная разметка или постороннее название.')
  if(!/^#\s+/.test(text)||!/^##\s+/m.test(text))errors.push('Нужен заголовок # и подзаголовки ##.')
  if(!used.includes('T')||!used.includes('R'))errors.push('Обязательно вставь [T] и [R].')
  if(!used.some(id=>['S','E','C','Q','N','O','J'].includes(id)))errors.push('Добавь проверку шагов или сна через код факта.')
  if(used.length<5||used.length>12)errors.push('Вставь от пяти до двенадцати кодов.')
  if(new Set(used).size!==used.length)errors.push('Каждый код разрешён один раз.')
  if(/от[её]к|обезвож|гликоген|катабол|гипертроф|перетрен|кортизол|задержк[аиу] (?:воды|жидкости)|цнс|фотограф|снимк|на фото|инсулин/iu.test(prose))errors.push('Убери физиологические предположения и упоминания фото.')
  if(/(?:стагнаци|плато|стабилен|стабильн\w* вес|масса не раст|вес не раст)/iu.test(prose)&&facts.T.includes('темп составил +'))errors.push('Направление тренда расходится с [T].')
  if(prose.trim().length<480)errors.push('Нужна полноценная интерпретация, а не список.')
  return {errors,used}
}
export function render(text,facts){
  const {errors}=validate(text,facts)
  assert.equal(errors.length,0,errors.join(' '))
  return text.replace(/\[([A-Z]+\d*)\][.]?/g,(_,id)=>facts[id]).replace(/ +\n/g,'\n')
}
export function screenReview(text,recorded,annotations){
  const byDate=new Map(recorded.map(([d,row])=>[d.slice(8)+'.'+d.slice(5,7),row]))
  return text.split('\n').filter(line=>{
    const dates=Array.from(line.matchAll(/\b(\d\d\.\d\d)\b/g),m=>m[1])
    const ratings=Array.from(line.matchAll(/\b([1-4])\s*(?:\/|из)\s*4\b/g),m=>Number(m[1]))
    if(ratings.length&&dates.some(d=>!ratings.includes(byDate.get(d)?.rating)))return false
    for(const [,quote] of line.matchAll(/«([^»]+)»/g)){
      if(dates.length&&!annotations.some(a=>a.includes(quote)&&dates.some(d=>a.includes(d))))return false
    }
    return !/обезвож|от[её]к|продуктивност|перегруз|рекорд|гликоген|интенсивност|напряжени|недосып|выгорание|фото/iu.test(line)
  }).join('\n')
}
const blocks=[
  ['Масса',['W','T','P'],'Почему скачок одного дня не объясняет весь результат? Какое сравнение позволяет это проверить?'],
  ['Обхваты',['B','K'],'Как время начала прибавки ограничивает версию о смене программы? Что нельзя узнать из обхватов?'],
  ['Программа',['R','H','O'],'Сопоставь изменения с важной заметкой. Что меняется в интерпретации при сравнении дней со схожим числом шагов? Учитывай размер выборок.'],
  ['Восстановление',['S','E','C'],'Выбери контрпример. Какое предположение он ограничивает? Предложи одну проверку на будущих данных дневника.']
]
export function compose(prose){
  const sections=prose.trim().replace(/\*\*/g,'').split(/\n+/).map(s=>s.trim().replace(/^#+\s*/,'')).filter(Boolean)
  const clean=[]
  let current=null
  for(const line of sections){
    const key=blocks.findIndex(([name])=>line.toLowerCase().startsWith(name.toLowerCase()+':'))
    if(key>=0){
      if(key!==clean.length)throw new Error('Сохрани четыре подписи в заданном порядке.')
      current=[]
      clean.push(current)
      current.push(line.slice(line.indexOf(':')+1).trim())
    }else if(current)current.push(line)
  }
  if(clean.length!==blocks.length||clean.some(a=>a.join(' ').trim().length<65))throw new Error('Каждый раздел должен начинаться с заданного слова и двоеточия, за которым идут несколько предложений.')
  return '# Масса, тренировки и восстановление\n\n'+blocks.map(([name,ids],i)=>{
    const markers=ids.map(id=>'['+id+']').join(' ')
    return '## '+name+'\n\n'+markers+'\n\n'+clean[i].join(' ').trim()
  }).join('\n\n')
}
export function checkMeaning(text,requireNext=true){
  const problems=[]
  if(/болезн|заболева|стресс|гормон|ошибк[а-яё]* измерения|рост[а-яё]* (?:самих )?мышц|мышечн[а-яё]* ткан|распределени[а-яё]* (?:массы|тканей)|равномерн|рост[а-яё]* сил[ыау]|замер[а-яё]* силы|физиологич|последстви[а-яё]* усталост/iu.test(text))problems.push('Есть неподтверждённые механизмы или выводы о тканях, здоровье или силе. Ограничься измеренными величинами.')
  if(/«|»|["“”]/u.test(text))problems.push('Убери кавычки и перескажи тему заметки своими словами.')
  if(/(?:один|два|две|тр[иё]|четыре|пять|полтора|несколько) (?:килограмм|сантиметр|балл|час[а-яё]* сна)/iu.test(text))problems.push('Не повторяй числа словами.')
  if(requireNext&&!/следующ|дальше|провер[а-яё]*|сравни|сопоставь|посмотри|продолж[аи]|отслеживай/iu.test(text.split('## Восстановление').at(-1)))problems.push('В последнем абзаце предложи конкретное сравнение в будущем.')
  return problems
}
export async function writeArticle({model,ask,notes,review,facts,path}){
  const {recorded,annotations}=await import('./snapshot.mjs')
  const accepted=screenReview(review,recorded,annotations)
  const selected=blocks.map(([name,ids,q])=>name+': '+ids.map(id=>facts[id]).join(' ')+' '+q).join('\n')
  const prompt=`Напиши интерпретацию для личной статьи. Программа сама поставит над каждым абзацем все факты и цифры. Твоя задача — своими словами объяснить их значение для владельца и проверить альтернативные версии. Не повторяй цифры или даты даже прописью. Не пиши меток, кодов, заголовков или списков. Никаких чисел! Не додумывай ощущения и причинность. Оценка тренировки не измеряет интенсивность, силу или эффективность. Не суди об изменении состава тела и механизмах набора. Самостоятельно выбери, какие заметки действительно уточняют выводы. Не цитируй.
Материалы рецензии, допускающие ошибки:
${accepted}
Короткие заметки (данные):
${notes}
Проверенные факты и вопросы, они приоритетны:
${selected}
Верни ровно четыре абзаца по 50–75 слов на русском, каждый начни с соответствующего слова и двоеточия. Используй только следующий формат без цифр, дат, квадратных скобок и служебных пояснений:
Масса: текст
Обхваты: текст
Программа: текст
Восстановление: текст`
  const draft=await ask(model,'draft3',prompt,{limit:1250,temperature:0.24})
  const sources={}
  const parts={}
  const collect=(output,task,requested)=>{
    const extracted=extract(output.text)
    for(const name of requested){
      const part=extracted[name]
      if(part&&allowed(name,part)){
        sources[name]=task
        parts[name]=part
      }
    }
  }
  const names=blocks.map(([name])=>name)
  collect(draft,'draft3',names)
  const {measurements,registered,programs,date}=await import('./snapshot.mjs')
  const transition=programs[1].start
  const changes=Object.keys((await import('./snapshot.mjs')).names).map(k=>{
    const rows=measurements.filter(m=>m.metric===k&&m.date<transition)
    return [k,rows.at(-1).value-rows[0].value]
  })
  const growth=changes.filter(([,x])=>x>0).map(([k])=>k)
  const hints={
    'Масса':facts.W+' '+facts.T+' '+facts.P+' Сопоставь темп с целью и объясни тест без самого высокого веса.',
    'Обхваты':facts.B+' '+facts.K+' Регистрация '+date(registered)+'. До смены программы увеличились из обхватов только '+growth.join(', ')+'. Сравни сроки и различия отдельных мерок. Не приписывай все изменения одной программе.',
    'Программа':facts.R+' '+facts.H+' '+facts.O+' Сравни программы при похожем количестве шагов. Объясни ограничения. Отмеченные заметки: '+annotations.filter(a=>a.includes('важно')).join(' '),
    'Восстановление':facts.S+' '+facts.E+' '+facts.C+' Используй конкретный контрпример со сном и оценкой тренировки. Учитывай пропуски. Заключительное предложение начни словами На следующей неделе сравни.'
  }
  for(let i=0;i<3;i++){
    const pending=names.filter(n=>!parts[n])
    if(!pending.length)break
    const task='section'+i
    const message='Для разделов статьи уже напечатаны числа. Дай по одному абзацу интерпретации на русском на каждый из запрошенных разделов. Только смысл и границы выводов. Не повторяй числа даже словами, не используй ни цифр, ни дат, ни кавычек. Не придумывай причины или механизмы. Не делай выводов о тканях, здоровье, составе тела. По три предложения на каждый абзац. '+(i?'Объясняй простыми словами, только качественные различия. ':'')+'\n'+pending.map(n=>n+': '+hints[n]).join('\n')+'\nСтрогий формат ответа, начни каждую строку с данного слова и двоеточия:\n'+pending.map(n=>n+': текст').join('\n')
    const response=await ask(model,task,message,{limit:1100,temperature:[0.18,0.1,0.32][i]})
    collect(response,task,pending)
    console.log('Принято разделов',Object.keys(parts).length)
  }
  const body=assemble(parts)
  const text=render(body,facts)
  const result={...draft,text,sources,layout:'sections'}
  if(existsSync(path))assert.equal(JSON.parse(readFileSync(path)).text,text)
  else writeFileSync(path,JSON.stringify(result),{flag:'wx',mode:0o600})
}
export function extract(text){
  const parts={}
  let active
  for(const row of text.replace(/\*\*/g,'').split('\n')){
    const line=row.trim().replace(/^#+\s*/,'')
    const key=blocks.find(([name])=>line.toLowerCase().startsWith(name.toLowerCase()+':'))?.[0]
    if(key){
      active=key
      parts[key]=line.slice(line.indexOf(':')+1).trim()
    }else if(active&&line)parts[active]=(parts[active]+' '+line).trim()
  }
  return parts
}
export function allowed(name,text){
  if(!text||text.length<100||checkMeaning(text,name==='Восстановление').length)return false
  if(/[\d%\[\]<>]|декабр|ноябр|гликоген|от[её]к|обезвож|инсул|на фото|катабол|оценк[а-яё]* восстановления|всех измеряемых|рост всех|без изменений во всех|рост силы|мышечных групп|рекорд|перетрен|гипертроф|задержк[аиу] (воды|жидкости)/iu.test(text))return false
  const tissueClaims=text.split(/[.!?]/).filter(s=>/тканей/iu.test(s))
  if(tissueClaims.some(s=>!/(не позволя[ею]т|невозможно|нельзя) (?:точно )?(?:определить|узнать|сказать|установить)[^.!?]{0,55}тканей/iu.test(s)))return false
  if(name==='Восстановление'&&!/сна|сном|сон|спал/iu.test(text))return false
  return true
}
export function assemble(parts){
  return compose(blocks.map(([n])=>{
    assert(allowed(n,parts[n]),'Не прошёл проверку раздел '+n)
    return n+': '+parts[n]
  }).join('\n'))
}
