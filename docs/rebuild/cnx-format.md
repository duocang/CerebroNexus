# CNX 数据集格式（版本 1）

这是 CNX 格式的独立说明：照着它可以不看 CerebroNexus 的源码写出或读出一个数据集。规范的原文在 `docs/rebuild/spec.md` 第 4 节，两者不一致时以规格为准；清单的机器可读定义是 `inst/cnx/manifest.schema.json`（JSON Schema draft-07，每个对象的键都列全，不允许其他键）。

本文里的 JSON 示例都是真实写入器的输出，每一段标了它对应的 Schema 定义，`tests/testthat/test-cnx-format-doc.R` 逐段用 Schema 校验。要看一份包含所有内容的完整数据集，用 `tests/protocol-samples/tiny.cnx/`（300 个细胞，136 个文件，477 KB，每类内容都有；`full` 级校验通过）。

## 1. 一个数据集是什么

一个目录，名字以 `.cnx` 结尾：

```
<名字>.cnx/
  manifest.json                    清单：描述所有内容，决定指纹
  build.json                       工具版本、时间、写入时的说明；不参与指纹
  cells/names.txt.gz               细胞名，每行一个
  meta/<id>.u8|u16|u32|f32|i32     元数据列
  meta/<id>.levels.json.gz         分类列的 level（超过 256 个时才单独成文件）
  proj/<id>.f32                    投影坐标，逐点交错
  expr/<eid>/genes.txt.gz          基因名，每行一个
  expr/<eid>/index.bin             基因索引
  expr/<eid>/chunks.txt.gz         每块一行：字节数、MD5
  expr/<eid>/c/<千位>/<块号>.bin.gz  表达块
  groupstats/<eid>/<列id>.mean.f32|.pct.f32
  spatial/<sid>/rows.u32|xy.f32|bounds.bin|mol.bin|mol.genes.txt.gz
  spatial/<sid>/img/<iid>/l<k>.png|jpg
  traj/<tid>/rows.u32|xy.f32|pseudotime.f32|state.<dtype>|edges.f32
  immune/<rid>/rows.u32|clone_{gene,nt,aa,strict}.i32
  hla/<cid>/graph.bin|members.bin|nodes.tsv.gz
  trekker/…                        两套坐标、分类、字段、图片、info.json
  tables/<id>.qs2                  只给 R 用的表
  gene_lists.json
```

规则：

1. 目录里只有 `manifest.json`、`build.json` 和清单列出的资源，不得有其他文件。
2. 数据集写成后不可修改；要改就写一个新目录，指纹随之改变。
3. 二进制数组没有文件头，小端序；类型 `u8`、`u16`、`u32`、`i32`、`f32`、`f64`。形状写在清单里。
4. 文本一律 UTF-8、LF 换行。
5. 路径只用小写字母、数字和 `/ . _ -`，不超过 64 个字符。名字（列名、投影名、基因名）不进路径，路径用三位编号（`000`、`001`…）；名字写在清单里。
6. 压缩逐资源声明，只有 `none` 和 `gzip`；gzip 头的操作系统字节固定 255。
7. 行号从 0 开始。所有按细胞对齐的数组长度都是 `n_cells`，顺序与 `cells/names.txt.gz` 一致。
8. 缺失值：`f32` 用 NaN，`i32` 用 −2147483648，分类列用一个名为 `N/A` 的 level。
9. 清单里没有时间、绝对路径、工具版本、用户名。

## 2. 指纹、版本与校验

- 指纹是 `"cnx1-"` 加 `manifest.json` 全部字节的 MD5。清单列出每个资源的字节数和 MD5，所以清单的字节决定全部内容。
- 清单顶层有 `"format": "cnx"` 和 `"version": 1`。读取器遇到其他版本必须报错，不得尝试读。
- 同样的输入、同样的参数，写入器写出的清单和资源逐字节相同。唯一的例外是 `tables/*.qs2`：它们是 R 的序列化，字节随 R 和 qs2 的版本而变，内容不变。
- 校验分两级：`manifest`（清单符合 Schema、每个资源存在且字节数相符、没有多余文件）和 `full`（再核对每个资源的 MD5，并做语义检查：编码小于 level 数、行号升序且不越界、基因索引与块一致、图片尺寸与声明一致、HLA 网络的边不越界、`tiled` 图的原文件头与清单一致等）。R 里是 `validateCerebro(path, level)`，返回每个问题一行的表（资源路径、类别、说明）；类别 `link` 是只记路径的显微图的文件不在了或字节数变了。
- 浏览器不验 MD5，只核对字节数。

## 3. 资源描述

清单里每个资源是这样一个对象：

```json def=array
{"path": "proj/000.f32", "dtype": "f32", "shape": [90, 2], "bytes": 720, "hash": "md5:65b217e7373269afc88f284e09e50595", "codec": "none"}
```

- `bytes` 是磁盘上的字节数（压缩后），`shape` 是解压后的逻辑形状（一维或二维）。
- 非数组资源的 `dtype` 是 `text`、`json`、`png`、`jpeg`、`svg`、`qs2` 或 `tiff`，没有 `shape`。`tiff` 是显微图的原文件（OME-TIFF、QPTIFF 或普通 TIFF），原样拷贝，`codec` 一定是 `none`。
- `packed`：几个数组首尾相接放在一个文件里，没有 `shape`，有 `parts: [{name, dtype, n}, …]`，按文件里的顺序。每一部分的起始字节必须是它元素大小的整数倍，所以宽的类型排在前面。

```json def=packed
{"path": "expr/000/index.bin", "dtype": "packed", "parts": [{"name": "chunk", "dtype": "u32", "n": 30}, {"name": "offset", "dtype": "u32", "n": 30}, {"name": "nnz", "dtype": "u32", "n": 30}, {"name": "max", "dtype": "f32", "n": 30}, {"name": "mean", "dtype": "f32", "n": 30}], "bytes": 600, "hash": "md5:339e7588c14feb5b35555d511b760c85", "codec": "none"}
```

`tree` 是一个目录，里面是很多文件（OME-Zarr 存储、单通道 TIFF 的文件夹、多文件 OME-TIFF），只用在 `tiled` 图片的 `source.res`（第 8 节）。`path` 是目录，`bytes` 是所有文件字节数之和，`hash` 是**索引文件**的 MD5。索引文件是同一位置的 `<目录>.index.json.gz`（目录 `spatial/000/img/001/src` 的索引是 `spatial/000/img/001/src.index.json.gz`），内容是 `[{path, bytes, hash}, …]`，`path` 相对该目录，按路径的字节序排序，不重复，不得有绝对路径、盘符、反斜杠、`..` 或空段。目录里的文件保持原名（`Channel_0.tif`、`.zarray`、`0.0.0.0.0`），所以不受第 1 节"小写字母"规则的约束，但整个目录不得有索引没列出的文件，索引列出的每个文件都要在。索引文件属于这一项资源，不算多余文件。

```json def=tree
{"path": "spatial/000/img/001/src", "dtype": "tree", "bytes": 400, "hash": "md5:5d3d0a1d6b7a9c0f2f4e8f11a0d2c3b4", "codec": "none"}
```

```json def=tiff
{"path": "spatial/000/img/001/src/a.ome.tif", "dtype": "tiff", "bytes": 300, "hash": "md5:0c6a8e0f6f4f5d3b9a2c1e7d8b4a5f60", "codec": "none"}
```

