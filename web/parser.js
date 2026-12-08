// Pure Vanilla JS TIBCO BusinessWorks 6.11 parser + workspace cross-reference indexer
// Uses browser-native DOMParser (zero external dependencies).

const parseXml = (text) => {
  const doc = new DOMParser().parseFromString(text, 'text/xml')
  const err = doc.getElementsByTagName('parsererror')[0]
  if (err && !doc.documentElement) throw new Error(err.textContent || 'XML parse error')
  return doc
}
const ln = (n) => {
  if (!n) return ''
  const s = n.localName || n.nodeName || ''
  const i = s.indexOf(':')
  return i >= 0 ? s.slice(i + 1) : s
}
const kids = (el, name) => {
  const out = []
  if (!el) return out
  for (let c = el.firstChild; c; c = c.nextSibling) {
    if (c.nodeType === 1 && (!name || ln(c) === name)) out.push(c)
  }
  return out
}
const kid = (el, name) => kids(el, name)[0]
const desc = (el, name, out = []) => {
  if (!el) return out
  for (let c = el.firstChild; c; c = c.nextSibling) {
    if (c.nodeType !== 1) continue
    if (ln(c) === name) out.push(c)
    desc(c, name, out)
  }
  return out
}
const firstDesc = (el, name) => desc(el, name)[0]
const at = (el, name) => {
  if (!el || !el.attributes) return undefined
  const direct = el.getAttribute(name)
  if (direct) return direct
  for (const a of el.attributes) {
    if (ln(a) === name || a.name.endsWith(':' + name)) return a.value
  }
  return undefined
}
const attrs = (el, skip = () => false) => {
  const out = {}
  if (!el || !el.attributes) return out
  for (const a of el.attributes) {
    if (a.name.startsWith('xmlns')) continue
    const local = a.name.includes(':') ? a.name.split(':').pop() : a.name
    if (!skip(local)) out[local] = a.value
  }
  return out
}
const textOf = (el) => (el?.textContent || '').trim()

const KNOWN_TYPES = {
  'bw.internal.end': ['End', 'end'],
  'bw.generalactivities.log': ['Log', 'log'],
  'bw.generalactivities.timer': ['Timer', 'timer'],
  'bw.generalactivities.mapper': ['Mapper', 'assign'],
  'bw.generalactivities.callprocess': ['Call Process', 'callprocess'],
  'bw.generalactivities.generateerror': ['Generate Error', 'throw'],
  'bw.jdbc.JDBCQuery': ['JDBC Query', 'jdbc'],
  'bw.jdbc.update': ['JDBC Update', 'jdbc'],
  'bw.jdbc.JDBCCall': ['JDBC Call Procedure', 'jdbc'],
  'bw.jdbc.SQLDirect': ['SQL Direct', 'jdbc'],
  'bw.http.HTTPReceiver': ['HTTP Receiver', 'http'],
  'bw.http.sendHTTPRequest': ['Send HTTP Request', 'http'],
  'bw.http.sendHTTPResponse': ['Send HTTP Response', 'http'],
  'bw.restjson.JsonParser': ['Parse JSON', 'json'],
  'bw.restjson.JsonRender': ['Render JSON', 'json'],
  'bw.restjson.rest.invoke': ['Invoke REST API', 'rest'],
  'bw.jms.receive': ['JMS Receive Message', 'jms'],
  'bw.jms.send': ['JMS Send Message', 'jms'],
  'bw.jms.requestreply': ['JMS Request Reply', 'jms'],
  'bw.file.write': ['Write File', 'file'],
  'bw.file.read': ['Read File', 'file'],
  'bw.xml.renderxml': ['Render XML', 'xml'],
  'bw.xml.parsexml': ['Parse XML', 'xml'],
  'bw.java.javaInvoke': ['Invoke Java Method', 'java']
}

const PALETTE_CAT = {
  jdbc: 'jdbc', http: 'http', restjson: 'rest', rest: 'rest', jms: 'jms',
  file: 'file', xml: 'xml', java: 'java', mail: 'mail', ftp: 'ftp', soap: 'soap',
  generalactivities: 'general', internal: 'general'
}

