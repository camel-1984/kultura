const dayMs = 86_400_000

export const dayNumber = (date: string) => Date.parse(date) / dayMs
export const utcDay = (day: number) => new Date(day * dayMs)
export const dayString = (day: number) => utcDay(day).toISOString().slice(0, 10)