`manifest` 级校验核对：索引读得出且格式对；索引里每个文件都在、字节数相符；目录里没有索引之外的文件；各文件字节数之和等于 `bytes`。`full` 级再核对索引的 MD5 和每个文件的 MD5。问题的类别：文件缺（`missing`）、字节数不符（`size`）、多出的文件（`extra`）、MD5 不符（`hash`）、索引读不出或有坏项（`tree`）。

## 4. 清单的顶层

键的顺序固定，每个键都在，没有内容的写 `null`（数组类的写 `[]`）。

| 键 | 内容 |
|---|---|
| `format`、`version` | `"cnx"`、`1` |
| `dataset` | `name`、`organism`、`description`、`date_of_analysis`、`observation_unit`（细胞、核、spot 等）、`source`（自由文本，不含路径） |
| `n_cells` | 细胞数 |
| `cells` | `{"names": 资源}` |
| `meta` | 元数据列的数组，见第 5 节 |
| `groups` | `columns`（作为分组变量的列名）、`main_group`（默认分组，没有分组列时为 `null`）、`cell_cycle`（`null` 或一个分组列名） |
| `sample_column` | 声明哪一列元数据是样本，或 `null` |
| `projections` | 投影的数组，见第 6 节 |
| `expression` | 特征空间的数组，见第 7 节 |
| `gene_lists` | 基因列表（根目录的 `gene_lists.json`，名字到基因名数组）的资源，或 `null` |
| `spatial` | `{sections, sample_column, roi_column}` 或 `null`，见第 8 节 |
| `trajectories`、`immune`、`hla`、`trekker` | 见第 9 至 12 节 |
| `tables` | 给 R 的表，见第 13 节 |
| `defaults` | 作者预设，见第 14 节；没设置时为 `null` |
| `pages` | 这个数据集能显示的页面，由写入器按内容算一次（`projection`、`expression`、`linked_views`、`spatial`、`trajectory`、`immune`、`hla`、`trekker`、`markers`、`most_expressed`、`pathways`、`extra`）；Viewer 和 Builder 只读它，不再各自判断 |

## 5. 元数据列

分类列（编码是 level 的序号，从 0 起）：

```json def=meta_categorical
{
  "id": "000",
  "name": "cluster",
  "kind": "categorical",
  "dtype": "u8",
  "levels": ["1", "2", "3", "4", "5", "6"],
  "counts": [50, 50, 50, 50, 50, 50],
  "colors": null,
  "na_level": null,
  "res": {
    "path": "meta/000.u8",
    "dtype": "u8",
    "shape": [300],
    "bytes": 300,
    "hash": "md5:6d137cf44d817ddb7bf80f965643ede8",
    "codec": "none"
  }
}
```

- `dtype` 取决于 level 数：`u8`（至多 256 个）、`u16`（至多 65,536）、`u32`。
- level 至多 256 个时写在 `levels` 里，更多时写成 `levels_res`（一个 `json` 资源，gzip）。**二选一**；读清单的代码要用精确取值（R 里 `[["levels"]]`），不能用 `$levels`。
- `counts` 是每个 level 的细胞数；`colors` 是每个 level 的默认颜色（小写 `#rrggbb`）或 `null`；`na_level` 是表示缺失的 level 的序号，没有缺失为 `null`（源数据的缺失由写入器追加一个叫 `N/A` 的 level）。
- 逻辑列写成分类列，levels 为 `["FALSE","TRUE"]`；因子保留自己的 level 顺序，包括没用到的（`counts` 为 0）；其他的 level 用自然排序（同键的字符串按字节序，所以不随平台变）。

数值列：

```json def=meta_numeric
{
  "id": "010",
  "name": "percent_mt",
  "kind": "numeric",
  "dtype": "f32",
  "min": 0.170000002,
  "max": 14.96,
  "res": {
    "path": "meta/010.f32",
    "dtype": "f32",
    "shape": [300],
    "bytes": 1200,
    "hash": "md5:2bc8199047333cde84022d78a8a35c1b",
    "codec": "none"
  }
}
```

整数列在全部取值的绝对值不超过 2^31−2 时写成 `i32`，否则 `f32`。`min`、`max` 忽略缺失和无穷，全是缺失时为 `null`；`f32` 列取舍入成 f32 后的值，写成 9 位有效数字。

## 6. 投影

```json def=projection
{
  "id": "001",
  "name": "pca",
  "dims": 3,
  "axes": ["pca_1", "pca_2", "pca_3"],
  "bounds": [[-2.23407602, 2.53083181], [-2.85967445, 2.36516333], [-2.63712835, 2.68483996]],
  "res": {
    "path": "proj/001.f32",
    "dtype": "f32",
    "shape": [300, 3],
    "bytes": 3600,
    "hash": "md5:9ccfe8c6d093399c61ae4d0c1c615f4c",
    "codec": "none"
  }
}
```

`dims` 是 2 或 3，`res` 是 `[n_cells, dims]` 的 f32，逐点交错（x0,y0,x1,y1…）。坐标缺失写成 NaN；`bounds` 每轴一个 `[最小, 最大]`，忽略缺失。

## 7. 表达矩阵

一个数据集可以有几个特征空间（例如 RNA 和空间 assay），共用同一套细胞行号。

```json def=expression_space
{
  "id": "000",
  "name": "RNA",
  "assay": "RNA",
  "layer": "data",
  "n_genes": 120,
  "value_dtype": "f32",
  "codec": "gzip",
  "n_chunks": 17,
  "genes": {
    "path": "expr/000/genes.txt.gz",
    "dtype": "text",
    "bytes": 207,
    "hash": "md5:9b433f313bfbc7dec2530cbfdd1fc433",
    "codec": "gzip"
  },
  "index": {
    "path": "expr/000/index.bin",
    "dtype": "packed",
    "parts": [
      {"name": "chunk", "dtype": "u32", "n": 120},
      {"name": "offset", "dtype": "u32", "n": 120},
      {"name": "nnz", "dtype": "u32", "n": 120},
      {"name": "max", "dtype": "f32", "n": 120},
      {"name": "mean", "dtype": "f32", "n": 120}
    ],
    "bytes": 2400,
    "hash": "md5:f203f711d16c7621d20ab24b18be97c4",
    "codec": "none"
  },
  "chunks": {
    "path": "expr/000/chunks.txt.gz",
    "dtype": "text",
    "bytes": 386,
    "hash": "md5:4b5dd95c7920fdf5d9a8e08cf1cd974a",
    "codec": "gzip"
  },
  "chunk_path": "expr/000/c/{d}/{n}.bin.gz",
  "groupstats": [
    {
      "id": "000",
      "mean": {
        "path": "groupstats/000/000.mean.f32",
        "dtype": "f32",
        "shape": [120, 6],
        "bytes": 2880,
        "hash": "md5:6370bf484a06101b149a356a2d11fabb",
        "codec": "none"
      },
      "pct": {
        "path": "groupstats/000/000.pct.f32",
        "dtype": "f32",
        "shape": [120, 6],
        "bytes": 2880,
        "hash": "md5:0c494a45e7f95100866d824300f91ff8",
        "codec": "none"
      }
    }
  ]
}
```

按基因存，因为 Viewer 的所有取数都是按基因的。

**基因索引 `index.bin`**（packed，五个等长数组，长度都是基因数 G）：

| 数组 | 类型 | 含义 |
|---|---|---|
| `chunk` | u32 | 该基因所在的块号 |
| `offset` | u32 | 该基因在解压后的块里的字节偏移 |
| `nnz` | u32 | 非零细胞数 |
| `max` | f32 | 最大值，按全部细胞算（零也参与） |
| `mean` | f32 | 在全部细胞上的均值（零也计入）；值先取 f32 再用 double 累加 |