function describeType(id) {
  if (!id) return { label: 'Activity', category: 'other' }
  if (KNOWN_TYPES[id]) return { label: KNOWN_TYPES[id][0], category: KNOWN_TYPES[id][1] }
  const parts = id.split('.')
  const palette = parts.length >= 3 ? parts[1] : parts[0]
  const last = parts[parts.length - 1]
  const label = last.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/\b\w/g, (c) => c.toUpperCase())
  return { label, category: PALETTE_CAT[palette] || 'other' }
}

function extractMappings(xslt, limit = 300) {
  const out = []
  if (!xslt || !xslt.includes('stylesheet')) return out
  let doc
  try { doc = parseXml(xslt) } catch { return out }
  const root = doc.documentElement
  if (!root) return out
  const isXsl = (el) => el.namespaceURI === 'http://www.w3.org/1999/XSL/Transform' || el.prefix === 'xsl'
  const walk = (el, path) => {
    if (out.length >= limit) return
    for (const c of kids(el)) {
      if (out.length >= limit) return
      const name = ln(c)
      if (isXsl(c)) {
        if (name === 'value-of' || name === 'copy-of') {
          out.push({ target: path.join('/') || '.', source: at(c, 'select') || '' })
        } else {
          walk(c, path)
        }
      } else {
        const p = [...path, name]
        const txt = Array.from(c.childNodes).filter((n) => n.nodeType === 3).map((n) => (n.nodeValue || '').trim()).join('')
        if (txt) out.push({ target: p.join('/'), source: `"${txt}"` })
        walk(c, p)
      }
    }
  }
  for (const t of kids(root, 'template')) walk(t, [])
  return out
}

const STRUCTURE = new Set(['flow', 'sequence', 'scope', 'forEach', 'while', 'repeatUntil', 'pick', 'if'])
const ACTIVITIES = new Set(['extensionActivity', 'invoke', 'reply', 'receive', 'throw', 'rethrow', 'exit', 'assign', 'empty', 'wait', 'compensate', 'compensateScope'])

