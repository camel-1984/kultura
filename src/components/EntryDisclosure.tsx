import { useId, useState, type ReactNode } from 'react'

export function EntryDisclosure({ label, children }: { label: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <>
      <button className="entry-toggle" type="button" aria-expanded={open} aria-controls={id}
        onClick={() => setOpen((value) => !value)}>
        {label}
        <span className="weight-chevron" aria-hidden="true" />
      </button>
      <div id={id} className="weight-disclosure" data-open={open} aria-hidden={!open} inert={!open}>
        <div className="weight-clip">{children}</div>
      </div>
    </>
  )
}
