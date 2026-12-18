import { useState } from 'react'
import { DayField, Dialog, Form, InvalidFields, str } from './Forms'

export function DateRangeExport({ fromDefault, today, anchor, close, download, title = 'Выгрузить записи' }: {
  fromDefault: string
  today: string
  anchor: HTMLElement
  close: () => void
  title?: string
  download: (from: string, to: string) => void | Promise<void>
}) {
  const [fromDate, setFromDate] = useState(fromDefault)
  return (
    <Dialog title={title} anchor={anchor} close={close}>
      <Form label="Скачать .md" submit={async (fields) => {
        const from = str(fields, 'from'), to = str(fields, 'to')
        if (to < from) throw new InvalidFields(['to'])
        await download(from, to)
        close()
      }}>
        <div className="fields pair">
          <DayField name="from" label="Начало" value={fromDefault} min={fromDefault} max={today} onDateChange={setFromDate} required />
          <DayField name="to" label="Конец" value={today} min={fromDate} max={today} required />
        </div>
      </Form>
    </Dialog>
  )
}
