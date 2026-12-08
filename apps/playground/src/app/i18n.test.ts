import { describe, expect, it } from 'vitest'
import { createI18n } from 'vue-i18n'
import { messages } from './i18n'

describe('playground translations', () => {
  it('has matching message keys for English and Russian', () => {
    function keys(value: Record<string, unknown>, prefix = ''): string[] {
      return Object.entries(value).flatMap(([key, child]) =>
        child && typeof child === 'object'
          ? keys(child as Record<string, unknown>, `${prefix}${key}.`)
          : [`${prefix}${key}`],
      )
    }
    expect(keys(messages.ru).sort()).toEqual(keys(messages.en).sort())
  })

  it('switches labels without changing the domain status values', () => {
    const instance = createI18n({ legacy: false, locale: 'en', messages })
    expect(instance.global.t('planning')).toBe('Planning')
    instance.global.locale.value = 'ru'
    expect(instance.global.t('planning')).toBe('Планируется')
    expect(
      instance.global.t('failedStep', {
        index: 2,
        reason: instance.global.t('reason.denied'),
      }),
    ).toBe('Ошибка на шаге 2: нет разрешения')
  })
})
