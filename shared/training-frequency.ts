const rangePattern = /^([1-9]\d{0,3})(?:\s*[-–—]\s*([1-9]\d{0,3}))?$/

export function parseTrainingRange(value: string, max: number) {
  const match = rangePattern.exec(value.trim())
  if (!match) return null
  const [, first, last] = match
  if (Number(first) > max || (last && (Number(last) < Number(first) || Number(last) > max))) return null
  return last ? first + '-' + last : first
}
