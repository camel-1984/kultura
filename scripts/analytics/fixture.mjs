import { randomUUID } from 'node:crypto'
import { createDemo } from '../fixtures/demo.mjs'

export const entries = {
  '06-04': 'Переставил будильник подальше от кровати. Хочу хоть пару раз в неделю успевать в зал до работы. Пока из утренних ритуалов только кофе с соседом на лестнице.',
  '06-15': 'Завтра опять в типографию к семи. У нас там последние пробы каталога, три разворота уехали по цвету. Кажется, даже по дороге домой вижу эту грязную зелень. Сумка с формой третий день ездит в багажнике.',
  '06-25': 'Вчера подписали тираж. После обеда два часа сидел на берегу, забыл, когда так делал. В зале сегодня задержался, встретил Макса.',
  '07-12': 'Больше всего люблю, когда мы с Лёшей успеваем к открытию. Пока остальные проснутся, уже можно идти за булками. Правда, среди недели у него теперь смены.',
  '07-29': 'Всё-таки хочу вернуть обычный жим первым. Наклонный каждый раз занят, стою, поглядываю на часы, а до трицепса дохожу уже когда пора бежать. Если к осени соберу девяносто на пять без помощи, буду доволен. Самое трудное, по-моему, не лезть каждую неделю проверять разовый.',
  '08-19': 'В субботу уезжаем на озёра. Ноутбук останется дома. У хозяина на веранде видел на фото скамейку и какие-то блины, интересно, это декорация или можно брать.',
  '08-30': 'Пока разбирал рюкзак, нашёл свой старый напульсник. В четверг мы с хозяином часа полтора возились на веранде со штангой. Сколько там было на грифе, не скажу, блины с двух разных комплектов. Заполнять всё за неделю по памяти не буду.',
  '09-03': 'Три раза переставлял лавку под стойками, пока нашёл нормальную высоту. После зала успел на электричку с запасом. Вот это непривычно.',
  '09-24': 'До конца месяца всё-таки не полезу выше. Ремень на последней удобной дырке. На этот раз хочется спокойно вернуться к старым брюкам и не превращать каждую пятницу в экзамен со штангой.',
  '10-04': 'Зачем-то пообещал, что возьму ещё и выставочный буклет. Тираж в конце месяца. Сегодня забрал у мамы велосипед, а до мастерской опять пошёл пешком.',
  '10-13': 'Охранник в типографии начал оставлять мне гостевой пропуск под клавиатурой. Это уже четвёртое утро подряд. Вечером в раздевалке минут десять смотрел в одну точку. Больше всего бесит, что в голове всё ещё правлю подписи под картинками.',
  '10-23': 'Если честно, октябрь хочется вычеркнуть. Вроде прихожу, переодеваюсь, делаю всё по списку, но каждый раз жду, когда наконец домой. По ощущениям я туда за весь месяц и десяти раз не выбрался. Думал, съезжу на выходных за город, вместо этого опять на цветопробу.',
  '10-31': 'Вчера пришли коробки с буклетом. Открыл одну, полистал и сразу закрыл. В магазине померил те самые брюки, на этот раз не пришлось втягивать живот. Не стал брать, пусть полежат до зарплаты.',
  '11-08': 'Макс показал свой трёхдневный план. Записал себе в телефон, но эту неделю хочу закончить как есть. Сегодня после зала впервые за месяц не полез сразу в рабочую почту.',
  '11-19': 'Уходить из зала, пока ещё хочется поделать что-нибудь, оказалось очень приятно. Только страшновато, что через пару недель опять начну дописывать в конец по три упражнения.',
  '11-28': 'Очередная сдача в понедельник. Договорились, что на пробы с утра поедет Саша, я заберу вечернюю проверку. Впервые сам об этом попросил. На обратном пути свернул к парку, прошёл весь круг.',
  '12-04': 'Затеял эксперимент с отдельным днём для рук. Хочу к Новому году понять, будет ли хватать времени на всё остальное. Жаль, что перестал замерять руку в одном и том же месте.',
  '12-10': 'Как будто снова июль. В этот раз из зала мы с Лёшей сразу зашли в пекарню, в кои-то веки попали на горячие. Пока не хочу ничего менять.',
}

