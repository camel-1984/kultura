import { memo, useEffect, useRef, useState } from 'react'
import { Textarea } from '@mantine/core'
import Markdown from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import { Dialog, Form, InvalidFields } from './Forms'
import { hasLongExerciseName, normalizePlan } from '../../shared/programText'

const plugins = [remarkBreaks]
const PlanMarkdown = memo(function PlanMarkdown({ text }: { text: string }) {
  return (
    <div className="plan-text">
      <Markdown skipHtml disallowedElements={['img']} remarkPlugins={plugins}>
        {text}
      </Markdown>
    </div>
  )
})
function PlanEditor({
  slot,
  name,
  text,
  anchor,
  applyDraft,
  close,
}: {
  slot: string
  name: string
  text: string
  anchor: HTMLElement
  applyDraft: (text: string) => void
  close: () => void
}) {
  const [draft, setDraft] = useState(text)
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
        label="В черновик"
        saveDisabled={normalizePlan(draft).trim() === text.trim()}
        submit={async () => {
          const next = normalizePlan(draft)
          if (hasLongExerciseName(next, text)) throw new InvalidFields(['plan'])
          applyDraft(next)
          close()
        }}
      >
        {legacy && legacy !== draft && (
          <button className="text-action" type="button" onClick={() => setDraft(legacy)}>
            Подставить текст из старой версии браузера
          </button>
        )}
        <Textarea
          name="plan"
          label="План дня"
          description="По одному названию упражнения в строке, без подходов, повторений и веса."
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
  slot: string
  name: string
  text: string
  applyDraft: (text: string) => void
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
