# 火星前哨站混合地形精模规范（TERRAIN_SPEC）

> 适用范围：第二期混合地形升级（Blender 宏观地质骨架 + 既有 GLSL 微观质感）  
> 产物资产（零贴图、无 Draco、`export_yup=True`、**`merge_static=False`**）：
> 1. `public/models/mars/mars_cliffs.glb`（目标 `18k–32k` tris，`< 1.3 MB`）
> 2. `public/models/mars/mars_rocks.glb`（5 个独立岩石原型，合计 `1,300–1,900` tris，`< 160 KB`）  
> 构建脚本：`scripts/blender/build_mars_cliffs.py`、`scripts/blender/build_mars_rocks.py`

---

## 1. 架构红线与坐标基准

1. **沙地 `ground` 与 `heightAt(x, z)` 保持 100% 不变**：
   - `src/scene/MarsOutpostScene.ts` 现有程序化沙地网格、5 座站台 `pad()`、站间电缆、漫游车辙、扬尘与尘雾粒子全部维持原 `heightAt(x, z)`，零浮空/零穿模风险。
   - 坐标映射沿用 `scripts/blender/MODEL_SPEC.md`：
     - `three_to_blender(tx, ty, tz) = (tx, -tz, ty)`
     - `blender_to_three(bx, by, bz) = (bx, bz, -by)`
     - **注意**：`mars_cliffs.glb` 与 `mars_rocks.glb` 挂载在场景原点 `(0, 0, 0)`（**不叠加**站台甲板 `PAD_DECK_Y = 0.082`！）。
2. **`export_glb` 必须传 `merge_static=False`（关键避坑！）**：
   - `mars_common.export_glb(..., merge_static=False)` 必须显式关闭静态合批：
     - `mars_rocks.glb` 需保留 5 个独立命名的 `rock_*` 原型网格，若合批会被合并成单网格导致按名提取失败；
     - `mars_cliffs.glb` 依赖逐顶点/逐角点 `Color` 顶点色属性（`COLOR_0`），`merge_static_meshes` 面向硬表面装置未拷贝 `color_attributes`，关闭合批可原样保留 `Color` 与 3 层结构（仅 3 个 draw call，性能已极致）。
3. **复用既有 GLSL 着色器（`src/scene/shaders/marsSurfaceShaders.ts`）**：
   - 断崖材质接入 `enhanceEscarpmentMaterial()`（世界空间水平沉积岩层、垂直节理裂隙、朝上台面风尘、`vertexColors: true`）；
   - 岩石实例材质接入 `enhanceBasaltRockMaterial()`（朝上火星铁锈细尘、陡立背阴暗玄武岩、由 `InstancedMesh.setColorAt` 驱动个体明暗变化，**不启用** `vertexColors`）。

---

## 2. `mars_cliffs.glb` 宏观陨石坑缘与峡谷断崖规范

### 2.1 镜头张角、天际与火卫一净空硬约束

场景默认全景相机位于 Three.js `(0, 4.23, 19.0)` → 望向 `(0, 1.48, -5.0)`，同时兼容 `1920×1080`、`1280×800`、`390×844` 竖屏及 4 座站台 CRT 特写侧视：

- **全景横向覆盖（绝不露崖边）**：3 层断崖呈**弧形 Jezero / Gale 陨石坑缘半环形剧场**（左右两翼向相机侧轻微前收），最小横向半宽：
  - 近层 `cliffs_near`（Blender `Y ≈ 28..44`）：`X ∈ [-64, +64]`
  - 中层 `cliffs_mid`（Blender `Y ≈ 50..68`）：`X ∈ [-88, +88]`
  - 远层 `cliffs_far`（Blender `Y ≈ 78..108`）：`X ∈ [-122, +122]`
- **前景站台净空（绝不碰触穿梭艇与光伏阵）**：
  - 最远装置 `shuttle` 位于 Three.js `(13.5, y, -13.8)`（`pad r = 2.82`，后缘 `z ≈ -16.62` → Blender `Y ≈ +16.62`）。
  - `cliffs_near` 最前端碎石坡脚须保持在 **Blender `Y >= +24.0`**（主崖墙在 `Y ≈ 30..44`），预留 `> 7m` 沙地缓冲带。
- **消除旧版左侧直线接缝（深埋坡脚硬指标）**：
  - 实算 `heightAt(x, z)` 在远端（`r >= 36`）的极值区间为 **`[-0.905 m, +1.185 m]`**。
  - 所有 3 层断崖前缘的崩塌碎石裙（talus scree）必须呈自然波浪扇形延展并**统一深埋至 Blender `Z <= -2.2`（推荐 `-2.4`）**，彻底消除断崖底部与起伏沙地交界处的生硬直线接缝。