**表达块**：解压后是若干基因的记录首尾相接，每条记录是 `nnz` 个 u32（非零细胞的行号，升序，**差分编码**：第一个是绝对值，其后每个是与前一个的差）加 `nnz` 个 f32（对应的值）。一个基因的记录是 8×`nnz` 字节。

**分块**：按基因序号顺序，目标默认 2 MiB。记录达到目标值的基因独占一块（当前块已有内容就先封掉）；其他基因加进当前块，加完累计字节达到目标值就封（所以一块可能比目标值大，但不到两倍）。`nnz` 为 0 的基因不占字节，索引里 `chunk` 和 `offset` 写 0，读端看到 `nnz` 为 0 就不取块；没有任何非零值时 `n_chunks` 为 0。块文件路径由 `chunk_path` 模板给出（`{d}` 填块号整除 1000 的三位数，`{n}` 填六位块号）。清单不逐块列资源；`chunks.txt.gz` 每块一行 `<字节数> <MD5>`。

**分组统计**：`groupstats` 里每个分组列一项，`mean` 和 `pct` 是 `[基因数, level 数]` 的 f32（行是基因，列是该列的 level，顺序同元数据列的 `levels`），分别是各 level 的均值和表达细胞比例。

不用范围请求，因为 httpuv 的静态文件不支持（已实测）；块文件加指纹网址即可不可变缓存。

## 8. 空间数据

```json def=section
{
  "id": "000",
  "name": "s_a",
  "n": 150,
  "expr_id": "000",
  "rows": {
    "path": "spatial/000/rows.u32",
    "dtype": "u32",
    "shape": [150],
    "bytes": 600,
    "hash": "md5:062ddc113946d38f698afd843957e6cc",
    "codec": "none"
  },
  "xy": {
    "path": "spatial/000/xy.f32",
    "dtype": "f32",
    "shape": [150, 2],
    "bytes": 1200,
    "hash": "md5:d6851e00c2cf49e25c56ec515b341e3b",
    "codec": "none"
  },
  "bounds": [[2.06883597, 1020.26483], [0.135201097, 699.688904]],
  "point_size": 6,
  "images": [],
  "boundaries": {
    "res": {
      "path": "spatial/000/bounds.bin",
      "dtype": "packed",
      "parts": [
        {"name": "cell", "dtype": "u32", "n": 21},
        {"name": "start", "dtype": "u32", "n": 22},
        {"name": "xy", "dtype": "f32", "n": 126}
      ],
      "bytes": 676,
      "hash": "md5:92cba7548eb7b824fca01f8509598e73",
      "codec": "none"
    },
    "n_polygons": 21,
    "n_vertices": 63
  },
  "molecules": {
    "res": {
      "path": "spatial/000/mol.bin",
      "dtype": "packed",
      "parts": [
        {"name": "gene", "dtype": "u32", "n": 400},
        {"name": "start", "dtype": "u32", "n": 11},
        {"name": "xy", "dtype": "f32", "n": 800}
      ],
      "bytes": 4844,
      "hash": "md5:3dd6745a2f79e28cf1c379a6ddd49c37",
      "codec": "none"
    },
    "genes": {
      "path": "spatial/000/mol.genes.txt.gz",
      "dtype": "text",
      "bytes": 52,
      "hash": "md5:b8362b01f0c6412314f2f1bae3e84d3f",
      "codec": "gzip"
    },
    "n": 400,
    "total_count": 5000,
    "truncated": true
  },
  "presets": {
    "rotation_degrees": 90,
    "flip_x": true,
    "point_size": 6,
    "point_opacity": 0.8,
    "rois": {
      "R1": {"rotation_degrees": 45, "point_size": 4},
      "R2": {"point_opacity": 0.5}
    }
  }
}
```

- `rows` 是本 section 的细胞在全数据集里的行号（升序、无重复），`xy` 是对应的坐标。一个细胞可以属于多个 section。
- **坐标系**：写入器把所有 section 规范成同一种：x 向右、y 向下，单位是该 section 第 0 层图片的像素（没有图片时是源坐标）。Viewer 里没有任何坐标翻转。
- `expr_id` 指向用哪个特征空间；`point_size` 是数据坐标下的默认点直径。
- `presets` 是作者预设，没有则为 `null`；键固定顺序，没给的键不写：`rotation_degrees`、`flip_x`、`flip_y`、`point_size`、`point_opacity`、`rois`。前三项是这个 section 打开时视图的初始朝向，点和图一起转（先翻转再旋转，`rotation_degrees` 为正时在屏幕上逆时针，绕面板中心）。`point_size`（1 至 20）、`point_opacity`（0.1 至 1）的单位和范围同 `defaults.point_size`、`defaults.point_opacity`：给了就先于 `defaults` 和页面默认，用户在页面里改了仍覆盖，重置回预设。`rois` 是 `{<ROI 列的取值>: {rotation_degrees, point_size, point_opacity}}`（每个 ROI 至少一项，键按字节序），同样先于 section 的预设，只在 `spatial.roi_column` 不为 `null` 时有；某个 ROI 没写的项取 section 的，section 也没写的取 `defaults`。Trekker 图片的 `preset` 只有前三项。`manifest` 级核对：`rois` 需要 `roi_column`、取值在该列的 level 里（level 直接列在清单里时）、键按字节序，问题的类别是 `schema`。写入器：`add_section(presets = list(...))`。
- `boundaries`：`bounds.bin`（packed：`cell` u32 每个多边形所属细胞的行号、`start` u32 每个多边形的顶点起止、`xy` f32 顶点）。`molecules`：`mol.bin`（packed：`gene` u32 基因编码、`start` u32 每个基因的起点、`xy` f32），基因字典是 `mol.genes.txt.gz`；每个 section 至多 200,000 个点，超过时均匀抽样并置 `truncated`。

图片：

```json def=rgb_image
{
  "id": "000",
  "label": "he",
  "kind": "rgb",
  "affine": [1, 0, 0, 1, 0, 0],
  "levels": [
    {
      "width": 1030,
      "height": 700,
      "res": {
        "path": "spatial/000/img/000/l0.png",
        "dtype": "png",
        "bytes": 29286,
        "hash": "md5:e9127fee67cf53329ce78ff088838b71",
        "codec": "none"
      }
    },
    {
      "width": 515,
      "height": 350,
      "res": {
        "path": "spatial/000/img/000/l1.png",
        "dtype": "png",
        "bytes": 34673,
        "hash": "md5:e123c6eb31a922976995b91fd8bdfb37",
        "codec": "none"
      }
    },
    {
      "width": 258,
      "height": 175,
      "res": {
        "path": "spatial/000/img/000/l2.png",
        "dtype": "png",
        "bytes": 18865,
        "hash": "md5:dff857d53d6a8dd6185a4eb0e99a203d",
        "codec": "none"
      }
    }
  ],
  "roi": [100, 900, 50, 600],
  "opacity": 0.8
}
```

`opacity` 是图片的初始不透明度，0 至 1，可以不写，不写等于 1；`rgb` 与 `tiled` 都适用。用户在页面里改的是视图状态，不写回，"重置"回到它。`affine` 是 `[a, b, c, d, e, f]`，`x' = a·x + c·y + e`，`y' = b·x + d·y + f`，把第 0 层图片的像素映到 section 坐标。第 0 层是原图（PNG 或 JPEG 的字节原样拷贝；长边超过 8,192 时反复减半）；其后每层长宽减半，直到长边不超过 512。`roi` 是 `[xmin, xmax, ymin, ymax]`（section 坐标）或 `null`。

