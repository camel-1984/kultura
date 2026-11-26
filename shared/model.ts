export type Program = { id: string; name: string }
export type ProgramDay = { id: string; programId: string; name: string; order: number; plan: string }
export type Period = { start: string; end: string | null }
export type ProgramPeriod = Period & { id: string; programId: string; days: number; minutes: number }
export type Stage = 'gain' | 'cut' | 'maintenance'
export const stageLabels = { gain: 'Bulk', maintenance: 'Maintenance', cut: 'Cut' }
export type NutritionStage = Period & {
  id: string
  stage: Stage
  weight: number
  fat: number | null
  targetDate: string | null
  weeklyRate: number | null
  kcal: number
  protein: number
  fatGrams: number
  carbs: number
}
export const metrics = {
  weight: 'Масса',
  shoulders: 'Плечи',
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
export type Measurement = { id: string; date: string; createdAt: string; values: Values; note: string }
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
  days: Record<string, string>
}
export type Habit = {
  id: string
  kind: 'habit' | 'supplement'
  name: string
  archived: boolean
  start: string | null
  end: string | null
}
export type Recovery = {
  date: string
  sleep: number | null
  steps: number | null
  note: string
  checks: string[]
}
export type Profile = {
  name: string
  birth: string
  height: number
  zone: string
  sex: '' | 'female' | 'male'
  diaryStartedOn: string | null
}
export const recordExercises = ['Barbell Bench Press', 'Barbell Back Squat', 'Conventional Barbell Deadlift'] as const
export type PersonalRecord = { id: string; name: string; weight: number; date: string | null; reps: number | null }
type SupplementOverride = { date: string; habit: string; taken: boolean }

export function supplementCovers(habit: Habit, date: string) {
  return (!habit.start || habit.start <= date) && (habit.end ? date <= habit.end : !habit.archived)
}
export function supplementArchived(habit: Habit, today: string) {
  return habit.archived || Boolean(habit.end && habit.end <= today)
}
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
  supplementOverrides: SupplementOverride[]
}
export type ChronologyInsights = {
  sleepMedian?: number
  stepsMedian?: number
  mass?: { median: number; change: number }
}
export type ChronologySlice = Pick<Diary, 'workouts' | 'measurements' | 'recovery' | 'supplementOverrides'> & {
  nutritionDays: string[]
  insights: Partial<Record<string, ChronologyInsights>>
}
export type State = Diary & {
  chronologyStart?: string
  revision: number
  latestWeight: number | null
  programs: Program[]
  days: ProgramDay[]
  options: Stage[]
  today: string
  stageWeights: Record<string, { first: number; last: number }>
  nutritionDays: string[]
}
export function zonedDate(zone: string, now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}
