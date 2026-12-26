# PROGRESS · 执行进度记录

## 2026-12-26 · Antigravity · 天王星矮屏精修、个人信息接入与 Nano Banana 3 概念图

- **矮屏桌面端视觉精修（`1024×640` / 125% 缩放笔记本屏）**：
  - `src/components/ObservatoryHud.vue`：`<= 1040px` 且 `.is-uranus.is-detail` 时利用详情态隐藏 `Deep Time` 后的顶栏居中空隙将罗盘收拢至 `top: 16px`、`width: clamp(210px, 30vw, 330px)`，与右侧 `01 Identity` 保持 `22px` 垂直安全距；
  - `src/views/UranusAboutView.vue`：调整 `.dossier` 底部留白为 `clamp(18px, 3.5svh, 40px)`，将页脚折行断点由 `1100px` 收窄至 `880px` 保持 `1024px` 单行，并补充 `(min-width: 761px) and (max-height: 700px)` 紧凑 `.page` 高度，彻底消除 2px 纵向原生滚动条；
  - `src/App.vue`：补充矮屏桌面端 `.content-slot` 上下留白，拉开 `/uranus` 封面 `Enter Dossier →` 与底部 `☾ Luna · Lab` 的间距。
- **个人信息与外链接入（`src/data/profile.ts`、`src/views/UranusAboutView.vue`、`src/components/SpaceCanvas.vue`、`index.html`）**：默认配置 GitHub（`https://github.com/www12354jkl`）、邮箱（`cshizhuo233@gmail.com`）与作者元数据（`浮士德 (www12354jkl)`），保留环境变量覆盖；补齐 `footer a` `text-decoration: none`、`rel="noopener noreferrer"`、悬停/聚焦卫星状态栏直显 `@www12354jkl` / `cshizhuo233@gmail.com` 与无障碍标签。
- **概念图归档**：通过 `gemini-nano-banana-3` 产出火星终端 A/B 概念图（`concepts/mars-terminal/05-silo-industrial-dos.jpg`、`06-silo-optical-terminal.jpg`）与天王星详情 A/B 概念图（`concepts/uranus/03-axis-editorial.jpg`、`04-axis-parallax.jpg`）。
- **验证**：`pnpm test:telemetry`（5/5）、`pnpm typecheck`、`pnpm build`（1.28 s）、`git diff --check` 全绿；Ego Browser 实机核验 `1024×640`、`1280×800`、`390×844` 均满足 `docOverflowY = 0`、`detailScrollOverflow = 0`、`footerSingleRow = true`、移动端零横向溢出、封面与页脚外链属性及悬停回显准确，0 控制台报错。

## 2026-12-26 · Codex · 土星入口与仪表盘返回键

- Explore the Rings 和 Return to Orbit 复用公共切角按钮，保留香槟金与鼠标跟光。入口的微型土星在悬停或键盘聚焦时沿前环掠光一次。
- Ego Browser 验证 1280×800、390×844 往返与 320×640 入口布局，检查 Enter、Esc 和减少动态效果。类型检查和构建通过，Vite 仍提示主包超过 500 kB。

## 2026-12-26 · Codex · 月球与火星入口

- Enter Lab 与 Land on Mars 复用公共切角控件。月球准星读取与滑杆相同的月相，火星图标在悬停或键盘聚焦时下降并熄火。同步适配手机三座月面站和火星旧笔记的返回、星图按钮。
- Ego Browser 检查 1280×800、390×844 和 320px 窄屏，无横向溢出。验证月相同步和 Live 复位、实验室及第二站跳转、着陆路由、笔记返回、星图与减少动态效果。手机月球页允许纵向滚动。
- `pnpm typecheck`、`pnpm build` 和改动范围内的 `git diff --check` 通过。Vite 仍有主包体积提示。未提交。

## 2026-12-26 · Codex · 星云速度菜单

- `NebulaSpeedMenu.vue` 替换系统下拉框，使用切角玻璃、三档图标和行星主题色。四芒星标记已选项，浏览选项时保持当前速度，沿用原有 0 / 1 / 5 参数。
- Ego Browser 验证鼠标、模拟触控、键盘、Esc 取消、外部点击关闭、星图联动与减少动态效果。修正 1241px 宽时 Time Lapse 压住航向尺，抽测 320–1920px 菜单均在屏内。
- `pnpm typecheck`、`pnpm build` 通过，Vite 仍提示主包超过 500 kB。未提交。

## 2026-12-26 · Codex · 全站公共控件

- 顶栏星云速度、HUD、星图和星图关闭键、地球与月球的时间控件共用 `src/styles/controls.css` 的双切角玻璃、主题色、扫光与按压反馈。保留原生速度选择器、快捷键和减少动态效果。左上徽标补齐土星与月球配色。
- 行星导航加入各自的星体颜色、目标取景角与月牙，保留飞行光点。修复平板战术航向读数与顶栏重叠。
- Ego Browser 检查 320–1920px 范围内多个断点、HUD 三态、M / Esc、星图开关、速度切换、地球 Slow / Live、月相 Live、飞往土星及减少动态效果。抽检 WebGL 错误码为 0。`pnpm typecheck` 与 `pnpm build` 通过，Vite 仍提示主包超过 500 kB。未提交。