### 8.1 大显微图（`kind: "tiled"`）

金字塔 OME-TIFF、多通道、多文件、QPTIFF、OME-Zarr 的图不解码、不缩小：像素留在原文件里，Viewer 按瓦片取。`images` 里 `rgb` 和 `tiled` 可以并存，`label` 不重复。

```json def=tiled_image
{
  "id": "001",
  "label": "multiplex",
  "kind": "tiled",
  "affine": [1, 0, 0, 1, 0, 0],
  "source": {
    "format": "ome-tiff",
    "res": {
      "path": "spatial/000/img/001/src/a.ome.tif",
      "dtype": "tiff",
      "bytes": 300,
      "hash": "md5:0c6a8e0f6f4f5d3b9a2c1e7d8b4a5f60",
      "codec": "none"
    },
    "url": null,
    "link": null
  },
  "width": 64,
  "height": 48,
  "dtype": "u16",
  "samples": 1,
  "rgb": false,
  "byte_order": "little",
  "size_z": 1,
  "size_t": 1,
  "physical_size": {"x": 0.5, "y": 0.5, "z": null, "unit": "µm"},
  "channels": [
    {"name": "DAPI", "color": "#0000ff", "visible": true, "min": 0, "max": 4000, "colormap": null},
    {"name": "CD3", "color": "#00ff00", "visible": true, "min": 0, "max": 4000, "colormap": null}
  ],
  "levels": [
    {"width": 64, "height": 48, "tile_w": 16, "tile_h": 16, "compression": 1, "predictor": 1, "photometric": 1, "strips": 1, "strip_h": 16},
    {"width": 32, "height": 24, "tile_w": 16, "tile_h": 16, "compression": 1, "predictor": 1, "photometric": 1, "strips": 1, "strip_h": 16}
  ],
  "region": null,
  "index": null,
  "roi": null
}
```

- `source`：`format` 是 `ome-tiff`、`tiff`、`qptiff`（`res` 是一个 `tiff` 资源），或 `ome-tiff-multifile`、`tiff-folder`、`ome-zarr`（`res` 是一个 `tree` 资源）。`res`、`url`、`link` **有且只有一个**不是 `null`：`res` 是拷进数据集的原文件；`url` 是远程图像（没有 `userinfo`，TIFF 文件夹不能是远程的）；`link` 是 `{path, bytes}`，只记路径，不拷贝（第 4.8.1 节）。
- `width`、`height`、`dtype`、`samples`：第 0 层的大小和样本类型。`dtype` 是 `u8`、`u16`、`u32`、`i8`、`i16`、`i32`、`f32`（Zarr 的 `f64` 由 R 转成 `f32`）。`rgb` 为真时每个像素是 8 位 3 或 4 个交错样本（`samples` 是 3 或 4），只有一个通道；否则 `samples` 是 1，一个通道一个平面。`byte_order` 是未压缩样本的字节序（Zarr 一律 `little`，因为 R 已经解开）。
- `size_z`、`size_t`：Z 平面数和时间点数。`physical_size` 是每个像素的物理大小 `{x, y, z, unit}`，`z` 是 Z 平面的间距（没有时 `null`），整项没有时 `null`。
- `channels`：作者预设，每个通道一项；`min`、`max` 是显示窗口，`colormap` 是 `null` 或 `viridis`、`magma`、`inferno`、`plasma`、`hot`、`jet`、`bone`、`copper`、`greys`。通道名不重复，`min` 小于 `max`。
- `levels`：从大到小，第 0 层是原图的像素，不减半。每层 `width`、`height`、`tile_w`、`tile_h`，加上浏览器解码要用的 `compression`（TIFF 压缩编号：1 无、5 LZW、7 JPEG、8 Deflate、32773 PackBits、32946 旧 Deflate、34712 JPEG 2000；Zarr 一律 1）、`predictor`（1 或 2）、`photometric`（TIFF 的 PhotometricInterpretation）、`strips` 和 `strip_h`。条带存储的平面（一个条带只有几行）按每约 256 行并成一个**虚拟瓦片**：`strip_h` 是一个条带的行数，`strips` 是一个虚拟瓦片并了几个条带，`tile_h` 等于二者之积；真正的瓦片时 `strips` 是 1，`strip_h` 等于 `tile_h`。
- `region`：图属于哪个区域（`spatial.roi_column` 的一个取值），`null` 表示整个 section。`roi` 同 `rgb` 图片。
- `index`：`null`，或下面的瓦片位置索引。OME-Zarr 和远程图像没有索引（Zarr 的块路径由坐标算出，远程文件运行时读取）。

**瓦片位置索引** `spatial/<sid>/img/<iid>/tiles.bin`，`packed`，四部分按这个顺序：

| 部分 | 类型 | 内容 |
|---|---|---|
| `offsets` | `f64` | 每个瓦片（或条带）在其文件里的字节偏移，所有目录首尾相接。用 `f64` 是因为文件可超过 4 GB，`f64` 精确到 2^53 |
| `counts` | `u32` | 同一个瓦片的字节数，0 表示文件里没存 |
| `dirs` | `u32` | 每个**目录**（IFD：某个 z、t、通道在某一层的一页）五个数：`file`、`first`、`n`、`tables_at`、`tables_len` |
| `tables` | `u8` | 各目录的 JPEG 表（TIFF 标签 347）首尾相接 |

目录的次序：`d = level + n_levels × (channel + n_channels × (z + size_z × t))`，都从 0 数，`rgb` 的图 `n_channels` 是 1。一个目录的五个数：`file` 是它所在的文件在 `tree` 索引里的位置（单个 TIFF 为 0）；`first` 和 `n` 是它在 `offsets`、`counts` 里的起点和个数；`tables_at` 和 `tables_len` 是它的 JPEG 表在 `tables` 里的起点和长度（没有则都为 0）。这一层第 `ty` 行第 `tx` 列的瓦片是项 `first + ty × across + tx`（`across` 是每行的瓦片数）；条带并成虚拟瓦片的层，第 `ty` 个虚拟瓦片是项 `first + ty × strips` 起的至多 `strips` 项，`tx` 只能是 0。清单里 `dirs` 的个数一定是 `5 × n_levels × n_channels × size_z × size_t`，`offsets` 和 `counts` 的个数相同；`manifest` 级校验核对这些。

校验：除了 Schema，`manifest` 级核对各部分要彼此一致（`source` 只有一个来源、`source.res` 的类型与 `format` 相配、第 0 层与整图同尺寸、各层依次变小、`rgb` 与 `samples`、`dtype`、通道数相配、通道名不重复且 `min` 小于 `max`、`region` 需要 `roi_column`、OME-Zarr 的 `byte_order` 与 `compression`、索引的个数），问题的类别是 `schema`；文件本身（`tiff`、`tree`）按第 3 节核对。

### 8.2 写入器怎么写 `tiled` 图片（VIV-05，`R/cnx_writer_tiled.R`、`R/cnx_tiled_copy.R`、`R/img_tiff_decode.R`）

`w$add_section(images = list(list(file | url, label, affine, roi, region, channels, link)))`：`file` 是 TIFF 类文件（`.tif`、`.tiff`、`.ome.tif(f)`、`.qptiff`）、`*.companion.ome`、一个文件夹（每通道一个 TIFF，或 OME-Zarr 存储）；PNG、JPEG 仍是 `rgb`。`region`、`channels`、`link`、`url` 只给 `tiled`，给了 PNG 或 JPEG 就报错。

