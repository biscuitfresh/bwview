import type { MappingLine } from '../../shared/model'
import { parseXml, ln, kids, at } from './xml'

// Turns an XSLT input-binding into a flat list of "target <- source" lines so users can
// see the data mapping at a glance instead of digging through the Eclipse mapper.

const XSL_NS = 'http://www.w3.org/1999/XSL/Transform'

function isXsl(el: Element): boolean {
  return el.namespaceURI === XSL_NS || (el.prefix === 'xsl' && !el.namespaceURI)
}

export function extractMappings(xslt: string, limit = 400): MappingLine[] {
  const out: MappingLine[] = []
  if (!xslt || !xslt.includes('stylesheet')) return out
  let doc: Document
  try {
    doc = parseXml(xslt)
  } catch {
    return out
  }
  const root = doc.documentElement
  if (!root) return out
  const templates = kids(root, 'template')
  const walk = (el: Element, path: string[], conds: string[]) => {
    if (out.length >= limit) return
    for (const c of kids(el)) {
      if (out.length >= limit) return
      const name = ln(c)
      if (isXsl(c)) {
        switch (name) {
          case 'value-of':
            out.push({ target: path.join('/') || '.', source: at(c, 'select') ?? '', kind: conds.length ? 'if' : 'value' })
            break
          case 'copy-of':
            out.push({ target: path.join('/') || '.', source: at(c, 'select') ?? '', kind: 'copy' })
            break
          case 'for-each':
            out.push({ target: path.join('/') || '.', source: at(c, 'select') ?? '', kind: 'for-each' })
            walk(c, path, conds)
            break
          case 'if':
            walk(c, path, [...conds, at(c, 'test') ?? ''])
            break
          case 'choose':
          case 'when':
          case 'otherwise':
            if (name === 'choose') out.push({ target: path.join('/') || '.', source: 'choose…', kind: 'choose' })
            walk(c, path, [...conds, at(c, 'test') ?? name])
            break
          case 'attribute':
            walkAttr(c, path, conds)
            break
          case 'element':
            walk(c, [...path, at(c, 'name') ?? 'element'], conds)
            break
          case 'variable':
          case 'param':
          case 'with-param':
          case 'call-template':
          case 'apply-templates':
          case 'sequence':
            if (at(c, 'select') && path.length)
              out.push({ target: path.join('/'), source: at(c, 'select')!, kind: 'value' })
            break
          default:
            walk(c, path, conds)
        }
      } else {
        const local = ln(c)
        const p = [...path, local]
        // literal text content
        const directText = Array.from(c.childNodes as unknown as ArrayLike<Node>)
          .filter((n) => n.nodeType === 3)
          .map((n) => (n.nodeValue || '').trim())
          .join('')
        if (directText) out.push({ target: p.join('/'), source: `"${directText}"`, kind: 'literal' })
        walk(c, p, conds)
      }
    }
  }
  const walkAttr = (c: Element, path: string[], conds: string[]) => {
    const p = [...path, '@' + (at(c, 'name') ?? 'attr')]
    const v = kids(c).find((k) => ln(k) === 'value-of')
    if (v) out.push({ target: p.join('/'), source: at(v, 'select') ?? '', kind: conds.length ? 'if' : 'value' })
  }
  for (const t of templates) walk(t, [], [])
  return out
}