function parseBwp(xml, relFile, moduleId) {
  const doc = parseXml(xml)
  const root = doc.documentElement
  if (!root || ln(root) !== 'process') throw new Error('Not a BPEL process document')

  const id = at(root, 'name') || relFile.replace(/\.bwp$/, '').split('/').pop()
  const dot = id.lastIndexOf('.')
  const info = kid(root, 'ProcessInfo')
  const iface = kid(root, 'ProcessInterface')

  const nodes = []
  const edges = []
  const calls = []
  let seq = 0
  const nextId = (p) => `${p}${++seq}`

  const properties = []
  const propByName = new Map()
  for (const v of desc(kid(root, 'variables'), 'variable')) {
    if (at(v, 'property') !== 'yes') continue
    const p = {
      name: at(v, 'name') || '?',
      type: at(v, 'type') || at(v, 'element'),
      value: textOf(firstDesc(v, 'literal')) || undefined,
      sharedResourceType: at(v, 'sharedResourceType')
    }
    properties.push(p)
    propByName.set(p.name, p)
  }

  const partnerLinks = []
  for (const pl of kids(kid(root, 'partnerLinks'), 'partnerLink')) {
    const isRef = !!at(pl, 'reference') || !!at(pl, 'partnerRole') || !!kid(pl, 'ReferenceBinding')
    const isSvc = !!at(pl, 'service') || !!at(pl, 'myRole')
    const binding = desc(pl, 'binding').find((b) => at(b, 'type'))
    partnerLinks.push({
      name: at(pl, 'name') || '?',
      role: isRef ? 'reference' : isSvc ? 'service' : 'unknown',
      bindingType: binding ? at(binding, 'type') : undefined,
      connector: binding ? at(binding, 'connector') : undefined,
      operations: desc(binding, 'operation').map((o) => ({ name: at(o, 'operationName') || at(o, 'name') || '?', httpMethod: at(o, 'httpMethod') }))
    })
  }
  const plByName = new Map(partnerLinks.map((p) => [p.name, p]))

  const flowStack = []
  const findScope = (name) => {
    for (let i = flowStack.length - 1; i >= 0; i--) if (flowStack[i].links.has(name)) return flowStack[i]
    return flowStack[flowStack.length - 1]
  }
  const registerLinks = (el, nodeId) => {
    for (const t of kids(kid(el, 'targets'), 'target')) {
      const name = at(t, 'linkName')
      const fs = name && findScope(name)
      if (!fs) continue
      const e = fs.ends.get(name) || {}
      e.target = nodeId
      fs.ends.set(name, e)
    }
    for (const s of kids(kid(el, 'sources'), 'source')) {
      const name = at(s, 'linkName')
      const fs = name && findScope(name)
      if (!fs) continue
      const e = fs.ends.get(name) || {}
      e.source = nodeId
      const cond = kid(s, 'transitionCondition')
      if (cond) e.condition = textOf(cond)
      fs.ends.set(name, e)
    }
  }
  const collectBindings = (el) => {
    const out = []
    const add = (name, expr) => {
      if (!expr || !expr.trim() || out.some((b) => b.expression === expr)) return
      out.push({ name, expression: expr, mappings: extractMappings(expr) })
    }
    for (const b of kids(el, 'inputBinding')) add('Input', at(b, 'expression') || textOf(b))
    for (const b of kids(kid(el, 'inputBindings'))) add('Input', at(b, 'expression') || textOf(b))
    if (!out.length && at(el, 'expression')) add('Input', at(el, 'expression'))
    return out
  }
  const resolveRefs = (cfg) => {
    const resourceRefs = new Set()
    for (const v of Object.values(cfg)) {
      const p = propByName.get(v)
      if (p?.sharedResourceType && p.value) resourceRefs.add(p.value)
    }
    return [...resourceRefs]
  }
  const readCfg = (bw) => {
    const config = {}
    if (!bw) return config
    for (const prop of desc(bw, 'properties')) {
      const val = kid(prop, 'value')
      if (val) Object.assign(config, attrs(val, (n) => n === 'type' || n === 'id' || n === 'version'))
    }
    return config
  }
  const addAct = (n) => {
    const node = { ...n, id: nextId('a'), type: 'activity' }
    nodes.push(node)
    flowStack[flowStack.length - 1]?.nodeIds.push(node.id)
    return node
  }
  const addGroup = (groupKind, name, parentId, groupDetail, faultHandler = false) => {
    const node = { id: nextId('g'), type: 'group', name, parentId, groupKind, groupDetail, faultHandler }
    nodes.push(node)
    flowStack[flowStack.length - 1]?.nodeIds.push(node.id)
    return node
  }

  const handleExt = (wrapper, parentId) => {
    const inner = kids(wrapper)[0]
    if (!inner) return
    const kind = ln(inner)
    const name = at(inner, 'name') || kind
    let node
    if (kind === 'receiveEvent') {
      const bw = firstDesc(kid(inner, 'eventSource'), 'BWActivity')
      const typeId = bw ? at(bw, 'activityTypeID') : undefined
      if (typeId) {
        const d = describeType(typeId)
        const config = readCfg(bw)
        node = addAct({ parentId, name, activityType: typeId, category: d.category, typeLabel: d.label, config, isStarter: true, resourceRefs: resolveRefs(config) })
      } else {
        node = addAct({ parentId, name, category: 'start', typeLabel: 'Start', isStarter: true, config: {}, resourceRefs: [] })
      }
    } else if (kind === 'extActivity') {
      const typeId = at(inner, 'type')
      const d = describeType(typeId)
      const cp = kid(inner, 'CallProcess')
      const config = cp ? attrs(cp) : {}
      const sub = cp ? at(cp, 'subProcessName') || at(cp, 'processName') : undefined
      const spawn = cp ? /^(true|yes)$/i.test(at(cp, 'spawn') || '') : false
      node = addAct({ parentId, name, activityType: typeId, category: cp ? 'callprocess' : d.category, typeLabel: d.label, config, bindings: collectBindings(inner), subProcess: sub, spawn, resourceRefs: resolveRefs(config) })
      if (sub) calls.push({ fromNode: node.id, fromName: name, target: sub, spawn })
    } else {
      const bw = firstDesc(inner, 'BWActivity')
      const typeId = bw ? at(bw, 'activityTypeID') : at(inner, 'type')
      const d = describeType(typeId)
      const config = readCfg(bw)
      node = addAct({ parentId, name, activityType: typeId, category: d.category, typeLabel: d.label, config, bindings: collectBindings(inner), resourceRefs: resolveRefs(config) })
    }
    if (node) registerLinks(inner, node.id)
  }

  const handleBpel = (el, parentId) => {
    const kind = ln(el)
    const name = at(el, 'name') || kind
    let category = 'other', typeLabel = kind
    const extra = { config: {}, resourceRefs: [] }
    if (kind === 'invoke') {
      const pl = plByName.get(at(el, 'partnerLink') || '')
      category = pl?.bindingType?.toLowerCase().includes('rest') ? 'rest' : 'invoke'
      typeLabel = category === 'rest' ? 'Invoke REST' : 'Invoke'
      extra.partnerLink = at(el, 'partnerLink')
      extra.operation = at(el, 'operation')
      if (pl?.connector) extra.resourceRefs = [pl.connector]
    } else if (kind === 'reply') {
      category = 'reply'; typeLabel = at(el, 'faultName') ? 'Reply (fault)' : 'Reply'
      extra.partnerLink = at(el, 'partnerLink'); extra.operation = at(el, 'operation'); extra.faultName = at(el, 'faultName')
    } else if (kind === 'throw' || kind === 'rethrow') {
      category = 'throw'; typeLabel = kind === 'throw' ? 'Throw' : 'Rethrow'; extra.faultName = at(el, 'faultName')
    } else if (kind === 'empty') {
      const ctor = at(el, 'constructor')
      if (ctor === 'onMessageStart' || ctor === 'onEventStart') { category = 'start'; typeLabel = 'Start' }
      else if (ctor === 'onMessageEnd' || ctor === 'onEventEnd') { category = 'end'; typeLabel = 'End' }
      else { category = 'empty'; typeLabel = 'Empty' }
    }
    const n = addAct({ parentId, name, category, typeLabel, bindings: collectBindings(el), ...extra })
    const fs = flowStack[flowStack.length - 1]
    if (kind === 'empty' && fs) {
      if (category === 'start') fs.startMarker = n.id
      if (category === 'end') fs.endMarker = n.id
    }
    registerLinks(el, n.id)
  }

  const finishFlow = (fs) => {
    for (const [name, end] of fs.ends) {
      if (!end.source || !end.target) continue
      const decl = fs.links.get(name)
      const lt = (decl?.type || '').toUpperCase()
      let kind = 'success'
      if (lt === 'ERROR') kind = 'error'
      else if (lt === 'SUCCESSWITHNOCONDITION' || end.condition === '##otherwise##') kind = 'otherwise'
      else if (lt === 'SUCCESSWITHCONDITION' || end.condition) kind = 'condition'
      edges.push({ id: `e:${name}:${end.source}:${end.target}`, source: end.source, target: end.target, kind, name, condition: kind === 'condition' ? end.condition : undefined })
    }
    if (fs.startMarker || fs.endMarker) {
      const inbound = new Set(edges.map((e) => e.target))
      const outbound = new Set(edges.map((e) => e.source))
      const top = fs.nodeIds.filter((x) => x !== fs.startMarker && x !== fs.endMarker)
      if (fs.startMarker) for (const x of top) if (!inbound.has(x)) edges.push({ id: `i:${fs.startMarker}:${x}`, source: fs.startMarker, target: x, kind: 'implicit' })
      if (fs.endMarker) for (const x of top) if (!outbound.has(x)) edges.push({ id: `i:${x}:${fs.endMarker}`, source: x, target: fs.endMarker, kind: 'implicit' })
    }
  }

  const withFlow = (flowEl, fn) => {
    const fs = { links: new Map(), ends: new Map(), nodeIds: [] }
    for (const l of kids(kid(flowEl, 'links'), 'link')) {
      const n = at(l, 'name')
      if (n) fs.links.set(n, { type: at(l, 'linkType') })
    }
    flowStack.push(fs)
    fn()
    flowStack.pop()
    finishFlow(fs)
  }

  const walkBody = (bodyEl, parentId) => {
    if (!bodyEl) return
    const k = ln(bodyEl)
    if (k === 'flow') withFlow(bodyEl, () => { for (const c of kids(bodyEl)) walkAct(c, parentId) })
    else if (k === 'sequence') withFlow(undefined, () => {
      let prev
      for (const c of kids(bodyEl)) {
        const before = nodes.length
        walkAct(c, parentId)
        const created = nodes.slice(before).find((n) => n.parentId === parentId)
        if (created) { if (prev) edges.push({ id: `s:${prev}:${created.id}`, source: prev, target: created.id, kind: 'implicit' }); prev = created.id }
      }
    })
    else if (k === 'scope') {
      const fh = kid(bodyEl, 'faultHandlers')
      if (fh) withFlow(undefined, () => {
        for (const c of kids(fh)) {
          const ck = ln(c)
          if (ck !== 'catch' && ck !== 'catchAll') continue
          const g = addGroup(ck, ck === 'catchAll' ? 'Catch All' : 'Catch', parentId, at(c, 'faultName'), true)
          walkBody(kids(c).find((x) => STRUCTURE.has(ln(x)) || ACTIVITIES.has(ln(x))), g.id)
        }
      })
      const inner = kids(bodyEl).find((c) => STRUCTURE.has(ln(c)) || ACTIVITIES.has(ln(c)))
      if (inner && (ln(inner) === 'flow' || ln(inner) === 'sequence')) walkBody(inner, parentId)
      else if (inner) withFlow(undefined, () => walkAct(inner, parentId))
    } else withFlow(undefined, () => walkAct(bodyEl, parentId))
  }

  const walkAct = (el, parentId) => {
    const k = ln(el)
    if (k === 'extensionActivity') return handleExt(el, parentId)
    if (k === 'flow' || k === 'sequence') return walkBody(el, parentId)
    if (k === 'scope') { const g = addGroup('scope', at(el, 'name') || 'Group', parentId); registerLinks(el, g.id); return walkBody(el, g.id) }
    if (k === 'forEach') {
      const g = addGroup('forEach', at(el, 'name') || 'Iterate', parentId, `for $${at(el, 'counterName') || 'i'} = ${textOf(kid(el, 'startCounterValue')) || '1'} … ${textOf(kid(el, 'finalCounterValue')) || '?'}`)
      registerLinks(el, g.id)
      return walkBody(kids(el).find((c) => ['scope', 'flow', 'sequence'].includes(ln(c))), g.id)
    }
    if (k === 'while' || k === 'repeatUntil') {
      const g = addGroup(k, at(el, 'name') || k, parentId, textOf(kid(el, 'condition')))
      registerLinks(el, g.id)
      return walkBody(kids(el).find((c) => STRUCTURE.has(ln(c)) || ACTIVITIES.has(ln(c))), g.id)
    }
    if (k === 'pick') {
      const branches = [...kids(el, 'onMessage'), ...kids(el, 'onAlarm')]
      withFlow(undefined, () => {
        for (const b of branches) {
          const g = addGroup(ln(b) === 'onAlarm' ? 'onAlarm' : 'onMessage', at(b, 'operation') || 'Operation', parentId, at(b, 'partnerLink'))
          if (branches.length === 1) registerLinks(el, g.id)
          walkBody(kids(b).find((c) => STRUCTURE.has(ln(c)) || ACTIVITIES.has(ln(c))), g.id)
        }
      })
      return
    }
    if (ACTIVITIES.has(k)) return handleBpel(el, parentId)
  }

  walkBody(kid(root, 'scope') || kids(root).find((c) => STRUCTURE.has(ln(c)) || ACTIVITIES.has(ln(c))), undefined)

  const usedGroups = new Set(nodes.map((n) => n.parentId).filter(Boolean))
  const finalNodes = nodes.filter((n) => n.type === 'activity' || usedGroups.has(n.id))
  const finalIds = new Set(finalNodes.map((n) => n.id))
  const finalEdges = edges.filter((e) => finalIds.has(e.source) && finalIds.has(e.target))

  const callable = at(info, 'callable') === 'true'
  let starter = { kind: callable ? 'callable' : 'none', label: callable ? 'Callable subprocess' : 'Process', detail: '' }
  const ev = finalNodes.find((n) => n.isStarter && n.category !== 'start')
  if (ev) starter = { kind: 'event', label: ev.typeLabel || 'Starter', detail: ev.config?.endpointUri || ev.config?.destinationName || ev.config?.timeInterval || '' }

  const resourceRefs = new Set()
  for (const n of finalNodes) (n.resourceRefs || []).forEach((r) => resourceRefs.add(r))
  for (const p of properties) if (p.sharedResourceType && p.value) resourceRefs.add(p.value)

  return {
    id, name: dot >= 0 ? id.slice(dot + 1) : id, pkg: dot >= 0 ? id.slice(0, dot) : '',
    moduleId, file: relFile, callable, stateless: at(info, 'stateless') === 'true',
    input: at(iface, 'input') || '', output: at(iface, 'output') || '',
    starter, nodes: finalNodes, edges: finalEdges, properties, calls,
    resourceRefs: [...resourceRefs], activityCount: finalNodes.filter((n) => n.type === 'activity').length
  }
}

