import assert from 'node:assert/strict'
import {groups,mean,weekly,strongestSplit} from './evidence.mjs'
import {validate,render} from './writer.mjs'

const rows=Array.from({length:16},(_,i)=>[new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),{
  weight:i===0?null:60+Math.floor(i/7),
  rating:i<8?2:4,
  session:i<8?'A':null,
  extras:i===1||i===9
}])
const weeks=weekly(rows)
assert.deepEqual(weeks.map(w=>[w.days,w.n,w.mean,w.median]),[[7,6,60,60],[7,7,61,61],[2,2,62,62]])
assert.equal(mean([]),null)
assert.equal(mean([0,0,3]),1)
assert.throws(()=>weekly(rows.filter((_,i)=>i!==1)))
assert.deepEqual(strongestSplit(rows,'rating',4),{left:'2026-01-08',right:'2026-01-09',delta:2})
assert.equal(strongestSplit(rows,'rating',9),null)
const {main,rest,extra}=groups(rows)
assert.deepEqual([main.length,rest.length,extra.length],[8,7,1])
const facts={W:'Средняя масса 60 кг.',T:'темп составил +1 кг.',R:'Оценка 3.',B:'Обхват 90 см.',S:'Пройдено 100 шагов.'}
const text='# Заголовок\n\n## Подзаголовок\n[W] [T] [R] [B] [S]\n'+'Текст вывода. '.repeat(40)
assert.deepEqual(validate(text,facts).errors,[])
assert(render(text,facts).includes('60 кг.'))
for(const extra of ['[Z]','[S]','15.12','23 кг','отёки','стагнация','Full Body','на фото','[T','<img>']){
  assert.throws(()=>render(text+extra,facts))
}
assert.throws(()=>render(text.replace('[T]',''),facts))
const {checkMeaning,screenReview,compose,allowed}=await import('./writer.mjs')
assert.equal(screenReview('01.01 оценка 4/4',rows,[]),'')
assert.equal(screenReview('01.01 оценка 2/4',rows,[]),'01.01 оценка 2/4')
assert.equal(screenReview('01.01 записано «выдуманная цитата»',rows,[]),'')
assert(checkMeaning('Виновата болезнь.').length)
const paragraphs=['Масса','Обхваты','Программа','Восстановление'].map(label=>label+': '+'Сравни наблюдения за следующие недели. '.repeat(5))
const composed=compose(paragraphs.join('\n'))
assert.equal(checkMeaning(composed).length,0)
assert.throws(()=>compose(paragraphs.slice(1).join('\n')))
assert.deepEqual(validate(composed,facts).used,['W','T','P','B','K','R','H','O','S','E','C'])
const neutral='Сравнение замеров показывает разные изменения обхватов. '
assert(allowed('Обхваты',neutral+'Данные не позволяют определить, из каких именно тканей произошли эти изменения.'))
assert(!allowed('Обхваты',neutral+'Наблюдения однозначно подтверждают ускоренное накопление тканей.'))
console.log('Расчёты и проверка статьи прошли тесты.')
