import { _electron, expect } from '@playwright/test'
import { resolve } from 'node:path'

export function launchPhotoApp(profile) {
  const executablePath = process.env.KULTURA_EXECUTABLE
  return _electron.launch({
    executablePath,
    args: [...(executablePath ? [] : [resolve('dist-desktop')]), '--kultura-test', '--user-data-dir=' + profile],
  })
}

export async function dropPhotos(page, files, point) {
  if (!point) {
    const { x, y } = await page.locator('.photo-diary-feed').boundingBox()
    point = { x: x + 60, y: y + 80 }
  }
  const cdp = await page.context().newCDPSession(page)
  try {
    const data = { items: [], files, dragOperationsMask: 1 }
    for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp.send('Input.dispatchDragEvent', { type, ...point, data })
  } finally {
    await cdp.detach()
  }
}

export async function watchPhotoTransitions(page) {
  await page.evaluate(() => {
    const cover = document.querySelector('.bludo-transition')
    const mark = cover.querySelector('.bludo-transition-emblem')
    const samples = []
    let sample
    const tasks = []
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) tasks.push({ start: entry.startTime, duration: entry.duration })
    }).observe({ type: 'longtask', buffered: true })
    let lastFrame
    let frameRequest
    window.photoMotionSamples = samples
    window.photoLongTasks = tasks

    function frame(now) {
      if (cover.hidden) {
        if (sample) {
          sample.durationMs = Math.round(now - sample.started)
          samples.push(sample)
          sample = undefined
        }
        frameRequest = undefined
        return
      }
      const direction = cover.dataset.direction
      if (!sample || sample.direction !== direction) {
        if (sample) {
          sample.durationMs = Math.round(now - sample.started)
          samples.push(sample)
        }
        sample = { direction, started: now, frames: 0, maxFrameMs: 0, maxRotation: 0 }
        lastFrame = undefined
      }
      if (lastFrame !== undefined && now - lastFrame > sample.maxFrameMs) {
        sample.maxFrameMs = now - lastFrame
        sample.maxFramePhase = cover.dataset.phase
        sample.maxFrameAt = Math.round(now - sample.started)
      }
      lastFrame = now
      sample.frames++
      const matrix = new DOMMatrixReadOnly(getComputedStyle(mark).transform)
      sample.maxRotation = Math.max(sample.maxRotation, Math.abs(matrix.b), Math.abs(matrix.c))
      frameRequest = requestAnimationFrame(frame)
    }

    new MutationObserver(() => {
      if (!cover.hidden && frameRequest === undefined) frameRequest = requestAnimationFrame(frame)
    }).observe(cover, { attributes: true, attributeFilter: ['hidden'] })
  })
}

export async function checkPhotoTransitions(page, title) {
  await expect(page.locator('.bludo-transition')).toBeHidden()
  await expect.poll(() => page.evaluate(() => window.photoMotionSamples.some(sample => sample.direction === 'exit'))).toBe(true)
  const samples = await page.evaluate(() => window.photoMotionSamples.map(sample => ({
    ...sample, longTasks: window.photoLongTasks.filter(task => task.start >= sample.started - 50 && task.start <= sample.started + sample.durationMs),
  })))
  expect(samples.some(sample => sample.direction === 'enter')).toBe(true)
  for (const sample of samples) {
    expect(sample.maxRotation).toBeLessThan(.001)
    expect(sample.frames).toBeGreaterThan(0)
  }
  console.log(title, samples.map(({ direction, durationMs, frames, maxFrameMs, maxFramePhase, maxFrameAt, longTasks }) => ({
    direction, durationMs, frames, maxFrameMs: Math.round(maxFrameMs * 10) / 10, maxFramePhase, maxFrameAt, longTasks,
  })))
}
