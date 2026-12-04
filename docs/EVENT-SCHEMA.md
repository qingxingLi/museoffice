# Hub 最小事件契约（Event Schema v1.0.0）

- **状态**：已冻结（Frozen · Phase 0）
- **适用范围**：`agent-hub`（`POST/GET /v1/events`、`WS /v1/ws`）、`agent-bridge`（执行面）、灵（Muse 协调中枢）、OPC 办公室（无状态投影 UI）
- **真相源原则**：`agent-hub` 追加日志是实时任务状态的唯一真相源；`agent-coord` 是持久化文档资产库；所有 UI 只做投影，不另起独立队列。

---

## 1. 冻结的 7 种最小事件类型

| `type` | 语义 | 典型发出方（`from`） | 是否终态 |
|---|---|---|---|
| `task.created` | 任务已创建/登记，等待执行面认领（**不代表已派发成功**） | `li` / `muse` / `opc-ui` | 否 |
| `task.accepted` | 执行面已认领任务并进入执行（如已获取 `cwd` 写锁） | `antigravity` / `dsh` / `codebuddy` / `teleagent` / `muse` | 否 |
| `task.progress` | 执行过程中的阶段推进、里程碑或心跳摘要 | 执行方 Agent | 否 |
| `task.awaiting_boss` | 需要 `li` 拍板或人工介入（高危授权、2 轮打回熔断、需求不明确等） | `muse` / 执行方 Agent | 否（挂起等待） |
| `task.completed` | 任务正常完成，且已产生可核验结果或产物路径 | 执行方 Agent / `muse` | **是** |
| `task.failed` | 任务失败退出（必须给出脱敏后的失败原因；**禁止静默自动重发**） | 执行方 Agent / `hub` | **是** |
| `task.cancelled` | 任务被显式取消或达到硬超时被终止 | `li` / `muse` / 执行方 Agent | **是** |

### 允许的状态流转

```mermaid
stateDiagram-v2
    [*] --> task_created: task.created
    task_created --> task_accepted: task.accepted
    task_created --> task_cancelled: task.cancelled
    task_created --> task_failed: task.failed

    task_accepted --> task_progress: task.progress
    task_accepted --> task_awaiting_boss: task.awaiting_boss
    task_accepted --> task_completed: task.completed
    task_accepted --> task_failed: task.failed
    task_accepted --> task_cancelled: task.cancelled

    task_progress --> task_progress: task.progress
    task_progress --> task_awaiting_boss: task.awaiting_boss
    task_progress --> task_completed: task.completed
    task_progress --> task_failed: task.failed
    task_progress --> task_cancelled: task.cancelled

    task_awaiting_boss --> task_accepted: task.accepted
    task_awaiting_boss --> task_progress: task.progress
    task_awaiting_boss --> task_cancelled: task.cancelled
    task_awaiting_boss --> task_failed: task.failed

    task_completed --> [*]
    task_failed --> [*]
    task_cancelled --> [*]
```

---

## 2. 必填字段（Envelope）

每条写入 `agent-hub` 的事件 JSON **必须**包含以下全部字段（缺少任一字段或类型不合法时，Hub 应返回 `400` 拒绝入库）：

| 字段 | 类型 | 必填 | 格式与约束 | 说明 |
|---|---|---|---|---|
| `eventId` | `string` | 是 | 全局唯一非空字符串（推荐 UUIDv4 或 ULID） | 单条事件唯一标识，用于去重与审计 |
| `type` | `string` | 是 | 见第 1 节 7 种枚举值之一 | 标准事件类型 |
| `ts` | `string` | 是 | ISO-8601 UTC 时间戳（如 `2026-12-04T09:30:00.000Z`） | 事件产生时间（UTC） |
| `requestId` | `string` | 是 | 匹配 `^[\w-]{10,100}$` | **幂等键**：同一次派活/重连提交共享同一 `requestId`，禁止触发重复执行 |
| `correlationId` | `string` | 是 | 非空字符串（推荐 `corr-<uuid>` 或任务单短名） | **全链路关联键**：串起同一需求的规划 → 评审 → 执行 → 验证多腿事件 |
| `from` | `string` | 是 | 成员/系统枚举值（见第 3 节） | 事件发出方 |
| `to` | `string` | 是 | 成员/系统枚举值（见第 3 节） | 事件目标接收方 |
| `cwd` | `string` | 是 | 目标工作目录绝对路径；无工作区/纯对话任务传 `""` | 执行面按 `cwd` 做单写互斥锁与白名单校验 |
| `summary` | `string` | 是 | 非空脱敏摘要，长度 `1..1000` 字符 | 面向人机可读的简明状态描述，禁止包含密钥/Token/超长原始日志 |
| `artifactPath` | `string` | 是 | 产物或日志路径（如 `agent-coord/...` 或本地日志路径）；暂无产物时传 `""` | 指向完整正文/报告/日志的指针，避免大段文本塞进 Hub |

> **扩展字段约定**：允许在顶层附加可选的 `meta`（`object`，如 `{ "attempt": 1, "runId": "...", "exitCode": 0 }`），但消费者不得依赖未冻结的扩展字段，且 `meta` 同样受脱敏与体积限制。

---

## 3. 成员与系统枚举（`from` / `to`）

仅使用真实团队成员与系统组件标识，不编造虚构岗位：

