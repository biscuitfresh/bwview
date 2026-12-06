#!/usr/bin/env node
// Generates a realistic multi-module TIBCO BusinessWorks 6.11.0 sample workspace
// under samples/workspace so BW View can be tested and demonstrated out of the box.

import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'workspace')

function write(rel, content) {
  const full = path.join(ROOT, rel)
  fs.mkdirSync(path.dirname(full), { recursive: true })
  fs.writeFileSync(full, content.trimStart(), 'utf8')
}

const escXml = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function manifest({ id, name, kind }) {
  const key = kind === 'shared' ? 'TIBCO-BW-SharedModule' : 'TIBCO-BW-ApplicationModule'
  return `Manifest-Version: 1.0
Bundle-ManifestVersion: 2
Bundle-Name: ${name} Module
Bundle-SymbolicName: ${id}
Bundle-Version: 1.0.0.qualifier
Bundle-Vendor: ACME Corp
${key}: META-INF/module.bwm
TIBCO-BW-ConfigProfile: META-INF/default.substvar
TIBCO-BW-Edition: bwe,bwcf
TIBCO-BW-Version: 6.11.0 V12 2024-11-15
Require-Capability: com.tibco.bw.model; filter:="(name=bwext)",
 com.tibco.bw.palette; filter:="(name=bw.generalactivities)",
 com.tibco.bw.palette; filter:="(name=bw.jdbc)",
 com.tibco.bw.palette; filter:="(name=bw.jms)",
 com.tibco.bw.palette; filter:="(name=bw.restjson)"
`
}

