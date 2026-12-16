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

## 2026-12-14 · 月球光照与资源 · Codex

- 以观察者为月相基准，在着色器内把透视可见球冠映射回半球。近地平线阴影为局部近似，非完整地形投影。地出由相机围绕月心转动和实际球体深度遮挡完成，地球采用艺术缩放。
- 底图仍为 Solar System Scope 2K。高清资源取自 [NASA Scientific Visualization Studio · CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/)（Ernie Wright，NASA/GSFC，LRO/LROC/LOLA）。颜色图 lroc_color_16bit_srgb_4k.tif 经对比度匹配转为 moon-4k.webp。高程 ldem_16_uint.tif 使用半米单位和 10 km 偏置，按 0–22 km 编码，缩至 4096×2048 并用无损 WebP 保存。高程纹理须使用 NoColorSpace。

## 2026-12-14 · STN-02 演示边界 · Codex
- 轨道沿用当前月相。CopernicusScene 近景采用 ImageGen 由 concepts/lunar-survey/02-slingshot-sandbox.png 衍生的无界面纹理 copernicus-study.webp 与程序化起伏网格，独立镜头和固定光照，非实测地形。倍率用于镜头演示。纹理失败时保留全球模型近景。
- SlingshotSurvey.vue 在月心二体模型中计算双曲线，入射速度取无穷远相对速度，第二个滑块沿用近月点高度。地貌、时间和轨道显示不按真实比例，未模拟地球摄动。

## 2026-12-14 · Codex · STN-02 贴图更新
- 主站使用 concepts/lunar-survey/copernicus-banana-b-dramatic.jpg，原 copernicus-study.webp 仅供对比。地形按画面特征拟合，仍为示意。

## 2026-12-14 · Codex · 黄金地平线与竖环细流
- 土星采用 A 版构图。9° 相机视场控制前环的透视放大，环面仰角按停泊视线设为 18°。仰角读数来自当前相机与环面法线。航向、导航栏与场景通过世界标识对应。
- [Solar System Scope](https://www.solarsystemscope.com/textures/) 的 [2K](https://www.solarsystemscope.com/textures/download/2k_saturn.jpg) 与 [Ultra](https://www.solarsystemscope.com/textures/download/8k_saturn.jpg) 土星图遵循 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。读取到的实际尺寸分别为 2048×1024、4096×2048，转为 WebP，运行时进行调色、光照与云带扰动。保留站点页脚署名。
- 两颗行星共用 ringFlow 的差速计算，角速度为观赏性近似。土星用带 mipmap 的径向密度图控制可见环及投影，天王星只变材质内部采样，不旋转时间线坐标。
- 这次没有接入个人用量、统计接口或近环交互。

## 2026-12-15 · Codex · 土星统计与数据隔离

- 首页固定 18°，详情镜头沿环面上方弧线下降至约 5°。真实环面和近景冰晶继续使用同一透视相机，数据晶体使用同一渲染器的正交绘制阶段。HTML 日期读数与 SVG 回退共享归一化坐标，模型对比采用相同的线性纵轴。无额外常驻动画循环。
- 只做 Overview 和 Models。服务端取主快照中的今日、近期逐日、月度与累计，旧日期仅补活动时区日历内属于当前统计客户端的观测值。用来源总量，缓存、推理不再重复加。归档有完整标记时省略的分项代表零，无完整标记时保留总量并隐藏分项。未知日期保留时间轴空位。
- 本机 Vite 开发中间件限制回环地址和同源 GET，响应禁止缓存。仅详情可见时每分钟重读，快照写盘时间作为更新标识。工具内部格式将来可能变化，解析或当月对账失败会保留上次有效数据，首次失败则标注 Demo 并允许重试。正式构建仅使用固定种子样例，不引入按项目归属、会话或费用导出。
