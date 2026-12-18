export const SHORT_NOTE_MAX_LENGTH = 45
export const PRIVATE_NOTE_MAX_LENGTH = 20000
export const ACCESSORY_ROUTINE_ID = 'accessory-routine'
export type PrivateNote = { id: string; date: string; note: string; createdAt: string | null }

export type Program = { id: string; name: string; hidden: boolean }
export type ProgramDay = { id: string; programId: string; name: string; order: number; plan: string; hidden: boolean }
export type Period = { start: string; end: string | null; endExclusive?: boolean }
export type ProgramPeriod = Period & { id: string; programId: string; days: string; minutes: string }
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
  chest: 'Грудь',
  biceps: 'Бицепс',
  forearm: 'Предплечье',
  waist: 'Талия',
  hips: 'Ягодицы',
  thigh: 'Бедро',
  calf: 'Голень',
} as const
export type Metric = keyof typeof metrics
export type Values = Partial<Record<Metric, number>>
export type WeightPoint = { date: string; weight: number }
export type RatingPoint = { id: string; date: string; rating: number }
export type Measurement = { id: string; date: string; createdAt: string; values: Values; note: string }
export type TrainingStatisticsEntry = { id: string; date: string }
export type TrainingStatisticsGroup = {
  programId: string
  dayId: string
  program: string
  day: string
  entries: TrainingStatisticsEntry[]
}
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
  number: number
  date: string
  createdAt: string
  activeOn: string
  activatedAt: string
  notes: string
  days: Record<string, string>
}
export type Habit = {
  id: string
  dose: number | null
  unit: 'g' | 'pcs'
  autoMark: boolean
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
export type SupplementDose = { dose: number | null; unit: Habit['unit'] }
export type DisplaySupplementDose = { dose: number | null; unit: Habit['unit'] | 'mg' }

export function displaySupplementDose({ dose, unit }: SupplementDose): DisplaySupplementDose {
  return unit === 'g' && dose !== null && dose > 0 && dose < 1
    ? { dose: Number((dose * 1000).toPrecision(15)), unit: 'mg' } : { dose, unit }
}

export function storedSupplementDose({ dose, unit }: DisplaySupplementDose): SupplementDose {
  return unit === 'mg' ? { dose: dose === null ? null : dose / 1000, unit: 'g' } : { dose, unit }
}

export const supplementUnitLabels = { g: 'г', mg: 'мг', pcs: 'шт.' }
type SupplementOverride = { date: string; habit: string; taken: boolean; dose: number | null; unit: Habit['unit'] | null }

export function supplementCovers(habit: Pick<Habit, 'start' | 'end' | 'archived'>, date: string) {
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
type DiaryNote = PrivateNote & { marked: boolean }
export type State = Diary & {
  notes?: DiaryNote[]
  chronologyStart?: string
  revision: number
  latestWeight: number | null
  programs: Program[]
  days: ProgramDay[]
  options: Stage[]
  today: string
  trainingActivity: Record<string, Array<{ programId: string; dayId: string; name: string }>>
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
