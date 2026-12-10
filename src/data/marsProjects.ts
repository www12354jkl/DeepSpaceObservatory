export type MarsProjectId = 'pulseim' | 'onegate' | 'complianceagent';
export type MarsTargetId = 'terminal' | MarsProjectId | 'shuttle';

interface MarsProject {
  id: MarsProjectId;
  name: string;
  station: string;
  summary: string;
  stack: string;
  highlight: string;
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
    github: 'https://github.com/www12354jkl/PulseIM',
  },
  {
    id: 'onegate',
    name: 'OneGate',
    station: 'Signal relay',
    summary: '统一接入 AI 模型的流量网关，处理请求转发、用量统计和 Token 计费。',
    stack: 'Java · Dubbo · Redis · RabbitMQ',
    highlight: '记录请求的 Token 用量，再异步处理结算，便于把计费和请求路径拆开。',
    github: 'https://github.com/www12354jkl/OneGate',
  },
  {
    id: 'complianceagent',
    name: 'ComplianceAgent',
    station: 'Analysis station',
    summary: '面向合规审查的 RAG 项目，检索相关条款，并把结论关联到可追溯的来源。',
    stack: 'Python · FastAPI · LangGraph · MCP',
    highlight: '将检索、工具调用和证据核对组织成可验证的审查流程。',
  },
];

export const MARS_README_PATH = '/mars/readme';
export const MARS_ORBIT_PATH = '/mars';
export const MARS_SURFACE_PATH = '/mars/surface';

export function marsProjectPath(id: MarsProjectId): string {
  return `${MARS_README_PATH}#${id}`;
}