const sessions = {
  '06': '01:4 03:3 06:3 08:4 10:3 13:2 16:1 19:2 21:1 23:2 25:3 28:3 30:3',
  '07': '02:3 04:4 07:3 09:3 12:4 14:3 16:3 18:4 21:3 23:3 26:4 29:3 31:3',
  '08': '02:3 05:3 07:3 10:3 12:3 15:3 17:3 19:3 30:3',
  '09': '01:4 03:3 05:4 07:3 10:3 12:3 14:3 17:4 19:3 21:3 24:3 26:4 28:3 30:3',
  '10': '02:3 04:3 06:3 09:2 11:2 13:1 15:2 17:1 20:2 22:1 24:2 27:2 29:2 31:2',
  '11': '02:3 05:3 08:4 10:3 12:3 14:3 16:3 18:3 21:3 23:3 25:3 28:4 30:3',
  '12': '02:3 04:3 06:4 10:4',
}
const remarks = {
  '06-16': 'Вышел раньше, чем хотел', '07-12': 'К открытию с Лёшей', '08-30': 'Без ремня',
  '09-03': 'Стойки на шестом делении', '09-24': 'Без страховки', '10-13': 'Долго сидел между подходами',
  '10-22': 'Раздражал даже звук таймера', '11-08': 'Появился азарт', '11-16': 'Уложился за час',
  '11-28': 'Пешком домой', '12-06': 'Руки забились уже к середине',
}
const measures = [
  ['06-01',80.2,83,104],['06-12',80.8],['06-25',81.3,83.5,104],['07-03',81.7],['07-15',82.1,84,105],
  ['07-28',82.6],['08-05',83.1,84.5,106],['08-16',83.5],['08-30',83.4],['09-01',83.8,85,106],
  ['09-10',84.1],['09-18',84.7],['09-24',84.5],['09-30',85,86,107],['10-01',84.9,86,107],
  ['10-07',84.1],['10-14',84.3],['10-20',83.6],['10-27',83.2],['10-31',82.9,84,106.5],
  ['11-06',82.6],['11-15',82.2,83,106],['11-23',82.6],['11-30',82.4,83,106.5],['12-10',82.5,83.5,106],
]

