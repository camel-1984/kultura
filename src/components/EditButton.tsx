import type { ComponentPropsWithoutRef } from 'react'

type EditButtonProps = Pick<ComponentPropsWithoutRef<'button'>, 'onClick' | 'disabled' | 'className'> & {
  label?: string
}

export function EditButton({ label = 'Изменить', className, ...props }: EditButtonProps) {
  return (
    <button type="button" className={className ? 'edit-button ' + className : 'edit-button'} aria-label={label} {...props}>
      <span aria-hidden="true">···</span>
    </button>
  )
}
