# knowrun 设计

迭代时先改这份文档，再改代码。本文记录 **v1 已锁定的约定** 和 **明确不做的事**。实现细节以 `cli/` 为准，冲突时先改文档再改实现。

## 模块与运行方式

仓库分为三个目录，通过同一个 npm 包交付。面向开发者的仓库目录与用户的工作目录分开。

- `cli/` 保留原有构建、链接和发布包能力，入口仍为 `bin/knowrun.js`。
- `harness/knowrun-project/` 是自包含的 Agent Skill。主控按说明分工，T3 Code 持有对话和运行状态，随附的 Node 脚本负责项目书、工单、成员关联、交付检查。没有常驻调度进程。
- `studio/` 是可选的项目工作台。启动时指定工作目录，界面通过适配器读取登记表与 T3 独立对话。Windows 与 macOS 共用前端和本机 T3 CLI 适配器。没有配置时不扫描其他目录。

`knowrun setup [dir]` 只安装通用项目 Skill 与空登记表，兼容已有工作区，不覆盖不同内容。原 `init` 仍只初始化知识工作区。项目命令可以直接运行 Skill 内的脚本，也可用 `knowrun project`。Studio 的状态来源是目标工作区的 `项目/工作台.json`，文件路径相对该工作区。运行中的项目、聊天和主机配置都不进入发行物。只核对真实运行回执与产物，工单状态不能代替人工验收。

## 要解决什么

knowrun 是一座 **知识库**；skill 是让这些知识被 Agent **跑起来** 的方式，不是货架上的主商品。

