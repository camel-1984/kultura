import { Select, type SelectProps } from '@mantine/core'

export function Picker({ name, optionsClassName, ...props }: SelectProps & { optionsClassName?: string }) {
  return (
    <Select {...props} name={name} data-field={name} allowDeselect={false}
      checkIconPosition="right" maxDropdownHeight={280} comboboxProps={{ zIndex: 400 }}
      classNames={{ input: 'picker-input', dropdown: 'picker-menu', options: optionsClassName, option: 'picker-option' }} />
  )
}
