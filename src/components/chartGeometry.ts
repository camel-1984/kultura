export const chartFrame = { top: 12, bottom: 158, height: 188 }

export function valueScale(values: number[], minimumStep: number, fromZero = false) {
  let low = fromZero ? 0 : values[0]
  let high = values[0]
  for (const value of values) {
    low = Math.min(low, value)
    high = Math.max(high, value)
  }
  const rough = Math.max((high - low) / 4, minimumStep)
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = ([1, 2, 5, 10].find((factor) => factor * power >= rough) ?? 10) * power
  const min = Math.max(0, Math.floor((low - step / 4) / step) * step)
  const max = Math.ceil((high + step / 4) / step) * step
  const { top, bottom } = chartFrame
  return {
    y: (value: number) => bottom - ((value - min) / (max - min)) * (bottom - top),
    ticks: Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step),
  }
}

export function smoothLine(points: { x: number; y: number }[]) {
  return points.map((point, index) => {
    const previous = points[index - 1]
    if (!previous) return `M ${point.x} ${point.y}`
    const middle = (previous.x + point.x) / 2
    return `C ${middle} ${previous.y} ${middle} ${point.y} ${point.x} ${point.y}`
  }).join(' ')
}