- **落日暮光与右上 Phobos 净空（硬指标）**：
  - 主光源 `sunDir = (-0.76, 0.245, -0.60).normalize()`（左后低空落日，暖霞带集中在仰角 `+3°..+9°`，冷蓝 Mie 太阳晕在左上方）。
  - 火卫一 Phobos 固定在天空球方向 `normalize(0.30, 0.142, -0.943)`（仰角 `+8.16°`、右偏 `+17.65°`），从全景与特写机位推算其视线高度：
    - `Y = 34`（`X ≈ +17`）处光线高 `~12.2m` → `cliffs_near` 在 `X ∈ [+8, +28]` 顶高 **`<= 5.5 m`**；
    - `Y = 60`（`X ≈ +25`）处光线高 `~16.1m` → `cliffs_mid` 在 `X ∈ [+14, +38]` 顶高 **`<= 10.5 m`**；
    - `Y = 95`（`X ≈ +36`）处光线高 `~21.4m`（特写低机位 `~16.7m`）→ `cliffs_far` 在 `X ∈ [+20, +55]` 顶高 **`<= 14.5 m`**。
  - **构图剪影节奏**：左右两翼较高形成陨石坑剧场画框，左/右中远景各有辨识度鲜明的平顶方山（Mesa / Butte）剪影，中央与落日/Phobos 走廊适度收低，托出 5 座前哨站轮廓与反色暮光天空。

### 2.2 节点层次、地质层次与面数预算

| 节点名 | Blender 类型 | 深度范围 (Blender `Y`) | 顶高范围 (Blender `Z`) | 地质形态特征 |
| --- | --- | --- | --- | --- |
| `mars_cliffs` | `EMPTY`（原点，单位缩放） | — | — | 断崖唯一根节点 |
| `cliffs_near` | `MESH`（挂于 `mars_cliffs`） | `+26 .. +46` | `-2.4 .. +5.8`（两翼局部至 `+6.8`） | 清晰水平沉积台阶（benches）、竖向侵蚀冲沟（gullies）、扇形波浪碎石坡脚（talus） |
| `cliffs_mid` | `MESH`（挂于 `mars_cliffs`） | `+48 .. +72` | `-2.4 .. +11.8`（Phobos 走廊 `<= 10.5`） | 3～5 座侵蚀平顶方山（Buttes / Mesas）与错落峡谷豁口、硬朗断崖立面 |
| `cliffs_far` | `MESH`（挂于 `mars_cliffs`） | `+76 .. +110` | `-2.4 .. +16.5`（Phobos 走廊 `<= 14.5`） | 连绵弧形陨石坑缘山脊线，融入 `FogExp2('#966253', 0.0148)` 空气透视 |

- **面数预算**：3 层合计 **`18,000 – 32,000` 三角面**（`.glb < 1.3 MB`，零贴图）。
- **法线与绕序校验**：开面地形幕布**禁止盲目调用 `recalc_face_normals`**（易整片翻转背对相机）；须由规则网格绕序保证每面法线朝向**上方 `+Z` 与相机 `-Y`**（自检平均 `normal.y < 0` 且 `normal.z > 0`，零 NaN），平滑着色配合约 `42°–50°` 锐边折痕（Three.js 侧 `flatShading: false`）。

### 2.3 材质与顶点色（`COLOR_0` 线性规范）

- 统一挂单一干净材质 `mars_cliffs_mat`（`Principled BSDF`：**`Base Color = (1.0, 1.0, 1.0, 1.0)`** 纯白以免二次压暗顶点色，`Roughness = 0.98`，`Metallic = 0.02`，`use_backface_culling = True`）。
- 顶点色属性：在每个网格上创建名为 **`Color`** 的颜色属性（推荐 `mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")` 或 `FLOAT_COLOR` / `POINT`，确保 glTF 导出为标准 `COLOR_0`）。
- **必须经过 `sRGB → Linear` 转换**（直接调用 `mars_common.hex_to_linear_rgba` 后按明暗系数缩放！严禁把 sRGB 0–1 直接写入，否则 Three.js 下会严重发白发灰）。
- 分层基准色板（与原场景暮光与雾色无缝衔接）：
  - `cliffs_near`：基色 `#814033`；坡脚碎石略暖（向沙地 `#8c513e` 过渡）、冲沟凹槽压暗 `×0.74`、台面顶帽略亮 `×1.12`；
  - `cliffs_mid`：基色 `#9d5040`；峭壁背阴 `×0.80`、平顶方山迎光顶面 `×1.14`；
  - `cliffs_far`：基色 `#794852`（暮紫褐远山色调，底部压低 `×0.76`、山脊线 `×1.10`）。

---

## 3. `mars_rocks.glb` 精雕火星玄武岩原型规范

### 3.1 根节点与 5 个固定原型契约

