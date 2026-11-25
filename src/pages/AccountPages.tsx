import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { NativeSelect, PasswordInput, TextInput } from '@mantine/core'
import { Form, Field, DayField, num, optional, str, useIdForEntry } from '../components/Forms'
import { api, useDiary, useStore, useMutation } from '../store'
import type { Profile } from '../domain'

export function NotFoundPage() {
  return (
    <>
      <h1>Страница не найдена</h1>
      <Link to="/">В дневник</Link>
    </>
  )
}
export function AuthPage({ register = false }: { register?: boolean }) {
  const { refresh } = useStore()
  const [token] = useState(() => window.location.hash.slice(1))
  useEffect(() => {
    if (register && window.location.hash)
      history.replaceState(history.state, '', location.pathname + location.search)
  }, [register])
  return (
    <section className="auth-card">
      <h1>{register ? 'Регистрация владельца' : 'Вход'}</h1>
      {register && !token ? (
        <>
          <p>Откройте одноразовую ссылку первичной настройки.</p>
          <Link to="/login">Войти</Link>
        </>
      ) : (
        <Form
          label={register ? 'Создать аккаунт' : 'Войти'}
          submit={async (f) => {
            await api(register ? 'register' : 'login', {
              username: str(f, 'username'),
              password: String(f.get('password')),
              ...(register ? { token } : {}),
            })
            await refresh()
          }}
        >
          <TextInput
            label="Логин"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={64}
            required
          />
          <PasswordInput
            label="Пароль"
            name="password"
            description={register ? 'От 12 символов' : undefined}
            minLength={register ? 12 : 1}
            maxLength={256}
            autoComplete={register ? 'new-password' : 'current-password'}
            visibilityToggleButtonProps={{ 'aria-label': 'Показать или скрыть пароль' }}
            required
          />
        </Form>
      )}
    </section>
  )
}
export function ProfileForm() {
  const { profile: p, today } = useDiary()
  const mutate = useMutation()
  const id = useIdForEntry()
  const navigate = useNavigate()
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const zones = [...new Set([p?.zone ?? localZone, localZone, 'UTC', ...Intl.supportedValuesOf('timeZone')])]
  return (
    <section className="narrow">
      <h1>{p ? 'Данные профиля' : 'Первый вход'}</h1>
      <Form
        submit={async (f) => {
          const profile: Profile = {
            name: str(f, 'name'),
            birth: str(f, 'birth'),
            height: num(f, 'height'),
            zone: str(f, 'zone'),
            sex: str(f, 'sex') as Profile['sex'],
            startedOn: optional(f, 'startedOn'),
          }
          await mutate(
            p ? { kind: 'profile', profile } : { kind: 'onboard', profile, id, weight: num(f, 'weight') },
          )
          navigate(p ? '/profile' : '/', { replace: true })
        }}
      >
        <TextInput
          label="Имя"
          name="name"
          autoComplete="given-name"
          defaultValue={p?.name}
          maxLength={100}
          required
        />
        <div className="pair fields">
          <DayField name="birth" label="Дата рождения" required value={p?.birth} max={today} />
          <Field name="height" label="Рост, см" value={p?.height} max={300} required />
          {!p && <Field name="weight" label="Вес, кг" required />}
          <NativeSelect
            name="sex"
            label="Пол"
            defaultValue={p?.sex}
            data={[
              { value: '', label: 'Не указан' },
              { value: 'male', label: 'Мужской' },
              { value: 'female', label: 'Женский' },
            ]}
          />
          <DayField name="startedOn" label="Начало тренировок" value={p?.startedOn} max={today} />
        </div>
        <NativeSelect label="Часовой пояс" name="zone" defaultValue={p?.zone ?? localZone} data={zones} />
      </Form>
    </section>
  )
}
