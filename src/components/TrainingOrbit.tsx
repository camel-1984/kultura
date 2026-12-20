import { useId, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import type { TrainingStatisticsGroup } from '../domain'

const turn = Math.PI * 2
type Sector = { start: number; end: number }
type OrbitSize = { width: number; height: number }
type Motion = { morph: number; lift: number; opacity: number }

const orbitRadius = ({ width, height }: OrbitSize) => Math.min(height * 0.36, width * 0.22)

function orbitMargin(size: OrbitSize) {
  return Math.max(0, Math.min(size.width / 2, size.height * 0.49) - orbitRadius(size) - 2)
}

function orbitLift(size: OrbitSize) {
  return Math.max(0, Math.min(26, orbitMargin(size) - 17))
}

export function timelineX(width: number, ratio: number) {
  const margin = Math.min(width * 0.12, 96)
  return margin + (width - margin * 2) * ratio
}

function sectorCoordinates(sector: Sector, size: OrbitSize, amount: number, lift: number) {
  const { width, height } = size
  const radius = orbitRadius(size) + lift * orbitLift(size)
  const bend = Math.sin(amount * Math.PI)
  const start = sector.start + lift * 0.54 + bend * 0.35
  const span = sector.end - sector.start
  const ringShare = 1 - amount
  return (ratio: number) => {
    const angle = start + span * ratio
    const x = width / 2 + Math.cos(angle) * radius
    const y = height * 0.49 + Math.sin(angle) * radius
    const lineX = timelineX(width, ratio)
    const lineY = height * 0.55 - Math.sin(ratio * Math.PI) * bend * 48
    return [x * ringShare + lineX * amount, y * ringShare + lineY * amount]
  }
}

function arcPath({ start, end }: Sector, size: OrbitSize) {
  const radius = orbitRadius(size)
  const x = size.width / 2
  const y = size.height * 0.49
  const point = (angle: number) => (x + Math.cos(angle) * radius) + ' ' + (y + Math.sin(angle) * radius)
  return 'M' + point(start) + 'A' + radius + ' ' + radius + ' 0 ' + (end - start > Math.PI ? 1 : 0) + ' 1 ' + point(end)
}

function pathForSector(point: (ratio: number) => number[], span: number) {
  const segments = Math.max(8, Math.ceil(64 * span / turn))
  let path = ''
  for (let index = 0; index <= segments; index++) {
    const [x, y] = point(index / segments)
    path += (index ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2)
  }
  return path
}

export function TrainingOrbit({ groups, colorForDay, size, markers, selected, reduced, onSelect }: {
  groups: TrainingStatisticsGroup[]
  colorForDay: (group: TrainingStatisticsGroup) => string
  size: OrbitSize
  markers: RefObject<HTMLUListElement | null>
  selected: number
  reduced: boolean
  onSelect: (index: number) => void
}) {
  const trailId = useId()
  const trailPaths = useRef<Array<SVGPathElement | null>>([])
  const trails = useRef<Array<SVGGElement | null>>([])
  const paths = useRef<Array<SVGPathElement | null>>([])
  const hits = useRef<Array<SVGPathElement | null>>([])
  const motion = useRef<Motion[]>([])

  const colors = useMemo(() => groups.map(colorForDay), [groups, colorForDay])
  const sectors = useMemo(() => {
    const total = groups.reduce((sum, group) => sum + group.entries.length, 0)
    let position = -Math.PI / 2
    return groups.map((group) => {
      const start = position
      position += group.entries.length / total * turn
      const gap = Math.min(0.035, (position - start) * 0.13)
      return { start: start + gap / 2, end: position - gap / 2 }
    })
  }, [groups])
  const circlePaths = useMemo(() => sectors.map((sector) => arcPath(sector, size)), [sectors, size])

  useLayoutEffect(() => {
    motion.current = sectors.map(() => ({ morph: 0, lift: 0, opacity: 1 }))
  }, [sectors])

  useLayoutEffect(() => {
    const { width, height } = size
    const states = motion.current
    const liftDistance = orbitLift(size)
    const radius = orbitRadius(size)
    const line = 'M' + timelineX(width, 0) + ' ' + height * 0.55 + 'H' + timelineX(width, 1)
    const previous: Motion[] = []
    function draw() {
      sectors.forEach((sector, index) => {
        const state = states[index]
        const last = previous[index]
        if (last?.morph === state.morph && last.lift === state.lift && last.opacity === state.opacity) return
        previous[index] = { ...state }
        const path = paths.current[index]
        if (!path) return
        const hit = hits.current[index]
        const echo = trails.current[index]
        if (state.morph === 0 && (last?.lift !== state.lift || last?.morph !== 0)) {
          const transform = state.lift
            ? `translate(${width / 2} ${height * 0.49}) rotate(${state.lift * 0.54 * 180 / Math.PI}) scale(${1 + state.lift * liftDistance / radius}) translate(${-width / 2} ${-height * 0.49})`
            : ''
          path.parentElement?.setAttribute('transform', transform)
        } else if (state.morph !== 0 && (!last || last.morph === 0)) {
          path.parentElement?.removeAttribute('transform')
        }
        if (state.morph !== last?.morph || (state.morph !== 0 && state.lift !== last?.lift)) {
          const inMotion = state.morph > 0 && state.morph < 1
          const point = inMotion ? sectorCoordinates(sector, size, state.morph, state.lift) : null
          const shape = point ? pathForSector(point, sector.end - sector.start) : state.morph === 0 ? circlePaths[index] : line
          const thickness = Math.max(7, Math.min(34, radius * 0.25)) * (1 - state.morph) + 3 * state.morph
          path.setAttribute('d', shape)
          path.style.strokeWidth = String(thickness)
          if (selected < 0) {
            hit?.setAttribute('d', shape)
            hit?.setAttribute('stroke-width', String(thickness + 5))
          }
          if (inMotion) trailPaths.current[index]?.setAttribute('d', shape)
          echo?.setAttribute('opacity', inMotion ? String(Math.sin(state.morph * Math.PI)) : '0')
          if (index === selected && markers.current) {
            const pointAtMark = state.morph === 1 ? null : point ?? sectorCoordinates(sector, size, 0, state.lift)
            for (const child of markers.current.children) {
              const dot = child as HTMLLIElement
              if (!pointAtMark) {
                dot.style.removeProperty('transform')
                continue
              }
              const ratio = Number(dot.dataset.position)
              const [x, y] = pointAtMark(ratio)
              dot.style.transform = `translate(${(x - timelineX(width, ratio)).toFixed(2)}px, ${(y - height * 0.55).toFixed(2)}px)`
            }
          }
        }
        if (state.opacity !== last?.opacity) path.style.opacity = String(state.opacity)
      })
    }

    const transitions = states.flatMap((state, index) => {
      const active = selected === index
      const scattered = selected >= 0 && !active
      const target = { morph: active ? 1 : 0, lift: scattered ? 1 : 0, opacity: scattered ? 0.07 : 1 }
      if (reduced) Object.assign(state, target)
      if (state.morph === target.morph && state.lift === target.lift && state.opacity === target.opacity) return []
      return [{ state, start: { ...state }, target, active }]
    })
    let frame = 0
    let started: number | undefined
    function animate(now: number) {
      started ??= now
      let moving = false
      for (const { state, start, target, active } of transitions) {
        const elapsed = Math.min(1, (now - started) / (active ? 460 : 340))
        if (elapsed === 1) {
          Object.assign(state, target)
          continue
        }
        moving = true
        const progress = active ? elapsed * elapsed * (3 - 2 * elapsed) : 1 - (1 - elapsed) ** 3
        state.morph = start.morph + (target.morph - start.morph) * progress
        state.lift = start.lift + (target.lift - start.lift) * progress
        state.opacity = start.opacity + (target.opacity - start.opacity) * progress
      }
      draw()
      if (moving) frame = requestAnimationFrame(animate)
    }
    draw()
    if (transitions.length) frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [size, sectors, circlePaths, selected, reduced, markers])

  const cx = size.width / 2, cy = size.height * 0.49
  const radius = orbitRadius(size)
  const margin = orbitMargin(size)
  const vertical = Math.min(1, margin / 49)
  const horizontal = Math.min(1, Math.max(0, cx - radius - 2) / 58)
  const outer = radius + vertical * 29

  return (
    <svg className="training-orbit" viewBox={'0 0 ' + size.width + ' ' + size.height} aria-hidden="true">
      <defs>
        {sectors.map((_, index) => <path key={index} id={trailId + index}
          ref={(element) => { trailPaths.current[index] = element }} />)}
      </defs>
      <g className="training-orbit-reticle" opacity={selected < 0 ? 1 : 0.33}>
        <circle cx={cx} cy={cy} r={Math.max(1, radius - 25)} />
        <circle cx={cx} cy={cy} r={outer - Math.min(6, margin * 0.12)} strokeDasharray="1 7" />
        <circle cx={cx} cy={cy} r={outer} />
        <path d={`M${cx - radius - 38 * horizontal} ${cy}h-${20 * horizontal} M${cx + radius + 38 * horizontal} ${cy}h${20 * horizontal}`} />
        <path d={`M${cx} ${cy - radius - 36 * vertical}v-${13 * vertical} M${cx} ${cy + radius + 36 * vertical}v${13 * vertical}`} />
      </g>
      <g fill="none" pointerEvents="none" strokeLinecap="round">
        {sectors.map((_, index) => <g key={index} ref={(element) => { trails.current[index] = element }}
          stroke={colors[index]} opacity="0">
          <use href={'#' + trailId + index} strokeWidth="27" opacity=".07" />
          <use href={'#' + trailId + index} strokeWidth="19" opacity=".13" />
          <use href={'#' + trailId + index} strokeWidth="12" opacity=".2" />
        </g>)}
      </g>
      <g fill="none">
        {sectors.map((_, index) => (
          <g key={index} className="training-orbit-arc" style={{ color: colors[index] }}>
            <path ref={(element) => { paths.current[index] = element }}
              className="training-orbit-sector" stroke="currentColor" vectorEffect="non-scaling-stroke" data-clickable={selected < 0 || undefined} />
            <path ref={(element) => { hits.current[index] = element }}
              className="training-orbit-hit" stroke="transparent" vectorEffect="non-scaling-stroke" data-clickable={selected < 0 || undefined}
              onClick={() => { if (selected < 0) onSelect(index) }} />
          </g>
        ))}
      </g>
    </svg>
  )
}
