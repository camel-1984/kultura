export type Program = { id: string; name: string }
export type ProgramDay = { id: string; programId: string; name: string; order: number; plan: string }
export type Period = { start: string; end: string | null }
export type ProgramPeriod = Period & { id: string; programId: string; days: number; minutes: number }
export type Stage = 'gain' | 'cut' | 'maintenance'
export const stageLabels = { gain: 'Набор', maintenance: 'Поддержание', cut: 'Сушка' }
export type NutritionStage = Period & {
  id: string
  stage: Stage
  weight: number
  fat: number | null
  targetDate: string | null
  kcal: number
  protein: number
  fatGrams: number
  carbs: number
}
export const metrics = {
  weight: 'Вес',
  chest: 'Грудь',
  biceps: 'Бицепс',
  forearm: 'Предплечье',
  waist: 'Талия',
  hips: 'Бёдра',
  thigh: 'Бедро',
  calf: 'Голень',
} as const
export type Metric = keyof typeof metrics
export type Values = Partial<Record<Metric, number>>
export type WeightPoint = { date: string; weight: number }
export type Measurement = { id: string; date: string; createdAt: string; values: Values }
export type Workout = {
  id: string
  date: string
  createdAt: string
  dayId: string
  versionId: string | null
  rating: number | null
  note: string
}
export type Version = {
  id: string
  programId: string
  date: string
  createdAt: string
  overview: string
  days: Record<string, string>
}
export type Habit = { id: string; kind: 'habit' | 'supplement'; name: string; archived: boolean }
export type Recovery = {
  date: string
  sleep: number | null
  walk: number | null
  note: string
  checks: string[]
}
export type Profile = {
  name: string
  birth: string
  height: number
  zone: string
  sex: '' | 'female' | 'male'
  startedOn: string | null
}
export type PersonalRecord = { id: string; name: string; weight: number; date: string | null }
export type Diary = {
  profile: Profile | null
  records: PersonalRecord[]
  stages: NutritionStage[]
  periods: ProgramPeriod[]
  versions: Version[]
  habits: Habit[]
  workouts: Workout[]
  measurements: Measurement[]
  recovery: Recovery[]
}
export type State = Diary & {
  revision: number
  username: string
  programs: Program[]
  days: ProgramDay[]
  options: Stage[]
  today: string
  stageWeights: Record<string, { first: number; last: number }>
}
export function zonedDate(zone: string, now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}