## 2026-12-26 · Codex · 天王星交互按钮

- 封面入口加光学准星、收拢角标与扫光，返回按钮呼应。章节加编号与四芒星滑动游标，悬停或键盘聚焦双向预览星环，确认后才切章。页脚三枚月相对应冰卫星，窄屏返回独占一行。
- Ego Browser 复测 1280×800、390×844 和 320×640 无横向溢出。修正鼠标停驻时方向键切章的预览优先级，已验证连续切换、返回和减少动态效果。最窄屏末章可纵向滚动。
- `pnpm typecheck`、`pnpm build` 通过，Vite 仍有包体积提示。仅调整天王星页面交互，未修改全站导航。

## 2026-12-26 · Codex · 天王星详情融合版

- `/uranus/profile` 用 Identity、Exploration、Instruments、Philosophy 四章替换旧年份。桌面投影真实环面与自转轴，入场测量线和引线淡出，章节驱动球体微旋与高光。三颗冰月在阅读时沿短弧轻移，页脚联动准星。手机保留横排章节。
- 修正桌面切手机残留投影、轴线压标题、减少动态效果下的数字显影和手输详情锚点后需要返回两次的问题。保留 `#signals`、`#why-uranus`，另加 `#email`。本机未配置 GitHub 和邮箱，沿用环境变量并显示 Not listed。
- Ego Browser 验证 1280×800、1920×1080、390×844，切章、方向键、卫星反馈、星图、纯净模式、减少动态效果、Esc 和返回按钮正常。320×640 末章需纵向滚动，无横向溢出。抽检 WebGL 错误码为 0。
- `pnpm typecheck`、`pnpm build`、`git diff --check` 通过。Vite 仍提示主包超过 500 kB。未提交，未改火星实现。

## 2026-12-26 · Codex · 火星终端融合版

- 基于 4a11bc9 工作区，融合 05 的琥珀反色目录、06 的微弧玻璃与局部磨砂。CH-00 采用可点选的等距设备示意图，首次预选 OneGate，不自动进入项目。保留原着陆、投射、频道镜头与移动端就近说明。
- ↑↓ / Enter 选站，0–3 切频道，←→ 逐项查看拓扑，Esc 回地表。取消在 60ms 内切回原频道时残留的延时任务，修正异步边虚线。
- Ego Browser 验证 1280×800 四频道及 390×844 CH-00 的滚动区横纵差值均为 0，验证键盘、图上跳转、手机探针、快速切台、减少动态效果及 Esc 回到五座装置。WebGL 抽查为 0。pnpm typecheck、pnpm build 通过，Vite 仍提示较大分包。未修改 Blender 与场景工作区改动。

最后更新：`2026-12-22` | 当前本地基线：`main` @ `2f1e079`（待提交纯代码星云与纯代码土星）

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

1. **土星观测台（`/saturn`、`/saturn/telemetry`）**：三维场景与冰晶 Token 遥测面板均已完成本地落地与验收，待正式提交与线上部署。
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

## 2026-12-14 · Codex · 土星观测台第一阶段
- 已生成并归档 [A · 黄金地平线](concepts/saturn/01-golden-horizon.png) 和 [B · 掠环者](concepts/saturn/02-ring-skimmer.png)。导出时仅裁去外沿，每边最多 1 像素，两张 PNG 均复核为 1584 × 990（16:10）。
- 已目视检查标题、入口、导航、HUD、前后遮挡与投影。A 的环带分层更易辨认，B 的前景冰粒更有纵深。倾角为概念示意，界面由模型绘制，字距略有差异。
- 待选定镜头再规划 Three.js 飞入、星环交互和统计视图。本轮未修改网站代码或接入用量数据。

## 2026-12-14 · Codex · 土星基础场景
- 第五场景与导航、基础星环已接通。Ego 1280×800 直达 /saturn，实测仰角 18°，4K 纹理已加载。首帧可见近环遮挡导航，后续收窄视场并降低前景亮度。

## 2026-12-14 · Codex · 双星环验收
- 土星完成 4096 采样径向环带、实际遮挡、冰晶和双向阴影。调整了视场和导航暗区，修复锁定文案误用天王星及窄视场下的近距离星芒。天王星以 40% 相对速度流动，进入详情强度从 1 降至 0.25，切换年份前后三个时间线坐标一致。
- Ego Browser 检查 1280×800、1920×1080 及 390×844 模拟，手机粒子 600，页面 390×844。纯净模式第 0、3、10 秒截图对照，仰角保持 18°。减少动态时两个材质时钟均为 0。分别拦截 4K、全部土星贴图，依次保留 2K 和程序云带。
- 直达、星图、底栏、历史后退和前进、天王星履历与月面实验室切至土星、各星往返、13 次连续改道通过。一次天王星测试脚本超时，重跑三段正常。最终浏览器采样未见运行时异常或 WebGL 报错。
- 同一浏览器 1280×800 采样 45 个动画帧，改动前后中位间隔约 5.6 / 5.5 ms，仅代表本机短测。地球土星反复往返后稳定在 11 几何体、11 纹理、15 个程序。pnpm typecheck、pnpm build、git diff --check 通过，Vite 仍有主包超 500 kB 和构建插件耗时提示。

