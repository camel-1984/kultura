export function observeSize(measure: () => void, ...elements: Element[]) {
  measure()
  const observer = new ResizeObserver(measure)
  for (const element of elements) observer.observe(element)
  return () => observer.disconnect()
}
