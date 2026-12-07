import type { BwModule, ModuleKind, ModuleService, SharedResource } from '../shared/model'
import { at, attrs, desc, kid, kids, ln, parseXml } from './xml'

export function parseManifest(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  let last = ''
  for (const raw of text.split(/\r?\n/)) {
    if (raw.startsWith(' ') && last) {
      out[last] += raw.slice(1)
      continue
    }
    const i = raw.indexOf(':')
    if (i <= 0) continue
    last = raw.slice(0, i).trim()
    out[last] = raw.slice(i + 1).trim()
  }
  return out
}

function basename(p: string, ext = ''): string {
  const clean = p.replace(/\\/g, '/').replace(/\/+$/, '')
  const b = clean.slice(clean.lastIndexOf('/') + 1)
  return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b
}

function extname(p: string): string {
  const b = basename(p)
  const i = b.lastIndexOf('.')
  return i > 0 ? b.slice(i) : ''
}

export function buildModuleInfo(
  relDir: string,
  rootName: string,
  manifestText: string,
  hasProcessesDir: boolean,
  bwmText?: string
): BwModule | undefined {
  const mf = parseManifest(manifestText)
  let kind: ModuleKind = 'unknown'
  if (mf['TIBCO-BW-ApplicationModule']) kind = 'application'
  else if (mf['TIBCO-BW-SharedModule']) kind = 'shared'
  else if (!hasProcessesDir) return undefined

  const folderName = relDir === '.' ? rootName : basename(relDir)
  const id = (mf['Bundle-SymbolicName'] || folderName).split(';')[0].trim()
  const requires = (mf['Require-Capability'] || '')
    .split(/,(?=\s*com\.)/)
    .map((s) => s.match(/name=([^)]+)\)/)?.[1])
    .filter((s): s is string => !!s)

  const mod: BwModule = {
    id,
    name: mf['Bundle-Name']?.replace(/ Module$/, '') || id,
    kind,
    path: relDir,
    relPath: relDir,
    version: mf['Bundle-Version'],
    bwVersion: mf['TIBCO-BW-Version'],
    edition: mf['TIBCO-BW-Edition'],
    services: [],
    components: [],
    properties: [],
    processIds: [],
    resourceIds: [],
    requires
  }
  if (bwmText) {
    try {
      parseBwm(bwmText, mod)
    } catch {
      /* ignore malformed composite */
    }
  }
  return mod
}

function parseBwm(xml: string, mod: BwModule) {
  const doc = parseXml(xml)
  const root = doc.documentElement
  if (!root) return
  const components = new Map<string, string>()
  for (const c of kids(root, 'component')) {
    const impl = kid(c, 'implementation')
    const pn = at(impl, 'processName')
    if (pn) {
      components.set(at(c, 'name') || '', pn)
      mod.components.push({ name: at(c, 'name') || pn, processName: pn })
    }
  }
  for (const s of kids(root, 'service')) {
    const b = kid(s, 'binding')
    const bt = at(b, 'type') || ''
    const promote = at(s, 'promote') || ''
    const svc: ModuleService = {
      name: at(s, 'name') || '?',
      bindingType: bt,
      kind: /rest/i.test(bt) ? 'rest' : /soap/i.test(bt) ? 'soap' : 'other',
      path: at(b, 'path'),
      connector: at(b, 'connector'),
      processName: components.get(promote.split('/')[0]),
      operations: desc(b, 'operation').map((o) => ({
        name: at(o, 'operationName') || at(o, 'name') || '?',
        httpMethod: at(o, 'httpMethod'),
        nickname: at(o, 'nickname')
      }))
    }
    mod.services.push(svc)
  }
  for (const p of kids(root, 'property')) {
    mod.properties.push({ name: at(p, 'name') || '?', type: at(p, 'type'), publicAccess: at(p, 'publicAccess') === 'true' })
  }
}

const RESOURCE_LABELS: Record<string, string> = {
  jdbcResource: 'JDBC Connection',
  httpConnResource: 'HTTP Connector',
  httpClientResource: 'HTTP Client',
  jmsConnResource: 'JMS Connection',
  sslClientResource: 'SSL Client',
  sslServerResource: 'SSL Server',
  keystoreProviderResource: 'Keystore Provider',
  jndiConfigResource: 'JNDI Configuration',
  smtpResource: 'SMTP',
  ftpConnResource: 'FTP Connection',
  javaGlobalInstanceResource: 'Java Global Instance',
  ldapResource: 'LDAP',
  tcpResource: 'TCP Connection',
  proxyResource: 'Proxy Configuration',
  dataFormatResource: 'Data Format',
  xmlAuthResource: 'XML Authentication',
  identityProvider: 'Identity Provider',
  ftlRealmServerResource: 'FTL Realm Server'
}

export function isResourceFile(file: string): boolean {
  const ext = extname(file).slice(1)
  return !!ext && (ext in RESOURCE_LABELS || /Resource$|Provider$/.test(ext))
}

export function parseResourceText(relFile: string, xmlText: string, mod: BwModule): SharedResource {
  const ext = extname(relFile).slice(1)
  const modPrefix = mod.relPath === '.' ? '' : mod.relPath + '/'
  const inMod = relFile.startsWith(modPrefix) ? relFile.slice(modPrefix.length) : relFile
  const derived = inMod.startsWith('Resources/')
    ? inMod.slice('Resources/'.length).replace(/\.[^.]+$/, '').split('/').join('.')
    : basename(relFile, '.' + ext)

  const res: SharedResource = {
    id: derived,
    name: basename(relFile, '.' + ext),
    moduleId: mod.id,
    file: relFile,
    relFile,
    kind: ext,
    label: RESOURCE_LABELS[ext] || ext.replace(/Resource$/, '').replace(/([a-z])([A-Z])/g, '$1 $2'),
    details: {}
  }
  try {
    const doc = parseXml(xmlText)
    const root = doc.documentElement
    if (root) {
      res.id = at(root, 'name') || res.id
      res.type = at(root, 'type')
      const cfg = kid(root, 'configuration')
      const interesting = /url|host|port|driver|user|server|queue|topic|path|uri|provider|context|factory|timeout|maxConnections|basePath/i
      const collect = (el: Element, depth: number) => {
        const a = attrs(el, (n) => n === 'id' || n === 'type' || /password|secret/i.test(n))
        for (const [k, v] of Object.entries(a)) if (interesting.test(k) && v) res.details[k] = v
        for (const sb of kids(el, 'substitutionBindings')) {
          const t = at(sb, 'template')
          const p = at(sb, 'propName')
          if (t && p) res.details[t] = `%%${p}%%`
        }
        if (depth < 3) for (const c of kids(el)) if (ln(c) !== 'substitutionBindings') collect(c, depth + 1)
      }
      if (cfg) collect(cfg, 0)
    }
  } catch {
    /* keep derived info */
  }
  return res
}