- **只读头和目录**：写入器用 `img_open()` 读描述，不读第 0 层像素；描述里的宽高、类型、通道、物理像素、层原样写进清单。读取器的错误码（`image_too_coarse`、`image_corrupt`、`image_unsupported`、`image_mismatch`、`image_missing`）保留为错误的第一个类，第二个类是 `cnx_bad_image`，引擎据此给问题列表出说明。
- **文件怎么放**：单个 TIFF 放成 `spatial/<sid>/img/<iid>/src/image<扩展名>`（扩展名取自源文件，小写：`.ome.tif`、`.ome.tiff`、`.tif`、`.tiff`、`.qptiff`），名字固定，所以同一张图换个文件名指纹不变。多文件 OME-TIFF、TIFF 文件夹、OME-Zarr 放成 `src/` 这个 `tree`，成员保持原名（Zarr 保持存储里的相对路径）：多文件和文件夹只拷图描述里实际读的文件（`image$files`，伴随文件 `*.companion.ome` 在内），文件夹里别的东西（说明文件、`._` 开头的残留）不进数据集；Zarr 拷整个存储。两个成员重名（不同目录下同名的 TIFF）报错。
- **`file_order`**：瓦片位置索引（`tiles.bin`）的 `dirs` 里第一个数（`file`）是文件在 `tree` 索引里的位置，`tree` 索引按路径的字节序排，所以写索引时 `file_order = sort(basename(成员), method = "radix")`，文件出现的次序（通道次序）不影响它。单个 TIFF 和 `link` 的文件位置是 0。校验（`cnx_full_tiled()`）用同一个次序重算索引再逐项核对。
- **拷贝**：固定缓冲 8 MiB，一遍读一遍写；小于缓冲的文件（Zarr 的几万个小块）交给 `file.copy()`。R 没有能一块块喂的 MD5，所以 MD5 是对刚写好的副本算一遍（规格 4.13 里那个唯一的"第二遍"，文件还在系统缓存里；源文件只读一遍），耗时分开记。`build.json` 的 `images` 数组每张图一项：`section`、`picture`、`label`、`format`、`link`、`files`、`bytes`、`copy_seconds`、`hash_seconds`。
- **`link = TRUE`**：只对单个 TIFF 文件有效（文件夹、多文件、Zarr 要拷，用 `link` 报错并指出）。不拷贝，清单记 `source.link = {path, bytes}`（绝对路径，正斜杠），`tiles.bin` 照写。`validateCerebro()` 的 `manifest` 与 `full` 级在文件不在或字节数变了时报类别 `link`，`full` 级还会按路径打开原文件核对头和索引。
- **`url`**（VIV-11）：写入器用 `img_tiff_open_remote()` 经 HEAD 和范围请求读目录（不下载文件，服务器必须发 `Accept-Ranges: bytes`，不跟随重定向）；主机必须在 `options(cerebro.remote_image_hosts = )`（配方的 `output.remote_image_hosts` 由引擎设进来）里，不在名单就报 `image_host`，带用户名口令的地址报 `image_url`，一个请求也不发。清单只记网址、没有 `index`、没有拷贝；像素没有读，所以通道窗口是样本类型的范围，`build.json` 的 `channel_windows` 写明原因。文件夹形式不能是远程（用主文件的地址）；远程 OME-Zarr 9.0 不做。
- **通道**：每个通道的 `min`、`max` 是写入器对最粗层（第 0 个 z、t）的非零像素按 Viv 的办法定的窗口：把非零值排序，下限取第 `ceiling(n × 0.0005)` 个，上限取第 `floor(n × 0.9995)` 个（从 0 数，不越界；一个值都没有为 `[0, 1]`；下限不小于上限时上限加 1）。R 解码 无压缩、LZW、Deflate（含 32946）、PackBits 和预测器 2；JPEG 2000 和灰度 JPEG 瓦片 R 不解码，那个通道的窗口是样本类型的范围（`u8` 为 0 至 255，`u16` 为 0 至 65535，浮点为 0 至 1），并在 `build.json` 的 `channel_windows` 里记下是哪个通道、为什么。OME-Zarr 带 `omero` 显示窗口时用它，否则同上从最粗层的块算。`rgb` 图的窗口是 0 至 255。颜色和名字取自文件（`img_default_colors()` 补缺）。每个超过 4 个通道的图默认只显示前 4 个（`visible: true`），其余隐藏（VIV-101）。
- **作者预设**（`channels = `，VIV-112）：名字向量表示只显示这些通道；以通道名为名的列表给 `color`（`#rrggbb`、`#rgb` 或 R 的颜色名，写成小写 `#rrggbb`）、`visible`、`min`、`max`、`label`（显示名，即清单里的 `name`）、`colormap`（9 种之一）；列表没点名的通道隐藏，点名的通道默认显示。错误按旧实现的措辞报：没有这个通道（并列出有哪些）、颜色不合法、`visible` 不是逻辑值、`min` 不小于 `max`、色图不在 9 种之内、未知键、改名后重名。`rgb` 图没有通道设置。
- **`affine`**：不给是单位变换；给 6 个数照写；给 `"physical"` 时按文件自己的像素大小放：`a = 像素宽（微米）`、`d = 像素高`，Zarr 存储的平移（`coordinateTransformations` 里最终的 `translation`，换成微米）进 `e`、`f`；没有像素大小或单位不是长度时报错。写入器**不**按细胞的范围猜位置（"按像素"还是"物理单位"由引擎在 VIV-06 里按细胞包围盒定，决定 `affine`）。
- **`region`**：必须是 `roi_column` 那一列的一个取值；`finalize()` 检查（没有 `roi_column` 报错；列的 level 在清单里直接列出时核对取值），再用 `cnx_tiled_problems()` 过一遍清单，写入器写出的清单一定过 `validateCerebro()` 的 `schema` 级。

## 9. 轨迹

```json def=trajectory
{
  "id": "000",
  "method": "paga",
  "name": "paga_1",
  "n": 100,
  "rows": {
    "path": "traj/000/rows.u32",
    "dtype": "u32",
    "shape": [100],
    "bytes": 400,
    "hash": "md5:c0174e50f1b913bccecc3892bd89ef60",
    "codec": "none"
  },
  "xy": {
    "path": "traj/000/xy.f32",
    "dtype": "f32",
    "shape": [100, 2],
    "bytes": 800,
    "hash": "md5:36a8d58fe1a0269c8173098c76edf61d",
    "codec": "none"
  },
  "bounds": [[-2.41596842, 2.24437261], [-2.38987327, 1.92536783]],
  "pseudotime": {
    "min": 0,
    "max": 1,
    "res": {
      "path": "traj/000/pseudotime.f32",
      "dtype": "f32",
      "shape": [100],
      "bytes": 400,
      "hash": "md5:9d4a147847cc0e86057543e1bd1135ef",
      "codec": "none"
    }
  },
  "state": {
    "dtype": "u8",
    "levels": ["a", "b", "c"],
    "counts": [34, 33, 33],
    "na_level": null,
    "res": {
      "path": "traj/000/state.u8",
      "dtype": "u8",
      "shape": [100],
      "bytes": 100,
      "hash": "md5:6dce7e850afb3facb823a3aefb0d2371",
      "codec": "none"
    }
  },
  "edges": {
    "n": 4,
    "res": {
      "path": "traj/000/edges.f32",
      "dtype": "f32",
      "shape": [4, 4],
      "bytes": 64,
      "hash": "md5:6aaffb70cfda9e19b0c5a0482c9e84d1",
      "codec": "none"
    }
  }
}
```