function bwm({ id, components = [], services = [], props = [] }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<sca:composite xmlns:sca="http://docs.oasis-open.org/ns/opencsa/sca/200912"
  xmlns:BW="http://tns.tibco.com/bw/model/core/bw"
  xmlns:rest="http://xsd.tns.tibco.com/bw/models/binding/rest"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  name="${id}" targetNamespace="http://tns.tibco.com/bw/composite/${id}" version="1.0.0">
  ${services
    .map(
      (s) => `<sca:service name="${s.name}" promote="${s.component}/${s.name}">
    <sca:binding xsi:type="rest:RestServiceBinding" name="RestService" path="${s.path}" connector="${s.connector}">
      ${s.ops.map((o) => `<operation operationName="${o.name}" httpMethod="${o.method}" nickname="${o.method.toLowerCase()}-${s.name}"/>`).join('\n      ')}
    </sca:binding>
  </sca:service>`
    )
    .join('\n  ')}
  ${props.map((p) => `<sca:property name="${p}" type="XMLSchema:string" publicAccess="true"/>`).join('\n  ')}
  ${components
    .map(
      (c) => `<sca:component name="${c.name}" version="1.0.0">
    <sca:implementation xsi:type="BW:BWComponentImplementation" processName="${c.process}"/>
  </sca:component>`
    )
    .join('\n  ')}
</sca:composite>
`
}

function bwp({ name, callable = true, input = '', output = '', partnerLinks = '', props = [], body }) {
  const varsXml = props
    .map(
      (p) => `<bpws:variable name="${p.name}" sca-bpel:property="yes" sca-bpel:privateProperty="true"${
        p.resType ? ` sca-bpel:sharedResourceType="${p.resType}"` : ''
      } type="xsd:string"><bpws:from><bpws:literal>${p.value}</bpws:literal></bpws:from></bpws:variable>`
    )
    .join('\n    ')

  return `<?xml version="1.0" encoding="UTF-8"?>
<bpws:process exitOnStandardFault="no" name="${name}" suppressJoinFailure="yes"
  targetNamespace="http://xmlns.acme.com/bw6/${name}"
  xmlns:bpws="http://docs.oasis-open.org/wsbpel/2.0/process/executable"
  xmlns:sca-bpel="http://docs.oasis-open.org/ns/opencsa/sca-bpel/200801"
  xmlns:tibex="http://www.tibco.com/bpel/2007/extensions"
  xmlns:bwext="http://tns.tibco.com/bw/model/core/bwext"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xmlns:xsd="http://www.w3.org/2001/XMLSchema">
  <tibex:ProcessInfo callable="${callable}" createdBy="architect" modifiers="public" productVersion="6.11.0 V12 2024-11-15" stateless="true"/>
  <tibex:ProcessInterface context="" input="${input}" output="${output}"/>
  ${partnerLinks ? `<bpws:partnerLinks>${partnerLinks}</bpws:partnerLinks>` : ''}
  <bpws:variables>
    ${varsXml}
  </bpws:variables>
  <bpws:scope name="scope">
    ${body}
  </bpws:scope>
</bpws:process>
`
}

const linkDecl = (name, type = 'SUCCESS') => `<bpws:link name="${name}" tibex:linkType="${type}"/>`
const startAct = (outLinks) => `<bpws:extensionActivity>
  <tibex:receiveEvent createInstance="yes" name="Start" variable="Start">
    <bpws:sources>${outLinks.map((l) => `<bpws:source linkName="${l}"/>`).join('')}</bpws:sources>
    <tibex:eventSource><tibex:StartEvent/></tibex:eventSource>
  </tibex:receiveEvent>
</bpws:extensionActivity>`

const endAct = (inLinks) => `<bpws:extensionActivity>
  <tibex:activityExtension name="End">
    <bpws:targets>${inLinks.map((l) => `<bpws:target linkName="${l}"/>`).join('')}</bpws:targets>
    <tibex:config><bwext:BWActivity activityTypeID="bw.internal.end"/></tibex:config>
  </tibex:activityExtension>
</bpws:extensionActivity>`

const stdAct = ({ name, typeId, inLinks = [], outLinks = [], configAttrs = {}, xslt }) => `<bpws:extensionActivity>
  <tibex:activityExtension name="${name}">
    ${inLinks.length ? `<bpws:targets>${inLinks.map((l) => `<bpws:target linkName="${l}"/>`).join('')}</bpws:targets>` : ''}
    ${
      outLinks.length
        ? `<bpws:sources>${outLinks
            .map((l) =>
              typeof l === 'string'
                ? `<bpws:source linkName="${l}"/>`
                : `<bpws:source linkName="${l.name}"><bpws:transitionCondition>${escXml(l.cond)}</bpws:transitionCondition></bpws:source>`
            )
            .join('')}</bpws:sources>`
        : ''
    }
    ${xslt ? `<tibex:inputBindings><tibex:inputBinding expression="${escXml(xslt)}"/></tibex:inputBindings>` : ''}
    <tibex:config>
      <bwext:BWActivity activityTypeID="${typeId}">
        <activityConfig><properties name="config"><value ${Object.entries(configAttrs)
          .map(([k, v]) => `${k}="${escXml(v)}"`)
          .join(' ')}/></properties></activityConfig>
      </bwext:BWActivity>
    </tibex:config>
  </tibex:activityExtension>
</bpws:extensionActivity>`

const callAct = ({ name, subProcess, spawn = false, inLinks = [], outLinks = [], xslt }) => `<bpws:extensionActivity>
  <tibex:extActivity name="${name}" type="bw.generalactivities.callprocess">
    ${inLinks.length ? `<bpws:targets>${inLinks.map((l) => `<bpws:target linkName="${l}"/>`).join('')}</bpws:targets>` : ''}
    ${
      outLinks.length
        ? `<bpws:sources>${outLinks
            .map((l) =>
              typeof l === 'string'
                ? `<bpws:source linkName="${l}"/>`
                : `<bpws:source linkName="${l.name}"><bpws:transitionCondition>${escXml(l.cond)}</bpws:transitionCondition></bpws:source>`
            )
            .join('')}</bpws:sources>`
        : ''
    }
    ${xslt ? `<tibex:inputBindings><tibex:inputBinding expression="${escXml(xslt)}"/></tibex:inputBindings>` : ''}
    <tibex:CallProcess subProcessName="${subProcess}"${spawn ? ' spawn="true"' : ''}/>
  </tibex:extActivity>
</bpws:extensionActivity>`

const simpleXslt = (rootEl, mappings) =>
  `<?xml version="1.0" encoding="UTF-8"?><xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="2.0"><xsl:template match="/"><${rootEl}>${mappings
    .map(([t, s]) => `<${t}><xsl:value-of select="${s}"/></${t}>`)
    .join('')}</${rootEl}></xsl:template></xsl:stylesheet>`

// Clean previous sample workspace
fs.rmSync(ROOT, { recursive: true, force: true })

// ============================================================================
// 1. Common.sharedmodule
// ============================================================================
write('Common.sharedmodule/META-INF/MANIFEST.MF', manifest({ id: 'Common.sharedmodule', name: 'Common', kind: 'shared' }))
write('Common.sharedmodule/META-INF/module.bwm', bwm({ id: 'Common.sharedmodule', props: ['AUDIT.LOG.LEVEL', 'DB.URL'] }))

write(
  'Common.sharedmodule/Resources/common/AuditDB.jdbcResource',
  `<?xml version="1.0" encoding="UTF-8"?>
<jndi:namedResource xmlns:jndi="http://xsd.tns.tibco.com/amf/models/sharedresource/jndi"
  xmlns:jdbc="http://xsd.tns.tibco.com/amf/models/sharedresource/jdbc"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  name="common.AuditDB" type="jdbc:JdbcDataSource">
  <jndi:configuration xsi:type="jdbc:JdbcDataSource" username="audit_svc">
    <connectionConfig xsi:type="jdbc:NonXaConnection" jdbcDriver="org.postgresql.Driver" dbURL="jdbc:postgresql://db-audit.internal:5432/audit">
      <substitutionBindings template="dbURL" propName="AUDIT.DB.URL"/>
    </connectionConfig>
  </jndi:configuration>
</jndi:namedResource>`
)

write(
  'Common.sharedmodule/Processes/common/AuditLog.bwp',
  bwp({
    name: 'common.AuditLog',
    callable: true,
    input: '{http://acme.com/common}AuditEvent',
    output: '{http://acme.com/common}Ack',
    props: [{ name: 'auditDb', value: 'common.AuditDB', resType: '{http://xsd.tns.tibco.com/amf/models/sharedresource/jdbc}JdbcDataSource' }],
    body: `<bpws:flow name="flow">
      <bpws:links>
        ${linkDecl('StartToLog')}
        ${linkDecl('LogToInsert')}
        ${linkDecl('InsertToEnd')}
      </bpws:links>
      ${startAct(['StartToLog'])}
      ${stdAct({
        name: 'WriteAppLog',
        typeId: 'bw.generalactivities.log',
        inLinks: ['StartToLog'],
        outLinks: ['LogToInsert'],
        configAttrs: { role: 'Info', suppressJobInfo: 'false' },
        xslt: simpleXslt('ActivityInput', [['message', 'concat($Start/eventType, ": ", $Start/orderId)']])
      })}
      ${stdAct({
        name: 'InsertAuditRow',
        typeId: 'bw.jdbc.update',
        inLinks: ['LogToInsert'],
        outLinks: ['InsertToEnd'],
        configAttrs: {
          sharedResourceProperty: 'auditDb',
          sqlStatement: 'INSERT INTO audit_events (order_id, event_type, payload, created_at) VALUES (?, ?, ?, NOW())',
          timeout: '15'
        },
        xslt: simpleXslt('jdbcUpdateActivityInput', [
          ['order_id', '$Start/orderId'],
          ['event_type', '$Start/eventType'],
          ['payload', '$Start/summary']
        ])
      })}
      ${endAct(['InsertToEnd'])}
    </bpws:flow>`
  })
)

write(
  'Common.sharedmodule/Processes/common/FormatError.bwp',
  bwp({
    name: 'common.FormatError',
    callable: true,
    input: '{http://acme.com/common}ErrorInput',
    output: '{http://acme.com/common}ErrorResponse',
    body: `<bpws:flow name="flow">
      <bpws:links>
        ${linkDecl('StartToLog')}
        ${linkDecl('LogToRender')}
        ${linkDecl('RenderToEnd')}
      </bpws:links>
      ${startAct(['StartToLog'])}
      ${stdAct({
        name: 'LogError',
        typeId: 'bw.generalactivities.log',
        inLinks: ['StartToLog'],
        outLinks: ['LogToRender'],
        configAttrs: { role: 'Error' }
      })}
      ${stdAct({
        name: 'RenderErrorJSON',
        typeId: 'bw.restjson.JsonRender',
        inLinks: ['LogToRender'],
        outLinks: ['RenderToEnd'],
        xslt: simpleXslt('ErrorPayload', [
          ['code', '$Start/faultCode'],
          ['message', '$Start/faultMessage'],
          ['correlationId', '$_processContext/JobId']
        ])
      })}
      ${endAct(['RenderToEnd'])}
    </bpws:flow>`
  })
)

// ============================================================================
// 2. OrderManagement.module
// ============================================================================
write('OrderManagement.module/META-INF/MANIFEST.MF', manifest({ id: 'OrderManagement.module', name: 'OrderManagement', kind: 'application' }))
write(
  'OrderManagement.module/META-INF/module.bwm',
  bwm({
    id: 'OrderManagement.module',
    components: [{ name: 'ComponentOrderApi', process: 'orders.api.OrderService' }],
    services: [
      {
        name: 'orders',
        component: 'ComponentOrderApi',
        path: '/api/v1/orders',
        connector: 'orders.HttpOrdersConnector',
        ops: [{ name: 'createOrder', method: 'POST' }]
      }
    ],
    props: ['ORDERS.DB.URL', 'PAYMENT.GATEWAY.HOST']
  })
)

write(
  'OrderManagement.module/Resources/orders/OrdersDB.jdbcResource',
  `<?xml version="1.0" encoding="UTF-8"?>
<jndi:namedResource xmlns:jndi="http://xsd.tns.tibco.com/amf/models/sharedresource/jndi"
  xmlns:jdbc="http://xsd.tns.tibco.com/amf/models/sharedresource/jdbc"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  name="orders.OrdersDB" type="jdbc:JdbcDataSource">
  <jndi:configuration xsi:type="jdbc:JdbcDataSource" username="orders_app">
    <connectionConfig xsi:type="jdbc:NonXaConnection" jdbcDriver="org.postgresql.Driver" dbURL="jdbc:postgresql://orders-pg.internal:5432/orders">
      <substitutionBindings template="dbURL" propName="ORDERS.DB.URL"/>
    </connectionConfig>
  </jndi:configuration>
</jndi:namedResource>`
)

write(
  'OrderManagement.module/Resources/orders/HttpOrdersConnector.httpConnResource',
  `<?xml version="1.0" encoding="UTF-8"?>
<jndi:namedResource xmlns:jndi="http://xsd.tns.tibco.com/amf/models/sharedresource/jndi"
  xmlns:httpconnector="http://xsd.tns.tibco.com/bw/models/sharedresource/httpconnector"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  name="orders.HttpOrdersConnector" type="httpconnector:HttpConnectorConfiguration">
  <jndi:configuration xsi:type="httpconnector:HttpConnectorConfiguration" host="0.0.0.0" port="8080"/>
</jndi:namedResource>`
)

write(
  'OrderManagement.module/Resources/orders/PaymentClient.httpClientResource',
  `<?xml version="1.0" encoding="UTF-8"?>
<jndi:namedResource xmlns:jndi="http://xsd.tns.tibco.com/amf/models/sharedresource/jndi"
  xmlns:httpclient="http://xsd.tns.tibco.com/bw/models/sharedresource/httpclient"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  name="orders.PaymentClient" type="httpclient:HttpClientConfiguration">
  <jndi:configuration xsi:type="httpclient:HttpClientConfiguration" host="payments.acme.internal" port="8443" timeout="10000">
    <substitutionBindings template="host" propName="PAYMENT.GATEWAY.HOST"/>
  </jndi:configuration>
</jndi:namedResource>`
)

write(
  'OrderManagement.module/Resources/orders/OrderEventsJMS.jmsConnResource',
  `<?xml version="1.0" encoding="UTF-8"?>
<jndi:namedResource xmlns:jndi="http://xsd.tns.tibco.com/amf/models/sharedresource/jndi"
  xmlns:jms="http://xsd.tns.tibco.com/bw/models/sharedresource/jms"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  name="orders.OrderEventsJMS" type="jms:JMSConnectionFactoryConfiguration">
  <jndi:configuration xsi:type="jms:JMSConnectionFactoryConfiguration" providerURL="tcp://ems-broker.internal:7222"/>
</jndi:namedResource>`
)

// Main REST Service Process
write(
  'OrderManagement.module/Processes/orders/api/OrderService.bwp',
  bwp({
    name: 'orders.api.OrderService',
    callable: false,
    partnerLinks: `<bpws:partnerLink myRole="use" name="orders" sca-bpel:service="orders"/>`,
    body: `<bpws:flow name="flow">
      <bpws:pick createInstance="yes" name="pick">
        <bpws:onMessage operation="createOrder" partnerLink="orders">
          <bpws:scope name="createOrderScope">
            <bpws:faultHandlers>
              <bpws:catchAll name="CatchAll">
                <bpws:flow name="faultFlow">
                  <bpws:links>${linkDecl('FmtToFaultReply')}</bpws:links>
                  ${callAct({
                    name: 'FormatError',
                    subProcess: 'common.FormatError',
                    outLinks: ['FmtToFaultReply'],
                    xslt: simpleXslt('ErrorInput', [
                      ['faultCode', '$_error/MsgCode'],
                      ['faultMessage', '$_error/Msg']
                    ])
                  })}
                  <bpws:reply faultName="clientFault" name="ReplyFault" operation="createOrder" partnerLink="orders">
                    <bpws:targets><bpws:target linkName="FmtToFaultReply"/></bpws:targets>
                  </bpws:reply>
                </bpws:flow>
              </bpws:catchAll>
            </bpws:faultHandlers>
            <bpws:flow name="opFlow">
              <bpws:links>
                ${linkDecl('ParseToValidate')}
                ${linkDecl('ValidateToProcess', 'SUCCESSWITHCONDITION')}
                ${linkDecl('ValidateToReject', 'SUCCESSWITHNOCONDITION')}
                ${linkDecl('ProcessToAudit')}
                ${linkDecl('AuditToReply')}
              </bpws:links>
              <bpws:empty name="OnMessageStart" tibex:constructor="onMessageStart"/>
              <bpws:empty name="OnMessageEnd" tibex:constructor="onMessageEnd"/>
              ${stdAct({
                name: 'ParseOrderJSON',
                typeId: 'bw.restjson.JsonParser',
                outLinks: ['ParseToValidate']
              })}
              ${callAct({
                name: 'ValidateOrder',
                subProcess: 'orders.core.ValidateOrder',
                inLinks: ['ParseToValidate'],
                outLinks: [
                  { name: 'ValidateToProcess', cond: '$ValidateOrder/isValid = true()' },
                  { name: 'ValidateToReject', cond: '##otherwise##' }
                ],
                xslt: simpleXslt('ValidateInput', [
                  ['customerId', '$ParseOrderJSON/customerId'],
                  ['totalAmount', '$ParseOrderJSON/total'],
                  ['itemCount', 'count($ParseOrderJSON/items)']
                ])
              })}
              ${callAct({
                name: 'ProcessOrder',
                subProcess: 'orders.core.ProcessOrder',
                inLinks: ['ValidateToProcess'],
                outLinks: ['ProcessToAudit'],
                xslt: simpleXslt('ProcessOrderInput', [
                  ['orderId', '$ValidateOrder/orderId'],
                  ['customerId', '$ParseOrderJSON/customerId'],
                  ['amount', '$ParseOrderJSON/total']
                ])
              })}
              ${callAct({
                name: 'AuditSuccess',
                subProcess: 'common.AuditLog',
                spawn: true,
                inLinks: ['ProcessToAudit'],
                outLinks: ['AuditToReply'],
                xslt: simpleXslt('AuditEvent', [
                  ['orderId', '$ProcessOrder/orderId'],
                  ['eventType', '"ORDER_CREATED"'],
                  ['summary', '$ProcessOrder/status']
                ])
              })}
              <bpws:reply name="ReplyOrderCreated" operation="createOrder" partnerLink="orders">
                <bpws:targets><bpws:target linkName="AuditToReply"/></bpws:targets>
              </bpws:reply>
              <bpws:throw faultName="ns:ValidationFault" name="ThrowInvalidOrder">
                <bpws:targets><bpws:target linkName="ValidateToReject"/></bpws:targets>
              </bpws:throw>
            </bpws:flow>
          </bpws:scope>
        </bpws:onMessage>
      </bpws:pick>
    </bpws:flow>`
  })
)

// ValidateOrder
write(
  'OrderManagement.module/Processes/orders/core/ValidateOrder.bwp',
  bwp({
    name: 'orders.core.ValidateOrder',
    callable: true,
    input: '{http://acme.com/orders}ValidateInput',
    output: '{http://acme.com/orders}ValidateOutput',
    props: [{ name: 'ordersDb', value: 'orders.OrdersDB', resType: '{http://xsd.tns.tibco.com/amf/models/sharedresource/jdbc}JdbcDataSource' }],
    body: `<bpws:flow name="flow">
      <bpws:links>
        ${linkDecl('StartToCust')}
        ${linkDecl('CustToMapper')}
        ${linkDecl('MapperToEnd')}
      </bpws:links>
      ${startAct(['StartToCust'])}
      ${stdAct({
        name: 'LookupCustomer',
        typeId: 'bw.jdbc.JDBCQuery',
        inLinks: ['StartToCust'],
        outLinks: ['CustToMapper'],
        configAttrs: {
          sharedResourceProperty: 'ordersDb',
          sqlStatement: 'SELECT customer_id, credit_limit, status FROM customers WHERE customer_id = ?',
          timeout: '10',
          maxRows: '1'
        },
        xslt: simpleXslt('jdbcQueryActivityInput', [['customer_id', '$Start/customerId']])
      })}
      ${stdAct({
        name: 'EvaluateRules',
        typeId: 'bw.generalactivities.mapper',
        inLinks: ['CustToMapper'],
        outLinks: ['MapperToEnd'],
        xslt: simpleXslt('ValidationResult', [
          ['isValid', "$LookupCustomer/Record[1]/status = 'ACTIVE' and $Start/totalAmount <= $LookupCustomer/Record[1]/credit_limit"],
          ['orderId', 'concat("ORD-", current-dateTime())']
        ])
      })}
      ${endAct(['MapperToEnd'])}
    </bpws:flow>`
  })
)

// ProcessOrder (with forEach loop + catchAll + cross-module calls + unresolved legacy call)
write(
  'OrderManagement.module/Processes/orders/core/ProcessOrder.bwp',
  bwp({
    name: 'orders.core.ProcessOrder',
    callable: true,
    input: '{http://acme.com/orders}ProcessOrderInput',
    output: '{http://acme.com/orders}ProcessOrderOutput',
    props: [
      { name: 'ordersDb', value: 'orders.OrdersDB', resType: '{http://xsd.tns.tibco.com/amf/models/sharedresource/jdbc}JdbcDataSource' },
      { name: 'jmsConn', value: 'orders.OrderEventsJMS', resType: '{http://xsd.tns.tibco.com/bw/models/sharedresource/jms}JMSConnectionFactoryConfiguration' }
    ],
    body: `<bpws:faultHandlers>
      <bpws:catchAll name="HandleOrderFailure">
        <bpws:flow name="errFlow">
          <bpws:links>${linkDecl('AuditFailToRethrow')}</bpws:links>
          ${callAct({
            name: 'AuditFailure',
            subProcess: 'common.AuditLog',
            outLinks: ['AuditFailToRethrow']
          })}
          <bpws:rethrow name="RethrowFault">
            <bpws:targets><bpws:target linkName="AuditFailToRethrow"/></bpws:targets>
          </bpws:rethrow>
        </bpws:flow>
      </bpws:catchAll>
    </bpws:faultHandlers>
    <bpws:flow name="flow">
      <bpws:links>
        ${linkDecl('StartToInsert')}
        ${linkDecl('InsertToLoop')}
        ${linkDecl('LoopToCharge')}
        ${linkDecl('ChargeToPublish')}
        ${linkDecl('PublishToArchive', 'SUCCESSWITHCONDITION')}
        ${linkDecl('PublishToEnd', 'SUCCESSWITHNOCONDITION')}
        ${linkDecl('ArchiveToEnd')}
      </bpws:links>
      ${startAct(['StartToInsert'])}
      ${stdAct({
        name: 'InsertOrderHeader',
        typeId: 'bw.jdbc.update',
        inLinks: ['StartToInsert'],
        outLinks: ['InsertToLoop'],
        configAttrs: {
          sharedResourceProperty: 'ordersDb',
          sqlStatement: 'INSERT INTO orders (order_id, customer_id, total_amount, status) VALUES (?, ?, ?, ?)',
          timeout: '15'
        }
      })}
      <bpws:forEach counterName="itemIdx" name="ReserveEachItem" parallel="no">
        <bpws:targets><bpws:target linkName="InsertToLoop"/></bpws:targets>
        <bpws:sources><bpws:source linkName="LoopToCharge"/></bpws:sources>
        <bpws:startCounterValue>1</bpws:startCounterValue>
        <bpws:finalCounterValue>count($Start/items)</bpws:finalCounterValue>
        <bpws:scope name="loopScope">
          <bpws:flow name="loopFlow">
            <bpws:links>${linkDecl('ReserveToLog')}</bpws:links>
            ${callAct({
              name: 'ReserveInventory',
              subProcess: 'fulfillment.ReserveInventory',
              outLinks: ['ReserveToLog'],
              xslt: simpleXslt('ReserveRequest', [
                ['sku', '$Start/items[$itemIdx]/sku'],
                ['qty', '$Start/items[$itemIdx]/quantity']
              ])
            })}
            ${stdAct({
              name: 'LogReservation',
              typeId: 'bw.generalactivities.log',
              inLinks: ['ReserveToLog'],
              configAttrs: { role: 'Debug' }
            })}
          </bpws:flow>
        </bpws:scope>
      </bpws:forEach>
      ${callAct({
        name: 'ChargePayment',
        subProcess: 'orders.payment.ChargePayment',
        inLinks: ['LoopToCharge'],
        outLinks: ['ChargeToPublish']
      })}
      ${stdAct({
        name: 'PublishOrderEvent',
        typeId: 'bw.jms.send',
        inLinks: ['ChargeToPublish'],
        outLinks: [
          { name: 'PublishToArchive', cond: '$Start/amount > 10000' },
          { name: 'PublishToEnd', cond: '##otherwise##' }
        ],
        configAttrs: {
          sharedResourceProperty: 'jmsConn',
          destinationName: 'acme.orders.created'
        }
      })}
      ${callAct({
        name: 'ArchiveHighValue',
        subProcess: 'orders.legacy.ArchiveOrder',
        inLinks: ['PublishToArchive'],
        outLinks: ['ArchiveToEnd']
      })}
      ${endAct(['PublishToEnd', 'ArchiveToEnd'])}
    </bpws:flow>`
  })
)

// ChargePayment
write(
  'OrderManagement.module/Processes/orders/payment/ChargePayment.bwp',
  bwp({
    name: 'orders.payment.ChargePayment',
    callable: true,
    input: '{http://acme.com/payment}ChargeRequest',
    output: '{http://acme.com/payment}ChargeReceipt',
    props: [{ name: 'payClient', value: 'orders.PaymentClient', resType: '{http://xsd.tns.tibco.com/bw/models/sharedresource/httpclient}HttpClientConfiguration' }],
    body: `<bpws:flow name="flow">
      <bpws:links>
        ${linkDecl('StartToRender')}
        ${linkDecl('RenderToHttp')}
        ${linkDecl('HttpToParse')}
        ${linkDecl('ParseToAudit')}
        ${linkDecl('AuditToEnd')}
      </bpws:links>
      ${startAct(['StartToRender'])}
      ${stdAct({
        name: 'RenderChargeJSON',
        typeId: 'bw.restjson.JsonRender',
        inLinks: ['StartToRender'],
        outLinks: ['RenderToHttp']
      })}
      ${stdAct({
        name: 'PostPaymentGateway',
        typeId: 'bw.http.sendHTTPRequest',
        inLinks: ['RenderToHttp'],
        outLinks: ['HttpToParse'],
        configAttrs: {
          sharedResourceProperty: 'payClient',
          endpointUri: '/v2/charges',
          method: 'POST'
        }
      })}
      ${stdAct({
        name: 'ParseReceipt',
        typeId: 'bw.restjson.JsonParser',
        inLinks: ['HttpToParse'],
        outLinks: ['ParseToAudit']
      })}
      ${callAct({
        name: 'AuditPayment',
        subProcess: 'common.AuditLog',
        inLinks: ['ParseToAudit'],
        outLinks: ['AuditToEnd']
      })}
      ${endAct(['AuditToEnd'])}
    </bpws:flow>`
  })
)

// Unreferenced helper subprocess (to demonstrate Architecture Insights)
write(
  'OrderManagement.module/Processes/orders/core/CancelOrderDraft.bwp',
  bwp({
    name: 'orders.core.CancelOrderDraft',
    callable: true,
    body: `<bpws:flow name="flow">
      <bpws:links>${linkDecl('StartToLog')}${linkDecl('LogToEnd')}</bpws:links>
      ${startAct(['StartToLog'])}
      ${stdAct({ name: 'LogCancel', typeId: 'bw.generalactivities.log', inLinks: ['StartToLog'], outLinks: ['LogToEnd'], configAttrs: { role: 'Warn' } })}
      ${endAct(['LogToEnd'])}
    </bpws:flow>`
  })
)

// ============================================================================
// 3. Fulfillment.module
// ============================================================================
write('Fulfillment.module/META-INF/MANIFEST.MF', manifest({ id: 'Fulfillment.module', name: 'Fulfillment', kind: 'application' }))
write('Fulfillment.module/META-INF/module.bwm', bwm({ id: 'Fulfillment.module', props: ['WAREHOUSE.DB.URL'] }))

write(
  'Fulfillment.module/Resources/fulfillment/WarehouseDB.jdbcResource',
  `<?xml version="1.0" encoding="UTF-8"?>
<jndi:namedResource xmlns:jndi="http://xsd.tns.tibco.com/amf/models/sharedresource/jndi"
  xmlns:jdbc="http://xsd.tns.tibco.com/amf/models/sharedresource/jdbc"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  name="fulfillment.WarehouseDB" type="jdbc:JdbcDataSource">
  <jndi:configuration xsi:type="jdbc:JdbcDataSource" username="warehouse_svc">
    <connectionConfig xsi:type="jdbc:NonXaConnection" jdbcDriver="org.postgresql.Driver" dbURL="jdbc:postgresql://warehouse-pg.internal:5432/wms"/>
  </jndi:configuration>
</jndi:namedResource>`
)

write(
  'Fulfillment.module/Processes/fulfillment/ReserveInventory.bwp',
  bwp({
    name: 'fulfillment.ReserveInventory',
    callable: true,
    input: '{http://acme.com/fulfillment}ReserveRequest',
    output: '{http://acme.com/fulfillment}ReserveResult',
    props: [{ name: 'wmsDb', value: 'fulfillment.WarehouseDB', resType: '{http://xsd.tns.tibco.com/amf/models/sharedresource/jdbc}JdbcDataSource' }],
    body: `<bpws:flow name="flow">
      <bpws:links>
        ${linkDecl('StartToCheck')}
        ${linkDecl('CheckToUpdate', 'SUCCESSWITHCONDITION')}
        ${linkDecl('CheckToThrow', 'SUCCESSWITHNOCONDITION')}
        ${linkDecl('UpdateToEnd')}
      </bpws:links>
      ${startAct(['StartToCheck'])}
      ${stdAct({
        name: 'CheckStockLevel',
        typeId: 'bw.jdbc.JDBCQuery',
        inLinks: ['StartToCheck'],
        outLinks: [
          { name: 'CheckToUpdate', cond: '$CheckStockLevel/Record[1]/available >= $Start/qty' },
          { name: 'CheckToThrow', cond: '##otherwise##' }
        ],
        configAttrs: {
          sharedResourceProperty: 'wmsDb',
          sqlStatement: 'SELECT sku, available FROM inventory WHERE sku = ? FOR UPDATE'
        }
      })}
      ${stdAct({
        name: 'DecrementStock',
        typeId: 'bw.jdbc.update',
        inLinks: ['CheckToUpdate'],
        outLinks: ['UpdateToEnd'],
        configAttrs: {
          sharedResourceProperty: 'wmsDb',
          sqlStatement: 'UPDATE inventory SET available = available - ? WHERE sku = ?'
        }
      })}
      <bpws:throw faultName="ns:OutOfStockFault" name="ThrowOutOfStock">
        <bpws:targets><bpws:target linkName="CheckToThrow"/></bpws:targets>
      </bpws:throw>
      ${endAct(['UpdateToEnd'])}
    </bpws:flow>`
  })
)

write(
  'Fulfillment.module/Processes/fulfillment/OrderEventSubscriber.bwp',
  bwp({
    name: 'fulfillment.OrderEventSubscriber',
    callable: false,
    props: [{ name: 'jmsConn', value: 'orders.OrderEventsJMS', resType: '{http://xsd.tns.tibco.com/bw/models/sharedresource/jms}JMSConnectionFactoryConfiguration' }],
    body: `<bpws:flow name="flow">
      <bpws:links>
        ${linkDecl('RecvToDispatch')}
        ${linkDecl('DispatchToAudit')}
      </bpws:links>
      <bpws:extensionActivity>
        <tibex:receiveEvent createInstance="yes" name="ReceiveOrderEvent" variable="ReceiveOrderEvent">
          <bpws:sources><bpws:source linkName="RecvToDispatch"/></bpws:sources>
          <tibex:eventSource>
            <bwext:BWActivity activityTypeID="bw.jms.receive">
              <activityConfig><properties name="config"><value sharedResourceProperty="jmsConn" destinationName="acme.orders.created"/></properties></activityConfig>
            </bwext:BWActivity>
          </tibex:eventSource>
        </tibex:receiveEvent>
      </bpws:extensionActivity>
      ${callAct({
        name: 'DispatchShipment',
        subProcess: 'fulfillment.DispatchShipment',
        inLinks: ['RecvToDispatch'],
        outLinks: ['DispatchToAudit']
      })}
      ${callAct({
        name: 'AuditDispatched',
        subProcess: 'common.AuditLog',
        inLinks: ['DispatchToAudit']
      })}
    </bpws:flow>`
  })
)

write(
  'Fulfillment.module/Processes/fulfillment/DispatchShipment.bwp',
  bwp({
    name: 'fulfillment.DispatchShipment',
    callable: true,
    props: [{ name: 'wmsDb', value: 'fulfillment.WarehouseDB', resType: '{http://xsd.tns.tibco.com/amf/models/sharedresource/jdbc}JdbcDataSource' }],
    body: `<bpws:flow name="flow">
      <bpws:links>${linkDecl('StartToCreate')}${linkDecl('CreateToEnd')}</bpws:links>
      ${startAct(['StartToCreate'])}
      ${stdAct({
        name: 'CreateShipmentTicket',
        typeId: 'bw.jdbc.update',
        inLinks: ['StartToCreate'],
        outLinks: ['CreateToEnd'],
        configAttrs: {
          sharedResourceProperty: 'wmsDb',
          sqlStatement: 'INSERT INTO shipments (order_id, carrier, status) VALUES (?, ?, ?)'
        }
      })}
      ${endAct(['CreateToEnd'])}
    </bpws:flow>`
  })
)

write(
  'Fulfillment.module/Processes/fulfillment/NightlyReconcile.bwp',
  bwp({
    name: 'fulfillment.NightlyReconcile',
    callable: false,
    props: [{ name: 'wmsDb', value: 'fulfillment.WarehouseDB', resType: '{http://xsd.tns.tibco.com/amf/models/sharedresource/jdbc}JdbcDataSource' }],
    body: `<bpws:flow name="flow">
      <bpws:links>${linkDecl('TimerToQuery')}${linkDecl('QueryToAudit')}</bpws:links>
      <bpws:extensionActivity>
        <tibex:receiveEvent createInstance="yes" name="MidnightTimer" variable="MidnightTimer">
          <bpws:sources><bpws:source linkName="TimerToQuery"/></bpws:sources>
          <tibex:eventSource>
            <bwext:BWActivity activityTypeID="bw.generalactivities.timer">
              <activityConfig><properties name="config"><value timeInterval="24h"/></properties></activityConfig>
            </bwext:BWActivity>
          </tibex:eventSource>
        </tibex:receiveEvent>
      </bpws:extensionActivity>
      ${stdAct({
        name: 'FindPendingShipments',
        typeId: 'bw.jdbc.JDBCQuery',
        inLinks: ['TimerToQuery'],
        outLinks: ['QueryToAudit'],
        configAttrs: {
          sharedResourceProperty: 'wmsDb',
          sqlStatement: 'SELECT order_id, created_at FROM shipments WHERE status = \'PENDING\''
        }
      })}
      ${callAct({
        name: 'AuditReconcile',
        subProcess: 'common.AuditLog',
        inLinks: ['QueryToAudit']
      })}
    </bpws:flow>`
  })
)

console.log('Generated sample BW 6.11 workspace at', ROOT)
