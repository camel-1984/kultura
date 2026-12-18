import { useLayoutEffect, type ReactNode, type RefObject } from 'react'

export function KulturaMark() {
  return <span className="brand photo-diary-mark" aria-hidden="true">К<span>.</span></span>
}

const glyphs = {
  photo: 'M3 4h18v16H3zM3 16l5-5 6 6m-2-2 4-4 5 5m-6-8h.01',
  check: 'm5 12 4 4L19 6',
  warning: 'M12 3 2 20h20L12 3zm0 6v5m0 3h.01',
} as const

export function BludoIcon({ name }: { name: keyof typeof glyphs }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={glyphs[name]} /></svg>
}

export async function closeBludoDialog(dialog: RefObject<HTMLDialogElement | null>, afterClose: () => void) {
  const element = dialog.current
  if (!element || element.inert) return
  element.inert = true
  element.style.setProperty('--bludo-close-opacity', getComputedStyle(element).opacity)
  element.style.setProperty('--bludo-backdrop-close-opacity', getComputedStyle(element, '::backdrop').opacity)
  element.dataset.closing = ''
  await Promise.allSettled(element.getAnimations().map(animation => animation.finished))
  if (dialog.current === element) afterClose()
}

export function BludoDialog({ children, dismiss, locked, presentation, dialog }: {
  children: ReactNode; dismiss: () => void; locked?: boolean; dialog: RefObject<HTMLDialogElement | null>
  presentation: 'picker' | 'import' | 'dates' | 'trash'
}) {
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  return <dialog ref={dialog} className="bludo-dialog photo-diary-dialog" data-presentation={presentation}
    aria-labelledby="bludo-dialog-title"
    onClick={event => {
      if (presentation !== 'picker' || locked || event.currentTarget.inert || event.target !== event.currentTarget) return
      const box = event.currentTarget.getBoundingClientRect()
      if (event.clientX < box.left || event.clientX >= box.right || event.clientY < box.top || event.clientY >= box.bottom) dismiss()
    }}
    onCancel={event => { event.preventDefault(); if (!locked && !event.currentTarget.inert) dismiss() }}>
    {children}
  </dialog>
}

export function PhotoThumb({ src, eager = false }: { src: string; eager?: boolean }) {
  return <img src={src} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false}
    onError={event => { event.currentTarget.dataset.failed = '' }} />
}