`rows` 只含有 pseudotime 的细胞；`state` 是分类列的字段（同元数据列，没有 `colors`）；`edges` 是 `[n, 4]` 的 f32，每行一条线段 `x0, y0, x1, y1`，或 `null`。方法名不限；`monocle2`、`paga`、`scvelo`、`pseudotime`、`marker_guided`、`illustrative`、`published_pseudotime` 这 7 种才会让 `pages` 出现 `trajectory`。

## 10. 免疫组库

`immune` 是 `{samples, receptors}`，`receptors` 里每个受体类型（`TCR`、`BCR`）一项：

```json def=receptor
{
  "id": "000",
  "receptor": "TCR",
  "n": 120,
  "chains": ["TRA", "TRB"],
  "n_clones": {"gene": 1, "nt": 8, "aa": 6, "strict": 8},
  "rows": {
    "path": "immune/000/rows.u32",
    "dtype": "u32",
    "shape": [120],
    "bytes": 480,
    "hash": "md5:677ac915ab29ca3ed9b73b3da0103d88",
    "codec": "none"
  },
  "clones": {
    "gene": {
      "path": "immune/000/clone_gene.i32",
      "dtype": "i32",
      "shape": [120],
      "bytes": 480,
      "hash": "md5:90947e3479154523f3bdf3ea242538c8",
      "codec": "none"
    },
    "nt": {
      "path": "immune/000/clone_nt.i32",
      "dtype": "i32",
      "shape": [120],
      "bytes": 480,
      "hash": "md5:f94a762ab980f475c6262120662a7e62",
      "codec": "none"
    },
    "aa": {
      "path": "immune/000/clone_aa.i32",
      "dtype": "i32",
      "shape": [120],
      "bytes": 480,
      "hash": "md5:f4c577ebaa57034d1fea64e892663027",
      "codec": "none"
    },
    "strict": {
      "path": "immune/000/clone_strict.i32",
      "dtype": "i32",
      "shape": [120],
      "bytes": 480,
      "hash": "md5:f94a762ab980f475c6262120662a7e62",
      "codec": "none"
    }
  }
}
```

`rows` 是有受体的细胞行号（升序）；`clones` 的每个数组与 `rows` 等长，是该细胞在该克隆型定义下的克隆编号（从 0 起，按出现顺序，没有克隆为缺失）。**克隆大小不存**，是同一个编号在 `rows` 上出现的次数。扩增等级的 5 档边界和颜色是约定常量（Single ≤ 1 `#c7dcf0`、Small ≤ 5 `#8bb8de`、Medium ≤ 20 `#5e9bc7`、Large ≤ 100 `#2f6fd6`、Hyperexpanded > 100 `#1d4ea0`，背景 `#D9D9D9`）。每个样本的完整明细表在 `tables/`（`immune_repertoire`）。

## 11. HLA 与 TCR motif 网络

`hla` 是 `{chains, initial_samples, filters, color_levels, lineage_column, lineage_declared, tcr_selection, tcr_selection_detail, observation_unit, receptor_key, typing}`。每条 TCR 链（TRA、TRB、TRG、TRD）一个网络：

```json def=hla_chain
{
  "id": "000",
  "chain": "TRA",
  "status": "ok",
  "message": null,
  "n_cells": 120,
  "n_segments": 120,
  "n_nodes": 1,
  "n_edges": 0,
  "n_components": 1,
  "n_motifs": 0,
  "n_shown": 0,
  "default_min_nodes": 2,
  "graph": {
    "path": "hla/000/graph.bin",
    "dtype": "packed",
    "parts": [
      {"name": "xy", "dtype": "f32", "n": 2},
      {"name": "count", "dtype": "u32", "n": 1},
      {"name": "comp", "dtype": "u32", "n": 1},
      {"name": "cluster", "dtype": "i32", "n": 1},
      {"name": "edges", "dtype": "u32", "n": 0}
    ],
    "bytes": 20,
    "hash": "md5:a3e57874ad08e8196c7675e6a3e5f712",
    "codec": "none"
  },
  "members": {
    "path": "hla/000/members.bin",
    "dtype": "packed",
    "parts": [
      {"name": "start", "dtype": "u32", "n": 2},
      {"name": "rows", "dtype": "u32", "n": 120}
    ],
    "bytes": 488,
    "hash": "md5:8649c76431f4c0d6491bdc97ea2bfab4",
    "codec": "none"
  },
  "nodes": {
    "path": "hla/000/nodes.tsv.gz",
    "dtype": "text",
    "bytes": 233,
    "hash": "md5:8888127ea1894edc62f711bda4ad3f01",
    "codec": "gzip"
  },
  "node_columns": [
    "node_id",
    "cdr3",
    "v_gene",
    "j_gene",
    "v_gene_dist",
    "j_gene_dist",
    "samples_all",
    "sample",
    "sample_dist",
    "cell_type",
    "cell_type_dist",
    "sample_origin",
    "cdr3_length",
    "motif_group",
    "motif_size",
    "motif_max_mismatch",
    "motif_consensus"
  ]
}
```

- `graph.bin`（packed）：`xy` f32 布局坐标、`count` u32 节点的观察数、`comp` u32 连通分量编号、`cluster` i32 默认视图里的 motif 编号（不在视图里为缺失）、`edges` u32 节点下标对。
- `members.bin`（packed）：`start` u32 `[n+1]` 和 `rows` u32：节点 `i` 的细胞行号是 `rows[start[i] .. start[i+1])`。
- `nodes.tsv.gz`：表头加 `n` 行，tab 分隔，缺失为空串，列由 `node_columns` 给出。
- 规模保护触发时（单个长度箱里独立 CDR3 超过 2,500，或总数超过 20,000）该链 `status` 为 `guard`、`message` 是原文；没有可建的节点时为 `empty`。这两种只有 `id`、`chain`、`status`、`message`、`n_cells`、`n_segments`，没有文件。
- HLA 分型是 `tables/` 里的 `hla_typing` 表；`typing` 说明有没有。

## 12. Trekker

