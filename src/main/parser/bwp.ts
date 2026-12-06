import type {
  ActivityCategory,
  Binding,
  EdgeKind,
  GroupKind,
  PartnerLinkInfo,
  ProcessCall,
  ProcessDef,
  ProcessEdge,
  ProcessNode,
  ProcessProperty,
  StarterInfo
} from '../../shared/model'
import { describeActivityType, looksLikeStarter } from './activityTypes'
import { extractMappings } from './mappings'
import { at, attrs, desc, firstDesc, kid, kids, ln, parseXml, text, type El } from './xml'

// Parser for BusinessWorks 6.x .bwp process files (BPEL 2.0 + TIBCO extensions).

interface LinkEnd {
  source?: string
  target?: string
  condition?: string
}

interface FlowScope {
  links: Map<string, { type?: string; label?: string }>
  ends: Map<string, LinkEnd>
  nodeIds: string[]
  startMarker?: string
  endMarker?: string
}

const SKIP_CONFIG_ATTRS = new Set(['type', 'id', 'version'])
const STRUCTURE = new Set(['flow', 'sequence', 'scope', 'forEach', 'while', 'repeatUntil', 'pick', 'if'])

export function parseBwp(xml: string, file: string, relFile: string, moduleId: string): ProcessDef {
  const doc = parseXml(xml)
  const root = doc.documentElement as El
  if (!root || ln(root) !== 'process') throw new Error('Not a BPEL process document')

  const id = at(root, 'name') || relFile.replace(/\.bwp$/, '').split(/[\\/]/).pop()!
  const dot = id.lastIndexOf('.')
  const info = kid(root, 'ProcessInfo')
  const iface = kid(root, 'ProcessInterface')

  const nodes: ProcessNode[] = []
  const edges: ProcessEdge[] = []
  const calls: ProcessCall[] = []
  let counter = 0
  const nextId = (prefix: string) => `${prefix}${++counter}`

  // ---------------------------------------------------------------- properties
  const properties: ProcessProperty[] = []
  const propByName = new Map<string, ProcessProperty>()
  for (const v of desc(kid(root, 'variables'), 'variable')) {
    if (at(v, 'property') !== 'yes') continue
    const p: ProcessProperty = {
      name: at(v, 'name') || '?',
      type: at(v, 'type') || at(v, 'element'),
      value: text(firstDesc(v, 'literal')) || undefined,
      sharedResourceType: at(v, 'sharedResourceType'),
      isPrivate: at(v, 'privateProperty') === 'true'
    }
    properties.push(p)
    propByName.set(p.name, p)
  }

  // ---------------------------------------------------------------- partner links
  const partnerLinks: PartnerLinkInfo[] = []
  for (const pl of kids(kid(root, 'partnerLinks'), 'partnerLink')) {
    const isRef = !!at(pl, 'reference') || !!at(pl, 'partnerRole') || !!kid(pl, 'ReferenceBinding')
    const isSvc = !!at(pl, 'service') || !!at(pl, 'myRole')
    const binding = desc(pl, 'binding').find((b) => at(b, 'type'))
    partnerLinks.push({
      name: at(pl, 'name') || '?',
      role: isRef ? 'reference' : isSvc ? 'service' : 'unknown',
      bindingType: binding ? at(binding, 'type') : undefined,
      path: binding ? at(binding, 'path') : undefined,
      connector: binding ? at(binding, 'connector') : undefined,
      operations: desc(binding, 'operation').map((o) => ({
        name: at(o, 'operationName') || at(o, 'name') || '?',
        httpMethod: at(o, 'httpMethod')
      }))
    })
  }
  const plByName = new Map(partnerLinks.map((p) => [p.name, p]))

  // ---------------------------------------------------------------- helpers
  const flowStack: FlowScope[] = []

  const findLinkScope = (name: string): FlowScope | undefined => {
    for (let i = flowStack.length - 1; i >= 0; i--) if (flowStack[i].links.has(name)) return flowStack[i]
    return flowStack[flowStack.length - 1]
  }

  const registerLinks = (el: El, nodeId: string) => {
    for (const t of kids(kid(el, 'targets'), 'target')) {
      const name = at(t, 'linkName')
      if (!name) continue
      const fs = findLinkScope(name)
      if (!fs) continue
      const e = fs.ends.get(name) ?? {}
      e.target = nodeId
      fs.ends.set(name, e)
    }
    for (const s of kids(kid(el, 'sources'), 'source')) {
      const name = at(s, 'linkName')
      if (!name) continue
      const fs = findLinkScope(name)
      if (!fs) continue
      const e = fs.ends.get(name) ?? {}
      e.source = nodeId
      const cond = kid(s, 'transitionCondition')
      if (cond) e.condition = text(cond)
      fs.ends.set(name, e)
    }
  }

  const collectBindings = (el: El): Binding[] => {
    const out: Binding[] = []
    const add = (name: string, expr: string | undefined) => {
      if (!expr || !expr.trim()) return
      if (out.some((b) => b.expression === expr)) return
      out.push({ name, expression: expr, mappings: extractMappings(expr) })
    }
    for (const b of kids(el, 'inputBinding')) add('Input', at(b, 'expression') || text(b))
    const ib = kid(el, 'inputBindings')
    for (const b of kids(ib)) add(ln(b) === 'partBinding' ? 'Input (part)' : 'Input', at(b, 'expression') || text(b))
    if (!out.length && at(el, 'expression')) add('Input', at(el, 'expression'))
    return out
  }

  const resolveRefs = (config: Record<string, string>) => {
    const propertyRefs = new Set<string>()
    const resourceRefs = new Set<string>()
    for (const v of Object.values(config)) {
      const p = propByName.get(v)
      if (p) {
        propertyRefs.add(p.name)
        if (p.sharedResourceType && p.value) resourceRefs.add(p.value)
      }
    }
    return { propertyRefs: [...propertyRefs], resourceRefs: [...resourceRefs] }
  }

  const readBwActivityConfig = (bwActivity: El | undefined) => {
    const config: Record<string, string> = {}
    const configChildren: { tag: string; attrs: Record<string, string> }[] = []
    if (!bwActivity) return { config, configChildren }
    for (const prop of desc(bwActivity, 'properties')) {
      const value = kid(prop, 'value')
      if (!value) continue
      Object.assign(config, attrs(value, (n) => SKIP_CONFIG_ATTRS.has(n)))
      for (const c of kids(value)) {
        if (configChildren.length >= 80) break
        const a = attrs(c, (n) => n === 'id')
        const t = text(c)
        if (!Object.keys(a).length && t && !kids(c).length) {
          config[ln(c)] = t
        } else configChildren.push({ tag: ln(c), attrs: a })
      }
    }
    return { config, configChildren }
  }

  const addActivity = (n: Omit<ProcessNode, 'id' | 'type'> & { id?: string }): ProcessNode => {
    const node: ProcessNode = { ...n, id: n.id ?? nextId('a'), type: 'activity' }
    nodes.push(node)
    flowStack[flowStack.length - 1]?.nodeIds.push(node.id)
    return node
  }

  const addGroup = (
    kind: GroupKind,
    name: string,
    parentId: string | undefined,
    detail?: string,
    faultHandler = false
  ): ProcessNode => {
    const node: ProcessNode = {
      id: nextId('g'),
      type: 'group',
      name,
      parentId,
      groupKind: kind,
      groupDetail: detail,
      faultHandler
    }
    nodes.push(node)
    flowStack[flowStack.length - 1]?.nodeIds.push(node.id)
    return node
  }

  // ---------------------------------------------------------------- activities
  const handleExtension = (wrapper: El, parentId?: string) => {
    const inner = kids(wrapper)[0]
    if (!inner) return
    const kind = ln(inner)
    const name = at(inner, 'name') || kind
    let node: ProcessNode | undefined

    if (kind === 'receiveEvent') {
      const es = kid(inner, 'eventSource')
      const bw = firstDesc(es, 'BWActivity')
      const typeId = bw ? at(bw, 'activityTypeID') : undefined
      if (typeId) {
        const d = describeActivityType(typeId)
        const { config, configChildren } = readBwActivityConfig(bw)
        node = addActivity({
          parentId,
          name,
          bpelElement: kind,
          activityType: typeId,
          category: d.category === 'timer' ? 'timer' : d.category,
          typeLabel: d.label,
          config,
          configChildren,
          isStarter: true,
          ...resolveRefs(config)
        })
      } else {
        node = addActivity({ parentId, name, bpelElement: kind, category: 'start', typeLabel: 'Start', isStarter: true })
      }
    } else if (kind === 'extActivity') {
      const typeId = at(inner, 'type')
      const d = describeActivityType(typeId)
      const cp = kid(inner, 'CallProcess')
      const config: Record<string, string> = {}
      let sub: string | undefined
      let spawn = false
      let dynamic: string | undefined
      if (cp) {
        Object.assign(config, attrs(cp))
        sub = at(cp, 'subProcessName') || at(cp, 'processName')
        spawn = /^(true|yes)$/i.test(at(cp, 'spawn') || '')
        for (const [k, v] of Object.entries(config)) {
          if (/override|dynamic/i.test(k) && v) dynamic = v
        }
      }
      const bw = firstDesc(inner, 'BWActivity')
      if (bw) Object.assign(config, readBwActivityConfig(bw).config)
      node = addActivity({
        parentId,
        name,
        bpelElement: kind,
        activityType: typeId,
        category: cp ? 'callprocess' : d.category,
        typeLabel: d.label,
        config,
        bindings: collectBindings(inner),
        subProcess: sub,
        spawn,
        dynamicOverride: dynamic,
        ...resolveRefs(config)
      })
      if (sub) calls.push({ fromNode: node.id, fromName: name, target: sub, spawn, dynamic })
    } else {
      // activityExtension (standard palette activity) or unknown extension
      const bw = firstDesc(inner, 'BWActivity')
      const typeId = bw ? at(bw, 'activityTypeID') : at(inner, 'type')
      const d = describeActivityType(typeId)
      const { config, configChildren } = readBwActivityConfig(bw)
      node = addActivity({
        parentId,
        name,
        bpelElement: kind,
        activityType: typeId,
        category: d.category,
        typeLabel: d.label,
        config,
        configChildren,
        bindings: collectBindings(inner),
        isStarter: looksLikeStarter(typeId) && at(inner, 'createInstance') === 'yes',
        description: at(inner, 'description'),
        ...resolveRefs(config)
      })
    }
    if (node) registerLinks(inner, node.id)
  }

  const handleBpelActivity = (el: El, parentId?: string) => {
    const kind = ln(el)
    const name = at(el, 'name') || kind
    let category: ActivityCategory = 'other'
    let typeLabel = kind
    const node: Partial<ProcessNode> = {}
    switch (kind) {
      case 'invoke': {
        const pl = plByName.get(at(el, 'partnerLink') || '')
        category = pl?.bindingType?.toLowerCase().includes('rest') ? 'rest' : pl?.bindingType?.toLowerCase().includes('soap') ? 'soap' : 'invoke'
        typeLabel = pl?.bindingType?.toLowerCase().includes('rest')
          ? 'Invoke REST'
          : pl?.bindingType?.toLowerCase().includes('soap')
            ? 'Invoke SOAP'
            : 'Invoke'
        node.partnerLink = at(el, 'partnerLink')
        node.operation = at(el, 'operation')
        if (pl?.connector) node.resourceRefs = [pl.connector]
        break
      }
      case 'reply':
        category = 'reply'
        typeLabel = at(el, 'faultName') ? 'Reply (fault)' : 'Reply'
        node.partnerLink = at(el, 'partnerLink')
        node.operation = at(el, 'operation')
        node.faultName = at(el, 'faultName')
        break
      case 'receive':
        category = at(el, 'createInstance') === 'yes' ? 'receive' : 'receive'
        typeLabel = 'Receive'
        node.isStarter = at(el, 'createInstance') === 'yes'
        node.partnerLink = at(el, 'partnerLink')
        node.operation = at(el, 'operation')
        break
      case 'throw':
        category = 'throw'
        typeLabel = 'Throw'
        node.faultName = at(el, 'faultName')
        break
      case 'rethrow':
        category = 'throw'
        typeLabel = 'Rethrow'
        break
      case 'exit':
        category = 'throw'
        typeLabel = 'Exit'
        break
      case 'assign':
        category = 'assign'
        typeLabel = 'Assign'
        break
      case 'wait':
        category = 'general'
        typeLabel = 'Wait'
        break
      case 'compensate':
      case 'compensateScope':
        category = 'general'
        typeLabel = 'Compensate'
        break
      case 'empty': {
        const ctor = at(el, 'constructor')
        if (ctor === 'onMessageStart' || ctor === 'onEventStart') {
          category = 'start'
          typeLabel = 'Start'
        } else if (ctor === 'onMessageEnd' || ctor === 'onEventEnd') {
          category = 'end'
          typeLabel = 'End'
        } else {
          category = 'empty'
          typeLabel = 'Empty'
        }
        break
      }
    }
    const n = addActivity({
      parentId,
      name,
      bpelElement: kind,
      category,
      typeLabel,
      bindings: collectBindings(el),
      ...node
    })
    const fs = flowStack[flowStack.length - 1]
    if (kind === 'empty' && fs) {
      if (category === 'start') fs.startMarker = n.id
      if (category === 'end') fs.endMarker = n.id
    }
    registerLinks(el, n.id)
  }

  // ---------------------------------------------------------------- structure
  const finishFlow = (fs: FlowScope) => {
    for (const [name, end] of fs.ends) {
      if (!end.source || !end.target) continue
      const decl = fs.links.get(name)
      let kind: EdgeKind = 'success'
      const lt = (decl?.type || '').toUpperCase()
      if (lt === 'ERROR') kind = 'error'
      else if (lt === 'SUCCESSWITHNOCONDITION' || end.condition === '##otherwise##') kind = 'otherwise'
      else if (lt === 'SUCCESSWITHCONDITION' || (end.condition && end.condition.length)) kind = 'condition'
      edges.push({
        id: `e:${name}:${end.source}:${end.target}`,
        source: end.source,
        target: end.target,
        kind,
        name,
        condition: kind === 'condition' ? end.condition : undefined,
        label: decl?.label
      })
    }
    // Implicit edges: onMessage/onEvent start marker -> roots, leaves -> end marker.
    if (fs.startMarker || fs.endMarker) {
      const inbound = new Set(edges.map((e) => e.target))
      const outbound = new Set(edges.map((e) => e.source))
      const top = fs.nodeIds.filter((id) => id !== fs.startMarker && id !== fs.endMarker)
      if (fs.startMarker)
        for (const id of top)
          if (!inbound.has(id))
            edges.push({ id: `i:${fs.startMarker}:${id}`, source: fs.startMarker, target: id, kind: 'implicit' })
      if (fs.endMarker)
        for (const id of top)
          if (!outbound.has(id))
            edges.push({ id: `i:${id}:${fs.endMarker}`, source: id, target: fs.endMarker, kind: 'implicit' })
    }
  }

  const withFlow = (flowEl: El | undefined, fn: () => void) => {
    const fs: FlowScope = { links: new Map(), ends: new Map(), nodeIds: [] }
    for (const l of kids(kid(flowEl, 'links'), 'link')) {
      const n = at(l, 'name')
      if (n) fs.links.set(n, { type: at(l, 'linkType'), label: at(l, 'label') })
    }
    flowStack.push(fs)
    fn()
    flowStack.pop()
    finishFlow(fs)
    return fs
  }

  /** Walk the children of an activity container (flow, sequence, scope body, ...). */
  const walkChildren = (container: El, parentId?: string) => {
    const children = kids(container)
    let prev: string | undefined
    const isSequence = ln(container) === 'sequence'
    for (const c of children) {
      const before = nodes.length
      walkActivity(c, parentId)
      if (isSequence) {
        const created = nodes.slice(before).find((n) => n.parentId === parentId)
        if (created) {
          if (prev) edges.push({ id: `s:${prev}:${created.id}`, source: prev, target: created.id, kind: 'implicit' })
          prev = created.id
        }
      }
    }
  }

  /** Walk the "body" of a structured container: a flow, sequence or scope wrapper. */
  const walkBody = (bodyEl: El | undefined, parentId?: string) => {
    if (!bodyEl) return
    const k = ln(bodyEl)
    if (k === 'flow') withFlow(bodyEl, () => walkChildren(bodyEl, parentId))
    else if (k === 'sequence') withFlow(undefined, () => walkChildren(bodyEl, parentId))
    else if (k === 'scope') {
      handleFaultHandlers(bodyEl, parentId)
      handleEventHandlers(bodyEl, parentId)
      const inner = kids(bodyEl).find((c) => STRUCTURE.has(ln(c)) || isActivity(c))
      if (inner && (ln(inner) === 'flow' || ln(inner) === 'sequence')) walkBody(inner, parentId)
      else if (inner) withFlow(undefined, () => walkActivity(inner, parentId))
    } else withFlow(undefined, () => walkActivity(bodyEl, parentId))
  }

  const handleFaultHandlers = (scopeEl: El, parentId?: string) => {
    const fh = kid(scopeEl, 'faultHandlers')
    if (!fh) return
    withFlow(undefined, () => {
      for (const c of kids(fh)) {
        const k = ln(c)
        if (k !== 'catch' && k !== 'catchAll') continue
        const fault = at(c, 'faultName')
        const g = addGroup(
          k === 'catchAll' ? 'catchAll' : 'catch',
          k === 'catchAll' ? 'Catch All' : `Catch ${fault ? fault.split(':').pop() : ''}`.trim(),
          parentId,
          fault || at(c, 'faultElement') || at(c, 'faultMessageType'),
          true
        )
        const body = kids(c).find((x) => STRUCTURE.has(ln(x)) || isActivity(x))
        walkBody(body, g.id)
      }
    })
  }

  const handleEventHandlers = (scopeEl: El, parentId?: string) => {
    const eh = kid(scopeEl, 'eventHandlers')
    if (!eh) return
    withFlow(undefined, () => {
      for (const c of kids(eh)) {
        const k = ln(c)
        const g = addGroup(
          k === 'onAlarm' ? 'onAlarm' : 'onEvent',
          k === 'onAlarm' ? 'On Alarm' : `On Event ${at(c, 'operation') ?? ''}`.trim(),
          parentId,
          at(c, 'partnerLink')
        )
        const body = kids(c).find((x) => STRUCTURE.has(ln(x)) || isActivity(x))
        walkBody(body, g.id)
      }
    })
  }

  const isActivity = (el: El) =>
    [
      'extensionActivity',
      'invoke',
      'reply',
      'receive',
      'throw',
      'rethrow',
      'exit',
      'assign',
      'empty',
      'wait',
      'compensate',
      'compensateScope',
      'validate'
    ].includes(ln(el))

  const walkActivity = (el: El, parentId?: string) => {
    const k = ln(el)
    switch (k) {
      case 'links':
      case 'targets':
      case 'sources':
      case 'faultHandlers':
      case 'eventHandlers':
      case 'variables':
      case 'correlationSets':
      case 'partnerLinks':
      case 'documentation':
        return
      case 'extensionActivity':
        return handleExtension(el, parentId)
      case 'flow':
      case 'sequence':
        return walkBody(el, parentId)
      case 'scope': {
        const g = addGroup('scope', at(el, 'name') || 'Group', parentId, groupHint(el))
        registerLinks(el, g.id)
        return walkBody(el, g.id)
      }
      case 'forEach': {
        const start = text(kid(el, 'startCounterValue'))
        const final = text(kid(el, 'finalCounterValue'))
        const counter = at(el, 'counterName')
        const parallel = at(el, 'parallel') === 'yes'
        const g = addGroup(
          'forEach',
          at(el, 'name') || 'Iterate',
          parentId,
          `${parallel ? 'parallel ' : ''}for $${counter ?? 'i'} = ${start || '1'} … ${final || '?'}`
        )
        registerLinks(el, g.id)
        const body = kids(el).find((c) => ['scope', 'flow', 'sequence'].includes(ln(c)))
        return walkBody(body, g.id)
      }
      case 'while':
      case 'repeatUntil': {
        const cond = text(kid(el, 'condition'))
        const g = addGroup(
          k as GroupKind,
          at(el, 'name') || (k === 'while' ? 'While' : 'Repeat'),
          parentId,
          `${k === 'while' ? 'while' : 'until'} ${cond}`
        )
        registerLinks(el, g.id)
        const body = kids(el).find((c) => c !== kid(el, 'condition') && (STRUCTURE.has(ln(c)) || isActivity(c)))
        return walkBody(body, g.id)
      }
      case 'if': {
        const g = addGroup('if', at(el, 'name') || 'If', parentId, text(kid(el, 'condition')))
        registerLinks(el, g.id)
        return withFlow(undefined, () => {
          for (const c of kids(el)) if (STRUCTURE.has(ln(c)) || isActivity(c)) walkActivity(c, g.id)
          for (const branch of [...kids(el, 'elseif'), ...kids(el, 'else')])
            for (const c of kids(branch)) if (STRUCTURE.has(ln(c)) || isActivity(c)) walkActivity(c, g.id)
        })
      }
      case 'pick': {
        const branches = [...kids(el, 'onMessage'), ...kids(el, 'onAlarm')]
        let pickGroup: string | undefined = parentId
        if (branches.length > 1) {
          const g = addGroup('pick', at(el, 'name') || 'Pick', parentId)
          registerLinks(el, g.id)
          pickGroup = g.id
        }
        withFlow(undefined, () => {
          for (const b of branches) {
            const op = at(b, 'operation')
            const pl = at(b, 'partnerLink')
            const g = addGroup(
              ln(b) === 'onAlarm' ? 'onAlarm' : 'onMessage',
              ln(b) === 'onAlarm' ? 'On Alarm' : `${op ?? 'operation'}`,
              pickGroup,
              pl ? `service ${pl}` : undefined
            )
            if (branches.length === 1) registerLinks(el, g.id)
            const body = kids(b).find((c) => STRUCTURE.has(ln(c)) || isActivity(c))
            walkBody(body, g.id)
          }
        })
        return
      }
      default:
        if (isActivity(el)) return handleBpelActivity(el, parentId)
    }
  }

  // Process body: process > scope > flow (+ faultHandlers at process level)
  const topScope = kid(root, 'scope')
  if (topScope) {
    walkBody(topScope, undefined)
  } else {
    const body = kids(root).find((c) => STRUCTURE.has(ln(c)) || isActivity(c))
    walkBody(body, undefined)
  }

  // Groups that have no children are not useful.
  const used = new Set(nodes.map((n) => n.parentId).filter(Boolean))
  const finalNodes = nodes.filter((n) => n.type === 'activity' || used.has(n.id))
  const finalIds = new Set(finalNodes.map((n) => n.id))
  const finalEdges = edges.filter((e) => finalIds.has(e.source) && finalIds.has(e.target))

  // ---------------------------------------------------------------- starter
  const callable = at(info, 'callable') === 'true'
  let starter: StarterInfo = { kind: callable ? 'callable' : 'none', label: callable ? 'Callable subprocess' : 'Process' }
  const eventStarter = finalNodes.find((n) => n.isStarter && n.category !== 'start')
  const svcPl = partnerLinks.find((p) => p.role === 'service')
  const hasPick = finalNodes.some((n) => n.groupKind === 'onMessage') || finalNodes.some((n) => n.bpelElement === 'receive' && n.isStarter)
  if (eventStarter) {
    starter = {
      kind: 'event',
      activityType: eventStarter.activityType,
      label: eventStarter.typeLabel || 'Process starter',
      detail: starterDetail(eventStarter.config)
    }
  } else if (hasPick && svcPl) {
    starter = { kind: 'service', label: `Service ${svcPl.name}`, detail: svcPl.operations.map((o) => o.name).join(', ') }
  }

  const resourceRefs = new Set<string>()
  for (const n of finalNodes) n.resourceRefs?.forEach((r) => resourceRefs.add(r))
  for (const p of properties) if (p.sharedResourceType && p.value) resourceRefs.add(p.value)

  return {
    id,
    name: dot >= 0 ? id.slice(dot + 1) : id,
    pkg: dot >= 0 ? id.slice(0, dot) : '',
    moduleId,
    file,
    relFile,
    callable,
    modifiers: at(info, 'modifiers'),
    stateless: at(info, 'stateless') === 'true',
    description: at(info, 'description') || undefined,
    createdBy: at(info, 'createdBy'),
    productVersion: at(info, 'productVersion'),
    input: at(iface, 'input') || undefined,
    output: at(iface, 'output') || undefined,
    starter,
    nodes: finalNodes,
    edges: finalEdges,
    properties,
    partnerLinks,
    calls,
    resourceRefs: [...resourceRefs],
    activityCount: finalNodes.filter((n) => n.type === 'activity').length
  }
}

function groupHint(scope: El): string | undefined {
  // BW stores the group "type" (critical section, local transaction, ...) as tibex attributes.
  const a = attrs(scope, (n) => n === 'name' || n === 'xpdlId')
  const parts = Object.entries(a).map(([k, v]) => `${k}=${v}`)
  return parts.length ? parts.join(', ') : undefined
}

function starterDetail(config?: Record<string, string>): string | undefined {
  if (!config) return undefined
  const keys = ['endpointUri', 'destination', 'destinationName', 'queue', 'topic', 'timeInterval', 'frequency', 'fileName', 'subject']
  const parts: string[] = []
  for (const k of keys) if (config[k]) parts.push(config[k])
  return parts.join(' · ') || undefined
}
