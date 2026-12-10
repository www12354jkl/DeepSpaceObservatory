export type MarsProjectId = 'pulseim' | 'onegate' | 'complianceagent';
export type MarsTargetId = 'terminal' | MarsProjectId | 'shuttle';

export interface MarsTopologyNode {
  id: string;
  label: string;
  sub: string;
  x: number;
  y: number;
  mobile: readonly [x: number, y: number];
  desc: string;
}

export interface MarsTopologyEdge {
  from: string;
  to: string;
  kind: 'primary' | 'async';
}

export interface MarsProject {
  id: MarsProjectId;
  name: string;
  station: string;
  summary: string;
  stack: string;
  highlight: string;
  channel: string;
  accent: string;
  points: readonly string[];
  topology: {
    summary: string;
    nodes: readonly MarsTopologyNode[];
    edges: readonly MarsTopologyEdge[];
  };
  telemetry: readonly string[];
  previewImage?: string;
  github?: string;
}

export const MARS_PROJECTS: readonly MarsProject[] = [
  {
    id: 'pulseim',
    name: 'PulseIM',
    station: 'Communications dish',
    summary: '面向网页和桌面端的分布式即时通信系统，支持实时聊天和在线状态同步。',
    stack: 'Vue · Electron · Netty · Kafka · Dubbo',
    highlight: '多实例通过消息广播把消息送到用户所在的连接，客户端还能复用同一套界面。',
    channel: 'CH-01 · DISH UPLINK',
    accent: '#ffb88c',
    points: ['网页和 Electron 共用 Vue 界面，复用会话与消息交互。', 'Netty 管理实时连接，Kafka 广播消息，Dubbo 协同实例路由。', '消息由持有目标连接的实例推送给客户端。'],
    topology: {
      summary: '客户端接入 Netty，消息广播后由目标连接所在实例推送。',
      nodes: [
        { id: 'client', label: 'Web / Electron', sub: '客户端', x: 73, y: 71, mobile: [160, 46], desc: '网页端和 Electron 桌面端复用 Vue 界面，收发会话消息。' },
        { id: 'netty', label: 'Netty 网关', sub: '实时连接', x: 220, y: 71, mobile: [160, 140], desc: '维护客户端长连接，接收消息并将消息写回连接。' },
        { id: 'kafka', label: 'Kafka 广播', sub: '消息分发', x: 367, y: 71, mobile: [77, 237], desc: '把消息广播给各实例，支持跨实例消息交付。' },
        { id: 'dubbo', label: 'Dubbo', sub: '服务路由', x: 220, y: 185, mobile: [243, 237], desc: '提供实例间的服务调用，配合连接路由查找目标实例。' },
        { id: 'push', label: '多实例推送', sub: '连接交付', x: 367, y: 185, mobile: [160, 334], desc: '由持有目标连接的实例把消息推送给在线客户端。' },
      ],
      edges: [
        { from: 'client', to: 'netty', kind: 'primary' }, { from: 'netty', to: 'client', kind: 'primary' },
        { from: 'netty', to: 'kafka', kind: 'async' }, { from: 'kafka', to: 'push', kind: 'async' },
        { from: 'netty', to: 'dubbo', kind: 'primary' }, { from: 'dubbo', to: 'push', kind: 'primary' },
      ],
    },
    telemetry: ['[NETTY] 维护双向会话连接', '[KAFKA] 广播跨实例消息', '[CLIENT] 复用会话界面'],
    github: 'https://github.com/www12354jkl/PulseIM',
  },
  {
    id: 'onegate',
    name: 'OneGate',
    station: 'Signal relay',
    summary: '统一接入 AI 模型的流量网关，处理请求转发、用量统计和 Token 计费。',
    stack: 'Java · Dubbo · Redis · RabbitMQ',
    highlight: '记录请求的 Token 用量，再异步处理结算，便于把计费和请求路径拆开。',
    channel: 'CH-02 · RELAY NODE',
    accent: '#ffc48c',
    points: ['网关统一接入模型，转发请求与响应。', 'Redis 记录用量，请求路径与异步计费结算分开。', 'RabbitMQ 承载结算任务，由后台消费。'],
    topology: {
      summary: '模型请求走主链路，用量记录与计费结算走异步支路。',
      nodes: [
        { id: 'client', label: 'Client', sub: '模型调用方', x: 73, y: 49, mobile: [160, 46], desc: '通过统一入口提交模型请求和读取响应。' },
        { id: 'gateway', label: 'Gateway 转发', sub: '模型路由', x: 220, y: 49, mobile: [160, 139], desc: '按模型配置转发请求，并记录 Token 用量。' },
        { id: 'models', label: 'AI Models', sub: '上游模型', x: 367, y: 49, mobile: [77, 232], desc: '接收网关转发的调用并返回模型响应。' },
        { id: 'redis', label: 'Redis 用量', sub: '用量状态', x: 220, y: 127, mobile: [243, 232], desc: '保存请求的用量状态，供后续结算读取。' },
        { id: 'rabbitmq', label: 'RabbitMQ', sub: '结算任务', x: 220, y: 205, mobile: [243, 318], desc: '传递后台结算任务，将其与请求转发的执行路径解耦。' },
        { id: 'billing', label: '异步计费结算', sub: '后台处理', x: 367, y: 205, mobile: [243, 404], desc: '消费结算任务，按已记录的 Token 用量执行计费。' },
      ],
      edges: [
        { from: 'client', to: 'gateway', kind: 'primary' }, { from: 'gateway', to: 'models', kind: 'primary' },
        { from: 'gateway', to: 'redis', kind: 'async' }, { from: 'redis', to: 'rabbitmq', kind: 'async' },
        { from: 'rabbitmq', to: 'billing', kind: 'async' },
      ],
    },
    telemetry: ['[GATEWAY] 路由模型请求', '[REDIS] 登记 Token 用量状态', '[RABBITMQ] 转交结算任务'],
    github: 'https://github.com/www12354jkl/OneGate',
  },
  {
    id: 'complianceagent',
    name: 'ComplianceAgent',
    station: 'Analysis station',
    summary: '面向合规审查的 RAG 项目，检索相关条款，并把结论关联到可追溯的来源。',
    stack: 'Python · FastAPI · LangGraph · MCP',
    highlight: '将检索、工具调用和证据核对组织成可验证的审查流程。',
    channel: 'CH-03 · ANALYSIS LAB',
    accent: '#7ee8f2',
    points: ['FastAPI 承接文档审查请求，LangGraph 编排流程。', 'RAG 检索相关条款，按审查步骤调用 MCP 工具。', '结论附带条款与证据来源，便于回查。'],
    topology: {
      summary: '审查流程检索条款、核对证据，并将结论关联到来源。',
      nodes: [
        { id: 'document', label: '审查文档', sub: '输入材料', x: 73, y: 71, mobile: [160, 46], desc: '提供待审查文本和关联的上下文。' },
        { id: 'api', label: 'FastAPI', sub: '审查接口', x: 220, y: 71, mobile: [160, 136], desc: '接收文档审查请求并交给编排流程。' },
        { id: 'graph', label: 'LangGraph 编排', sub: '流程调度', x: 367, y: 71, mobile: [160, 226], desc: '组织条款检索、工具调用和证据核对。' },
        { id: 'tools', label: '条款 RAG / MCP', sub: '检索与工具', x: 367, y: 185, mobile: [160, 316], desc: '检索相关条款，调用工具补充审查所需的证据。' },
        { id: 'result', label: '可追溯结论', sub: '关联证据来源', x: 220, y: 185, mobile: [160, 406], desc: '输出审查结论及支撑它的条款和证据来源。' },
      ],
      edges: [
        { from: 'document', to: 'api', kind: 'primary' }, { from: 'api', to: 'graph', kind: 'primary' },
        { from: 'graph', to: 'tools', kind: 'primary' }, { from: 'tools', to: 'graph', kind: 'primary' },
        { from: 'tools', to: 'result', kind: 'primary' },
      ],
    },
    telemetry: ['[FASTAPI] 接入审查请求', '[LANGGRAPH] 编排检索与核对', '[MCP] 调用证据工具'],
  },
];

export const MARS_README_PATH = '/mars/readme';
export const MARS_ORBIT_PATH = '/mars';
export const MARS_SURFACE_PATH = '/mars/surface';

export function marsProjectPath(id: MarsProjectId): string {
  return `${MARS_README_PATH}#${id}`;
}
