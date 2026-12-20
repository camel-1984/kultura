import { TextInput } from '@mantine/core'

export type NoteAccess = { configured: boolean; hasLegacy: boolean }

export function NotePasswordFields({ configured, hasLegacy }: NoteAccess) {
  return <>
    {hasLegacy && (
      <TextInput type="password" name="previousPassword" label="Пароль аккаунта" data-autofocus
        autoComplete="current-password" maxLength={256} required />
    )}
    <TextInput type="password" name="password" data-autofocus={!hasLegacy || undefined} label={configured ? 'Пароль' : 'Новый пароль'}
      autoComplete={configured ? 'current-password' : 'new-password'}
      minLength={configured ? undefined : 4} maxLength={256} required />
    {!configured && (
      <TextInput type="password" name="confirmation" label="Повторите пароль"
        autoComplete="new-password" maxLength={256} required />
    )}
  </>
}
