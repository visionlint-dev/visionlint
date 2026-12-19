# 「两枚像不像」

一批图标里,哪两枚用户分不出来。

几何那几条规则(`logo-bleed`、`logo-center`、`logo-stroke`……)量的是**单枚**图标画得好不好。
这一族量的是**两枚之间**:同一分类里摆着两枚几乎一样的图标,用户就分不出哪个是哪个。
这是「图标库」最要紧的一半,却是几何规则测不到的 —— 两个图元各自都合规,摆在一起照样撞。

```bash
vlint alike ./icons --at 24            # 一批图标里分不出来的两枚
vlint alike ./icons --at 24 --json     # 机器可读
vlint alike ./icons --at 48            # 架构图里用的尺寸,判定不一样
vlint alike ./icons --threshold 0.85   # 门槛放低,捞得更多
```

分组 = 图标所在的子目录(同一分类)。**只比组内的两枚** —— 跨分类不构成撞车。

---

## 怎么算「像」

图标是画出来的,像不像得看**画出来的像素**,不是看路径数据。
所以这条量法要先栅格化:SVG → 目标尺寸的 RGBA(wasm 里的 resvg 画的)。

栅格化之后比三个信号,三个都要高才算像:

| 信号 | 量的是什么 | 为什么要有它 |
|---|---|---|
| **颜色** | 两者都着墨的像素上的平均色差 | 同一个形状换了颜色,分得出 —— 颜色差得多就不算撞 |
| **结构·亮度** | 亮度格子图(16×16)的梯度方向 | 白卡片打底那套(图表图标):卡片整块一样,里面的圆盘还是色块,得看明暗走向 |
| **结构·着墨** | 着墨格子图(16×16)的梯度方向 | 线稿那套(bootstrap、simple icons):画布大半是空的,相邻格多半一样亮,亮度梯度全是噪声 |

三者取**最小的那个**。

### 为什么不是只看一个

三个都是踩出来的:

- **只看颜色** → 误报。白卡片上淡淡的圆盘(`#f0f9ff`)跟几个淡淡的色块,颜色几乎一样,
  可它们一眼能分 —— 因为圆盘有边、形状不一样。
- **只看亮度** → 线稿那套整片误报。bootstrap 2078 枚,两两相比 216 万对,
  门槛 0.90 下有 **7.3 万对**「像」—— 线稿的格子大半是平的,谁亮谁暗全是「一样」。
- **只看���墨** → 白卡片那套误报。卡片整块都是墨,里面画的是什么,着墨看不出来。

三个都算、取最小之后:同一批 bootstrap 从 7.3 万对降到 **1504 对**,
而其中「几乎一模一样」(≥0.999)的那几对是**真重复**(下面有例子)。

### 门槛

| 门槛 | 自绘那批 776 枚(24px) | 什么样 |
|---|---|---|
| 0.90 | **15 对** | 逐对看过,全是真像 |
| 0.85 | 74 对 | 仍然基本是真像,多的是「同一族里差一点点」 |

门槛是**看的人定的**,不是算出来的。0.90 是「分不出来」那条线;0.85 是「该去改改」那条线。

门槛不是「标准」,是**给人看的清单** —— 这一族报出来的是「去看看这一对」,不是「这两枚是错的」。

---

## 尺寸有影响

同一枚图标在 24px 的目录页与 48px 的架构图里,判定不一样 —— 小的细节在 24px 下就没了。

iconbase 自绘那批:24px 下 15 对,48px 下 13 对。**排序也不一样**:
`browser/window` 在 24px 是 0.967、48px 是 0.975(大一点更分得出);
`combo/echarts` 相反。

所以 `--at` 是必填的语义,不是装饰 —— 跟 `logo` 族那几条一个道理。

---

## 实测:iconbase 那 18,795 枚

24px,门槛 0.90:**19,586 对**。其中:

