import type { ActivityCategory } from '../../shared/model'

// Friendly names for the BW 6.x palette. Anything not listed falls back to a
// heuristic based on the activity type id (bw.<palette>.<Activity>).
const KNOWN: Record<string, [string, ActivityCategory]> = {
  'bw.internal.end': ['End', 'end'],
  'bw.generalactivities.log': ['Log', 'log'],
  'bw.generalactivities.timer': ['Timer', 'timer'],
  'bw.generalactivities.sleep': ['Sleep', 'general'],
  'bw.generalactivities.mapper': ['Mapper', 'assign'],
  'bw.generalactivities.callprocess': ['Call Process', 'callprocess'],
  'bw.generalactivities.checkpoint': ['Checkpoint', 'general'],
  'bw.generalactivities.confirm': ['Confirm', 'general'],
  'bw.generalactivities.generateerror': ['Generate Error', 'throw'],
  'bw.generalactivities.getsharedvariable': ['Get Shared Variable', 'general'],
  'bw.generalactivities.setsharedvariable': ['Set Shared Variable', 'general'],
  'bw.generalactivities.notify': ['Notify', 'general'],
  'bw.generalactivities.receivenotification': ['Receive Notification', 'starter'],
  'bw.generalactivities.waitfornotification': ['Wait For Notification', 'general'],
  'bw.generalactivities.externalcommand': ['External Command', 'general'],
  'bw.generalactivities.inspector': ['Inspector', 'log'],
  'bw.generalactivities.getcontext': ['Get Context', 'general'],
  'bw.generalactivities.setcontext': ['Set Context', 'general'],
  'bw.generalactivities.onstartup': ['OnStartup', 'starter'],
  'bw.generalactivities.onshutdown': ['OnShutdown', 'starter'],
  'bw.jdbc.JDBCQuery': ['JDBC Query', 'jdbc'],
  'bw.jdbc.update': ['JDBC Update', 'jdbc'],
  'bw.jdbc.JDBCCall': ['JDBC Call Procedure', 'jdbc'],
  'bw.jdbc.SQLDirect': ['SQL Direct', 'jdbc'],
  'bw.jdbc.getconnection': ['JDBC Get Connection', 'jdbc'],
  'bw.http.HTTPReceiver': ['HTTP Receiver', 'http'],
  'bw.http.sendHTTPRequest': ['Send HTTP Request', 'http'],
  'bw.http.sendHTTPResponse': ['Send HTTP Response', 'http'],
  'bw.http.waitForHTTPRequest': ['Wait for HTTP Request', 'http'],
  'bw.restjson.JsonParser': ['Parse JSON', 'json'],
  'bw.restjson.JsonRender': ['Render JSON', 'json'],
  'bw.restjson.rest.invoke': ['Invoke REST API', 'rest'],
  'bw.restjson.transformjson': ['Transform JSON', 'json'],
  'bw.jms.receive': ['JMS Receive Message', 'jms'],
  'bw.jms.send': ['JMS Send Message', 'jms'],
  'bw.jms.requestreply': ['JMS Request Reply', 'jms'],
  'bw.jms.getmsg': ['Get JMS Queue Message', 'jms'],
  'bw.jms.reply': ['Reply To JMS Message', 'jms'],
  'bw.jms.signalin': ['Wait for JMS Request', 'jms'],
  'bw.file.write': ['Write File', 'file'],
  'bw.file.read': ['Read File', 'file'],
  'bw.file.create': ['Create File', 'file'],
  'bw.file.remove': ['Remove File', 'file'],
  'bw.file.rename': ['Rename File', 'file'],
  'bw.file.copy': ['Copy File', 'file'],
  'bw.file.listfiles': ['List Files', 'file'],
  'bw.file.wait': ['Wait for File Change', 'file'],
  'bw.file.filepoller': ['File Poller', 'file'],
  'bw.xml.renderxml': ['Render XML', 'xml'],
  'bw.xml.parsexml': ['Parse XML', 'xml'],
  'bw.xml.transformxml': ['Transform XML', 'xml'],
  'bw.java.javaInvoke': ['Invoke Java Method', 'java'],
  'bw.java.javaprocessstarter': ['Java Process Starter', 'java'],
  'bw.java.xmltojava': ['XML To Java', 'java'],
  'bw.java.javatoxml': ['Java To XML', 'java'],
  'bw.mail.sendmail': ['Send Mail', 'mail'],
  'bw.mail.receivemail': ['Receive Mail', 'mail'],
  'bw.ftp.connect': ['FTP Connect', 'ftp'],
  'bw.ftp.get': ['FTP Get', 'ftp'],
  'bw.ftp.put': ['FTP Put', 'ftp']
}

const PALETTE_CATEGORY: Record<string, ActivityCategory> = {
  jdbc: 'jdbc',
  http: 'http',
  restjson: 'rest',
  rest: 'rest',
  jms: 'jms',
  file: 'file',
  xml: 'xml',
  java: 'java',
  mail: 'mail',
  ftp: 'ftp',
  soap: 'soap',
  generalactivities: 'general',
  internal: 'general'
}

const STARTER_HINTS = /receive|listener|poller|starter|subscriber|timer|onstartup|onshutdown|HTTPReceiver|signalin/i

function humanize(s: string): string {
  return s
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim()
}

export function describeActivityType(typeId: string | undefined): { label: string; category: ActivityCategory } {
  if (!typeId) return { label: 'Activity', category: 'other' }
  const k = KNOWN[typeId]
  if (k) return { label: k[0], category: k[1] }
  const parts = typeId.split('.')
  const palette = parts.length >= 3 ? parts[1] : parts[0]
  const last = parts[parts.length - 1]
  let category: ActivityCategory = PALETTE_CATEGORY[palette] ?? 'other'
  if (/log/i.test(last) && category === 'general') category = 'log'
  return { label: humanize(last), category }
}

export function looksLikeStarter(typeId: string | undefined): boolean {
  return !!typeId && STARTER_HINTS.test(typeId)
}