function parseManifest(t) {
  const out = {}; let last = ''
  for (const raw of t.split(/\r?\n/)) {
    if (raw.startsWith(' ') && last) { out[last] += raw.slice(1); continue }
    const i = raw.indexOf(':')
    if (i > 0) { last = raw.slice(0, i).trim(); out[last] = raw.slice(i + 1).trim() }
  }
  return out
}

const RES_LABELS = {
  jdbcResource: 'JDBC Connection', httpConnResource: 'HTTP Connector', httpClientResource: 'HTTP Client',
  jmsConnResource: 'JMS Connection', smtpResource: 'SMTP', ftpConnResource: 'FTP Connection'
}

export function parseWorkspace(rootName, fileObj) {
  const files = new Map(Object.entries(fileObj || {}))
  const allPaths = [...files.keys()]
  const issues = []
  const modDirsSet = new Set()
  for (const p of allPaths) {
    if (p === 'META-INF/MANIFEST.MF' || p.endsWith('/META-INF/MANIFEST.MF')) {
      const dir = p === 'META-INF/MANIFEST.MF' ? '.' : p.slice(0, -'/META-INF/MANIFEST.MF'.length)
      const mf = files.get(p) || ''
      if (/TIBCO-BW-(Application|Shared)Module/.test(mf) || allPaths.some((x) => x.startsWith((dir === '.' ? '' : dir + '/') + 'Processes/'))) {
        modDirsSet.add(dir)
      }
    }
  }
  const modDirs = [...modDirsSet].sort((a, b) => a.split('/').length - b.split('/').length || a.length - b.length)
  const modules = [], byId = new Map(), accepted = []
  for (const dir of modDirs) {
    const pref = dir === '.' ? '' : dir + '/'
    const mf = parseManifest(files.get(pref + 'META-INF/MANIFEST.MF') || '')
    const kind = mf['TIBCO-BW-ApplicationModule'] ? 'application' : mf['TIBCO-BW-SharedModule'] ? 'shared' : 'unknown'
    const id = (mf['Bundle-SymbolicName'] || dir.split('/').pop()).split(';')[0].trim()
    if (byId.has(id)) { issues.push({ file: dir, severity: 'warning', message: `Duplicate module "${id}" ignored` }); continue }
    const mod = { id, name: (mf['Bundle-Name'] || id).replace(/ Module$/, ''), kind, relPath: dir, bwVersion: mf['TIBCO-BW-Version'], services: [], components: [], processIds: [], resourceIds: [] }
    const bwm = files.get(pref + (mf['TIBCO-BW-ApplicationModule'] || mf['TIBCO-BW-SharedModule'] || 'META-INF/module.bwm'))
    if (bwm) {
      try {
        const root = parseXml(bwm).documentElement
        const compMap = new Map()
        for (const c of kids(root, 'component')) {
          const pn = at(kid(c, 'implementation'), 'processName')
          if (pn) { compMap.set(at(c, 'name') || '', pn); mod.components.push({ name: at(c, 'name') || pn, processName: pn }) }
        }
        for (const s of kids(root, 'service')) {
          const b = kid(s, 'binding')
          const bt = at(b, 'type') || ''
          mod.services.push({
            name: at(s, 'name') || '?', kind: /rest/i.test(bt) ? 'rest' : /soap/i.test(bt) ? 'soap' : 'other',
            path: at(b, 'path'), connector: at(b, 'connector'), processName: compMap.get((at(s, 'promote') || '').split('/')[0]),
            operations: desc(b, 'operation').map((o) => ({ name: at(o, 'operationName') || at(o, 'name') || '?', httpMethod: at(o, 'httpMethod') }))
          })
        }
      } catch { /* ignore */ }
    }
    accepted.push(dir); byId.set(id, mod); modules.push(mod)
  }

  const ignored = modDirs.filter((d) => !accepted.includes(d))
  const inIgnored = (p) => ignored.some((d) => d !== '.' && p.startsWith(d + '/'))
  const ownerOf = (p) => modules.filter((m) => m.relPath === '.' || p.startsWith(m.relPath + '/')).sort((a, b) => b.relPath.length - a.relPath.length)[0]

  const processes = [], resources = [], seenProc = new Map()
  for (const p of allPaths) {
    if (inIgnored(p)) continue
    const mod = ownerOf(p)
    if (!mod) continue
    if (p.endsWith('.bwp')) {
      try {
        const def = parseBwp(files.get(p), p, mod.id)
        if (!seenProc.has(def.id)) { seenProc.set(def.id, def); processes.push(def); mod.processIds.push(def.id) }
      } catch (e) { issues.push({ file: p, severity: 'error', message: e.message }) }
    } else if (/Resource$|Provider$/.test(p)) {
      const ext = p.split('.').pop()
      const name = p.split('/').pop().replace(/\.[^.]+$/, '')
      const res = { id: name, name, moduleId: mod.id, file: p, kind: ext, label: RES_LABELS[ext] || ext, details: {} }
      try {
        const root = parseXml(files.get(p)).documentElement
        if (root) {
          res.id = at(root, 'name') || res.id
          const cfg = kid(root, 'configuration')
          const collect = (el, d) => {
            for (const [k, v] of Object.entries(attrs(el, (n) => /password|secret|id|type/i.test(n))))
              if (/url|host|port|driver|user|server|provider|timeout/i.test(k) && v) res.details[k] = v
            for (const sb of kids(el, 'substitutionBindings')) if (at(sb, 'template') && at(sb, 'propName')) res.details[at(sb, 'template')] = `%%${at(sb, 'propName')}%%`
            if (d < 3) for (const c of kids(el)) if (ln(c) !== 'substitutionBindings') collect(c, d + 1)
          }
          if (cfg) collect(cfg, 0)
        }
      } catch { /* ignore */ }
      resources.push(res); mod.resourceIds.push(res.id)
    }
  }

  const procIds = new Set(processes.map((p) => p.id))
  const callMap = new Map()
  for (const p of processes) {
    for (const c of p.calls) {
      const k = `${p.id}->${c.target}:${c.spawn}`
      if (callMap.has(k)) callMap.get(k).count++
      else callMap.set(k, { source: p.id, target: c.target, spawn: c.spawn, count: 1, resolved: procIds.has(c.target) })
      if (!procIds.has(c.target)) issues.push({ file: p.file, severity: 'warning', message: `${p.id}: "${c.fromName}" calls unknown ${c.target}` })
    }
  }
  for (const m of modules) {
    for (const s of m.services) {
      const p = s.processName && seenProc.get(s.processName)
      if (!p) continue
      if (s.connector && !p.resourceRefs.includes(s.connector)) p.resourceRefs.push(s.connector)
      const ops = s.operations.map((o) => o.httpMethod || o.name).join(', ')
      p.starter = { kind: 'service', label: s.kind === 'rest' ? `REST ${ops}` : `Service ${s.name}`, detail: s.path || s.name }
    }
  }

  const ws = { root: rootName, modules, processes, resources, calls: [...callMap.values()], issues }
  return { ws, idx: buildIndex(ws), rawFiles: files }
}