export function prepare(profile) {
  createDemo(profile, db => {
    const owner = db.prepare('SELECT id FROM users').get().id
    const run = (sql, ...values) => db.prepare(sql).run(...values)
    db.exec(`
      BEGIN;
      DELETE FROM workouts;
      DELETE FROM recovery_checks;
      DELETE FROM recovery_supplement_overrides;
      DELETE FROM recovery_entries;
      DELETE FROM nutrition_days;
      DELETE FROM measurement_values;
      DELETE FROM measurements;
      DELETE FROM personal_records;
      DELETE FROM private_notes;
      UPDATE profiles SET diaryStartedOn='2026-06-01';
      UPDATE program_periods SET start='2026-06-01' WHERE programId='ppl';
      UPDATE program_periods SET end='2026-12-05' WHERE endExclusive=1;
      UPDATE program_periods SET start='2026-12-05' WHERE end IS NULL;
      UPDATE program_versions SET date='2026-06-01' WHERE programId='ppl';
      UPDATE program_versions SET date='2026-12-05' WHERE date='2026-12-10';
      UPDATE program_versions SET createdAt=date||'T06:30:00Z';
      UPDATE program_activations SET date=(SELECT date FROM program_versions WHERE id=versionId);
      UPDATE program_activations SET activatedAt=date||'T06:30:00Z';
      UPDATE nutrition_stages SET start='2026-06-01',end='2026-09-30',targetDate='2026-09-30',weight=85 WHERE stage='gain';
      UPDATE nutrition_stages SET weight=82.5 WHERE stage='maintenance';
      UPDATE recovery_habits SET start='2026-07-01' WHERE name='Креатин';
    `)
    run("INSERT INTO nutrition_stages VALUES(?,?,'cut','2026-10-01','2026-11-15',82,NULL,'2026-11-15',-0.45,2150,165,70,215)",owner,randomUUID())
    const original = db.prepare("SELECT * FROM program_versions WHERE programId='ppl'").get()
    const plan = JSON.parse(original.days)
    plan.push = plan.push.replace('Incline Barbell Bench Press - 70','Barbell Bench Press - 80')
    const second = randomUUID()
    run(`INSERT INTO program_versions VALUES(?,?,'ppl','2026-08-31','2026-08-31T08:30:00Z',?,?,0,2)`,
      owner,second,'В Push горизонтальная скамья в начале.',JSON.stringify(plan))
    run("INSERT INTO program_activations VALUES(?,'ppl',2,?,'2026-08-31','2026-08-31T08:30:00Z')",owner,second)
    const versions = db.prepare('SELECT * FROM program_versions ORDER BY date DESC').all()
    let previous, index
    const push = []
    for (const [month, values] of Object.entries(sessions).sort()) {
      for (const item of values.split(' ')) {
        const [day, score] = item.split(':')
        const key = month + '-' + day
        const date = '2026-' + key
        const v = versions.find(version => version.date<=date)
        if (v.id !== previous) {
          previous = v.id
          index = 0
        }
        const days = db.prepare('SELECT id FROM program_template_days WHERE programId=? ORDER BY "order"').all(v.programId)
        const name = days[index++ % days.length].id
        if (name === 'push' && v.id === second) push.push(date)
        run('INSERT INTO workouts VALUES(?,?,?,?,?,?,?,?,?,?,0)',owner,randomUUID(),date,date+'T16:20:00Z',name,v.programId,v.id,
          Number(score),remarks[key] ?? '',remarks[key] ? date+'T16:22:00Z' : null)
      }
    }
    for (const [date, weight, reps] of [[push[1],87.5,5],[push[3],90,5],[push[6],92.5,5],[push[8],95,5],['2026-11-16',95,6],['2026-11-30',97.5,5]]) {
      run("INSERT INTO personal_records VALUES(?,?,'Barbell Bench Press',?,?,?)",owner,randomUUID(),weight,date,reps)
    }
    run("INSERT INTO personal_records VALUES(?,?,'Barbell Back Squat',125,'2026-11-18',5)",owner,randomUUID())
    for (const [key, weight, waist, chest] of measures) {
      for (const values of [ {weight}, ...(waist ? [{waist,chest}] : []) ]) {
        const id = randomUUID()
        run("INSERT INTO measurements VALUES(?,?,?,'',?,NULL,0)",owner,id,'2026-'+key,'2026-'+key+'T05:10:00Z')
        for (const [metric,value] of Object.entries(values)) run('INSERT INTO measurement_values VALUES(?,?,?,?)',owner,id,metric,value)
      }
    }
    const habit = db.prepare("SELECT id FROM recovery_habits WHERE name='Магний'").get().id
    let seed = 4817
    const rand = () => (seed = seed*16807%2147483647)/2147483647
    for (let i=0; i<193; i++) {
      const date = new Date(Date.UTC(2026,5,1+i)).toISOString().slice(0,10)
      const key = date.slice(5)
      if (key>='08-20' && key<'08-30') continue
      if (rand() < 0.82) run('INSERT INTO nutrition_days VALUES(?,?)',owner,date)
      if (rand() < 0.08) continue
      const early = key>='06-14' && key<='06-23' || key>='10-10' && key<='10-29'
      const sleep = Math.round((7.65+1.5*(rand()-0.5)-(early ? 1.55 : 0))*4)/4
      const steps = Math.round((4900+rand()*5300+(key>='10-01' && key<'11-16' ? 2200 : 0))/10)*10
      const note = key==='10-12' ? 'Снова на первом автобусе' : key==='11-28' ? 'Проснулся до будильника' : ''
      run('INSERT INTO recovery_entries VALUES(?,?,?,?,?,?,0)',owner,date,sleep,steps,note,note?date+'T19:00:00Z':null)
      if (key>='11-01' && rand()<0.76) run('INSERT INTO recovery_checks VALUES(?,?,?)',owner,date,habit)
    }
    db.exec('COMMIT')
  })
}
