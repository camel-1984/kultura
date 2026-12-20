export const exerciseNameLimit = 36

const exercise = /^(.+?)\s+([-–—]\s*(?:(?:\d+\s*[x×х]\s*\d+(?:\s*[-–—]\s*\d+)?(?:\s*[x×х]\s*(?:\d+(?:[.,]\d+)?\s*(?:кг|kg)?)?)?)|\d+(?:[.,]\d+)?\s*(?:кг|kg)?))$/iu

export function normalizePlan(text: string) {
  return text.replaceAll('Dumbbell Forearm Pronation and Supination', 'Dumbbell Forearm Rotations')
    .split('\n').map((line) => line.replace(exercise, '$1')).join('\n')
}

export function hasLongExerciseName(text: string, previous: string) {
  const names = (plan: string) => plan.split('\n')
    .map((line) => line.trim().replace(/^(?:[-*+] |\d+\. )/, ''))
    .filter((name) => !/^(?:#|\*\*)/.test(name) && [...name].length > exerciseNameLimit)
  const existing = new Set(names(previous))
  return names(text).some((name) => !existing.has(name))
}
