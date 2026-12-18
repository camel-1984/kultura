import { use, type ComponentType } from 'react'

export function preloadable<Props extends object>(load: () => Promise<{ default: ComponentType<Props> }>) {
  let pending: Promise<ComponentType<Props>> | undefined
  let loaded: ComponentType<Props> | undefined
  function prepare() {
    return pending ??= load().then(({ default: component }) => {
      loaded = component
      return component
    })
  }
  return {
    Component(props: Props) {
      const Component = loaded ?? use(prepare())
      return <Component {...props} />
    },
    preload() {
      return prepare().catch(() => undefined)
    },
  }
}
