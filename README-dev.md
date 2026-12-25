# 必应每日壁纸(bing-wallpaper)-开发文档

> 这是一个 **零第三方依赖的 Node.js 项目**，由 GitHub Actions 每天自动抓取必应（Bing）首页壁纸、归档图片，并自动生成 Markdown 格式的 README 与月度归档。

## 项目结构

```
bing-wallpaper/
├── .github/workflows/update-wallpaper.yml   # CI：定时触发抓取并自动 commit
├── src/                                     # 核心源码（ESM，Node 20+）
│   ├── index.js                             # 入口：编排整个流程
│   ├── bing.js                              # 必应 API 访问层
│   ├── store.js                             # 数据仓储层
│   └── render.js                            # Markdown 渲染层（纯函数）
├── test/                                    # 单测（node:test 内置测试框架）
│   ├── bing.test.js / store.test.js / render.test.js
├── data/wallpapers.json                     # 壁纸索引（脚本生成，勿手改）
├── archive/2026-12.md                       # 月度归档页（脚本生成）
├── README.md                                # 由脚本生成
└── package.json                             # scripts: update / test
```

## 分层架构与数据流

整个项目是清晰的三层结构：

1. **抓取层** [bing.js](./src/bing.js)——访问必应 `HPImageArchive.aspx` 接口（`buildApiUrl`），解析日期字段（`parseBingDate`），从 `url`/`urlbase` 推导 1080P 与 4K 图的完整地址（`normalizeImage`），并内置**重试 + 超时 + 图片合法性校验**（`fetchText`、`downloadImage`，校验 content-type 为 image 且体积 ≥10KB）。
2. **仓储层** [store.js](./src/store.js)——读写 `data/wallpapers.json`；`mergeIncoming` 按日期去重合并，新条目先下载图片，**下载失败则跳过该日期**（下次运行自动补抓）；仅在新增时才刷新 `updatedAt`，保证无新增时不产生空提交；`writeIfChanged` 让**内容不变时不落盘**，避免毫无意义的 git commit。
3. **渲染层** [render.js](./src/render.js)——**纯函数，不碰文件系统**（特意设计以便单测），负责渲染 README 的"最新壁纸大图 + 最近 N 天表格 + 月份归档索引"，以及 `archive/YYYY-MM.md` 归档页。所有时间都按 `Asia/Shanghai` 时区格式化。

## 关键设计亮点

- **幂等可重跑**：整个流程随时可以重复执行，去重、跳过已存在图片，不会产生脏数据或垃圾提交
- **DRY_RUN 支持**：设置 `DRY_RUN=1` 只打印计划、不写任何文件，方便本地预览
- **可配置环境变量**：`BING_MKT`（市场/语言）、`BING_COUNT`（回补天数，最多 8）、`RECENT_COUNT`、`BING_ROOT`
- **CI 兜底机制**：[update-wallpaper.yml](./.github/workflows/update-wallpaper.yml#L3-L10) 在北京时间 00:10 和 08:10 各跑一次（必应更换壁纸时间存在波动），并用 `concurrency` 防止两个定时任务并发推送冲突

## 关于本项目

- 数据来源：必应首页壁纸接口 `HPImageArchive.aspx`，每天由 GitHub Actions 定时抓取。
- 图片不落盘：全部直接引用必应官方图床（表格预览用 `w=1920` 缩略图，最新壁纸用 1080P 原图），仓库只保留本文件、`archive/` 月归档与 `data/wallpapers.json` 索引（记录日期、标题、版权与图片链接）。
- 本文件与 `archive/` 下的归档均由脚本生成，请勿手改。
- 想在自己的仓库里跑：Fork / 推送本仓库 → Settings → Actions → General → Workflow permissions 勾选 **Read and write permissions** → 在 Actions 页手动运行一次 `Update Bing Wallpaper` 即可。
- 本地运行：`npm run dev`（需要 Node.js 20+，无第三方依赖）；试跑加 `DRY_RUN=1`，可调 `BING_MKT` / `BING_COUNT` / `RECENT_COUNT`。