- 自绘那批(776 枚):**15 对** —— 下面列的那些
- 第三方那批:绝大多数是**真重复**,例如
  - `bootstrap/back` 与 `bootstrap/subtract` —— 路径数据逐字相同
  - `noto/astronaut-dark-skin-tone` 与 `noto/man-astronaut-dark-skin-tone`
  - `twemoji` 的肤色变体,127 对
  - `firebase/auth` 与 `firebase/firebase` —— 21 对
- 「几乎一模一样」(≥0.999)共 **222 对**,散在第三方那几套里

第三方那几套改不了(条款),但这份清单有用:**它说明上游那几套本身有重复**,
iconbase 收进来的时候可以顺手合并。

### 自绘那批最像的 15 对(24px)

| 像 | 两枚 | 分在哪 |
|---|---|---|
| 0.976 | `filetype:csv` ↔ `filetype:spreadsheet` | 只差一个角上的折痕 |
| 0.967 | `frame:browser` ↔ `frame:window` | 顶栏那三个点 |
| 0.946 | `weather:sunrise` ↔ `weather:sunset` | 箭头的方向(这一对本来就该像) |
| 0.933 | `people:adult` ↔ `people:police` | 警帽在 24px 下看不见 |
| 0.929 | `filetype:csv` ↔ `filetype:markdown` | 表格 vs 波形线 |
| 0.929 | `sec:certificate` ↔ `sec:dlp` | 角上的对勾 vs 红点 |
| 0.929 | `vis:combo` ↔ `vis:echarts` | 两张一样的柱状图卡片 |
| 0.921 | `frame:whiteboard-professor` ↔ `frame:whiteboard-teacher` | 两个人 + 白板 |
| 0.921 | `weather:cloudy` ↔ `weather:overcast` | 同一朵云,描边深浅不同 |
| 0.921 | `weather:hail` ↔ `weather:snow` | 云下面的小点 vs 雪花 |
| 0.917 | `filetype:markdown` ↔ `filetype:spreadsheet` | 同一张纸,线的颜色不同 |
| 0.910 | `dev:bom` ↔ `dev:prd` | 同一个蓝标签,里面的符号不同 |
| 0.904 | `dev:feasibility` ↔ `dev:milestone` | 两张橙色的纸 |
| 0.903 | `filetype:doc` ↔ `filetype:text` | 同一张纸 |
| 0.900 | `frame:whiteboard-doctor` ↔ `frame:whiteboard-professor` | 白板前的人 |

**「像」不等于「错」** —— `sunrise/sunset` 那种镜像本来就该像,人看了就知道。
这一族报的是「去看看」,不是「这两枚错了」。

---

## 已知的地方

- **线稿那一套天生像**。bootstrap、simple icons 都是单色线稿,门牌上写得清清楚楚,
  但形状上就是一堆线条 —— 门槛抬到 0.95 还是有 1200 多对。第三方那几套改不了,自己那批别用线稿。
- **只比同一组**。跨分类的两枚不构成撞车 —— `infra:server` 与 `vis:server` 本来就该像。
- **形状一样颜色不同 = 分得出** ⇒ 不报。数据库那十来个品牌图标都是同一个圆柱,
  但颜色不同,用户在列表里分得出 ⇒ 不报。这是**有意的**:
  这一族量的是「用户分不分得出」,不是「画法一样不一样」。

---

## 代码在哪

| 位置 | 干什么 |
|---|---|
| `crates/visionlint-svg-core/src/lib.rs` | `rasterize()` —— SVG → 目标尺寸的 RGBA(resvg) |
| `crates/visionlint-svg-core/src/wasm.rs` | `vlint_svg_raster` —— 给 JS 调的口子 |
| `packages/visionlint/src/svg/wasm.ts` | `rasterizeSvgBytes()` |
| `packages/visionlint/src/likeness.ts` | 三个信号 + 比较 |
| `packages/visionlint/src/cli/index.ts` | `vlint alike` |
| `packages/visionlint/test/likeness.test.js` | 回归测试(每一个都是真踩过的坑) |

栅格化放在 Rust 那头,是为了 npm 包**不引入任何运行时依赖**(wasm 里自带 resvg)。
