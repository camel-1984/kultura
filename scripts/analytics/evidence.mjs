import assert from 'node:assert/strict'

const values=(rows,key)=>rows.map(([,r])=>r[key]).filter(Number.isFinite)
const sum=a=>a.reduce((n,x)=>n+x,0)
export const mean=a=>a.length?sum(a)/a.length:null
const avg=(rows,key)=>mean(values(rows,key))
const fmt=(x,places=2)=>Number.isFinite(x)?Number(x.toFixed(places)).toString().replace('.',','):'нет данных'
const sign=x=>(x>0?'+':'')+fmt(x)
const date=d=>d.slice(8)+'.'+d.slice(5,7)
const range=a=>date(a[0][0])+'–'+date(a.at(-1)[0])
const extrema=(a,key)=>a.filter(([,x])=>Number.isFinite(x[key])).sort((a,b)=>a[1][key]-b[1][key])
const median=a=>mean([...a].sort((a,b)=>a-b).slice(Math.floor((a.length-1)/2),Math.floor(a.length/2)+1))
export function weekly(rows){
  for(let i=1;i<rows.length;i++)assert.equal(Date.parse(rows[i][0])-Date.parse(rows[i-1][0]),86400000)
  const result=[]
  for(let i=0;i<rows.length;i+=7){
    const part=rows.slice(i,i+7)
    const weights=values(part,'weight')
    result.push({range:range(part),days:part.length,n:weights.length,mean:mean(weights),median:median(weights)})
  }
  return result
}
export function groups(rows){
  return {
    main:rows.filter(([,r])=>r.session),
    rest:rows.filter(([,r])=>!r.session&&!r.extras),
    extra:rows.filter(([,r])=>!r.session&&r.extras)
  }
}
export function strongestSplit(rows,key,min){
  const observed=rows.filter(([,r])=>Number.isFinite(r[key]))
  let best=null
  for(let i=min;i<=observed.length-min;i++){
    const delta=avg(observed.slice(i),key)-avg(observed.slice(0,i),key)
    if(!best||Math.abs(delta)>Math.abs(best.delta))best={left:observed[i-1][0],right:observed[i][0],delta}
  }
  return best
}
export function evidence({recorded,measurements,names,stages,marks,habits,notes}){
  const facts={}
  const add=(id,s)=>{assert(!facts[id]&&!/NaN|undefined|Infinity/.test(s));facts[id]=s}
  const weeks=weekly(recorded)
  const full=weeks.filter(w=>w.days===7)
  assert(full.length>1&&full.every(w=>w.n>=3))
  const first=full[0],last=full.at(-1)
  const change=last.mean-first.mean
  const rate=change/(full.length-1)
  const goal=stages.find(s=>s.start<=recorded[0][0]&&(!s.end||s.end>=recorded.at(-1)[0])&&s.stage==='gain')
  const path=full.map(w=>fmt(w.mean)+' кг ('+w.range+', замеров: '+w.n+')').join(', ')
  add('W','Средняя масса по полным неделям: '+path+'.')
  add('T','Между первой и последней полной неделей разница составила '+sign(change)+' кг за '+(full.length-1)+' нед. По недельным средним темп составил '+sign(rate)+' кг/нед.'+(goal?.weeklyRate?' План набора: '+fmt(goal.weeklyRate)+' кг/нед. Отклонение от плана: '+sign(rate-goal.weeklyRate)+' кг/нед.':''))
  add('M','Медианы массы по тем же неделям: '+full.map(w=>fmt(w.median)).join(' → ')+' кг.')
  const tail=weeks.at(-1)
  if(tail.days!==7&&tail.n)add('L','В неполном интервале '+tail.range+' средняя масса составила '+fmt(tail.mean)+' кг по '+tail.n+' измерениям.')
  const peak=extrema(recorded,'weight').at(-1)
  const without=recorded.map(row=>row===peak?[row[0],{...row[1],weight:null}]:row)
  const robust=weekly(without).filter(w=>w.days===7)
  if(peak&&robust.every(w=>w.n>=3))add('P','Даже без максимума '+fmt(peak[1].weight)+' кг за '+date(peak[0])+' разница между последней и первой полными неделями составляет '+sign(robust.at(-1).mean-robust[0].mean)+' кг.')
  const curves=Object.entries(names).map(([key,name])=>{
    const series=measurements.filter(m=>m.metric===key)
    return {name,series,delta:series.at(-1)?.value-series[0]?.value}
  }).filter(x=>x.series.length>=2)
  const from=curves[0].series[0].date,to=curves[0].series.at(-1).date
  const same=curves.filter(c=>c.series[0].date===from&&c.series.at(-1).date===to)
  add('B','Изменения обхватов с '+date(from)+' по '+date(to)+': '+same.map(c=>c.name+' '+sign(c.delta)+' см').join(', ')+'.')
  const waist=curves.find(c=>c.name===names.waist)
  if(waist)add('U','Талия: '+waist.series.map(m=>date(m.date)+' — '+fmt(m.value)+' см').join(', ')+'.')
  const {main,extra,rest}=groups(recorded)
  const extras=recorded.filter(([,r])=>r.extras)
  add('A',range(recorded)+': дней с основной тренировкой — '+main.length+', только с Extras — '+extra.length+', отдыха — '+rest.length+'. Из '+extras.length+' отметок Extras с основной тренировкой совпали '+extras.filter(([,r])=>r.session).length+'.')
  const programs=[...new Set(main.map(([,r])=>r.program))]
  const byProgram=programs.map(p=>main.filter(([,r])=>r.program===p&&Number.isFinite(r.rating)))
  if(programs.length===2&&byProgram.every(a=>a.length>=2)&&byProgram[0].at(-1)[0]<byProgram[1][0][0]){
    const line=fn=>byProgram.map((a,i)=>programs[i]+' — '+fn(a)).join(', ')
    add('R','Средняя субъективная оценка из 4: '+line(a=>fmt(avg(a,'rating'))+' ('+a.length+' тренировок, '+range(a)+')')+'. Разница: '+sign(avg(byProgram[1],'rating')-avg(byProgram[0],'rating'))+' по шкале оценок.')
    add('H','Максимальную оценку получили: '+line(a=>a.filter(([,r])=>r.rating===4).length+' из '+a.length)+'.')
    const firstNew=byProgram[1][0]
    add('D',date(firstNew[0])+' прошла первая отмеченная тренировка '+programs[1]+'. Оценка '+firstNew[1].rating+'/4, шаги: '+fmt(firstNew[1].steps)+', сон: '+fmt(firstNew[1].sleep)+' ч.')
    const sets=byProgram.map(a=>values(a,'steps'))
    const lo=Math.max(...sets.map(a=>Math.min(...a))),hi=Math.min(...sets.map(a=>Math.max(...a)))
    const overlap=byProgram.map(a=>a.filter(([,r])=>Number.isFinite(r.steps)&&r.steps>=lo&&r.steps<=hi))
    if(overlap.every(a=>a.length>=2))add('O','В общем диапазоне '+lo+'–'+hi+' шагов средние оценки: '+overlap.map((a,i)=>programs[i]+' — '+fmt(avg(a,'rating'))+' (тренировок: '+a.length+')').join(', ')+'.')
    add('J','В дни основных тренировок среднее число шагов по программам: '+line(a=>fmt(avg(a,'steps'),0)) +'.')
    const boundary=firstNew[0]
    const before=recorded.filter(([d])=>d<boundary)
    const after=recorded.filter(([d])=>d>=boundary)
    const earlier=weekly(before).filter(w=>w.days===7&&w.n>=3)
    if(earlier.length>=2)add('K','До перехода на '+programs[1]+' разница средних масс за '+earlier.at(-1).range+' и '+earlier[0].range+' составила '+sign(earlier.at(-1).mean-earlier[0].mean)+' кг.')
    add('N','Сон до смены программы: '+fmt(avg(before,'sleep'))+' ч ('+values(before,'sleep').length+' из '+before.length+' ночей), после перехода: '+fmt(avg(after,'sleep'))+' ч ('+values(after,'sleep').length+' из '+after.length+').')
  }
  const split=strongestSplit(main,'rating',4)
  if(split)add('V','Если разделить тренировки по дате и оставить хотя бы по 4 с каждой стороны, наибольшая разница средних оценок получается на границе '+date(split.left)+' и '+date(split.right)+' ('+sign(split.delta)+').')
  const steps=a=>fmt(avg(a,'steps'),0)+' в среднем, медиана '+fmt(median(values(a,'steps')),1)
  add('S','Шаги в дни основных тренировок: '+steps(main)+'. В дни отдыха: '+steps(rest)+'.')
  const high=extrema(rest,'steps').at(-1),low=extrema(main,'steps')[0]
  if(high&&low)add('E',date(high[0])+' в день отдыха записано '+high[1].steps+' шагов, а '+date(low[0])+' в день основной тренировки — '+low[1].steps+'.')
  const paired=main.filter(([,r])=>Number.isFinite(r.sleep)&&Number.isFinite(r.rating))
  const longest=extrema(paired,'sleep').at(-1),shortest=extrema(paired,'sleep')[0]
  if(longest&&shortest)add('C','Сон известен для '+paired.length+' из '+main.length+' основных тренировок. '+[longest,shortest].map(([d,r])=>date(d)+' при '+r.sleep+' ч сна оценка составила '+r.rating+'/4').join(', ')+'.')
  const short=paired.filter(([,r])=>r.sleep<7),other=paired.filter(([,r])=>r.sleep>=7)
  if(short.length&&other.length)add('Q','При сне короче 7 ч средняя оценка составила '+fmt(avg(short,'rating'))+' (тренировок: '+short.length+'), при сне от 7 ч — '+fmt(avg(other,'rating'))+' (тренировок: '+other.length+').')
  add('F','Выполнение плана питания подтверждено в '+recorded.filter(([,r])=>r.food).length+' из '+recorded.length+' дней. В остальные дни статус неизвестен.')
  for(const [i,h] of habits.entries()){
    const a=marks.filter(m=>m.habit===h.id)
    if(a.length)add('SUP'+i,h.name+': положительных отметок — '+a.filter(m=>m.taken).length+', отрицательных — '+a.filter(m=>!m.taken).length+'. Автоотметка '+(h.autoMark?'включена.':'выключена.'))
  }
  const important=notes.filter(n=>n[2]==='важно').map(([d])=>date(d))
  return {facts,important}
}
