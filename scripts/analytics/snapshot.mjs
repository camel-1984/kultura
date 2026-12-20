import {DatabaseSync} from 'node:sqlite'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {profile,digest} from './personal.mjs'
import {existsSync,readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

const start='2026-11-13', end='2026-12-20'
const file=join(profile,'diary.sqlite3')
const closed=!existsSync(file+'-wal')&&!existsSync(file+'-journal')
const before=closed?digest(readFileSync(file)):null
const db=new DatabaseSync(closed?pathToFileURL(file).href+'?immutable=1':file,{readOnly:true})
db.exec('BEGIN')
const rows=(sql,...args)=>db.prepare(sql).all(...args)
const period=sql=>rows(sql,start,end)
assert.equal(rows('SELECT count(*) n FROM users')[0].n,1)
const registered=rows('SELECT diaryStartedOn FROM profiles')[0].diaryStartedOn
assert.equal(registered,'2026-11-26')
const days=new Map()
const notes=[]
const date=d=>d.slice(8)+'.'+d.slice(5,7)
function day(d){
  assert(d>=start && d<=end)
  if(!days.has(d))days.set(d,{})
  return days.get(d)
}
function note(r,source){
  if(r.note)notes.push([r.date,source,r.noteMarked?'важно':'обычная',r.note])
}
const names={chest:'грудь',biceps:'бицепс',forearm:'предплечье',waist:'талия',hips:'ягодицы',thigh:'бедро',calf:'голень'}
const measurements=period('SELECT date,metric,value FROM measurements m JOIN measurement_values v ON m.owner=v.owner AND m.id=v.series WHERE date BETWEEN ? AND ? ORDER BY date,metric')
for(const r of measurements)day(r.date)[r.metric]=r.value
for(const r of period('SELECT date,note,noteMarked FROM measurements WHERE date BETWEEN ? AND ?'))note(r,'замер')
for(const r of period('SELECT date,sleep,steps,note,noteMarked FROM recovery_entries WHERE date BETWEEN ? AND ?')){
  const a=day(r.date)
  a.sleep=r.sleep
  a.steps=r.steps
  note(r,'восстановление')
}
const sessions=period('SELECT w.date,w.programId,p.name program,d.name,w.rating,w.note,w.noteMarked FROM workouts w JOIN programs p ON p.owner=w.owner AND p.id=w.programId JOIN program_days d ON w.owner=d.owner AND w."dayId"=d.id AND w."programId"=d."programId" WHERE w.date BETWEEN ? AND ?')
for(const r of sessions){
  const a=day(r.date)
  if(r.programId==='accessory-routine'||r.name==='Extras')a.extras=true
  else{
    assert(!a.session)
    a.session=r.name
    a.program=r.program
    a.rating=r.rating
  }
  note(r,'тренировка')
}
for(const r of period('SELECT date FROM nutrition_days WHERE date BETWEEN ? AND ?'))day(r.date).food=true
const habits=rows('SELECT id,name,autoMark FROM recovery_habits ORDER BY id')
const marks=period('SELECT date,habit,taken,dose,unit FROM recovery_supplement_overrides WHERE date BETWEEN ? AND ? ORDER BY date,habit')
for(const r of period('SELECT date,habit FROM recovery_checks WHERE date BETWEEN ? AND ?')){
  if(!marks.some(m=>m.date===r.date && m.habit===r.habit))marks.push({...r,taken:1})
}
function dose(m){
  if(!m.taken)return 'нет'
  if(m.dose==null)return 'да'
  if(m.unit==='g' && m.dose<1)return Math.round(m.dose*1000)+'мг'
  return m.dose+(m.unit==='g'?'г':'шт.')
}
const supplements=habits.flatMap(h=>{
  const chosen=marks.filter(m=>m.habit===h.id)
  if(!chosen.length)return []
  return [h.name+' (автоотметка '+(h.autoMark?'вкл':'выкл')+'), сохранено да '+chosen.filter(m=>m.taken).length+', нет '+chosen.filter(m=>!m.taken).length+'. '+chosen.map(m=>date(m.date)+' '+dose(m)).join(', ')]
})
const programs=rows('SELECT p.name,t.start,t.end,t.endExclusive FROM program_periods t JOIN programs p ON t.owner=p.owner AND t.programId=p.id WHERE t.start<=? AND (t.end IS NULL OR t.end>=?) ORDER BY t.start',end,start)
const changes=period('SELECT a.date,p.name FROM program_activations a JOIN programs p ON a.owner=p.owner AND a.programId=p.id WHERE a.date BETWEEN ? AND ? ORDER BY a.date')
const stages=rows('SELECT stage,start,end,weight,weeklyRate,kcal,protein,fatGrams,carbs FROM nutrition_stages WHERE start<=? AND (end IS NULL OR end>=?) ORDER BY start',end,start)
db.close()
if(closed)assert(!existsSync(file+'-wal')&&!existsSync(file+'-journal')&&digest(readFileSync(file))===before,'База менялась во время чтения')

const recorded=[]
for(let t=Date.parse(registered);t<=Date.parse(end);t+=86400000){
  const d=new Date(t).toISOString().slice(0,10)
  recorded.push([d,days.get(d)??{}])
}
function avg(a,k){
  const v=a.map(([,r])=>r[k]).filter(Number.isFinite)
  return v.length?(v.reduce((n,x)=>n+x,0)/v.length).toFixed(k==='steps'?0:2)+' ('+v.length+')':'?'
}
function summary(a){
  return ['weight','sleep','steps','rating'].map(k=>avg(a,k)).concat(['session','extras','food'].map(k=>a.filter(([,r])=>r[k]).length)).join(' | ')
}
const weeks=[['11-26','12-02'],['12-03','12-09'],['12-10','12-16'],['12-17','12-20']].map(([a,b],i)=>
  date('2026-'+a)+'–'+date('2026-'+b)+(i===3?' (4 дня)':'')+' | '+summary(recorded.filter(([d])=>d.slice(5)>=a&&d.slice(5)<=b)))
const groups=[['Основная, в том числе совместно с Extras',r=>r.session],['Только Extras',r=>!r.session&&r.extras],['Отдых',r=>!r.session&&!r.extras]].map(([name,filter])=>{
  const subset=recorded.filter(([,r])=>filter(r))
  return name+' ('+subset.length+' дн.) | '+summary(subset)
})
const paired=recorded.filter(([,r])=>r.session&&Number.isFinite(r.sleep)&&Number.isFinite(r.rating))
const bySleep=['<7','≥7'].map((label,i)=>{
  const subset=paired.filter(([,r])=>i?r.sleep>=7:r.sleep<7)
  return label+' ч: '+avg(subset,'rating')
})
const dims=Object.entries(names).map(([key,name])=>name+' '+measurements.filter(m=>m.metric===key).map(m=>date(m.date)+' '+m.value).join(', '))
const daily=recorded.map(([d,r])=>[date(d),r.weight,r.sleep,r.steps,r.session?r.session+' '+(r.rating??'?')+'/4':r.extras?'нет':'отдых',r.extras?'Extras':null,r.food?'да':null].map(v=>v??'·').join('|'))
const annotations=notes.sort((a,b)=>a[0].localeCompare(b[0])).map(([d,...rest])=>JSON.stringify([date(d),...rest]))

const data=[
  'Наблюдения с 13.11 по 20.12.2026 включительно. Даты ДД.ММ. До регистрации 26.11 есть только замеры 13.11. Не считай это перерывом.',
  'Обхваты в см по датам',...dims,
  'Средние и число наблюдений в скобках. Период или группа | масса кг | сон ч | шаги | оценка из 4 | основных | Extras | галочек питания',
  '26.11–20.12 | '+summary(recorded),...weeks,...groups,
  'Оценка основной тренировки при записанном сне в ту же дату, только полные пары. Условное деление для сравнения, не норма сна. '+bySleep.join(', '),
  'Дни. Точка = нет отметки. Дата|масса кг|сон ч|шаги|основная и оценка|Extras|питание',...daily,
  'Программы по дате начала: '+programs.map(r=>date(r.start)+' '+r.name).join(', '),
  'Активации версий: '+changes.map(r=>date(r.date)+' '+r.name).join(', '),
  'Планы питания (цели, не потребление; gain = набор, weight кг, weeklyRate кг/нед, БЖУ г): '+JSON.stringify(stages),
  'Добавки. Только сохранённые отметки. Для автоматических не предполагаем осознанного подтверждения.',...supplements,
  'Заметки [дата, раздел, метка, текст]',...annotations
].join('\n')
export {data,recorded,start,end,registered,notes,measurements,names,stages,programs,changes,marks,habits,sessions,supplements,annotations,groups,bySleep,weeks,date}
