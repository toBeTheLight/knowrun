# 派发与验收

项目书、工单、结果和产物都位于当前工作区的「项目 / 需求名」下。命令示例中的标识要换成宿主实际返回的值，不能把占位符写入登记表。命令从工作区根运行。单独安装 Skill 时，把 `knowrun project` 换成 `node .agents/skills/knowrun-project/scripts/project.mjs`。

## 立项

```sh
knowrun project init "格式转换" --pm "$PM_ID" --mode team --goal "将表格转成文本" --accept "能处理空行并保留列名"
```

主控负责维护项目书、分工、决策和验收。单人模式由当前会话完成并标明自检。组队先选择足够的一名执行者，存在并行收益、不同权限或独立复核要求时再增员。角色按输入、输出和检验方法选择，角色名本身不授予工具权限。

## 准备与委派

先写 `任务/T-001.md`，第一行是任务标题。保留用户原话、验收条件、输入版本、必要的知识和方法、可写路径、阻塞条件，以及结果页 `结果/T-001.md`。不要附上完整聊天。并行工单不得拥有相同的写入目标。

```sh
knowrun project plan "格式转换" --pm "$PM_ID" --task T-001 --role "开发" --output "产物/转换器.mjs"
```

指定项目内的交付物可以重复使用 --output。交付为现有源码修复时可省略该选项，在工单明确范围和测试。此时只是待派发。

- 复用成员先用 `t3_thread_read` 确认同工作区、归属和状态。成员空闲时用 `t3_thread_send` 发工单指针。
- 当用户已经要求创建独立对话，用 `t3_thread_launch` 或 `create_threads` 在同一工作区开顶层对话。按宿主规则等待，禁止用原生子 Agent 代替。只传工作目录、工单位置、职责和回报要求。不要在未授权的环境里重复运行。
- 使用唯一的 clientRequestId。回执不明先按原标识查证，避免重复投递。遇到需要用户决定的问题，先记录阻塞再汇报。

```sh
knowrun project bind "格式转换" --pm "$PM_ID" --task T-001 --role "开发" --thread "$WORKER_ID" --run "$RUN_ID"
knowrun project brief "格式转换" T-001
```

## 回收

用 `t3_thread_wait` 或 `t3_thread_read` 核对成员实际完成情况。脚本只登记宿主回执，不向模型发送消息。主控核对结果、检查对应文件和测试，再推进状态。

```sh
knowrun project status "格式转换" --pm "$PM_ID" --task T-001 --status 待验收
knowrun project status "格式转换" --pm "$PM_ID" --task T-001 --status 已验收 --note "已验证列名和空行处理"
knowrun project audit "格式转换"
```

阻塞时用「阻塞」并填写原因。已验收的工单保留原证据，后续返工新建工单。主控将实际交付的文件用相对 Markdown 链接写入项目书。工具可以核对文件、回执记录和链接，不能证明作者身份或业务正确性。