## 2026-12-15 · Codex · 星环流动增强
- 土星主环参考速度从 0.5°/s 调到 2.4°/s，加入六条有渐隐尾迹的差速亮纹，延长冰晶亮起时间。天王星保留 40% 相对速度，两条竖环增加冰蓝细流。细纹分时交叉淡化，避免长时间差速产生拉丝。
- Ego Browser 检查 1280×800 同机位间隔约 1 秒截图、390×844 模拟和时钟跳至 3600 秒的画面。天王星详情强度 0.25、三个时间线锚点保留。减少动态时两颗星环时钟均为 0。pnpm typecheck 与 pnpm build 通过，保留已有包体积提示。

## 2026-12-15 · Codex · 土星悬停扫描
- 桌面端用射线比较环面与扁球的交点距离。扫描光沿选中环带双向展开，细引线显示名称和相对于土星赤道半径的读数，移开时收回。纯净模式、触摸和窄屏不触发。
- Ego 验证 D、C、B、卡西尼缝、A、F 六处识别，后环被遮挡时仅锁定球体。减少动态时直接显隐。类型检查和构建通过，仍有原有主包体积提示。

## 2026-12-15 · Codex · 土星 Token 仪表盘概念
- 以掠环视角生成[冰晶用量曲线](concepts/saturn/03-crystal-telemetry.png)，展示粒子汇聚、日期定位与悬浮读数。图中为演示数据，仅供视觉讨论，未改动页面或接入统计。

## 2026-12-15 · Codex · 土星冰晶观测台

- 完成 `/saturn/telemetry` 的 Overview、Models 和双模型同轴对比。入口沿用环带遮挡拾取，增加 Explore the Rings。按 Esc 先取消查询或对比选择，再返回轨道。悬停、触控滑动和方向键均可定位日期。
- 本机开发服务读取 Token Monitor 的两份统计快照，正式构建只使用合成数据。今日、本月、累计与主快照一致，最近 90 天内全部有记录的日期按模型加总一致。模拟请求失败后可保留快照或切到明确标记的 Demo，重试可恢复。跨源及缺少同源标记的请求均返回 403。
- 修正历史日历省略零值导致分项失效、星图直接离开时冰晶实例未释放、浏览器返回时镜头跳转和手机提示遮挡筛选按钮。补测归档零值时发现测试中两条记录引用相同，已拆分夹具。
- Ego Browser 以 1280×800、1920×1080 及 390×844 检查。本机及正式预览覆盖环带拖动取消、反向过渡、星图飞行与历史返回、12 次快速切换、双模型、触摸与键盘查询、纯净模式和减少动态。禁用 WebGL 时显示 SVG。三次完整进出后资源均回到进入前的 5 个几何体、7 张纹理、9 个着色程序。截图留在仓库外。
- `pnpm test:telemetry` 5 项、`pnpm typecheck`、`pnpm build`、`git diff --check` 通过。生产预览无本地统计请求，构建 JS/CSS 未检出已检查的真实总量、会话键、路径及接口标识。Vite 仍提示主包超过 500 kB。未部署或上传个人数据。


## 2026-12-15 · Antigravity · 土星全量代码审查与细节修补
- 通读并验收 Codex 土星观测台与冰晶 Token 遥测全量改动，确认 WebGL 共享 uniform 引用、生产包隐私隔离及桌面/移动端实机视觉（`1280×800`、`390×844`）全部通过。
- 修补 4 处细节：`SolarEngine.ts` 土星↔月球退场 `outerWorldMask` 改为 `Math.min(1, ... + ...)` 消除起步微小凹陷、`dispose()` 置空 `telemetryScene`/`saturn`、`SaturnScene.ts` 4K 贴图增加 `saveData` 与 `maxTextureSize >= 4096` 判断，并补齐 `concepts/README.md`、`PROGRESS.md` 与 `HANDOFF.md` 文档同步。`pnpm test:telemetry`（5/5）、`pnpm typecheck` 与 `pnpm build`（1.18 s）全部通过。

