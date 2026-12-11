# knowrun

A knowledge workspace that Agent Skills can run.

一座知识库；用 skill 让这些知识动起来。开发时知识和脚本共享，发布时每个 skill 打成符合 [Agent Skills](https://agentskills.io/specification) 的自包含目录。

约定与取舍见 [DESIGN.md](./DESIGN.md)。迭代先改设计再改代码。

## Install

```bash
npm install -g .
# or from the repo
node bin/knowrun.js --help
```

Requires Node.js 18+.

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
