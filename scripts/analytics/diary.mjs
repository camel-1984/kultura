import { _electron } from '@playwright/test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { entries, prepare } from './fixture.mjs'

const range = { from: '2026-06-01', to: '2026-12-10' }
const query = new URLSearchParams(range)
const short = date => date.slice(5)
const period = (rows, from, to) => rows.filter(r => short(r.date)>=from && short(r.date)<=to)
const mean = nums => nums.length ? Number((nums.reduce((a,b) => a+b,0)/nums.length).toFixed(2)) : null
const windows = [
  ['06-01','06-30'], ['07-01','07-31'], ['08-01','08-31'], ['09-01','09-30'],
  ['10-01','10-31'], ['11-01','11-30'], ['12-01','12-10'],
]
const details = [
  ['06-01','06-13'], ['06-14','06-23'], ['06-24','06-30'], ['10-01','10-09'],
  ['10-10','10-29'], ['10-30','11-15'], ['11-16','12-04'], ['12-05','12-10'],
]

async function read(page, profile) {
  const request = (path, body) => page.evaluate(async ([url, data]) => {
    const response = await fetch('/api/'+url, data ? {
      method:'POST', headers:{'x-kultura-request':'1','Content-Type':'application/json'}, body:JSON.stringify(data),
    } : {})
    const result = await response.json()
    if (!response.ok) throw new Error(url + ' ' + JSON.stringify(result))
    return result
  }, [path,body])
  assert.equal((await request('session')).signedIn, true)
  await request('private-notes/unlock', { password:'123' })
  for (const [day, note] of Object.entries(entries)) {
    await request('private-notes/save', { id:randomUUID(), date:'2026-'+day, note })
  }
  await request('private-notes/lock', {})
  assert.equal((await request('private-notes')).entries,null)
  const db = new DatabaseSync(join(profile,'diary.sqlite3'),{readOnly:true})
  try {
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
    assert.equal(db.prepare('PRAGMA foreign_key_check').get(),undefined)
    const stored = db.prepare('SELECT date,ciphertext FROM private_notes').all()
    assert.equal(stored.length,Object.keys(entries).length)
    assert(stored.every(row=>!row.ciphertext.includes(entries[short(row.date)])))
  } finally {
    db.close()
  }
  const { markdown } = await request('diary-export', {...range,password:'123'})
  assert.equal((await request('private-notes')).entries,null)
  const { entries: notes } = await request('private-notes/unlock',{password:'123'})
  for (const row of notes) {
    assert.equal(row.note,entries[short(row.date)])
    assert(markdown.includes(row.note.slice(0,16)))
  }
  await request('private-notes/lock',{})
  const state = await request('state?'+query+'&program=ppl')
  const earlier = await request('state?'+query+'&program=ppl&version='+state.versions.at(-1).id)
  const timeline = await request('chronology?'+query)
  const groups = await request('training-statistics')
  const days = new Map(groups.flatMap(group=>group.entries.map(row=>[row.id,group.day])))
  const workouts = timeline.workouts.map(row=>({...row,day:days.get(row.id)}))
  assert.equal(workouts.length,days.size)
  assert(workouts.every(w=>w.rating>=1 && w.rating<=4 && w.day))
  const recovery = timeline.recovery
  const measures = timeline.measurements
  const nutrition = timeline.nutritionDays.map(date=>({date}))
  const magnesium = state.habits.find(h=>h.name==='Магний')
  const versions = [earlier.versions.at(-1),state.versions[0]]
  const programs = state.periods.reverse().map(row=>{
    const name = state.programs.find(p=>p.id===row.programId).name
    return short(row.start)+' '+name
  })
  const common = [
    'Даты ММ-ДД, 2026. Рост '+state.profile.height+' см. Оценки тренировок от 1 до 4, выше лучше. Неполные данные. Нет информации о фактических калориях и выполнении отдельных упражнений по плану.',
    'Начало программ: '+programs.join(', ')+'.',
    'Первое упражнение Push по плану: '+versions.map(v=>short(v.activeOn)+' '+v.days.push.split('\n').find(line=>line.includes('Press'))).join('; '),
    'Этапы питания (старт, цель): '+state.stages.reverse().map(s=>short(s.start)+' '+s.stage+' '+s.weight+' кг').join('; '),
    'Добавки: '+state.habits.map(h=>h.name+' с '+short(h.start)+(h.end?' по '+short(h.end):'')+(h.autoMark?' автоотметки':' ручные отметки')).join('; '),
    'Личные рекорды, кг × повторы: '+state.records.sort((a,b)=>a.date.localeCompare(b.date)).map(r=>short(r.date)+' '+r.name+' '+r.weight+'×'+r.reps).join('; '),
    'Масса (кг): '+measures.filter(m=>m.values.weight).map(m=>short(m.date)+' '+m.values.weight).join('; '),
    'Талия/грудь (см): '+measures.filter(m=>m.values.waist).map(m=>short(m.date)+' '+m.values.waist+'/'+m.values.chest).join('; '),
    'Короткие заметки: '+[...workouts,...recovery].filter(r=>r.note).sort((a,b)=>a.date.localeCompare(b.date)).map(r=>short(r.date)+' '+r.note).join('; '),
  ].join('\n')
  const texts = (from,to) => period(notes,from,to).sort((a,b)=>a.date.localeCompare(b.date)).map(r=>short(r.date)+' '+r.note).join('\n')
  const summarize = (from,to) => {
    const w = period(workouts,from,to)
    const r = period(recovery,from,to)
    return [from,to,w.length,mean(w.map(x=>x.rating)),r.length,mean(r.map(x=>x.sleep)),
      Math.round(mean(r.map(x=>x.steps)))||null,period(nutrition,from,to).length,r.filter(x=>x.checks.includes(magnesium.id)).length]
  }
  const daily = (from,to) => {
    const rows = new Map()
    const get = date=>{
      if (!rows.has(date)) rows.set(date,[short(date),'','','','','',''])
      return rows.get(date)
    }
    for (const w of period(workouts,from,to)) get(w.date).splice(1,2,w.day,w.rating)
    for (const r of period(recovery,from,to)) get(r.date).splice(3,2,r.sleep,r.steps)
    for (const n of period(nutrition,from,to)) get(n.date)[5]=1
    for (const r of period(recovery,from,to)) if (r.checks.includes(magnesium.id)) get(r.date)[6]=1
    return ['Дата,день программы,оценка,сон ч,шаги,отметка питания,отметка магния',
      ...[...rows.keys()].sort().map(key=>rows.get(key).join(','))].join('\n')
  }
  const header = 'Начало,конец,тренировок,средняя оценка,дней замеров сна и шагов,средний сон ч,средние шаги,отметок питания,отметок магния'
  const table = periods => [header,...periods.map(pair=>summarize(...pair).join(','))].join('\n')
  const journal = 'Личные записи:\n'+texts('06-01','12-10')
  const summary = common+'\n'+table([...windows,...details])
  const raw = common+'\n'+daily('06-01','12-10')+'\n'+journal
  const compact = [summary,'Тренировки (дата, день, оценка):',workouts.map(w=>short(w.date)+' '+w.day+' '+w.rating).join('; '),journal].join('\n')
  const fmt = new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',timeZone:'UTC'})
  const when = day=>fmt.format(new Date('2026-'+day))
  const line = (date,value)=>({date,value:when(short(date))+': '+value})
  const events = [
    ...notes.map(row=>line(row.date,'Запись: '+row.note)),
    ...state.stages.map(row=>line(row.start,'Начало этапа: '+({gain:'набор массы',cut:'снижение массы',maintenance:'поддержание'})[row.stage]+', цель '+row.weight+' кг.')),
    ...state.periods.map(row=>line(row.start,'Начало программы «'+state.programs.find(p=>p.id===row.programId).name+'».')),
    ...versions.map(row=>line(row.activeOn,'Первое упражнение по плану Push: '+row.days.push.split('\n').find(x=>x.includes('Press')))),
    ...state.records.map(row=>line(row.date,'Подтверждённый рекорд: '+(row.name==='Barbell Bench Press'?'жим лёжа':'присед')+' '+row.weight+' кг × '+row.reps+'.')),
    ...workouts.filter(w=>w.note).map(w=>line(w.date,'Оценка '+w.rating+'/4. Заметка: '+w.note)),
    ...state.habits.map(h=>line(h.start,'В календаре добавок: '+h.name+(h.autoMark?', автоматические отметки.':', ручные отметки.'))),
    ...[...windows,...details].map(([from,to])=>{
      const [,,n,score,count,hours,steps,food,mg] = summarize(from,to)
      return {date:'2026-'+to,value:when(from)+' - '+when(to)+': '+n+' тренировок, средняя оценка '+score+' из 4, сон '+hours+' ч и '+steps+' шагов в среднем за '+count+' замеров. Отметок питания '+food+', магния '+mg+'.'}
    }),
  ]
  for (const [from,to] of windows) {
    const weights = period(measures,from,to).filter(m=>m.values.weight)
    for (const row of new Set([weights[0],weights.at(-1)])) events.push(line(row.date,'Масса '+row.values.weight+' кг.'))
  }
  for (const row of measures.filter(m=>m.values.waist)) events.push(line(row.date,'Талия '+row.values.waist+' см, грудь '+row.values.chest+' см.'))
  const timelineText = events.sort((a,b)=>a.date.localeCompare(b.date)).map(e=>e.value).join('\n')
  const monthly = windows.map(([from,to])=>{
    const [,,n,rating,count,sleep,steps,food,mg] = summarize(from,to)
    const label = new Intl.DateTimeFormat('ru-RU',{month:'long',timeZone:'UTC'}).format(new Date('2026-'+from))
    const facts = period(events,from,to).filter(e=>!e.value.includes('средняя оценка'))
    const records = facts.filter(e=>e.value.includes('Подтверждённый рекорд'))
    return ['## '+label.toUpperCase()+' (по '+when(to)+')',
      'Занятий: '+n+'. Твоя средняя оценка занятия: '+rating+'/4. Сон: '+sleep+' ч, шагов: '+steps+' (средние за '+count+' дней). Отметок питания: '+food+', магния: '+mg+'.',
      ...records.map(e=>e.value),
      ...facts.filter(e=>!records.includes(e)).map(e=>e.value),
    ].join('\n')
  }).join('\n\n')
  return { raw,compact,summary,markdown,timelineText,monthly,daily,texts,stats:(from,to)=>table([[from,to]]),
    counts:{workouts:workouts.length,recovery:recovery.length,notes:notes.length,measures:measures.length,nutrition:nutrition.length} }
}

export async function withDiary(run) {
  const profile = mkdtempSync(join(tmpdir(),'kultura-llm-'))
  let app
  try {
    prepare(profile)
    app = await _electron.launch({args:[resolve('dist-desktop'),'--user-data-dir='+profile]})
    const page = await app.firstWindow()
    await page.getByRole('link',{name:'Тренировки',exact:true}).waitFor()
    const diary = await read(page,profile)
    diary.preview = () => app.evaluate(({nativeImage},file)=>{
      const photo = nativeImage.createFromPath(file)
      return photo.resize({width:640}).toJPEG(90).toString('base64')
    },fileURLToPath(new URL('./vision.png',import.meta.url)))
    await run(diary,page)
  } finally {
    await app?.close()
    rmSync(profile,{recursive:true,force:true})
  }
}
