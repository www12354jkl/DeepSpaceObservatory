# PLAN · 火星前哨站（Mars Outpost）深度升级合并实施计划（v2）

> 本计划整合原三维环境方案与 [MARS_OUTPOST_CRT.md](MARS_OUTPOST_CRT.md) 的无边框悬浮 CRT 投影规范，作为统一实施蓝图。
> 视觉最终帧基准：[04-pulseim-frameless-crt.png](concepts/mars-terminal/04-pulseim-frameless-crt.png)（无边框悬浮玻璃），不再采用旧版厚铁壳方案 [03-pulseim-amber-crt.png](concepts/mars-terminal/03-pulseim-amber-crt.png)。

---

## 一、目标总览

在不新增任何外部 3D 贴图（贴图增量 **0 KB**）且不增加地球首页首屏网络请求与构建体积的前提下，完成火星前哨站三维环境与交互终端的全面升级：

1. **实体留在火星地表，放大到眼前的只有无边框 CRT 玻璃**：
   机壳、螺钉、散热片、信标、实体状态灯与管缆全部落在 3D 场景模型上；前景仅呈现一整片深色半透明微弧玻璃（柔和暗角 + 弧面反光 + 边缘荧光余辉），无厚外框、无机械按键、无二次嵌套子卡片、无虚构信号百分比。
2. **四站独立 3D 推镜 + 严格同名四角 `matrix3d` 展开 + 跨站避障跟镜**：
   点击 `terminal`、`pulseim`、`onegate`、`complianceagent` 任意一台设备，相机推近该设备自己的 3D 小屏，从其玻璃四角牵引并按 `expandTerminalQuad` / `terminalMatrix` 展开专属荧光色无边框 CRT；站内换台时玻璃保持原位、短暂干扰后背后 3D 镜头自动检测障碍（避开中继塔）平滑换位，按 `Esc` 收回至当前所看设备小屏。
3. **3D GLSL 火星反色暮光天穹 + 精细风蚀地貌与前哨工业细节**：
   用纯代码 3D GLSL 暮光天穹球取代原有 2D CSS `.mars-sky`（实现冷蓝 Mie 太阳晕、锈橙地平线、深靛天顶、缓漂高空冰云、微星与火卫一 Phobos 的 3D 镜头联动）；注入世界空间非平铺风蚀沙纹、盖尔风格沉积岩断崖与岩顶积尘玄武岩着色器；新增 3 种程序化棱角岩石原型、站间电缆及 `pulseim` 正面主琥珀 CRT 屏。

---

## 二、共享接口契约

在 `src/data/marsProjects.ts` 新增：
```ts
export type MarsScreenStationId = 'terminal' | MarsProjectId;
export type MarsPhosphorTheme = 'mint' | 'amber' | 'gold' | 'cyan';

export interface MarsStationFocusState {
  station: MarsScreenStationId;
  progress: number; // 0 = 全景, 1 = 站点特写
}
```

在 `src/scene/MarsOutpostScene.ts` 升级投影导出结构：
```ts
export interface MarsOutpostProjection {
  targets: MarsTargetPoint[];
  screenQuad: MarsTerminalQuad;
  quadStation: MarsScreenStationId;
  quadValid: boolean; // 校验 4 点均在近平面前、无 NaN、非退化、未严重越界
}
```

> 复用 `src/scene/marsTerminalProjection.ts` 中的 `expandTerminalQuad` 与 `terminalMatrix`，并补充退化行列式与无效四角兜底。

---

## 三、分模块实施清单

### 模块 1 · 纯代码火星暮光天穹与地质着色器（`src/scene/shaders/marsSurfaceShaders.ts`）
- [x] `createMarsSkyDome(sunDir)`：3D 暮光天穹球（`BackSide`、`depthWrite: false`、`fog: false`、`renderOrder: -10`，每帧锚定相机），呈现冷灰蓝 Mie 太阳晕、锈橙地平线、暮紫中空、深靛天顶、缓漂高空冰晶卷云、稀疏微星与同光源受光相位的微缩火卫一 Phobos。
- [x] `enhanceMarsTerrainMaterial`：世界空间非平铺风蚀沙纹、坡度玄武岩/浮尘混合、迎阳微弱硅砂掠射高光（保留原生 PBR 阴影与 IBL）。
- [x] `enhanceEscarpmentMaterial`：盖尔陨石坑水平沉积岩层、垂直节理裂隙与崖顶夕阳微光。
- [x] `enhanceBasaltRockMaterial`：按世界法线向上分量自动在岩顶覆盖火星橘红细尘。

