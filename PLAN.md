# PLAN · Deep Space Observatory

## 任务目标

构建以可交互三维太阳系为空间导航的个人技术网站 **Deep Space Observatory（深空观测站）**，将个人主页、实验与技术文章、项目档案、个人简介及 Token 观测数据串联成一套统一、流畅、低延迟的宇宙观测体验。

技术栈：`Vue 3` + `Vue Router 5` + `TypeScript` + `Vite 8` + 原生 `Three.js`（WebGL / GLSL）+ `pnpm`。

## 实施计划

### 阶段 1 · 基础宇宙与地球主页（已完成）
- 搭建常驻 3D 太阳系渲染引擎（`src/scene/SolarEngine.ts`）与多层视差星空/彗星画布（`src/components/SpaceCanvas.vue`）。
- 地球 1× 真实天文钟自转、海洋高光、城市夜景与底部时间仪（`SolarClockControl.vue`）。
- 跨星三次贝塞尔曲线飞行、抵达仪式横幅（`ArrivalBanner.vue`）与轨道导航栏（`OrbitalRail.vue`）。

### 阶段 2 · 星图、天王星与全站 HUD（已完成）
- 光学玻璃星盘星图（`StarMapDialog.vue`）与 CRT 竖向折叠关闭动效。
- 天王星 97.77° 竖直冰环、3 颗莎士比亚外链冰卫星、左移详情态与星环履历时间轴（`UranusAboutView.vue`）。
- 光学/战术/纯净三模式 HUD（`ObservatoryHud.vue`，`H` 键切换）与纯净模式 `:inert` 键盘焦点隔离。

### 阶段 3 · 火星前哨站、品牌印记与流动星云（已完成）
- 火星三维着陆前哨站（`MarsOutpostScene.ts`）、分帧材质预热、分层悬崖、人字纹车辙与阴影拆分岩块。
- 站点双路径等长引线全息标注、终端屏幕四角 `matrix3d` 展开阅读层（`MarsSurfaceView.vue`）与交互式项目拓扑（`MarsProjectTopology.vue`）。
- 原创 97.77° 竖环天王星品牌台标与 `public/favicon.svg`。
- 流动 WebP 深空星云（`NebulaSky.ts`、`nebula.webp`）、地球边缘日出眩光与金箔近地轨道器。

### 阶段 4 · 月球实验室 Luna · Lab（已完成）
- 实拍 2K 月球全景贴图（`moon-2k.webp`）与地月真实 3D「地出（Earthrise）」构图，支持点击远景地球返航与拖拽旋转月球。
- 真实朔望月相仪（`useLunarPhase.ts`、`LunarPhaseControl.vue`）驱动 360° 实时晨昏线与冷蓝地照，搭配月球专属银白色星云。
- 3 处真实月面环形山 3D→2D 投影信标与左移冷银光学玻璃实验舱（`/moon/lab`，含轻量 SVG 实时参数占位原型与工程笔记）。

### 阶段 5 · 土星观测台 Saturn · Tokens（待规划）
- 设计并实现土星三维环带飞入视角与 `/saturn` 路由视觉体系（当前 `src/views/SaturnTokensView.vue` 为占位页）。
- 接入 Token / AI 观测统计展示面板与对应星云色温、HUD 锁定联动。

### 阶段 6 · 内容管线与实验模块深化（后续规划）
- 深化月球实验舱内 3 个模块的独立交互实验（GLSL 实时晨昏线画布、RK4 地月引力弹弓沙盒、可调控制点贝塞尔曲线实验室）。
- 完善 `content/` 本地 Markdown / 数据内容构建期解析及静态站点上线部署检查。

## 验收标准

- **类型与构建**：`pnpm typecheck` 与 `pnpm build` 零错误通过，不引入新的 WebGL 运行时警告。
- **视觉与交互**：桌面端（`1280×800`）与移动端（`390×844`）无横向溢出、无文字截断或元素重叠，跨星飞行、详情态进出与已上线星球无视觉回归。
- **无障碍与性能**：尊重 `prefers-reduced-motion: reduce`；`H` 键纯净模式和详情态隐藏层均正确挂载 `:inert`，避免不可见控件捕获键盘焦点。
- **资源与版权**：行星贴图保持 WebP 压缩与合理加载策略，遵循 Solar System Scope（CC BY 4.0）署名要求。
