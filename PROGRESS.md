# PROGRESS · 执行进度记录

最后更新：`2026-12-14` | 当前基线：`main` @ `9c9758b`（已同步至 `origin/main`）

## 已完成里程碑

| 日期 | 提交 | 执行者 | 完成内容 | 验证结果 |
| --- | --- | --- | --- | --- |
| 2026-12-08 ~ 09 | `ba37be0` ~ `18ec3b3` | Codex / Antigravity | 初始化地球/火星 3D 飞行、光学玻璃星盘星图与 CRT 关闭动效、防卫星碰撞轨道分离、天王星竖环/冰卫星/左移履历档案 | `pnpm typecheck && pnpm build` 通过；桌面与移动端实机截图验收通过 |
| 2026-12-09 | `46b60e4`、`d293b3e` | Codex / Antigravity | 光学目镜与飞行曲线 HUD（`H` 键三模式）、目标锁定框、星图战术框与纯净模式 `:inert` 焦点修复 | 类型检查、生产构建及键盘 Tab 焦点排查通过 |
| 2026-12-10 | `435cc76`、`68a1291`、`8bc457d` | Codex / Antigravity | 火星前哨站 3D 着陆、分帧材质预热、双路等长 SVG 引线标注、终端屏幕四角 `matrix3d` 展开与 SVG 项目拓扑 | 生产构建通过；1280×800 与 390×844 实机截图验收通过 |
| 2026-12-10 | `d517523`、`fa1f910` | Antigravity | 合并远端初始 README 并建立推送；替换品牌台标与 `favicon.svg` 为 97.77° 竖环天王星印记 | `pnpm typecheck && pnpm build`（791 ms）通过；用户浏览器强刷确认 |
| 2026-12-13 | `3412e12` | Codex / Antigravity | 新增流动 WebP 星云（`NebulaSky.ts`、`nebula.webp`）、地球日出眩光与金箔近地轨道器、火星分层崖壁/人字纹车辙/阴影拆分岩块 | `pnpm typecheck && pnpm build`（709 ms）通过；桌面端实机截图验收通过 |
| 2026-12-14 | `9c9758b` | Antigravity | 落地 **Luna · Lab（`/moon` ⇄ `/moon/lab`）**：3D 真实地出、Solar System Scope 2K 实拍月球贴图（`moon-2k.webp`）、实时朔望月相仪、3 个真实环形山 3D 信标、左移银灰玻璃实验舱与月球银白色星云，并同步归档概念图与 Obsidian CodeVault | `pnpm typecheck && pnpm build`（1.19 s）通过；EgoLite 1280×800（多月相/信标/地出/实验舱/地球回归）与 390×844 实机截图全部通过；已推送 `fa1f910..9c9758b` 至 `origin/main` |

## 关键失败尝试与修复记录

- **Three.js r187 阴影类型警告**：`PCFSoftShadowMap` 在 r187 中移除并回退，统一改为 `PCFShadowMap` + `shadow.radius`。
- **地球贴图容错**：海面反光贴图独立加载失败不应阻断整个地球场景，已在 `loadEarth2kBundle` 中将 clouds/night/specular 降级为可选加载。
- **纯净模式键盘焦点泄露**：仅用 `opacity: 0` + `pointer-events: none` 隐藏轨道栏与覆盖层时，Tab 键仍可聚焦其中按钮；已统一添加 `:inert` 属性隔离。
- **月球 `ShaderMaterial` uniform 断联**：`new THREE.ShaderMaterial({ uniforms })` 会深拷贝 `Vector3` 等对象导致月相滑块无法更新光照；已在实例化后显式重绑 `moonMat.uniforms.light` 与 `moonMat.uniforms.earthshine` 共享引用。
- **纯程序化月球观感密恐**：初版多层 Worley 圆形撞击坑在高太阳角下显得圆孔过密，已替换为官方实拍 `public/textures/moon-2k.webp` + 贴图亮度梯度微法线起伏，观感自然且主包体积减小约 `6 kB`。

## 剩余任务

1. **土星观测台（`/saturn`）**：当前仍为静态占位页（`src/views/SaturnTokensView.vue`），待讨论概念视觉并实现三维土星环带场景与 Token 统计界面。
2. **内容数据管线与线上部署**：将 `content/` 目录纳入构建期数据解析，并完成线上静态托管部署验收。

