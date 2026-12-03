class AuthoredNumber {
  readonly source: string

  constructor(source: string) { this.source = source }

  toString() { return this.source }
}

export type Json = string | number | boolean | null | AuthoredNumber | Json[] | { [key: string]: Json }
export type Fields = { [key: string]: Json }

export function isFields(value: Json | undefined): value is Fields {
  return value !== undefined && value !== null && typeof value === 'object' &&
    !Array.isArray(value) && !(value instanceof AuthoredNumber)
}

export function parseSettingsJson(source: string): Json {
  const parsed = JSON.parse(source) as Json
  const numbers: string[] = []
  // Match quoted strings as a unit so number tokens inside them are never changed.
  const indexed = source.replace(/"(?:[^"\\]|\\[\s\S])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/g, token => {
    if (token.startsWith('"')) return token
    return String(numbers.push(token) - 1)
  })
  if (!numbers.length) return parsed
  return JSON.parse(indexed, (_, value: unknown) => {
    if (typeof value !== 'number') return value
    const text = numbers[value]
    const number = Number(text)
    return Number.isFinite(number) && JSON.stringify(number) === text ? number : new AuthoredNumber(text)
  })
}

export function printSettingsJson(value: Json, indent = ''): string {
  if (value instanceof AuthoredNumber) return value.source
  const next = indent + '  '
  const array = Array.isArray(value)
  const open = array ? '[' : '{'
  const close = array ? ']' : '}'
  const entries = array ? value.map(child => printSettingsJson(child, next))
    : isFields(value) ? Object.entries(value).map(([key, child]) => JSON.stringify(key) + ': ' + printSettingsJson(child, next))
      : undefined
  if (!entries) return JSON.stringify(value)
  return entries.length ? open + '\n' + next + entries.join(',\n' + next) + '\n' + indent + close : open + close
}
