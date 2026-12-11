export const exerciseNameLimit = 36

const exercise = /^(.+?)\s+([-–—]\s*(?:(?<scheme>\d+\s*[x×х]\s*\d+(?:\s*[-–—]\s*\d+)?(?:\s*[x×х]\s*(?:\d+(?:[.,]\d+)?\s*(?:кг|kg)?)?)?)|\d+(?:[.,]\d+)?\s*(?:кг|kg)?))$/iu

export function exerciseLine(text: string) {
  return exercise.exec(text.trim())
}

export function normalizePlan(text: string) {
  return text.replaceAll('Dumbbell Forearm Pronation and Supination', 'Dumbbell Forearm Rotations').split('\n').map((line) => {
    const match = exerciseLine(line)
    if (!match) return line
    const weightStart = line.lastIndexOf(match[2])
    return line.slice(0, weightStart) + line.slice(weightStart).replace(/(\d)\.(\d)/g, '$1,$2')
  }).join('\n')
}

export function hasLongExerciseName(text: string, previous: string) {
  const names = (plan: string) => plan.split('\n').flatMap((line) => {
    const match = exerciseLine(line.replace(/^\s*(?:[-*+] |\d+\. )/, ''))
    return match && [...match[1]].length > exerciseNameLimit ? [match[1]] : []
  })
  const existing = new Set(names(previous))
  return names(text).some((name) => !existing.has(name))
}