## 2026-12-16 · Antigravity（Swarm）· 土星光学冰晶与数据棱晶视觉重做
- **前景三层光学裂面冰晶场（`src/scene/SaturnIceField.ts`、`src/scene/shaders/saturnIce.ts`、`src/scene/SaturnScene.ts`、`src/scene/shaders/saturn.ts`）**：
  - 彻底移除旧的 120 块正面顺光低模 `IcosahedronGeometry` 石块，新建 3 种 320 面高精度多频分形裂面冰岩原型（`glacierCrag`、`splinterCluster`、`fracturedBoulder`），编排为前景主冰晶（22/8 块）、贴环单向漂移碎冰（150/48 块）与掠环钻石冰尘面纱（1400/450 粒）三层景深。
  - 冰晶着色器接入真实 `uniforms.sun` 逆光、土星扁球体 `sunlight()` 本影与右侧暗区衰减、片元级 3D 冰裂内纹与微法线扰动、暗黑曜烟晶核（漫反射压至 `≤ 0.18`）、暖金/冷冰蓝菲涅尔边光、薄缘次表面透射与针尖镜面闪耀，开启 `depthWrite: true` 消除环带穿透，并将底部安全淡出线抬高至 `.readout` 金线之上。
- **数据曲线光学棱晶同步提质（`src/scene/SaturnTelemetryScene.ts`）**：
  - 主序列升级为细长双锥六方琢面光学棱晶（配 45° 四角星芒衍射），对比次序列升级为切角八方冰晶薄片（配 0° 十字星芒）；垂线改为 4 段顶点色向下渐隐光幕，星尘升级为自然漂浮微光散景。
- **验收**：经 `ice-qa` 两轮实机截图验收（`1280×800` 纯净模式两帧单向漂移、Overview 30D、Models、双模型对比、3× 进出生命周期、18° 轨道零回归、`390×844` 移动端与 `prefers-reduced-motion: reduce`）全部通过，0 控制台/WebGL 报错；`pnpm test:telemetry`（5/5）、`pnpm typecheck`、`pnpm build`（1.37 s）与 `git diff --check` 全绿。

## 2026-12-17 · Antigravity（Swarm）· 土星遥测精密交互、黑曜金按钮重设计与 Titan 升级
- **土星 Token Telemetry 精密交互与黑曜香槟金按钮体系（提交 `17e4fad`，已推送）**：新增 `useAnimatedNumber.ts`、`useOpticalSheen.ts`；升级 `TokenCurve.vue` 自停止磁吸阻尼游标、动态连线、碰撞刻度自动淡出与无缝改钉；实现 `SaturnDashboard.vue` SVG 环图列表双向耦合、滚动计数与 `1/2/3` 时间窗快捷键；重构 45° 斜切黑曜香槟金按钮、精密开关槽与微玻璃对比芯片；`SpaceCanvas.vue` 环带扫描改为合成层 `translate3d` 定位。`pnpm test:telemetry`（5/5）、`pnpm typecheck`、`pnpm build`（1.26 s）及 EgoLite 桌面/移动端双轮实机验收通过。
- **土卫六 Titan 视觉与交互升级（提交 `2f1e079`）**：新增 `titanSurface` / `titanHalo` / `titanTrail` 着色器实现卡西尼橙琥珀大气、土星本影与微倾 3D 公转星历尾迹；悬停 `MOON SCAN · VI` 透明准星锁球心，点击直达 `/saturn/telemetry?view=models`。`pnpm test:telemetry`（5/5）、`pnpm typecheck`、`pnpm build`（1.21 s）及 EgoLite 实机多帧验收通过。

## 2026-12-22 · Antigravity（Swarm）· 纯代码 GLSL 3D 体积星云、纯代码土星本体与双分屏实验室
- **纯代码 3D 体积宇宙星云默认上线（`src/scene/shaders/proceduralNebula.ts`、`src/scene/ProceduralNebula.ts`、`src/scene/SolarEngine.ts`、`nebula-lab.html`）**：
  - 0 KB 贴图实时 GLSL 体积云：8 层旋转 fBM + 脊状尘埃暗柱 + Beer-Lambert 吸收 + 背光电离边光 + ACES 色调映射 + 五星体色板自适应 + 地球日出眩光与旋涡星系；经 v1 → v2 → v2.1 两轮实机视觉精修后设为全站默认（保留 `?nebula=texture` 旧贴图回退），移动端自动降载 `uDetail = 0.65`。
  - 配套独立分屏对比实验室 `nebula-lab.html`（开发态专用，不污染 `dist/`）；实机多路由验收确认 `nebula*.webp` 零加载、0 报错、桌面 **159 FPS / 6.3 ms**、移动 **115–180 FPS**。