## 2026-12-14 · Codex · 月球光影与地出
- 接续 46acd96。复查发现固定视空间光向会使月相随构图变化。开始校准光照、引入月球测高数据并调整地出镜头。
- 已完成一、二阶段。改为视线相对月相和透视校正，依据高程近似计算坡面与三个距离的遮蔽。保留原 2K，停稳后分次上传 4K 颜色与高程，节省流量模式跳过。收暗星云，调整地月比例、蓝色边光、地出镜头与标题位置。
- 初次飞行中地球仅擦过月缘，调整绕月弧线后可完全遮挡再升起。修正地球星芒穿透月面、标题遮地球及极区阴影采样噪点。
- Ego 1280×800 检查地月飞行连续帧、四种月相、拖拽、信标进舱、Esc 和地球返航。390×844 模拟检查单栏和减少动态效果，页面宽 390px。实测正常 4096 双图，saveData 回退 2048。未捕获运行时警告或异常。pnpm typecheck、pnpm build 通过，Vite 提示主包超过 500 kB。
- 后续探测器、测绘 HUD 和实验模块保持待规划。

## 2026-12-14 · Codex · 月球动态
- 复查第一、二阶段工作区及输入链路。沿用 SolarEngine 渲染循环和月面信标投影，原先的即时角度累加改为按时间更新。
- 完成按投影半径换算的平滑拖动、速度滤波、松手指数衰减与再按刹停。加入独立环月探测器、扫描与通信、月面暗部瞬时闪光和镜头微漂移。初版轨迹过于靠近顶部导航，已调整轨道倾角。载人飞船暂缓。
- Ego 1280×800：相同 108px 慢推与快拨，松手后 370ms 分别多转约 11° 与 37°。复按制动不进入实验舱，停稳后单击仍可进入。检查完整轨道的分时截图、闪光衰减、信标进出舱及地球返航命中。390×844 触控模拟横滑、制动和取消正常，减少动态效果时松手即停。未捕获控制台警告或异常。
- pnpm typecheck、pnpm build 通过，主包体积提示仍在。未进行实体手机性能测量。

## 2026-12-14 · Codex · 月面近景提案
- 核对 SolarEngine 的 getDockPose 和 MoonLabView 的站点选择逻辑。将点击后直接推近月面的方向记入 PLAN.md，同步修正 HANDOFF.md 中探测器的完成状态。本轮仅更新文档，尚未改动进舱镜头。
- Codex 已生成月面近景的两张连续概念图：[锁定哥白尼环形山](concepts/lunar-survey/01-copernicus-approach.png) → [引力弹弓实验界面](concepts/lunar-survey/02-slingshot-sandbox.png)。地形、倍率、轨迹和参数均为视觉示意，网页尚未实现。

## 2026-12-14 · Codex · STN-02 演示
- 以两张哥白尼环形山概念图为参考，沿用月球站点路由，开始局部近景演示。
- 已实现 /moon/lab#slingshot。校正 STN-02 经纬度与标签一致，轨道相机对准站点后切入局部三维地形。SVG 按双曲线开普勒方程等时间采样，支持运行、暂停、继续、复位、重播、工程笔记及站点切换。
- 初版轨迹穿过标题，调整了可视区间与缩放；初版地形边缘有镜像重复，改为向外压暗。Ego 1280×800 与 390×844 模拟通过，检查了信标、直达、Enter Lab 切换、星图到天王星、减少动态效果、正常与中途 Esc 退出。第一次直达测试复用了已有页面历史，第一次 Esc 未离开，再次操作及从轨道重新进入后均正常。默认 540 km 下速度由 1.45 调到 2.45 km/s，偏转角由 60.8° 变为 30.6°。复位、重播状态及暂停已核验。未捕获运行时警告或异常。
- pnpm typecheck、pnpm build 通过；Vite 提示主包超过 500 kB。仅 STN-02 使用近景，其他站点保留旧布局。手机为浏览器模拟。

## 2026-12-14 · Codex · 月面贴图同镜头对照
- Vite 开发页 /concepts/lunar-survey/compare.html 复用 CopernicusScene 和 SlingshotSurvey，默认 A 同构图、B 自由发挥，可切回现用版、拖动分界、开关 HUD。主站默认贴图未改。
- Ego Browser 1280×800 同镜头截帧，1.45 km/s、540 km，分界可从 50% 移到 45%。pnpm typecheck 通过。B 中央峰立体，轨迹左端与亮坡对比稍弱。对比沿用原网格，未单独适配地形。

