// Shared data model produced by the main-process parser and consumed by the renderer.
// Everything here must be plain JSON (it is sent over IPC).

export type ModuleKind = 'application' | 'shared' | 'unknown'

export interface BwModule {
  id: string // Bundle-SymbolicName (falls back to folder name)
  name: string
  kind: ModuleKind
  path: string // absolute folder path
  relPath: string // relative to workspace root
  version?: string
  bwVersion?: string
  edition?: string
  services: ModuleService[]
  components: { name: string; processName: string }[]
  properties: { name: string; type?: string; publicAccess?: boolean }[]
  processIds: string[]
  resourceIds: string[]
  requires: string[] // capabilities/palettes from MANIFEST Require-Capability
}

export interface ModuleService {
  name: string
  bindingType: string // e.g. rest:RestServiceBinding, soap:SoapServiceBinding
  kind: 'rest' | 'soap' | 'other'
  path?: string
  connector?: string
  processName?: string
  operations: { name: string; httpMethod?: string; nickname?: string }[]
}

export type ActivityCategory =
  | 'start'
  | 'end'
  | 'starter'
  | 'callprocess'
  | 'invoke'
  | 'reply'
  | 'receive'
  | 'throw'
  | 'empty'
  | 'log'
  | 'general'
  | 'jdbc'
  | 'http'
  | 'rest'
  | 'soap'
  | 'jms'
  | 'file'
  | 'xml'
  | 'json'
  | 'java'
  | 'mail'
  | 'ftp'
  | 'timer'
  | 'assign'
  | 'other'

export type GroupKind =
  | 'scope'
  | 'forEach'
  | 'while'
  | 'repeatUntil'
  | 'pick'
  | 'onMessage'
  | 'onEvent'
  | 'onAlarm'
  | 'catch'
  | 'catchAll'
  | 'compensation'
  | 'eventHandlers'
  | 'if'

export interface Binding {
  name: string // e.g. "inputBinding" or a part name
  expression: string // XSLT source
  mappings: MappingLine[] // simplified target <- source lines
}

export interface MappingLine {
  target: string
  source: string
  kind: 'value' | 'copy' | 'if' | 'for-each' | 'choose' | 'literal'
}

export interface ProcessNode {
  id: string
  parentId?: string // group id
  type: 'activity' | 'group'
  name: string
  // activity fields
  bpelElement?: string // localName: extActivity, activityExtension, receiveEvent, invoke, reply, throw, empty ...
  activityType?: string // e.g. bw.jdbc.JDBCQuery
  category?: ActivityCategory
  typeLabel?: string // friendly palette label
  config?: Record<string, string>
  configChildren?: { tag: string; attrs: Record<string, string> }[]
  bindings?: Binding[]
  subProcess?: string // for call process
  spawn?: boolean
  dynamicOverride?: string
  partnerLink?: string
  operation?: string
  faultName?: string
  resourceRefs?: string[] // shared resource qualified names
  propertyRefs?: string[] // process property names
  isStarter?: boolean
  description?: string
  // group fields
  groupKind?: GroupKind
  groupDetail?: string // e.g. "for $i in 1..count(...)" or condition or fault name
  faultHandler?: boolean
}

export type EdgeKind = 'success' | 'condition' | 'otherwise' | 'error' | 'implicit'

export interface ProcessEdge {
  id: string
  source: string
  target: string
  kind: EdgeKind
  name?: string
  condition?: string
  label?: string
}

export interface ProcessProperty {
  name: string
  type?: string
  value?: string
  sharedResourceType?: string
  isPrivate?: boolean
}

export interface PartnerLinkInfo {
  name: string
  role: 'service' | 'reference' | 'unknown'
  bindingType?: string
  path?: string
  connector?: string
  operations: { name: string; httpMethod?: string }[]
}

export interface StarterInfo {
  kind: 'service' | 'event' | 'callable' | 'none'
  activityType?: string
  label: string
  detail?: string
}

export interface ProcessCall {
  fromNode: string
  fromName: string
  target: string
  spawn: boolean
  dynamic?: string
}

export interface ProcessDef {
  id: string // fully qualified process name (e.g. orders.core.ProcessOrder)
  name: string // simple name
  pkg: string
  moduleId: string
  file: string // absolute path
  relFile: string
  callable: boolean
  modifiers?: string
  stateless?: boolean
  description?: string
  createdBy?: string
  productVersion?: string
  input?: string
  output?: string
  starter: StarterInfo
  nodes: ProcessNode[]
  edges: ProcessEdge[]
  properties: ProcessProperty[]
  partnerLinks: PartnerLinkInfo[]
  calls: ProcessCall[]
  resourceRefs: string[]
  activityCount: number
}

export interface SharedResource {
  id: string // qualified name e.g. orders.resources.OrdersDB
  name: string
  moduleId: string
  file: string
  relFile: string
  kind: string // file extension e.g. jdbcResource
  type?: string // xmi type e.g. jdbc:JdbcDataSource
  label: string // friendly
  details: Record<string, string>
}

export interface ParseIssue {
  file: string
  severity: 'error' | 'warning'
  message: string
}

export interface CallEdge {
  source: string
  target: string
  spawn: boolean
  count: number
  resolved: boolean
}

export interface Workspace {
  root: string
  loadedAt: number
  modules: BwModule[]
  processes: ProcessDef[]
  resources: SharedResource[]
  calls: CallEdge[]
  issues: ParseIssue[]
}