多个作业要共用同一份知识和同一套确定性脚本。业界默认 skill **自包含**（[Agent Skills 规范](https://agentskills.io/specification) 没有 skill 依赖 skill），公开仓库也没有「工作区当路径根 + 源码用 Markdown 相对路径 + 仓外知识可软链进来 + 构建改路径」这条完整链路。

做法：**知识开发时共享，发布时打进 skill，让知识能跑。**

```text
开发（源码，可跳转）          发布（普通 Agent Skill）
skills/foo/SKILL.md           dist/foo/SKILL.md
  ../../knowledge/x.md   →      references/x.md
  ../../scripts/es.sh    →      scripts/es.sh
```

外团队只拿 `dist/<skill>/`（或 yaml 指定的 dist），不必装这个工作区，也不必装其它 skill。

## 角色拆分

| 东西 | 是什么 | 不是什么 |
|------|--------|----------|
| 场景 skill | 给人触发的作业 | 不互相 load，不当库 |
| 知识目录 | 领域事实，一篇一份正文；**目录名不保留**，`知识库/`、`docs/`、`knowledge/` 都行 | 不是独立 skill，不是 npm 包 |
| `scripts/` | 可执行命令（查 ES、登录） | 不是「基础 skill」依赖链 |
| knowrun | 知识工作区：发现、依赖图、把知识打进 skill、开发链 | 不是 registry、不是跨 Agent 安装器、不是又一个 skill 包管理器 |

基础能力默认做成命令，不要做成微 skill。用户会单独喊「帮我查日志」时，可以另做薄入口 skill，内部仍调同一条命令。

## 工作区布局

```text
knowrun.yaml          # 人改的配置；缺省走默认
knowrun.lock          # 构建生成；建议提交 git
scripts/              # 共享脚本（约定目录，打进产物 scripts/）
skills/<name>/SKILL.md
任意知识目录/         # 知识库/、docs/、knowledge/ … 用户自定
dist/<name>/          # 默认产物，gitignore
```

- 用户工作区不设 `src/` 包一层。`dist/` 不参与开发引用。`init` 不创建 `knowledge/`。
- 引用知识时会解析真实路径，链接目标仍须满足路径边界。
- 保留、不能当知识打进包的：`skills/`、`dist/`、`scripts/`（脚本角色）、`.git`、`node_modules`、`.agents`，以及工作区根的 `knowrun.yaml` / `knowrun.lock` / `AGENTS.md` / `CLAUDE.md`。
- 默认 `dist/` 不进 git。yaml 把某个 skill 的 dist 指到仓外时，由那个仓自己管版本。

## 路径模型

源码路径相对 **当前文件**（真 Markdown），例如 `skills/alarm/SKILL.md` 里写 `../../知识库/条件配置.md`。编辑器和开发时的 Agent 都能顺着打开。

knowrun 校验：解析后必须落在本工作区内（当前 skill、`scripts/`、或任意非保留目录）。禁止其它 skill、工作区外、以及上一节列出的保留路径。共享知识建议直接存放在工作区内。

**不要**在源码里写「相对 workspace 根」的裸 `知识库/foo.md`：那不是标准 Markdown，会解析到 `skills/<name>/知识库/`。

开发跑源码，构建只为发出去。同一台机器不要同时加载 `skills/` 和 `dist/`。

## 产物形态

打进 `dist/<skill>/`（或覆盖路径）后：

- 共享知识 → `references/`（摊平，不按业务分子目录，没有 `_shared/`）
- 共享脚本 → `scripts/`（尽量保持 `scripts/` 下的相对结构，便于 `source ./lib/http.sh`）
- skill 自己的目录按包拷贝（`SKILL.md`、自有 `references/` / `scripts/` / `assets/`）
- 路径全部改成包内相对路径
- **产物不放 lock**，发出去的是普通 Agent Skill

规范里「引用一层」指阅读链（`SKILL.md` 直接指向附件，不要 `A.md → B.md → C.md` 才读到正文），不是禁止文件夹多一层。业务分类留在用户自己的知识目录里；进包后摊平。Agent 跟链接走，不逛产物目录。

### 撞名

skill 自有附件文件名优先占住。打进来的共享文件让路：先用 basename，冲突则用**相对工作区根**的路径把 `/` 换成 `-`（`知识库/ops/规则.md` → `references/知识库-ops-规则.md`）。构建改写 `SKILL.md` 以及跟进来的知识文里的路径。脚本同理，但优先保持原相对路径。

## 配置

全部配置只在根目录 `knowrun.yaml`。skill 目录不再放工具配置。

yaml 是 **覆盖项**，没有的键走默认。清单来自扫描 `skills/*/SKILL.md`，不是 yaml 里的 skill 列表。yaml 写了但目录不存在：对该名字执行命令时失败。`skills/` 里多出来未在 yaml 出现的，照常构建，dist 用默认。

```yaml
# 全部可选
linkRoot: ~/.agents/skills
distRoot: dist
skills:
  alarm:
    dist: ../alarm-skill   # 相对工作区根，可出仓
```

dist 不得落在 `skills/`、`scripts/` 内，也不得落在 `linkRoot` 下（开发链源码，发布不要把安装根换成产物）。

## 构建

### 扫什么

从 skill 目录全部文件 + `SKILL.md` 出发，跟踪：

- Markdown 链接（含图片）
- 围栏代码块里的路径
- 脚本内部 `source` / `.` / `require` / `import`（不含 `$` / 命令替换）
- 知识文之间的链接

直到离开工作区、进保留路径、或进其它 skill。`http://`、锚点、wiki URL 不跟。整文件拷贝，不裁 md。

扫依赖时的误报过滤（仍只跟 `./`、`../` 真链）：

- 代码块里的 `Build / Deploy`、`.../{n}/consoleText`、无 `./` 的 `scripts/foo` 说明文字
- 行内反引号里的示意链接；`xxx` 占位路径
- `skills/<name>/dev/` 不参与依赖图（发布白名单通常也不含 `dev/`）
- `require('./mod')` 会按 Node 习惯尝试 `.js` 等后缀

路径改写：若解析前后仍指向**同一文件**（例如 `./foo.mjs` 与 `foo.mjs`），**不替换**，避免误伤 ESM/CJS 的 `./` 引用。

### 增量

`knowrun build`（不带名字）只重建过期的 skill。`--all` 或指名则强制打。

过期条件（三块都要看）：

1. skill 自己：`skills/<name>/` 下源文件
2. 引用到的知识文件、`scripts/`（软链跟到目标再 hash）
3. 图变了（例如新加一条链接）

skill 之间不互相当依赖。没有 `knowrun.lock` 时等同全量。

### 发布 zip

`build` **默认只写目录，不打压缩包**。只有在 `knowrun.yaml` 里为某个 skill 显式配置 `pack: true` 或 `pack: { ... }`（且未设 `zip: false`）时，才在产物目录同级再打 **`<distDir>.zip`**（例如 `dist/alarm.zip`，macOS、Linux 使用 `zip`，Windows 使用支持 ZIP 的 `tar.exe`）。

打包范围（只影响 zip，**不裁剪** `dist/` 目录）按优先级：

1. `knowrun.yaml` 里 `skills.<name>.pack.files` / `include`
2. 否则读源码 `skills/<name>/.publishfiles`（一行一条，文件或目录）
3. 都没有则 zip 整个 dist 树

可选配置：

```yaml
skills:
  alarm:
    pack: true                                             # 按 .publishfiles 或整目录打 zip
  page-gen:
    pack:
      prepack: node dev/compile-artifact/scripts/build.js   # 在 dist 根执行，可写 scripts/
      files:
        - SKILL.md
        - 工作流/
        - dev/compile-artifact/   # 需要在包里保留 dev 源码时显式列出
      zipPath: dist/page-gen.zip
  no-zip:
    pack: false                                            # 与缺省相同，跳过 zip
```

`prepack` 可为字符串或字符串列表；环境变量 `KNOWRUN_ROOT` / `KNOWRUN_SKILL` / `KNOWRUN_DIST` 指向工作区、skill 名、产物目录。

hash 与依赖记录只写工作区 **`knowrun.lock`**，不要写进 yaml（yaml 是人改的配置，hash 每次构建都变）。建议提交 lock。

### 分发

工具只负责写出目录。拷贝、进 git、走 `npx skills` / `gh skill`，都不是 knowrun 的事。v1 没有 `publish`，没有 registry。

## 开发链接

`knowrun link` 把 `skills/<name>` 软链到 `linkRoot/<name>`（默认 `~/.agents/skills`）。已存在且不是本工作区这条链：失败，不覆盖。

`skills.<name>.link: false` 时，**不带名字**的 `knowrun link` 会跳过该 skill；`knowrun link <name>` 仍可强制链上。`knowrun status` 显示 `link=off`。

`unlink` 只删「确实指向本工作区该 skill」的软链。

v1 只链这一处安装根。其它 Agent 目录以后在 yaml 里加，不要默认链一堆。

工作区根的 `AGENTS.md` **不会**被拷进 `~/.agents`，`link` 也不碰它。它只在你打开这个文件夹当项目时生效。`link` 只会按 skill 名各挂一条链；若不想进全局索引，把 `linkRoot` 改成工作区内的 `.agents/skills`。

## v1 命令

| 命令 | 行为 |
|------|------|
| `knowrun init [dir]` | 建 yaml、`scripts/`、`skills/`、gitignore `dist/` |
| `knowrun build [--all] [name...]` | 增量或强制构建 |
| `knowrun link [name...]` | 软链源码到安装根 |
| `knowrun unlink [name...]` | 只摘自己的链 |
| `knowrun status` | 链接状态、产物是否在、相对 lock 是否过期 |

不做：`new`、`check`、`publish`、watch 构建。

实现：Node.js ≥ 18，**纯 JS**（`type: module`），不强制 TypeScript。

## 代码地图

| 文件 | 职责 |
|------|------|
| `bin/knowrun.js` | CLI 入口 |
| `cli/cli.js` | 子命令分发 |
| `cli/config.js` | 找工作区、读 yaml、扫描 skill、解析 dist |
| `cli/scan.js` | 抽引用、走依赖图 |
| `cli/rewrite.js` | 撞名命名、改写包内路径 |
| `cli/build.js` | 增量判断、拷贝、改写、写 lock |
| `cli/link.js` | link / unlink |
| `cli/init.js` | 初始化工作区 |
| `cli/status.js` | 状态 |
| `cli/lock.js` / `cli/hash.js` / `cli/fsutil.js` | lock、hash、路径工具 |

## 明确不做（除非改设计）

- skill 依赖 skill；构建时把 knowledge 拷进源码 skill
- 强制安装所有技能才能运行单个作业
- 每个基础能力一个独立 skill / 独立 npm 包
- 自定义 `{{knowledge:id}}` 占位符（用 Markdown 相对路径）
- 产物里按业务做二级目录或 `_shared/`
- 开发时让 Agent 长期对着 `dist/`（源码才是开发对象）
- 自动 semver / changelog
- 跨 Agent 默认多根链接
- 把生成 hash 写进 `knowrun.yaml`

## 以后可以加

- `knowrun new <name>` 建最小 `SKILL.md`
- `knowrun check` 只校验不写产物
- `--changed` 之外的 CI 友好输出
- 更多安装根（`~/.claude/skills` 等）写在 yaml
- watch 构建（若有人要边开发边预览产物）
- 脚本依赖更完整的静态分析（`$()`、`python -c` 等仍不跟）
- 把 CLI 打成单二进制（现在不需要）

改这些之前，先更新本节和对应的锁定段落。