## 2026-12-14 · Codex · STN-02 正式月面
- 采用 Nano Banana 自由发挥版，重调中央峰、坑壁和亮度，给轨迹与光点增加暗衬。推进时发现边缘拉丝，将淡出范围收至纹理边界后复查通过。旧版保留在对比页。
- Ego Browser 1280×800 和模拟 390×844 检查近景，运行模拟后返回 /moon。pnpm typecheck、pnpm build 通过，保留已有的主包体积提示。

## 2026-12-14 · Antigravity · 代码审查与 Bug 修复
- 审查 Codex 本轮 4K 月球、动态生态与 STN-02 近景全部 diff，修复两处问题：
  1. 将 `SolarEngine.ts` 中误置于 `prepareMarsOutpost()` 清理分支的 `this.crater?.dispose()` 移回 `SolarEngine.dispose()`（并置空 `this.crater = undefined`），消除卸载显存泄漏及跨星预热误销毁风险。
  2. 为 `SpaceCanvas.vue` 中的 `target?.setPointerCapture(event.pointerId)` 补充异常兜底，避免合成或非标准指针事件中断拖拽流程。
- 执行 `pnpm typecheck && pnpm build` 通过（105 个模块，1.26 s；主包 `index-*.js` 930.35 kB，已有体积提示）。EgoLite 1280×800 实机复验 `/moon/lab#slingshot`（Nano Banana B 版底图 + 暗衬轨迹）及返回 `/moon` 拖拽惯性与 HUD 锁定均正常。

## 2026-12-14 · Antigravity（Swarm）· 跨星飞月平滑退场与月球三站点全屏近景实验室
- **火星 / 天王星飞往月球平滑退场（`src/scene/SolarEngine.ts`）**：
  - 移除抵达月球瞬间硬切隐藏火星/天王星的 `cislunarView` 布尔开关，改为随 `moonBlend` / `marsBlend` / `uranusBlend` 驱动连续 `marsPresence`、`uranusPresence` 与 `moonPresence` 缩放退场；同步缩放天王星光环着色器 `planetRadius` 及远景星芒 `worldPresence` 衰减，消除抵达月球时外行星突兀消失的问题。
  - EgoLite 1280×800 8 帧实机连拍验收（火星→月球 4 帧、天王星→月球 2 帧、月球→火星 2 帧）通过。
- **月球三站点全屏近景实验室升级（Swarm 协作：`engine-architect`、`survey-ui`、`visual-qa`）**：
  - 生成并核验两张 NASA LRO 风格高精月面底图：`concepts/lunar-survey/tranquillitatis-banana.jpg`（STN-01 静海）与 `concepts/lunar-survey/tycho-banana.jpg`（STN-03 第谷环形山）。
  - 新增 `src/scene/LunarSurveyScene.ts`，将单一哥白尼场景扩展为三站点统一 3D 近景管线：支持站点定向俯冲、懒加载贴图缓存、`0.42s` 恒定亮度跨站平滑切场，以及 **STN-01 静海专属 WebGL 实时晨昏线着色器**（`sunAngle` 推移晨昏线、`scatter` 平滑切换真空刀切冷蓝地照与暖琥珀-靛蓝瑞利暮光散射带）。`src/scene/CopernicusScene.ts` 保留以兼容 `concepts/lunar-survey/compare.html`。
  - 新增 `src/views/LunarSurveyView.vue`、`src/views/TerminatorSurvey.vue`、`src/views/BezierSurvey.vue`，重构 `src/views/SlingshotSurvey.vue` 并精简 `src/views/MoonLabView.vue`（移除旧占位实验舱）；三个站点统一接入全屏近景仪器壳层、底部 `01 / 02 / 03` 切换、`← Return to Orbit [Esc]` 胶囊按钮与 `H` 键纯净模式，其中 STN-01 支持 `Sweep Dawn` 扫掠日出与光度响应曲线，STN-03 支持等时 `smootherstep` 刻度、滚转倾角与 `⚡ Retarget` 暖金色 C¹ 中途改道切线。
  - 两轮 EgoLite 实机验收（`1280×800` 与 `390×844`）通过，修复静海西侧高地高频采样棋盘格摩尔纹、`TERMINATOR`/`SUN` 标签重叠、子午线穿透曲线卡片、返回按钮样式优先级、第谷 `P₃ · ARRIVE` 位置及移动端 `01 02 03` 对齐；0 控制台/WebGL 报错。`pnpm typecheck && pnpm build` 通过（113 模块，1.18 s）。
