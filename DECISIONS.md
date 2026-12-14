# DECISIONS · 关键技术与设计决策

记录本工作区已生效的架构、渲染与交互决策。后续改动若需推翻已有决策，请新增条目并说明依据，勿直接抹去历史背景。

## ADR-001 · 3D 引擎与 Vue 响应式彻底解耦
- **状态**：已采用
- **决策**：原生 `Three.js` 场景逻辑收敛在 `src/scene/SolarEngine.ts` 与 `MarsOutpostScene.ts` 中，不将 60fps 帧循环数据写入 Vue 响应式 `ref`。`ObservatoryHud.vue` 通过 `useHud.ts` 订阅帧回调并直接操作 DOM/SVG 属性更新仪表。
- **原因**：避免 60fps 触发 Vue 虚拟 DOM 重渲染，保证跨星飞行与拖拽旋转的流畅度。

## ADR-002 · 实拍行星贴图分层加载策略
- **状态**：已采用
- **决策**：地球、火星、月球统一使用 Solar System Scope（CC BY 4.0）WebP 实拍级贴图（`public/textures/`）。地球先载入 2K 保证首屏速度，空闲期逐层静默升级 4K；火星（`mars-2k.webp`）与月球（`moon-2k.webp`）按当前入口即时加载或在后台预热。
- **原因**：相比纯程序化噪声，实拍贴图具有更自然的宏观地貌与撞击坑层次；WebP 分级策略可控制首屏体积与显存上传卡顿。

## ADR-003 · 流动深空星云三色温通道
- **状态**：已采用
- **决策**：`src/scene/NebulaSky.ts` 使用单张 `public/textures/nebula.webp`（镜像平铺）和 `vec3 tint`（`x = Mars` 暖锈、`y = Uranus` 青玉、`z = Moon` 清冷银白，地球默认蓝紫），随飞行进度平滑插值。
- **原因**：在单 Pass 内实现四个世界的专属氛围，避免切换世界时背景色温生硬跳变。

## ADR-004 · 星球详情态双范式并存
- **状态**：已采用
- **决策**：
  - **轨道左移详情态**（`route.meta.detail: true`）：用于天王星（`/uranus/profile`）与月球（`/moon/lab`），星球向左平滑移动，右侧展开内容/光学玻璃面板，支持点击星球或 `Esc` 返回。
  - **独立三维着陆态**（`route.meta.marsSurface`）：用于火星（`/mars/surface` → `/mars/readme`），经沙尘过渡切入独立地表场景，并由终端屏幕四角 `matrix3d` 投影展开项目档案。
- **原因**：贴合各天体内容定位（档案/实验室轻阅读 vs 项目前哨站沉浸探索）。

## ADR-005 · 月球地出构图与独立月相光照
- **状态**：已采用
- **决策**：月球置于 `(-4.41, -3.24, 15.0)`，初始偏航 `moonYaw = -Math.PI / 2` 使 `u = 0.5` 正面月海对准镜头；停靠月球时隐藏远处火星/天王星，以 `worlds[3].lightDir` 照亮背景真实 3D 地球形成「地出」，同时月球本体使用独立的 `moonLightUniform` / `moonEarthshineUniform`（实例化后显式重绑防深拷贝）响应月相仪滑块。
- **原因**：无需任何伪造 2D 地球贴片即可呈现真实自转地出，且拖动月相滑块时不会把背景地球弄暗。

## ADR-006 · 保留天王星冰卫星专用着色器
- **状态**：已采用
- **决策**：`planetShaders.ts` 中的 `MOON_FRAGMENT_SHADER` 专供天王星 3 颗外链冰卫星使用；地球卫星月球使用独立的 `LUNA_VERTEX_SHADER` / `LUNA_SURFACE_FRAGMENT_SHADER`。
- **原因**：隔离两种完全不同的材质与渲染路径，防止修改月球时破坏天王星场景。

## ADR-007 · 光学 HUD 三模式与 `:inert` 无障碍隔离
- **状态**：已采用
- **决策**：全站支持 `minimal` / `tactical` / `clean` 三档 HUD（`H` 键循环）。凡被 `clean` 模式或详情态淡出的交互容器，均同步设置 `:inert` 属性。
- **原因**：防止视觉隐藏后的轨道按钮、信标或仪表盘在键盘 Tab 导航中意外获得焦点。

## ADR-008 · 概念图与协作文档管理约定
- **状态**：已采用
- **决策**：视觉概念图统一归档于仓库 `concepts/<topic>/` 下并随功能提交；跨 Agent 协作文档（`AGENTS.md`、`PLAN.md`、`PROGRESS.md`、`DECISIONS.md`、`HANDOFF.md`）纳入仓库统一维护，个人本地技能目录（`.agents/`）保持本地未跟踪。
- **原因**：既保留视觉设计与多 Agent 交接溯源，又避免本机绝对路径与个人技能配置进入公共仓库。
