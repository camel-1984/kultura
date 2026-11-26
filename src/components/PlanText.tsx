import { useEffect, useRef, useState } from 'react'
import { Textarea } from '@mantine/core'
import Markdown from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import { Dialog, Form, useIdForEntry } from './Forms'
import { useMutation } from '../store'
const plugins = [remarkBreaks]
function PlanMarkdown({ text }: { text: string }) {
  return (
    <div className="plan-text">
      <Markdown skipHtml disallowedElements={['img']} remarkPlugins={plugins}>
        {text}
      </Markdown>
    </div>
  )
}
function PlanEditor({
  program,
  slot,
  name,
  text,
  anchor,
  close,
}: {
  program: string
  slot: string
  name: string
  text: string
  anchor: HTMLElement
  close: () => void
}) {
  const [draft, setDraft] = useState(text),
    id = useIdForEntry(),
    mutate = useMutation()
  const [legacy] = useState(() => {
    try {
      return localStorage.getItem(
        'kultura:plan:v1:day:' + slot,
      )
    } catch {
      return null
    }
  })
  return (
    <Dialog title={name} anchor={anchor} close={close}>
      <Form
        saveDisabled={draft.trim() === text.trim()}
        submit={async () => {
          await mutate({ kind: 'plan', id, programId: program, key: slot, text: draft })
          close()
        }}
      >
        {legacy && legacy !== draft && (
          <button className="text-action" type="button" onClick={() => setDraft(legacy)}>
            Подставить текст из старой версии браузера
          </button>
        )}
        <Textarea
          label="Текст или Markdown"
          value={draft}
          onChange={(e) => setDraft(e.currentTarget.value)}
          maxLength={64000}
          autosize
          minRows={8}
          maxRows={16}
        />
      </Form>
    </Dialog>
  )
}
export default function PlanText(props: {
  program: string
  slot: string
  name: string
  text: string
  readOnly: boolean
  scrollTo: boolean
}) {
  const [edit, setEdit] = useState<HTMLElement>()
  const card = useRef<HTMLElement>(null)
  const { name, text, readOnly, scrollTo } = props
  const displayName = name.replace(/^Full Body ([ABC])$/, 'Full\u00a0Body\u00a0$1')
  useEffect(() => {
    if (scrollTo) card.current?.scrollIntoView({ block: 'nearest' })
  }, [scrollTo])
  return (
    <article className="panel plan-card" ref={card} data-editable={!readOnly}>
      <h2>
        {readOnly ? displayName : (
          <button
            className="plan-open"
            type="button"
            aria-label={'Редактировать: ' + name}
            onClick={(e) => setEdit(e.currentTarget)}
          >
            {displayName}
          </button>
        )}
      </h2>
      {text ? <PlanMarkdown text={text} /> : (
        <p className="muted">План дня пока пуст.</p>
      )}
      {edit && <PlanEditor {...props} name={displayName} anchor={edit} close={() => setEdit(undefined)} />}
    </article>
  )
}
