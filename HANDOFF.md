# HANDOFF · 跨 Agent 交接摘要

更新时间：`2026-12-16` | 交接方：Antigravity、Codex

## 当前仓库状态

- **分支与远端**：`main`（远端 `https://github.com/www12354jkl/DeepSpaceObservatory.git`），基于 `0c3b90b` 已完成土星三维观测台与冰晶 Token 遥测面板本地落地。
- **协作文档**：`AGENTS.md`、`PLAN.md`、`PROGRESS.md`、`DECISIONS.md`、`HANDOFF.md` 已纳入仓库；`.agents/` 仅作本地技能保留，勿随业务代码提交。
- **知识库同步**：截至 `2026-12-14` 的开发日志、架构说明与思维导图已同步至本地 Obsidian CodeVault。

## 各世界模块现状

- **Earth（`/`）**：完成。2K→4K 分级贴图、1× 真实天文钟与时间滑块、海洋高光、日出眩光、近地金箔轨道器、蓝紫流动星云。
- **Luna · Lab（`/moon`、`/moon/lab`）**：全部三站点完成轨道精修与全屏 3D 近景实验室。2K 首屏 + 4K NASA LRO/LOLA 月色与高程阴影、绕月真地出（可点击返航）、收暗银白星云、惯性拖拽与环月科学探测器 `LunarSurvey`、实时朔望月相仪；`STN-01`（`#terminator` 静海实时 WebGL 晨昏线重打光与瑞利散射）、`STN-02`（`#slingshot` 哥白尼双曲线引力弹弓）与 `STN-03`（`#bezier` 第谷三次贝塞尔航线与 C¹ 改道）均通过 `LunarSurveyScene.ts` 与 `LunarSurveyView.vue` 实现轨道锁定俯冲、3D 地形起伏与跨站无缝切场。
- **Mars（`/mars`、`/mars/surface`、`/mars/readme`、`/mars/:slug`）**：完成。轨道精选笔记、3D 地表着陆前哨站、分层崖壁/车辙/岩块、双路径引线标注、四角 `matrix3d` 终端展开与交互式 SVG 项目拓扑。
- **Uranus（`/uranus`、`/uranus/profile`）**：完成。97.77° 竖直冰环与冰蓝细流（详情态强度 25%）、3 颗莎士比亚外链冰卫星、左移个人履历与星环时间轴。
- **Saturn（`/saturn`）**：黄金地平线已实现。独立场景索引 4、18° 环面仰角、差速冰晶、双向投影、暖金星云和 HUD。点击可见星环或 Explore the Rings 进入 `/saturn/telemetry`。详情镜头 5°，Overview 与 Models 共用日期轴。

## 接续开发避雷清单

1. **勿修改 `MOON_FRAGMENT_SHADER` 给月球用**：它是天王星 3 颗冰卫星专用的；月球着色器在 `LUNA_VERTEX_SHADER` / `LUNA_SURFACE_FRAGMENT_SHADER`。
2. **Three.js `ShaderMaterial` uniform 引用**：向 `new THREE.ShaderMaterial({ uniforms })` 传入共享 `Vector3` / 标量引用后，务必在构造完成后显式重赋 `material.uniforms.xxx = this.sharedUniform`，防止构造函数深拷贝断联。
3. **星云通道**：tint 的四个分量依次为火星、天王星、月球、土星。导航次序与场景索引不同，请按世界标识映射。
4. **隐藏层键盘焦点**：新增悬浮仪表盘或覆盖层时，请同步纳入 `SpaceCanvas.vue` 的 `UI_SELECTOR`、`App.vue` 的 `is-hud-clean` 隐藏规则及 `:inert` 绑定。
5. **Vite 开发服热更新**：若修改 `SpaceCanvas.vue` 等大型单文件组件后浏览器未生效，先检查或重启本地 `pnpm dev` 进程。

## 标准验证命令

