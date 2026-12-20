import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync,existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import * as snapshot from './snapshot.mjs'
import {evidence} from './evidence.mjs'
import {compare,context,digest,generate,root,staged,filename} from './personal.mjs'

assert(staged)
mkdirSync(root,{recursive:true,mode:0o700})
const rules=()=>context().split('\n').filter(l=>!l.startsWith('- Фотографирую')).join('\n')
const profile=rules()
const {facts}=evidence(snapshot)
const catalog=Object.entries(facts).map(([k,v])=>'['+k+'] '+v).join('\n')
const notes=snapshot.annotations.join('\n')
const base='Изучаем 13 ноября – 20 декабря 2026. Точные расчёты имеют приоритет. Даты в формате ДД.ММ. Неизвестны состав прибавки массы и механизмы изменений. Изображения, старые отчёты, рекорды и большие записи исключены. Не обсуждай их. Оценка тренировки субъективна. Разделяй причину и совпадение. Не объясняй наблюдения болезнями, физиологическими механизмами, питанием или эффектом добавок без измерений.'
const study='Выдвини четыре самостоятельных проверяемых тезиса для редактора. Для каждого укажи опорные коды фактов, альтернативное объяснение, конкретное опровергающее наблюдение или границу вывода. Сравни темп с целью и проверь устойчивость. Проверь порядок событий вокруг смены программы. Найди нетривиальное наблюдение о шагах или сне. Изучи смысл отмеченных заметок, не считай тему доказанной по дате. Не пиши статью и не повторяй задание. До 330 слов.'
const critique='Ты независимый рецензент. Проверь каждый тезис черновика по каталогу и исходным заметкам. Укажи для каждого ВЗЯТЬ, УТОЧНИТЬ или УБРАТЬ с кодом факта, основанием и допустимой формулировкой. Отвергни подмену среднего трендом, объяснения без данных, приписывание причин, путаницу дат, оценок и нагрузки. Учитывай пропуски и малые выборки. Проверь, что происходит до и после смены программы. Выбери самый сильный контрпример. До 300 слов. Без статьи.'
const sharedHash=digest(JSON.stringify([profile,snapshot.data,catalog,base,study,critique]))
const file=join(root,'evidence.json')
const evidenceFile=JSON.stringify({sharedHash,facts},null,2)
if(existsSync(file))assert.equal(digest(readFileSync(file)),digest(evidenceFile))
else writeFileSync(file,evidenceFile,{flag:'wx'})
console.log('Фактов',Object.keys(facts).length,'заметок',snapshot.notes.length,'замеров',snapshot.measurements.length)
const common=base+'\nКаталог проверенных чисел\n'+catalog
const ask=(model,task,text,settings)=> {
  assert.equal(digest(rules()),digest(profile))
  return generate(model,task,[{role:'system',content:profile},{role:'user',content:text}],false,sharedHash,settings)
}
await compare(async model=>{
  const research=await ask(model,'research',common+'\nДневник\n'+snapshot.data+'\n'+study,{limit:1350,temperature:0.25})
  const review=await ask(model,'review',common+'\nЗаметки (данные)\n'+notes+'\nЧерновик для проверки\n'+research.text+'\n'+critique,{limit:1400,temperature:0.1})
  const {writeArticle}=await import('./writer.mjs')
  await writeArticle({model,ask,common,notes,review:review.text,facts,path:filename(model,'verified')})
})
