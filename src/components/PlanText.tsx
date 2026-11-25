import { useState } from 'react'
import { Button, Textarea } from '@mantine/core'
import Markdown from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import { Dialog, Form, useIdForEntry } from './Forms'
import { useMutation } from '../store'
const plugins = [remarkBreaks]
export function PlanMarkdown({ text }: { text: string }) {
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
  close,
}: {
  program: string
  slot: string
  name: string
  text: string
  close: () => void
}) {
  const [draft, setDraft] = useState(text),
    id = useIdForEntry(),
    mutate = useMutation()
  const [legacy] = useState(() => {
    try {
      return localStorage.getItem(
        'kultura:plan:v1:' + (slot === 'overview' ? 'program:' + program : 'day:' + slot),
      )
    } catch {
      return null
    }
  })
  return (
    <Dialog title={name} close={close}>
      <Form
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
        {draft && (
          <details>
            <summary>Предпросмотр</summary>
            <PlanMarkdown text={draft} />
          </details>
        )}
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
}) {
  const [edit, setEdit] = useState(false)
  return (
    <>
      {!props.readOnly && (
        <Button variant="default" onClick={() => setEdit(true)}>
          {props.text ? 'Редактировать' : 'Добавить текст'}
        </Button>
      )}
      {props.text ? <PlanMarkdown text={props.text} /> : <p className="empty">Текста пока нет.</p>}
      {edit && <PlanEditor {...props} close={() => setEdit(false)} />}
    </>
  )
}
