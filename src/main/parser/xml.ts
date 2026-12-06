import { DOMParser } from '@xmldom/xmldom'

// Minimal namespace-agnostic DOM helpers. BW files use many different prefixes for the
// same namespaces, so we match on localName only.

export type El = Element

export function parseXml(text: string): Document {
  const errors: string[] = []
  const doc = new DOMParser({
    onError: (level: string, msg: string) => {
      if (level === 'fatalError') errors.push(msg)
    }
  } as any).parseFromString(text, 'text/xml')
  if (errors.length && !doc.documentElement) throw new Error(errors.join('; '))
  return doc as unknown as Document
}

export function ln(node: Node | null | undefined): string {
  if (!node) return ''
  const n = (node as Element).localName || node.nodeName || ''
  const i = n.indexOf(':')
  return i >= 0 ? n.slice(i + 1) : n
}

export function kids(el: El | null | undefined, name?: string): El[] {
  const out: El[] = []
  if (!el) return out
  for (let c = el.firstChild; c; c = c.nextSibling) {
    if (c.nodeType === 1 && (!name || ln(c) === name)) out.push(c as El)
  }
  return out
}

export function kid(el: El | null | undefined, name: string): El | undefined {
  if (!el) return undefined
  for (let c = el.firstChild; c; c = c.nextSibling) {
    if (c.nodeType === 1 && ln(c) === name) return c as El
  }
  return undefined
}

export function desc(el: El | null | undefined, name: string, out: El[] = []): El[] {
  if (!el) return out
  for (let c = el.firstChild; c; c = c.nextSibling) {
    if (c.nodeType !== 1) continue
    if (ln(c) === name) out.push(c as El)
    desc(c as El, name, out)
  }
  return out
}

export function firstDesc(el: El | null | undefined, name: string): El | undefined {
  if (!el) return undefined
  for (let c = el.firstChild; c; c = c.nextSibling) {
    if (c.nodeType !== 1) continue
    if (ln(c) === name) return c as El
    const f = firstDesc(c as El, name)
    if (f) return f
  }
  return undefined
}

/** Attribute lookup by local name (ignores prefix). */
export function at(el: El | null | undefined, name: string): string | undefined {
  if (!el || !el.attributes) return undefined
  const direct = el.getAttribute?.(name)
  if (direct) return direct
  for (let i = 0; i < el.attributes.length; i++) {
    const a = el.attributes[i]
    if (ln(a as unknown as Node) === name || a.name.endsWith(':' + name)) return a.value
  }
  return undefined
}

export function attrs(el: El, skip: (name: string) => boolean = () => false): Record<string, string> {
  const out: Record<string, string> = {}
  if (!el.attributes) return out
  for (let i = 0; i < el.attributes.length; i++) {
    const a = el.attributes[i]
    if (a.name.startsWith('xmlns')) continue
    const local = a.name.includes(':') ? a.name.split(':').pop()! : a.name
    if (skip(local)) continue
    out[local] = a.value
  }
  return out
}

export function text(el: El | null | undefined): string {
  if (!el) return ''
  return (el.textContent || '').trim()
}
