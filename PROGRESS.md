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
2. **月球实验舱深度模块**：当前 3 个实验站采用轻量 SVG 参数滑块占位原型，后续可按需替换为独立 WebGL/物理积分模块。
3. **内容数据管线与线上部署**：将 `content/` 目录纳入构建期数据解析，并完成线上静态托管部署验收。