function buildIndex(ws) {
  const procs = new Map(ws.processes.map((p) => [p.id, p]))
  const mods = new Map(ws.modules.map((m) => [m.id, m]))
  const res = new Map(ws.resources.map((r) => [r.id, r]))
  const callers = new Map(), callees = new Map(), resourceUsers = new Map()
  for (const c of ws.calls) {
    if (!callees.has(c.source)) callees.set(c.source, [])
    callees.get(c.source).push(c)
  }
  for (const p of ws.processes) {
    const byT = new Map()
    for (const c of p.calls) {
      if (!byT.has(c.target)) byT.set(c.target, { process: p.id, nodes: [], spawn: c.spawn })
      byT.get(c.target).nodes.push({ id: c.fromNode, name: c.fromName })
    }
    for (const [t, ref] of byT) {
      if (!callers.has(t)) callers.set(t, [])
      callers.get(t).push(ref)
    }
    for (const r of p.resourceRefs) {
      if (!resourceUsers.has(r)) resourceUsers.set(r, [])
      resourceUsers.get(r).push(p.id)
    }
  }
  const entryPoints = ws.processes.filter((p) => p.starter.kind === 'service' || p.starter.kind === 'event')
  const unused = new Set(ws.processes.filter((p) => !callers.has(p.id) && p.starter.kind !== 'service' && p.starter.kind !== 'event').map((p) => p.id))
  const totalActivities = ws.processes.reduce((a, p) => a + p.activityCount, 0)
  return { procs, mods, res, callers, callees, resourceUsers, entryPoints, unused, totalActivities }
}