```json def=trekker
{
  "n": 60,
  "rows": {
    "path": "trekker/rows.u32",
    "dtype": "u32",
    "shape": [60],
    "bytes": 240,
    "hash": "md5:32857a5c11936640df34e4b9f51821bf",
    "codec": "none"
  },
  "xy": {
    "path": "trekker/xy.f32",
    "dtype": "f32",
    "shape": [60, 2],
    "bytes": 480,
    "hash": "md5:9ce0b0e5d0fb3c60d281a0e4bbb94a68",
    "codec": "none"
  },
  "umap": {
    "path": "trekker/umap.f32",
    "dtype": "f32",
    "shape": [60, 2],
    "bytes": 480,
    "hash": "md5:b63ae6865bf797806a5614d5da5abcd9",
    "codec": "none"
  },
  "cluster": {
    "dtype": "u8",
    "levels": ["0", "1", "2"],
    "counts": [20, 20, 20],
    "na_level": null,
    "res": {
      "path": "trekker/cluster.u8",
      "dtype": "u8",
      "shape": [60],
      "bytes": 60,
      "hash": "md5:2f9a99c33f9999c92a9380c0774d031f",
      "codec": "none"
    }
  },
  "type": {
    "dtype": "u8",
    "levels": ["ExN", "InN", "Oligo"],
    "counts": [20, 20, 20],
    "na_level": null,
    "res": {
      "path": "trekker/type.u8",
      "dtype": "u8",
      "shape": [60],
      "bytes": 60,
      "hash": "md5:2f9a99c33f9999c92a9380c0774d031f",
      "codec": "none"
    }
  },
  "fields": [
    {
      "id": "000",
      "name": "purity",
      "label": "Purity",
      "desc": "share of neighbours of the same type",
      "min": 0.00624519959,
      "max": 0.991639674,
      "by_type": [
        {"type": "ExN", "n": 20, "median": 0.5, "dispersed": 0.1},
        {"type": "InN", "n": 20, "median": 0.4, "dispersed": 0.2},
        {"type": "Oligo", "n": 20, "median": 0.6, "dispersed": null}
      ],
      "res": {
        "path": "trekker/field.000.f32",
        "dtype": "f32",
        "shape": [60],
        "bytes": 240,
        "hash": "md5:a863f85b2610e161972c5ceb0b5c4912",
        "codec": "none"
      }
    }
  ],
  "conf": {
    "path": "trekker/conf.bin",
    "dtype": "packed",
    "parts": [
      {"name": "prop_top", "dtype": "f32", "n": 60},
      {"name": "sb_total", "dtype": "i32", "n": 60}
    ],
    "bytes": 480,
    "hash": "md5:27b345c9f899eef5f959a889675b06fa",
    "codec": "none"
  },
  "image": {
    "id": "000",
    "label": "he",
    "kind": "rgb",
    "affine": [90, 0, 0, 90, 0, -9000],
    "levels": [
      {
        "width": 100,
        "height": 80,
        "res": {
          "path": "trekker/img/000/l0.png",
          "dtype": "png",
          "bytes": 816,
          "hash": "md5:20f3690e26c0bd4ef0914a5a23c6bb28",
          "codec": "none"
        }
      }
    ],
    "roi": null
  },
  "preset": {"rotation_degrees": 180, "flip_y": true},
  "evidence": [
    {
      "cell": 4,
      "res": {
        "path": "trekker/evidence/000.png",
        "dtype": "png",
        "bytes": 222,
        "hash": "md5:b01493e091784d7e149b6e9f17dc5472",
        "codec": "none"
      }
    }
  ],
  "examples": [
    {
      "class": "0",
      "n": 40,
      "res": {
        "path": "trekker/examples/000.png",
        "dtype": "png",
        "bytes": 211,
        "hash": "md5:e9c366618fd11e8e538a980f4bbc6cae",
        "codec": "none"
      }
    }
  ],
  "info": {
    "path": "trekker/info.json",
    "dtype": "json",
    "bytes": 306,
    "hash": "md5:0f5be6cec034c72119ea76064f672e93",
    "codec": "none"
  }
}
```

两套坐标（物理坐标 `xy` 和 `umap`，原样存、不翻转）、`cluster` 和细胞类型两列分类、若干连续字段（`fields`，存真实值，缺失为 NaN；`by_type` 是按类型的摘要，没给时没有这个键）、`conf`（每个核的定位数，packed）、`image`（同空间图片，层级在 `trekker/img/`）、`preset`、`evidence`（证据缩略图，`cell` 是核在本表里的行号）、`examples`（QC 定位类别的示例图，`class` 一律是文本）、`info`（`trekker/info.json`：`{meta, qc, moran, provenance}`，写入什么读出什么）。

## 13. 给 R 的表

```json def=table
{
  "id": "004",
  "kind": "marker_genes",
  "key": {"method": "seurat", "group": "cluster"},
  "status": "ok",
  "metric": "avg_log2FC",
  "group_by": "cluster",
  "n_rows": 12,
  "columns": ["group", "gene", "avg_log2FC"],
  "res": {
    "path": "tables/004.qs2",
    "dtype": "qs2",
    "bytes": 333,
    "hash": "md5:8d53b867c9258c20eba64a84891248e3",
    "codec": "none"
  }
}
```

用 qs2 存普通 data.frame 或列表（不含 R6、环境、闭包；只有 `extra_plot` 的 ggplot 和 `tree` 的 `phylo` 例外），一张表一个文件。`kind` 与 `key`：

| `kind` | `key` |
|---|---|
| `marker_genes`、`enriched_pathways` | `{method, group}` |
| `most_expressed_genes`、`tree` | `{group}` |
| `immune_repertoire` | `{sample}` |
| `extra_table`、`extra_plot` | `{name}` |
| `hla_typing`、`experiment`、`parameters`、`technical_info`、`samples` | `null` |

`status` 是 `ok`、`no_markers_found`、`no_pathways_found` 或 `no_gene_sets_enriched`（无结果时表为零行）；`metric` 是结果表的指标名（如 `mean`、`avg_log2FC`）；`group_by` 是分组变量名；结果表的第一列一律叫 `group`。同一 `kind` 加 `key` 不能出现两次。

## 14. 作者预设

```json def=defaults
{
  "projection": "umap",
  "color_by": "cell_type",
  "point_size": 4,
  "point_opacity": 0.8,
  "variable_to_compare": "sample",
  "metrics": {"nUMI": "nUMI", "nGene": "nGene", "mito": "percent_mt", "ribo": null, "ery": null},
  "display": {
    "group_labels": true,
    "label_size": 12,
    "gene_palette": "viridis",
    "spatial_layout": "grid",
    "hla_legend_mode": "auto"
  },
  "immune_tabs": ["Clonal UMAP", "Abundance", "Diversity"]
}
```

固定键：`projection`（投影名）、`color_by`（元数据列名）、`point_size`（1 至 20）、`point_opacity`（0.1 至 1）、`variable_to_compare`、`metrics`（质控指标列 `nUMI`、`nGene`、`mito`、`ribo`、`ery`，每项是元数据列名或 `null`）、`display`（显示默认，只记给过的键，键和范围见 Schema）、`immune_tabs`（免疫子页）；没给的项是 `null`，Viewer 用自己的默认。各列的颜色不在这里，写在元数据列上。

## 15. 单文件形式

`<名字>.cnx.tar` 是同一个目录的不压缩 tar 包，内容逐字节相同：tar 里的路径就是资源路径（没有外层目录），只有文件，按路径排序。用于拷贝、分发和上传。Viewer 打开时解到以指纹命名的缓存目录（已存在就不再解）；解包前检查每个条目，绝对路径、盘符、`..`、反斜杠一律拒绝。R 里是 `packCerebro()` 和 `unpackCerebro()`。

## 16. 一份完整的清单

下面是一个 12 个细胞、6 个基因、只有元数据、投影和表达的数据集的清单。没有的内容（`sample_column`、`gene_lists`、`spatial`、`immune`、`hla`、`trekker`）写 `null`，数组类的写 `[]`。