- **纯代码 3D 球面 GLSL 土星本体默认上线（`src/scene/shaders/proceduralSaturn.ts`、`src/scene/SaturnScene.ts`、`src/App.vue`、`saturn-lab.html`）**：
  - 0 KB 行星贴图真 3D 球面采样（Dave Hoskins `hash31` + 五次平滑 `vnoise3` + 56s 双相位无缝差动纬向风切变 + 约 14 条卡西尼云带与高频 `fwidth` 抗闪烁微丝 + 3 个反气旋椭圆风暴 + $C^\infty$ 有机北极六边形与“卡西尼玫瑰”极涡眼 + 精确环影与 `dive` 黄金边缘光剪影）；经 v1 → v2 视觉精修彻底消除晨昏线锯齿并校准 4K 奶油桃金色温，设为全站默认（保留 `?saturn=texture` 回退并同步 `App.vue` 土星左下角署名）。
  - 配套独立单画布 4K 剪裁分屏实验室 `saturn-lab.html`（三卡西尼机位、`8%–92%` 拖拽/键盘分屏线、实时 5 项着色器参数抽屉）；实机验收确认默认 `/saturn` 与 `/saturn/telemetry` 零加载 `saturn-2k/4k.webp` 与 `nebula*.webp`，桌面 **174–182 FPS（5.55 ms）**、移动端 360/390px **141 FPS** 零溢出。
- **构建与验证**：`pnpm test:telemetry`（5/5）、`pnpm typecheck`（0 错）、`pnpm build`（1.33 s，仅输出 `dist/index.html`，`dist/assets/*` 零隐私与实验页泄漏）、`git diff --check` 全部通过。

### 2026-12-22 · Codex 修复土星云带周期跳变

- 修正 proceduralSaturn.ts 双相位余弦混合权重，使每组云纹在自身坐标回绕时权重为零。保留 56 秒周期和原风速。
- Ego Browser 在 saturn-lab.html 固定 1000×640 视口，默认风速下采样跨越 28 秒、56 秒的相邻帧（间隔约 16.7 ms）。红通道差值 ≥3 的像素数分别从 13,176、13,264 降至 0、0，修复后最大差值均为 1。
- pnpm typecheck 和 pnpm build 通过，Vite 提示主包超过 500 kB。

### 2026-12-22 · Codex 星云深时观测

- 保留现有五套色彩与实验室，稳定尘埃柱和远景，细丝沿亮边向外逸散。用局部光回声替代整条周期扫描，弱化鼠标与飞行视差。属于艺术化延时表现。
- 顶栏星系图标切换 Real Time（冻结云气演化）、Deep Time（默认）、Time Lapse（5 倍）。独立累积星云时间，跟随行星调速，不影响卫星或地球时钟。减少动态效果时隐藏选择器并暂停星云演化。
- Ego Browser 检查 1280×800、390×844，手机无横向溢出。WebGL 采样三档及地球→火星→地球，时间未倒退，Real Time 增量为 0，采样无 GL 错误。星云实验室连续帧正常渲染，测试期间曾显示 10 FPS，未作本机性能定论。未逐星球长时回归。
- pnpm typecheck、pnpm build 通过，Vite 提示主包超过 500 kB。

### 2026-12-22 · Codex 星云实验室 C 版

- 新增实验室专用 nebulaField.ts，使用多尺度密度场、暗尘透射、局部电离亮边与光回声。第一版中心过暗，第二版叠加独立细丝层并降低扭曲。主站渲染入口保持原样。
- nebula-lab.html 默认左侧现版、右侧 Field C，共用相机、时间、参数与星点。S 切换 C 版与分屏，Legacy 保留旧贴图比较。
- Ego Browser 检查 1280×800 分屏、390×844 单幅、分隔线拖动到 31%、旧贴图加载和五套主题，WebGL 采样均无错误。帧率读数有波动，未作性能基准。pnpm typecheck、pnpm build、git diff --check 通过，保留主包大小警告。

### 2026-12-22 · Codex 将 Field C 接入主站

- 五个轨道页默认使用 Field C，复用地球日出和旋涡星系，保留独立星云时钟。主站单独压暗导航、航向尺和竖屏文字区域。实验室左侧 Ridge 保留旧版，右侧 Field C 保留原始亮度。
- Ego Browser 检查五个轨道页，WebGL 错误采样均为 0。调光后复核 1280×800 与 390×844 首页及实验室分屏。pnpm typecheck、pnpm build 通过，仍有主包大小提示。


### 2026-12-22 · Antigravity（Swarm）· 纯代码 3D 球面天王星默认上线与星云涌动联调

- 新增 `src/scene/shaders/proceduralUranus.ts` 与新旧分屏对比实验室 `uranus-lab.html`（`src/uranusLab.ts`、`src/uranusLab.css`）：0 KB 行星贴图 3D 球面采样天青玉冰巨星云带、JWST 非对称乳白极冠与有机极圈、甲烷冰亮云暴与哈勃暗涡、8 道竖环精确投影及丝滑晨昏线；根据用户实机反馈移除夜侧 59° 磁轴极光斑并同步将控制项精简为 `Limb Haze`，同时参照 Codex 土星修复同步修正 `proceduralUranus.ts` 64s 双相位余弦混合符号消除 32s/64s 周期跳变。
- 将纯代码天王星切换为全站默认（保留 `?uranus=legacy` 回退），同步更新 `src/App.vue` 土星/天王星纯代码左下角署名及 `uranus-lab.html` 跳转链接；配合 Codex `Field C` 全天域星云与顶栏 `Deep Time` 变速器完成全站 5 路由默认复验（`/uranus`、`/uranus/profile`、`/uranus?uranus=legacy`、`/`、`/saturn`），全流程 0 报错/0 着色器警告/0 贴图加载；`pnpm test:telemetry`（5/5）、`pnpm typecheck`、`pnpm build`（1.42s，`leaks=0`，`dist/index.html`）与 `git diff --check` 全绿。

