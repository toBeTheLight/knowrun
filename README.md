# Knowrun

在本地维护知识、构建 Agent Skill，并通过独立对话协作交付。使用 Node.js 18 或更高版本。项目协作可选，现有知识工作区可以继续原来的用法。

| 目录 | 职责 |
| --- | --- |
| [CLI](cli/cli.js) | 初始化、构建、链接、打包和状态检查 |
| [Harness](harness/knowrun-project/SKILL.md) | `knowrun-project` Skill、派工规则、工单与验收脚本 |
| [Studio](studio/) | 切换工作部，查看需求看板与成员对话，确认后发送消息 |

## 快速使用

在工具仓库中运行以下命令。安装包不包含用户工作目录。

```sh
npm ci
npm install -g .
knowrun --help
```

进入要开展工作的目录。在 T3 Code 中打开该目录，然后运行

```sh
knowrun setup .
knowrun project list
```

`setup` 安装工作区级 Skill 到 `.agents/skills/knowrun-project/`，缺少登记表时创建空的 `项目/工作台.json`。它不会创建真实会话或修改全局技能设置。重复安装会核对已有文件，冲突时停止。若已有同名技能，请先保留自己的修改再升级。

也可以只复制 [knowrun-project](harness/knowrun-project/) 到上述安装位置。该目录包含工作流和脚本，运行时只需要 Node.js，使用说明在 [SKILL.md](harness/knowrun-project/SKILL.md)。在已有的 T3 对话里可以这样开始新需求

> 用 $knowrun-project 做一个支持表头校验的格式转换工具。当前会话担任主控，按需为成员新建独立对话，交付后验证结果。

由主控按 Skill 推进，实际调度依赖宿主提供的 T3 工具。单人需求请明确说只用当前会话。可以不启动 Studio。

## 打开 Studio

在已运行 setup 的工作目录执行

```sh
knowrun studio .
# 多个工作部
knowrun studio ./workspace-a ./workspace-b
```

在本机浏览器中打开终端给出的私有地址。只在回环地址监听，不要转发链接或端口。关闭终端服务可用 Ctrl+C。连接独立对话需要同一台机器上的 T3 Code 和可用的 `t3` 命令。没有连接时仍可查看已登记的本地需求和工单。首次启动新对话可以选择最近用过的模型、使用项目默认设置或输入 T3 提供方实例 ID 和模型 ID。启动和发送可能产生费用。

- 一个工作部对应一个明确指定的工程目录。一个需求对应一份项目书和独立成员的工单。创建后主控完成登记才会出现看板。
- 主控负责拆单、登记、跟进和验收。已组队时追加实质交付优先派回原成员。Studio 发送前展示目标和完整文本。成员直聊与单条原话转交互相隔离。
- 角色卡上的状态反映 T3 的运行状态。工单进度由主控更新。验收前运行 `knowrun project audit "需求名"` 核对已登记的回执、产物和结果页。详情见[派发与验收](harness/knowrun-project/references/workflow.md)。
- 横屏左右排列，竖屏上下排列。拖动分隔条调整比例，双击复位。消息正文以纯文本显示。草稿只保留在当前页面，切换或刷新客户端前请保存重要输入。
- Studio 不持久化聊天或保存访问令牌。项目文件和登记表保存在每个工作目录内，可能包含敏感信息。请自行决定哪些材料可进版本库，勿将它们混入 Skill 或发行物。

另可将 [studio/public](studio/public/) 作为 T3 的自定义前端目录，通过 View → Use Custom Frontend 载入。这个可选入口复用本机桌面桥，受 T3 内部协议版本影响。它会替换当前窗口的界面，只加载自己信任的版本。View → Restore Bundled Frontend 可恢复原界面。日常使用优先选上面的浏览器入口。

## 开发

```sh
npm test
npm pack --dry-run
```

设计与取舍见 [DESIGN.md](DESIGN.md)。先更新设计，再更新实现。协作模块不依赖 Windows 专用运行时。已有的构建流程和目录约定见下文。

## Workspace

```text
knowrun.yaml            # 配置（缺省走默认）
knowrun.lock            # 构建生成，建议提交
scripts/                # 共享脚本
skills/<name>/SKILL.md
知识库/ 或 docs/ 或任意名字   # 知识目录不保留命名
dist/                   # 默认产物，不进 git
```

源码里的路径相对**当前 Markdown 文件**，知识可以放在工作区任意非保留目录：

```markdown
读 [条件配置](../../知识库/条件配置.md)。

    ../../scripts/es-query.sh --app demo --env prod
```

开发时 Agent 跑源码。`knowrun link` 把 `skills/<name>` 软链到 `~/.agents/skills`。

## Commands

```bash
knowrun init [dir]
knowrun build [--all] [name...]
knowrun link [name...]
knowrun unlink [name...]
knowrun status
```

- `build` 默认按依赖增量（skill 自己的文件 + 引用到的 knowledge/scripts）。`--all` 或指名则强制重建。
- 产物里知识进 `references/`，脚本进 `scripts/`，路径改成包内相对路径。不按业务分子目录。文件名冲突时自动改名并改写引用。
- `build` 默认只写产物目录，**不打压缩包**。需要输出 **`<distDir>.zip`** 时在 `knowrun.yaml` 里显式配 `pack: true` 或 `pack: { ... }`：`pack.files` 或 skill 内 `.publishfiles` 决定 zip 内容，`pack.prepack` 在产物目录执行（例如编译 dev 脚本进 `scripts/`）。
- 每个 skill 可在 `knowrun.yaml` 里指定 `dist`。zip 与目录同路径，不代替远端发布。

```yaml
# knowrun.yaml — 没有的键走默认
# linkRoot: ~/.agents/skills
# distRoot: dist
skills:
  alarm:
    dist: ../alarm-skill
  pack-only:
    link: false
  page-gen:
    pack:
      prepack: node dev/compile-artifact/scripts/build.js
      files:
        - SKILL.md
        - 工作流/
        - dev/compile-artifact/
```

清单来自扫描 `skills/*/SKILL.md`，yaml 只放覆盖项。

## Build rules

从 skill 目录和 `SKILL.md` 出发，跟踪：

- Markdown 链接
- 代码块里的路径
- 脚本内部的 `source` / `require` / `import`
- 知识文之间的链接

`http://`、wiki、其它 skill 不打进包。解析后须在工作区内（当前 skill、`scripts/`、或任意非保留知识目录）。整文件拷贝。

skill 自己的目录按包拷贝；工作区共享文件按图收集后合并进产物。产物里不放 lock；增量记录只在工作区 `knowrun.lock`。