```json def=manifest
{
  "format": "cnx",
  "version": 1,
  "dataset": {
    "name": "test",
    "organism": "human",
    "description": "a test data set",
    "date_of_analysis": null,
    "observation_unit": "cell",
    "source": null
  },
  "n_cells": 12,
  "cells": {
    "names": {
      "path": "cells/names.txt.gz",
      "dtype": "text",
      "bytes": 65,
      "hash": "md5:d452e27a55786fbb36d0443ad0497c32",
      "codec": "gzip"
    }
  },
  "meta": [
    {
      "id": "000",
      "name": "cluster",
      "kind": "categorical",
      "dtype": "u8",
      "levels": ["1", "2", "3", "4", "5", "6"],
      "counts": [2, 2, 2, 2, 2, 2],
      "colors": null,
      "na_level": null,
      "res": {
        "path": "meta/000.u8",
        "dtype": "u8",
        "shape": [12],
        "bytes": 12,
        "hash": "md5:8ad0a1e57bbe4900649ba74fdf8f6856",
        "codec": "none"
      }
    },
    {
      "id": "001",
      "name": "sample",
      "kind": "categorical",
      "dtype": "u8",
      "levels": ["s1", "s2", "s3"],
      "counts": [4, 4, 4],
      "colors": null,
      "na_level": null,
      "res": {
        "path": "meta/001.u8",
        "dtype": "u8",
        "shape": [12],
        "bytes": 12,
        "hash": "md5:c8619d16d8d6d650ec12b5714bf90a9d",
        "codec": "none"
      }
    },
    {
      "id": "002",
      "name": "cell_type",
      "kind": "categorical",
      "dtype": "u8",
      "levels": ["B cell", "Myeloid", "NK", "T cell"],
      "counts": [3, 3, 3, 3],
      "colors": ["#d95f02", "#7570b3", "#e7298a", "#1b9e77"],
      "na_level": null,
      "res": {
        "path": "meta/002.u8",
        "dtype": "u8",
        "shape": [12],
        "bytes": 12,
        "hash": "md5:6a180f47326a0b2e708c4339bd7757cf",
        "codec": "none"
      }
    },
    {
      "id": "003",
      "name": "nUMI",
      "kind": "numeric",
      "dtype": "i32",
      "min": 2134,
      "max": 5643,
      "res": {
        "path": "meta/003.i32",
        "dtype": "i32",
        "shape": [12],
        "bytes": 48,
        "hash": "md5:d75f02d3a9e885e145d71530f6957cb5",
        "codec": "none"
      }
    },
    {
      "id": "004",
      "name": "nGene",
      "kind": "numeric",
      "dtype": "i32",
      "min": 533,
      "max": 2674,
      "res": {
        "path": "meta/004.i32",
        "dtype": "i32",
        "shape": [12],
        "bytes": 48,
        "hash": "md5:92280ecfe50d771d06d27ff999cf4957",
        "codec": "none"
      }
    },
    {
      "id": "005",
      "name": "percent_mt",
      "kind": "numeric",
      "dtype": "f32",
      "min": 0.349999994,
      "max": 12.3100004,
      "res": {
        "path": "meta/005.f32",
        "dtype": "f32",
        "shape": [12],
        "bytes": 48,
        "hash": "md5:815fb17faaa3f7f6dc01cc7336b7e2c1",
        "codec": "none"
      }
    },
    {
      "id": "006",
      "name": "keep",
      "kind": "categorical",
      "dtype": "u8",
      "levels": ["FALSE", "TRUE"],
      "counts": [4, 8],
      "colors": null,
      "na_level": null,
      "res": {
        "path": "meta/006.u8",
        "dtype": "u8",
        "shape": [12],
        "bytes": 12,
        "hash": "md5:860bbafba5fb046a6eba054a9db0b591",
        "codec": "none"
      }
    }
  ],
  "groups": {"columns": ["cluster", "sample", "cell_type"], "main_group": "cluster", "cell_cycle": null},
  "sample_column": null,
  "projections": [
    {
      "id": "000",
      "name": "umap",
      "dims": 2,
      "axes": ["UMAP_1", "UMAP_2"],
      "bounds": [[-1.47075236, 1.35867953], [-0.707495153, 1.10002542]],
      "res": {
        "path": "proj/000.f32",
        "dtype": "f32",
        "shape": [12, 2],
        "bytes": 96,
        "hash": "md5:57c212295f0995def8a6d8abc0e177b7",
        "codec": "none"
      }
    },
    {
      "id": "001",
      "name": "pca",
      "dims": 3,
      "axes": ["pca_1", "pca_2", "pca_3"],
      "bounds": [[-1.12936306, 1.98039985], [-1.80495858, 2.40161777], [-1.52356684, 1.178087]],
      "res": {
        "path": "proj/001.f32",
        "dtype": "f32",
        "shape": [12, 3],
        "bytes": 144,
        "hash": "md5:598e4340d92460130119938f17ea56ac",
        "codec": "none"
      }
    }
  ],
  "expression": [
    {
      "id": "000",
      "name": "RNA",
      "assay": null,
      "layer": null,
      "n_genes": 6,
      "value_dtype": "f32",
      "codec": "gzip",
      "n_chunks": 1,
      "genes": {
        "path": "expr/000/genes.txt.gz",
        "dtype": "text",
        "bytes": 40,
        "hash": "md5:7c60bbdad43630ebf18eeeeeedece459",
        "codec": "gzip"
      },
      "index": {
        "path": "expr/000/index.bin",
        "dtype": "packed",
        "parts": [
          {"name": "chunk", "dtype": "u32", "n": 6},
          {"name": "offset", "dtype": "u32", "n": 6},
          {"name": "nnz", "dtype": "u32", "n": 6},
          {"name": "max", "dtype": "f32", "n": 6},
          {"name": "mean", "dtype": "f32", "n": 6}
        ],
        "bytes": 120,
        "hash": "md5:53f34f64671880e944ff0f07d0b34a8d",
        "codec": "none"
      },
      "chunks": {
        "path": "expr/000/chunks.txt.gz",
        "dtype": "text",
        "bytes": 57,
        "hash": "md5:b97a461016b78c694e4687821d1b6ff8",
        "codec": "gzip"
      },
      "chunk_path": "expr/000/c/{d}/{n}.bin.gz",
      "groupstats": [
        {
          "id": "000",
          "mean": {
            "path": "groupstats/000/000.mean.f32",
            "dtype": "f32",
            "shape": [6, 6],
            "bytes": 144,
            "hash": "md5:d5fbc9ba446ec77ae08b59ba33ae1e75",
            "codec": "none"
          },
          "pct": {
            "path": "groupstats/000/000.pct.f32",
            "dtype": "f32",
            "shape": [6, 6],
            "bytes": 144,
            "hash": "md5:beadc9fe310af917dbde10c4db098d4f",
            "codec": "none"
          }
        },
        {
          "id": "001",
          "mean": {
            "path": "groupstats/000/001.mean.f32",
            "dtype": "f32",
            "shape": [6, 3],
            "bytes": 72,
            "hash": "md5:bf10b5188bf54d6a2fb630ab76e3c89a",
            "codec": "none"
          },
          "pct": {
            "path": "groupstats/000/001.pct.f32",
            "dtype": "f32",
            "shape": [6, 3],
            "bytes": 72,
            "hash": "md5:1046ebe26842023cea195278bd4b0dc3",
            "codec": "none"
          }
        },
        {
          "id": "002",
          "mean": {
            "path": "groupstats/000/002.mean.f32",
            "dtype": "f32",
            "shape": [6, 4],
            "bytes": 96,
            "hash": "md5:0eed3a0eec4b1c563b1f2561d682b687",
            "codec": "none"
          },
          "pct": {
            "path": "groupstats/000/002.pct.f32",
            "dtype": "f32",
            "shape": [6, 4],
            "bytes": 96,
            "hash": "md5:156c0b035bb791a3377039f262054227",
            "codec": "none"
          }
        }
      ]
    }
  ],
  "gene_lists": null,
  "spatial": null,
  "trajectories": [],
  "immune": null,
  "hla": null,
  "trekker": null,
  "tables": [],
  "defaults": {
    "projection": "umap",
    "color_by": "cell_type",
    "point_size": 4,
    "point_opacity": null,
    "variable_to_compare": null,
    "metrics": {"nUMI": "nUMI", "nGene": "nGene", "mito": null, "ribo": null, "ery": null},
    "display": {"spatial_layout": "grid"},
    "immune_tabs": ["Abundance", "Diversity"]
  },
  "pages": ["projection", "expression", "linked_views"]
}
```