| 节点名 | Blender 类型 | 目标三角面 | 地质特征描述 |
| --- | --- | --- | --- |
| `mars_rocks` | `EMPTY`（原点，单位缩放） | — | 岩石原型库唯一根节点 |
| `rock_ventifact` | `MESH`（直挂 `mars_rocks`） | `240 – 340` | 毅力号照片式风棱石：三棱锐脊、微凹风磨光面、偏心削尖顶 |
| `rock_slab` | `MESH`（直挂 `mars_rocks`） | `200 – 300` | 水平层理裂解的扁平玄武岩板岩：阶梯断边、锐利劈裂面 |
| `rock_outcrop` | `MESH`（直挂 `mars_rocks`） | `280 – 380` | 沉积露头岩：明显 2～3 级横向层阶 + 局部风蚀内凹底切 |
| `rock_boulder` | `MESH`（直挂 `mars_rocks`） | `280 – 380` | 撞击溅射多面体巨石：硬朗棱角崩裂面、不对称沉稳重心 |
| `rock_cluster` | `MESH`（直挂 `mars_rocks`） | `300 – 420` | 3～4 块大小错落、局部半嵌合的自然砾石簇（增强近景层次） |

- **总面数预算**：5 个原型合计 **`1,300 – 1,900` 三角面**（`.glb < 160 KB`，零贴图）。

### 3.2 几何归一化、埋地与材质契约

1. **局部变换归零（关键！）**：Three.js 侧直接提取每个原型网格的 `mesh.geometry` 喂给 `THREE.InstancedMesh`。因此 5 个原型对象的 `location`、`rotation_euler` 必须均为 **`(0, 0, 0)`**、`scale` 必须为 **`(1, 1, 1)`**，全部尺寸/偏移直接烘焙在顶点坐标中！
2. **单位半径与底部微埋**：
   - 水平外接半径归一化至 **`~0.95 – 1.08 m`**（直接兼容现有 `scatterBasalt()` 的 `size` 与 `(1.1, yScale, 0.82)` 非均匀缩放分布）。
   - 竖向范围（Blender `Z` = Three.js `Y`）：中心靠近 `Z = 0`，底面平稳闭合且延伸至 **`Z_min ∈ [-0.48, -0.34]`**、顶面 **`Z_max ∈ [+0.45, +0.62]`**（`rock_slab` 可略扁至 `[-0.36, +0.36]`），确保在沙丘斜坡以 `heightAt(x, z) - size * 0.1` 倾斜散落时永不露底或浮空。
3. **封闭流形与风蚀锐棱法线**：
   - 5 个原型均为闭合实体（`recalc_face_normals` 严格朝外，无空洞、无非有限值顶点）。
   - 使用 `set_smooth_by_angle(obj, angle_deg=44.0..48.0)`（Three.js 侧 `flatShading: false`），保留风棱硬脊折线，同时避免粗糙低模折纸感与圆滑塑料鹅卵石感。
4. **共享材质（供 `InstancedMesh.setColorAt` 着色）**：
   - 5 个原型统一挂 `mars_rock_mat`（`Principled BSDF`，**`Base Color = #ffffff`**，`Roughness = 0.95`，`Metallic = 0.04`，`use_backface_culling = True`，**不写顶点色**）。

---

## 4. Three.js 接入与验收清单

1. **懒加载与降级**：`src/scene/marsModels.ts` 扩展 `loadMarsTerrainModel('mars_cliffs' | 'mars_rocks', { signal })`，沿用 `fetch + AbortSignal + GLB magic` 校验、`?marsModels=procedural` 跳过逻辑及 `dispose()` 防泄漏回收。
2. **断崖材质替换**：加载 `mars_cliffs.glb` 后遍历网格，按需启用 `vertexColors: Boolean(geo.attributes.color)` 并绑定 `enhanceEscarpmentMaterial()`（`color: '#ffffff'`, `roughness: 0.98`, `metalness: 0.02`, `flatShading: false`, `castShadow = false, receiveShadow = false`），挂载后隐藏 `proceduralCliffsGroup` 并触发 `onModelLoaded?.()`。
3. **岩石原型实例化**：加载 `mars_rocks.glb` 后按固定顺序提取 `rock_ventifact`、`rock_slab`、`rock_outcrop`、`rock_boulder`、`rock_cluster` 的 `BufferGeometry`（单原型缺失容错回退），套用 `enhanceBasaltRockMaterial()`（`color: '#ffffff'`, `roughness: 0.95`, `metalness: 0.04`, `flatShading: false`，不开启 `vertexColors`），通过复用 `populateRockInstances(...)` 保持与站点/车辙的避让约束（可于中远景左右走廊点缀 2–4 块英雄巨石），挂载后隐藏 `proceduralRocksGroup` 并触发 `onModelLoaded?.()`。
4. **既有警告清零**：`makeBasaltPrototype()` 中 `base.index ? base.toNonIndexed() : base` 消除 3 条 Three.js 控制台警告。
5. **实机视觉验收点**：
   - 全景 `1280×800` / `1920×1080` 与 `390×844` 左右无崖壁断点，左侧原水平直线接缝彻底消失；
   - 落日冷蓝太阳晕与右上弯月火卫一 Phobos 100% 清晰无遮挡；
   - 近/中/远景风棱石与砾石簇自然嵌地、背阴深玄武岩 + 顶面积尘质感鲜明，零悬浮、不挡站台/电缆/车辙；
   - `prefers-reduced-motion: reduce` 补帧正常，`?marsModels=procedural` 平滑回退，地球首页 `/` 零地形 GLB 请求，帧率保持流畅（`medianMs <= 8ms`）。