### 2026-12-23 · Codex 无边框 CRT 设计定稿

- 新增 [终端设计稿](MARS_OUTPOST_CRT.md)和 [PulseIM 无边框概念图](concepts/mars-terminal/04-pulseim-frameless-crt.png)，已在 PLAN.md 标注视觉优先级。保留原计划与带机壳参考图。
- 已核对归档图片哈希和设计稿相对链接。网页尚未实施，交互与构建验收留待开发阶段。


### 2026-12-23 · Antigravity · 火星前哨站深度升级（GLSL 暮光地貌 + 四站无边框 CRT 投影 + Zpix 按需像素字体）

- **纯代码 3D 火星反色暮光天穹与风蚀地质着色器（`src/scene/shaders/marsSurfaceShaders.ts`）**：新增 0 KB 贴图 3D 天穹球（对齐夕阳方位的冷灰蓝 Mie 太阳晕、锈杏地平线、暮紫过渡至深靛天顶、缓漂冰晶卷云、稀疏微星与受光残月火卫一 Phobos，精简 `SpaceCanvas.vue` `.mars-sky` 为纯色底垫）；通过 `onBeforeCompile` 为地表注入世界空间非平铺风蚀沙纹与坡度基岩混合，为三层断崖注入盖尔陨石坑风格水平沉积岩层与裂隙，为玄武岩注入法线向上积尘着色。
- **前哨站工业建模与四站独立避障跟镜（`src/scene/MarsOutpostScene.ts`、`src/scene/marsTerminalProjection.ts`、`src/scene/SolarEngine.ts`、`src/components/SpaceCanvas.vue`、`src/App.vue`）**：3 种程序化风蚀玄武岩原型（断层板岩、棱角风棱石、阶梯露头）替代单一二十面体；补齐站间贴地绝缘电力/光纤管缆与压扣；改造 `pulseim` 底座前脸为居中嵌入式琥珀 CRT 监视器与动态均衡条；为 `terminal / pulseim / onegate / complianceagent` 四站各自登记世界空间 `screenCorners` 与专属特写机位，输出带 `quadStation / quadValid` 的投影；展开态换台按距离自适应 `420–850ms` 并基于包围盒在中继塔上方自动抬升避障。
- **无边框 CRT 玻璃投影、按需 `Zpix` 字体与像素示波拓扑（`public/fonts/zpix.woff2`、`src/data/marsProjects.ts`、`src/views/MarsSurfaceView.vue`、`src/components/MarsProjectTopology.vue`）**：严格按 [MARS_OUTPOST_CRT.md](MARS_OUTPOST_CRT.md) 与 [PLAN_MARS_OUTPOST.md](PLAN_MARS_OUTPOST.md) 实现无实体厚机壳的深色半透明微弧 CRT 玻璃投影、四站四色（`00` 薄荷绿总控台 / `01` 暖琥珀 / `02` 金黄 / `03` 冰青）、`Zpix`（12/24/36px）与系统无衬线（15–16px）混排、扫描线 `0.10` + 20fps 雪花 `0.02` + 换台 `120ms` 短暂干扰 + 显像管中心横线光栅展开/收束、同名四角牵引线、完整竞态防御（快切令牌、途中 `Esc`、星图打断清理、四角退化兜底）与 12 种像素图标示波拓扑。
- **Phase 1 + Phase 2 实机与构建验收**：
  - 地球首页 `/` 验证 `zpix.woff2` 请求数为 **0**（`dist/index.html` 维持 0.47 kB；主 JS 1,083.14 kB → 1,115.55 kB，CSS 148.46 kB → 151.81 kB，0 新增 3D 外部贴图）。
  - EgoLite 全端实机验收覆盖 `1280×800`、`1920×1080`、`390×844` 与 `prefers-reduced-motion: reduce`：四站直达、悬停双路径 HUD、连续快切与途中 `Esc`、窗口缩放、星图跳土星无回跳、穿梭艇返回 `/mars`、手机端 4 频道完整排布无横向溢出且拓扑节点展开平滑让位、减弱动效下噪点/光栅/数据光点全静默且焦点精准归还，全程控制台与 WebGL **0 报错**。
  - `pnpm test:telemetry`（5/5）、`pnpm typecheck`、`pnpm build`（1.15 s）与 `git diff --check` 全部通过。

### 2026-12-23 · Antigravity · 火星前哨站评审 4 项改进落地（待 Codex 联合审查）