| ID | 含义 | 类型 |
|---|---|---|
| `li` | 董事长（最终拍板者） | 人类成员 |
| `muse` | 灵（Muse）· 首席协调官 / 路由中枢 | 团队 Agent |
| `antigravity` | Antigravity · 首席架构师 / 方案评审 / 疑难攻坚 | 团队 Agent |
| `dsh` | DSH · 独立验证官 / 构建与端到端实测门禁 | 团队 Agent |
| `codebuddy` | CodeBuddy · 主力代码执行者 | 团队 Agent |
| `teleagent` | TeleAgent · AI 问答与辅助顾问 | 团队 Agent |
| `hub` | `agent-hub` 事件中枢自身（如超时裁决/系统事件） | 系统组件 |
| `opc-ui` | OPC 办公室界面（仅投影与发起 `task.created` / `task.cancelled`） | 系统组件 |

---

## 4. 铁律与安全约束

1. **幂等与防重发**：
   - 相同 `(requestId, type)` 若 `type === 'task.created'` 重复提交，Hub/Bridge 必须视为幂等重放并返回既有记录，**绝不二次拉起进程**。
   - Mac 休眠、服务重启或断网重连后，只允许按游标回放事件与核对真实状态，**严禁自动重发**。
2. **脱敏与截断**：
   - Hub 为只追加（append-only）日志；写入前必须对 `summary` 与 `meta` 做凭据/Token 脱敏与长度截断（`summary <= 1000` 字符）。完整输出写入 `artifactPath` 指向的受控文件。
3. **不虚报状态**：
   - `task.created` 仅表示“已登记”，只有真实执行面确认接单后才可发 `task.accepted`；只有真实验收通过后才可发 `task.completed`。
4. **防死循环熔断**：
   - 同一 `correlationId` 下返工超过 2 轮时，必须发出 `task.awaiting_boss` 暂停自动推进并等待 `li` 拍板。

---

## 5. 标准 JSON 示例

### `task.created`
```json
{
  "eventId": "019431a2-7b20-7c10-9e44-1f9a0e6b1001",
  "type": "task.created",
  "ts": "2026-12-04T09:10:00.000Z",
  "requestId": "req-20261204-phase0-001",
  "correlationId": "corr-museoffice-phase0",
  "from": "muse",
  "to": "antigravity",
  "cwd": "/Users/a1234/Documents/10-团队知识库/软件开发/museoffice",
  "summary": "Phase 0：拆掉 Codex 硬依赖、切换真团队枚举、冻结事件契约与起草授权模板",
  "artifactPath": ""
}
```

### `task.awaiting_boss`
```json
{
  "eventId": "019431a2-9c40-7c10-9e44-1f9a0e6b1004",
  "type": "task.awaiting_boss",
  "ts": "2026-12-04T09:22:00.000Z",
  "requestId": "req-20261204-phase0-001",
  "correlationId": "corr-museoffice-phase0",
  "from": "antigravity",
  "to": "li",
  "cwd": "/Users/a1234/Documents/10-团队知识库/软件开发/museoffice",
  "summary": "LICENCE-NOTE.md 模板已起草，待 li 补填原作者、授权时间、沟通渠道与授权范围",
  "artifactPath": "LICENCE-NOTE.md"
}
```

### `task.completed`
```json
{
  "eventId": "019431a3-1e80-7c10-9e44-1f9a0e6b1005",
  "type": "task.completed",
  "ts": "2026-12-04T09:35:00.000Z",
  "requestId": "req-20261204-phase0-001",
  "correlationId": "corr-museoffice-phase0",
  "from": "antigravity",
  "to": "muse",
  "cwd": "/Users/a1234/Documents/10-团队知识库/软件开发/museoffice",
  "summary": "Phase 0 四项改动已完成并完成本地 server 启动与 /api/state、真实模式接口验收",
  "artifactPath": "~/agent-coord/projects/museoffice/tasks/2026-12-04-phase0-receipt.md"
}
```

---

## 6. JSON Schema（Draft 2020-12，供校验使用）

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://museoffice.local/schemas/hub-event-v1.json",
  "title": "HubMinimalEvent",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "eventId",
    "type",
    "ts",
    "requestId",
    "correlationId",
    "from",
    "to",
    "cwd",
    "summary",
    "artifactPath"
  ],
  "properties": {
    "eventId": { "type": "string", "minLength": 1, "maxLength": 128 },
    "type": {
      "type": "string",
      "enum": [
        "task.created",
        "task.accepted",
        "task.progress",
        "task.awaiting_boss",
        "task.completed",
        "task.failed",
        "task.cancelled"
      ]
    },
    "ts": { "type": "string", "format": "date-time" },
    "requestId": { "type": "string", "pattern": "^[\\w-]{10,100}$" },
    "correlationId": { "type": "string", "minLength": 1, "maxLength": 128 },
    "from": {
      "type": "string",
      "enum": ["li", "muse", "antigravity", "dsh", "codebuddy", "teleagent", "hub", "opc-ui"]
    },
    "to": {
      "type": "string",
      "enum": ["li", "muse", "antigravity", "dsh", "codebuddy", "teleagent", "hub", "opc-ui"]
    },
    "cwd": { "type": "string", "maxLength": 1024 },
    "summary": { "type": "string", "minLength": 1, "maxLength": 1000 },
    "artifactPath": { "type": "string", "maxLength": 1024 },
    "meta": { "type": "object" }
  }
}
```