### 模块 2 · 3D 前哨站精细建模、逐站四角投影与避障跟镜（`MarsOutpostScene.ts` / `SolarEngine.ts` / `SpaceCanvas.vue` / `App.vue`）
- [x] 3 种程序化风蚀玄武岩原型（`angularSlab`、`erodedBoulder`、`stratifiedOutcrop`）替代单一二十面体碎石，保持站点与车辙避让及阴影拆分。
- [x] `pulseim` 底座前脸改造为居中主嵌入式琥珀 CRT 监视器（`1.18 × 0.50`）+ 倾斜遮阳檐 + 左右状态格；补齐 3 条贴地站间绝缘电缆；点亮 4 台设备全景活态迷你扫描屏；精简 `SpaceCanvas.vue` `.mars-sky` 仅作纯色底垫。
- [x] 注册 4 站点 `screenCorners` 与专属特写机位，输出带 `quadStation` 与 `quadValid` 的投影；展开态换台按距离自适应 `420–850ms` 并检测设备包围盒（必要时抬升弧线避开中继塔 `onegate`）。

### 模块 3 · 无边框 CRT 玻璃投影、`Zpix` 按需字体与示波拓扑（`public/fonts/zpix.woff2` / `marsProjects.ts` / `MarsSurfaceView.vue` / `MarsProjectTopology.vue`）
- [x] 自托管 SolidZORO/zpix-pixel-font 官方 `zpix.woff2` 至 `public/fonts/zpix.woff2`，仅在火星终端作用域按需加载，不预载。
- [x] 四站四色配置（`00 terminal` 薄荷绿、`01 pulseim` 暖琥珀、`02 onegate` 金黄、`03 complianceagent` 冰青）与 `CH-00` 前哨站总控台索引；内容、链路与 GitHub 地址严格以 `src/data/marsProjects.ts` 为准，不编造虚构信号百分比。
- [x] 无边框深色半透明微弧 CRT 玻璃投影（约 `80vw × 70vh`、无厚外框/螺钉/二次卡片）：顶行 4 频道反白滑块 + `ESC · RETURN`，双栏 52% / 48%；`Zpix`（12/24/36px）用于频道/标题/短标签，中文正文采用系统无衬线 15–16px；扫描线 `0.08–0.12`、20fps 雪花 `0.012–0.025`（默认关常态刷新带）、换台/开机干扰 `100–150ms`、显像管横线开关机光栅、严格同名四角牵引线。
- [x] 完整竞态与降级防线：`quadStation` 校验、无效四角回退淡出、快速连切只保留最后一次、途中 `Esc` 取消旧动画并优先收回当前目标、打开星图清理定时器/动画；`≤ 920px` 单栏并保留手机节点就近展开让位；`prefers-reduced-motion: reduce` 即时切换零闪烁。
- [x] `MarsProjectTopology.vue` 升级为淡网格 + 四角十字刻度 + 像素节点图标 + 有向连线 + 流动数据光点 + 底部真实三行组件遥测与闪烁像素块光标 `█`。

---

## 四、两阶段推进与验收标准

### Phase 1（火星新天穹地貌 + `CH-01 PulseIM` 单站无边框样机试镜）
- [x] 记录改动前首页 `/` 网络请求与构建体积基线。
- [x] 完成模块 1 + 模块 2 完整地貌/天穹/设备升级，并落地 `CH-01` 无边框 CRT 玻璃样机。
- [x] 在 `1280×800` 与 `1920×1080` 实机截屏审片，确认通信碟可辨认、玻璃通透度、字体清晰度、噪点克制度与开关机节奏。

### Phase 2（全四站展开、跨站避障与全端竞态回归）
- [x] 精调 `CH-00`、`CH-02`、`CH-03` 机位与四色视觉，验证跨站避障抬升（不穿中继塔）、连续换台后立即 `Esc`、浏览器前进后退、途中开星图与窗口缩放。
- [x] 验证 `390×844` 移动端（频道/退出/GitHub 可触达、无横向溢出、手机拓扑连续点选不跳动）及 `prefers-reduced-motion: reduce`。
- [x] 验证五座装置取景角、双路径 HUD、穿梭艇返航正常；核对地球首屏不预载 `zpix.woff2`；通过 `pnpm test:telemetry`、`pnpm typecheck`、`pnpm build`、`git diff --check`。