- **光照统一与副标对比度**：`src/scene/MarsOutpostScene.ts` 与 `src/scene/shaders/marsSurfaceShaders.ts` 将天穹 Mie 太阳晕、火卫一 Phobos 受光相位、主方向光/阴影与 PMREM 反射全部收拢至单一太阳方向 `(-0.76, 0.245, -0.60)`，右前补冷天光维持设备正面金属细节；`src/views/MarsSurfaceView.vue` 收敛左天际 Mie 核心亮度并在标题下叠加无直边柔和径向暗衬、提亮 `Select a station to explore.` 对比度。
- **阅读区局部模糊玻璃**：保留 `.outpost-crt` 边缘通透（`blur(2px)`），仅在 `.crt-dossier`、`.crt-directory`、`MarsProjectTopology.vue` `.project-visual` 后方叠加羽化遮罩的局部磨砂压暗层（`5.5–6.5px` blur，无边框/无卡片边界）；修复负边距溢出与水平滚动条，`1280×800` 下 `CH-00 / 01 / 02 / 03` 全部 `overflowY: false`、`View on GitHub` 与遥测行一屏完整可见。
- **`CH-00` 基地线框图联动与三频道特征**：`CH-00` 新增真实坐标 SVG 平面线框图 `OUTPOST SCHEMATIC`（5 装置、太阳翼、管缆、车辙），与目录条目双向悬停/聚焦联动高亮并可点击切台/返航；`CH-01` 强化双向收发波形与脉冲速度、`CH-02` 强化双轨分流波形与异步计费虚线支路、`CH-03` 强化扫描波形与默认证据链高亮（`defaultEvidenceEdges: 2`）。
- **首屏按需拆分与飞向火星预取**：`src/scene/SolarEngine.ts` 改为动态 `import('./MarsOutpostScene')` 并暴露缓存式 `prefetchMarsOutpost()`（`flyTo('mars')` 触发），`src/App.vue` 将 `MarsSurfaceView` 改为 `defineAsyncComponent` 并在 `currentWorld === 'mars'` 时预取。实测构建首屏主 JS `1,115.55 → 1,035.17 kB`（gzip `325.17 → 298.49 kB`）、主 CSS `151.81 → 118.14 kB`（gzip `29.88 → 23.32 kB`），拆分出 `MarsOutpostScene-CfZ69hnm.js`（53.01 kB）、`MarsSurfaceView-BYqbPi4P.js`（32.01 kB）、`MarsSurfaceView-w0SKerA1.css`（38.74 kB）。
- **验证**：`pnpm test:telemetry`（5/5）、`pnpm typecheck`、`pnpm build`（1.19 s）、`git diff --check` 全绿；EgoLite 实测生产包（`http://127.0.0.1:4173`）地球首页 `/` `total: 16` 且火星分包与 `zpix.woff2` 请求均为 `[]`，飞抵火星轨道后 3 个火星 chunks 已预取完毕且 `zpix.woff2` 仍未请求；`glError: 0`、控制台 0 报错。已通过 Agent HUD 邀请 Codex 联合审查。

### 2026-12-23 · Antigravity · 修复 Codex 复核指出的 4 项问题

- **`SolarEngine.ts` 有限退避与显式失败态**：新增 `marsOutpostFailed`、`marsOutpostAttempts`（上限 2 次，间隔 `1200ms` 退避）、`marsOutpostRetryTimer` 与 `onMarsError` / `retryMarsOutpost()`；`dispose()` 与离开火星时清理重试计时器，彻底杜绝逐帧死循环请求；再次进入火星地表时允许干净重试。
- **`App.vue` 异步终端兜底界面**：`MarsSurfaceView` 的 `defineAsyncComponent` 补充 `delay: 180`、`timeout: 12000`、`onError`（最多自动重试 2 次）及 `MarsSurfaceErrorCard`（含「重新加载」与「返回轨道」按钮），并用 `:deep()` 确保子组件按钮样式一致生效；与 `marsOutpostError` 共用克制错误浮层。
- **消除 `+4px` 横向 `scrollWidth` 与磨砂圆角块感**：将 `MarsSurfaceView.vue` 的 `.crt-dossier::before` / `.crt-directory::before` 及 `MarsProjectTopology.vue` 的 `.project-visual::before` 均改为 `right: 0` 并提前羽化 `mask-image` 至 `transparent 90%`。
- **PMREM 太阳位置参数化**：`MarsOutpostScene.ts` 保存 `this.sunDir` 并在 `prepareEnvironment()` 中按等距柱状投影 UV 动态计算太阳光晕与对立天光像素坐标，消除硬编码 `(42, 56)`。
- **复核验证**：`pnpm test:telemetry`（5/5）、`pnpm typecheck`、`pnpm build`（1.09 s）、`git diff --check` 全绿；EgoLite 在 `http://127.0.0.1:4173` 实测拦截 `MarsOutpostScene-*.js` 仅触发 `resourceHits: 2` 后停止并弹出错误卡，拦截 `MarsSurfaceView-*.js` 正确弹出错误卡（按钮样式复拍确认一致），解禁点击「重新加载」均恢复至 5 个装置；`1280×800` 下 `CH-00 / 01 / 02 / 03` `.crt-scroll` 全部 `{ dx: 0, dy: 0 }`、`glError: 0`。