```powershell
# 静态类型检查与生产构建
pnpm typecheck
pnpm build

# 本地预览（默认 http://localhost:5173/）
pnpm dev
```

视觉改动建议在桌面端 `1280×800` 与移动端 `390×844` 下检查实机截图，并核对 `prefers-reduced-motion: reduce` 与已有星球页面无回归。

## 建议下一步

1. 土星已接入本机只读统计。`pnpm dev` 用 localhost 打开，按 Monitor 统计范围读取最新快照。`pnpm build` 后用 `pnpm preview` 检查 Demo。改动适配器后用 Node 22.6+ 执行 `pnpm test:telemetry`，并核对合计与日期缺口。勿将真实快照、截图或会话信息加入仓库。
2. 或按用户需求深化 **Luna · Lab** 3 个实验站的完整互动沙盒。

### 2026-12-14 · Codex 月球精修补充
月面光影、地出、环月探测器、暗面闪光、镜头漂移和惯性拖动已完成，详见 PROGRESS.md 和 DECISIONS.md。载人飞船暂缓。下一步为测绘 HUD 与月面近景，见 PLAN.md。当前实验舱仍沿用左移布局。

### 2026-12-14 · Codex · 月面近景首个演示
从 /moon 点击 Gravity Slingshot Sandbox 或直接访问 /moon/lab#slingshot。该站点已单独接入近景与参数演示，01、03 仍使用原实验舱。实施边界与测试见 DECISIONS.md、PROGRESS.md。完整测绘信标 HUD 仍待后续设计。

### 2026-12-14 · Antigravity · Bug 修复与当前主贴图确认
已修复 `SolarEngine.ts` 中 `this.crater?.dispose()` 错位引发的卸载显存泄漏/跨星误销毁，以及 `SpaceCanvas.vue` 中 `setPointerCapture` 异常兜底。STN-02 当前正式底图为 `concepts/lunar-survey/copernicus-banana-b-dramatic.jpg`，原 `public/textures/copernicus-study.webp` 与 `concepts/lunar-survey/compare.html` 保留作对照页使用。

### 2026-12-14 · Antigravity（Swarm）· 飞月退场修复与月球三站点全屏近景落地
- 修复从火星/天王星飞往月球时外行星在抵达帧突兀消失的问题，改为随 `moonBlend` 平滑缩放退场并同步光环 `planetRadius` 与星芒衰减。
- 泛化 `LunarSurveyScene.ts` 与 `LunarSurveyView.vue` 覆盖全部 3 处月面实验站（新增静海 `tranquillitatis-banana.jpg` + 实时 WebGL 晨昏线重打光、第谷 `tycho-banana.jpg` + 贝塞尔航线与 C¹ 改道，保留哥白尼原貌及 `CopernicusScene.ts` 对照页兼容），桌面端 `1280×800` 与移动端 `390×844` 两轮实机验收及构建均已通过。

### 2026-12-16 · Antigravity（Swarm）· 土星高精烟晶冰场与光学棱晶重做
- 重构 `/saturn/telemetry` 5° 掠环冰晶：新增 `src/scene/SaturnIceField.ts` 与 `src/scene/shaders/saturnIce.ts`，以 3 种 320 面多频分形劈理水冰原型（前景主晶 / 贴环流冰 / 掠环钻石微尘）、片元级 3D 冰裂内纹微法线、暗黑曜烟晶核 + 真实逆光 `sun`/土星本影 `sunlight()` + 右侧暗区融合替代旧的 120 块顺光低模石块，并抬高底部淡出边界彻底避开 `.readout` 金线。
- 同步升级 `src/scene/SaturnTelemetryScene.ts` 数据曲线节点为细长六方双锥棱晶与切角八方薄片、45°/0° 四角星芒衍射耀斑与 4 段向下渐隐光幕垂线；两轮 EgoLite 桌面/移动端实机验收与全部单测构建通过。