### 2026-12-25 · Antigravity（Swarm）· 火星前哨站 5 座 Blender 5.3.1 硬表面精模与按需 GLB 接入

- **建模规范与可复现管线（`scripts/blender/`）**：由 `blender-arch`（Neon XHigh）编写 `MODEL_SPEC.md` 与 `mars_common.py`（`Z-up ↔ Y-up` 与 `PAD_DECK_Y = 0.082` 换算、16 材质 PBR 暮光色板、全 `bmesh` 硬表面原语、`validate_station` 契约校验及保 `corner_normals` 的静态网格合批 `merge_static_meshes`）；并行产出 `build_terminal.py`、`build_pulseim.py`、`build_onegate.py`、`build_complianceagent.py`、`build_shuttle.py` 及总览场景 `mars_outpost_showcase.blend`（1.19 MB）。
- **合批导出产物（`public/models/mars/*.glb`）**：经 Blender 5.3.1 串行校验导出，总 `meshes` 从 `1,200 → 215`（5.6× 降 batch），总面数保持 **`71,010`（`delta=0`）**，总体积从 `2.80 → 2.40 MiB`（`-14.3%`）：`terminal.glb`（411.0 KB / 10,948 tris）、`pulseim.glb`（583.9 KB / 16,892 tris）、`onegate.glb`（514.0 KB / 13,648 tris）、`complianceagent.glb`（449.3 KB / 14,724 tris）、`shuttle.glb`（500.0 KB / 14,798 tris）；全部 `min_z = 0.0`、`shuttle` 轴对齐未烘焙航向角。
- **Three.js 懒加载与评审修复（`src/scene/marsModels.ts`、`src/scene/MarsOutpostScene.ts`、`src/scene/SolarEngine.ts`）**：`fetch + AbortSignal` 与 GLB magic (`0x46546c67`) 校验后动态导入 `GLTFLoader`（独立拆包 `46.41 kB` / gzip `13.59 kB`），支持 `?marsModels=procedural` 一键回退、失败静默保留程序化占位及 `dispose()` 显存回收；零误差重绑 `anchor_*`、`screen_*`、避障包围盒、`anim_*` 发光动画与 `pulseim` 扩散电波环；落地 `prefers-reduced-motion: reduce` 异步加载补帧及 `glass` 自发光上限放宽至 `1.0` + `receiveShadow = true`。
- **验证结果**：`pnpm test:telemetry`（5/5）、`pnpm typecheck`（0 错）、`pnpm build`（1.17 s，主 JS `1,058.72 kB` / gzip `304.69 kB`）、`git diff --check` 全绿；EgoLite 实机验收（`1280×800`、`390×844`、`prefers-reduced-motion: reduce`）确认地球 `/` 零 `.glb`/`GLTFLoader`/`zpix` 请求、`?marsModels=procedural` 零 `.glb` 请求、5 份合批 GLB 全 `200 OK`、45 帧中位 **`5.6 ms`（`178.6 FPS`）**、四频道 `.crt-scroll` 全 `{ dx: 0, dy: 0 }`、`errors: []`。

### 2026-12-25 · Antigravity（Swarm）· 火星混合地形（Blender 宏地貌断崖与风蚀岩块 + GLSL 微沙纹）

- **Blender 地形管线（`scripts/blender/TERRAIN_SPEC.md`、`build_mars_cliffs.py`、`build_mars_rocks.py`）**：导出不合批静态网格（`merge_static=False`）的 3 层沉积断崖 `public/models/mars/mars_cliffs.glb`（873.0 KB / 3 meshes / 25,920 tris，裙边埋深 `Z = -2.4m`，线性顶点色 `COLOR_0`）与 5 原型风蚀玄武岩 `public/models/mars/mars_rocks.glb`（36.1 KB / 5 meshes `rock_ventifact/slab/outcrop/boulder/cluster` / 1,552 tris）。
- **Three.js 混合接入（`src/scene/marsModels.ts`、`src/scene/MarsOutpostScene.ts`）**：保留连续程序化沙地与 `heightAt(x, z)` 贴地函数不变，按需懒加载两份地形 GLB 并叠加 `enhanceEscarpmentMaterial()` / `enhanceBasaltRockMaterial()` GLSL 沉积岩层与顶面积尘，支持 `?marsModels=procedural` 一键回退；同步修复 3 条既有 `toNonIndexed()` 控制台告警，EgoLite 实机验收 0 报错/0 告警、中位 **178.6 FPS（5.6 ms）**。
