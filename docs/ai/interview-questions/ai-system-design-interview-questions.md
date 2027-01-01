---
title: AI 系统设计面试题总结
description: 系统整理 AI 应用系统设计高频面试题，覆盖生产级 AI 应用架构、模型网关、Prompt 管理、RAG、Memory、Tool Calling、可观测、评测、安全合规、实时语音 Agent 等核心考点，并附对应参考文章。
category: AI
tag:
  - AI系统设计
  - AI面试
  - 大模型应用
head:
  - - meta
    - name: keywords
      content: AI系统设计面试题,AI应用架构面试题,大模型应用系统设计,LLM网关面试题,AI可观测面试题,AI评测面试题,语音Agent面试题,AI安全面试题
shortTitle: AI 系统设计面试题
sitemap:
  changefreq: monthly
  priority: 0.8
---

<!-- @include: @article-header.snippet.md -->

你好，我是小 G。我给大家整理了一份 **AI 系统设计面试题**，主要涉及 AI 应用架构、模型网关、权限控制、故障排查、评测和实时语音 Agent。

准备这类面试题，我建议大家从简历里挑一个自己做过的功能，试着画一张时序图。用户发来一条消息后，咱们的系统依次调用了哪些服务？到了你负责的那一步，要是出了问题，你会先查哪条日志？

比如，你做了个智能客服，能帮用户创建工单。接口返回了 HTTP 200，用户也收到了“工单已创建”的回复。可你去数据库一查，压根儿没这张工单。你怎么判断大模型有没有发起工具调用，工单服务到底有没有收到请求？

## 生产级 AI 应用架构

### :star: 一次 AI 请求会经过哪些模块？

后端先确认用户身份和访问权限，再向业务系统查事实。需要解释规则时，可以检索知识库，把查到的条款和业务结果一起交给模型组织回答。

用户问“我的申请处理到哪一步了”，如果工单服务已经返回“审核中”，页面直接展示就行了。用户接着问“为什么还要补材料”，才需要把工单里缺少的材料和相应的审批条款对照起来。

**入口层、编排层、Prompt/Context、RAG/Memory/Tool、模型网关和评测观测分别负责什么？**

比如，员工问“出差住酒店，一晚上最多能报销多少钱？”，我们可以先从知识库中检索出差旅报销制度，再把相关条款和员工的问题一起发给大模型，让它根据这些条款回答。

看起来挺简单的。再给这个需求加两个条件呢？

- 不同分公司的报销标准不一样，员工只能查看自己所在分公司的制度。
- 这周刚调整了报销标准。上周出差、这周才申请报销的员工，应该按哪个标准报销？

第一个问题需要我们在检索时就限制文档的范围。第二个问题得看制度是按出差日期还是申请日期生效的。**就算你每次都能检索到最新版的制度，模型给出的答案也可能是错的。**

看下面这张图，可以顺着一次报销咨询往下找。入口层确认员工身份，业务层决定查哪份制度，需要模型组织回答时再通过网关发起调用。每个方框代表一类职责，起步时用一个 Spring Boot 应用里的不同包就能实现。

![入口层鉴权后由业务层编排知识检索、工具和模型调用，三条路径都接入评测与观测](./images/ai-application-architecture/application-layers.svg)

| 模块               | 职责                                             |
| ------------------ | ------------------------------------------------ |
| `ai-api`           | 对外 REST/SSE/WebSocket 接口，请求鉴权和协议适配 |
| `ai-orchestrator`  | 业务编排、交互模式选择、任务状态机               |
| `ai-prompt`        | Prompt 模板、版本、灰度、渲染、回滚              |
| `ai-context`       | 上下文组装、Token 预算、历史压缩、上下文分区     |
| `ai-gateway`       | 模型路由、fallback、限流、熔断、成本统计         |
| `ai-rag`           | 知识库检索、权限过滤、Rerank、引用管理           |
| `ai-memory`        | 用户记忆写入、检索、冲突处理、过期策略           |
| `ai-tool`          | 工具注册、参数校验、执行、二次确认、审计         |
| `ai-eval`          | 数据集、评测任务、LLM-as-Judge、人工反馈         |
| `ai-observability` | Trace、指标、日志、成本、告警                    |

#### 一个最小请求链路

串起来看，权限检查要赶在取资料之前，输出校验要放在应用使用模型结果之前。下面把观测数据的写入放在末尾，各步的耗时和版本信息则要在执行时采集。

```text
Controller
  -> RequestGuard 鉴权、限流、脱敏
  -> Orchestrator 选择同步/流式/异步
  -> ContextAssembler 拉取 RAG、Memory、历史
  -> PromptService 渲染模板版本
  -> ModelGateway 路由模型并记录 Token
  -> OutputParser 校验结构化输出
  -> TraceService 写入观测数据
```

企业知识库问答的第一版可以先实现 `ai-api`、`ai-prompt`、`ai-gateway`、`ai-rag` 和 `ai-observability`。Memory、Tool、Eval 随业务需要再加入；但每次请求的 Trace 与实际使用的 Prompt 版本应从第一版就记录，否则线上答案出问题时没有可用的排查材料。

如果想从 Java 后端调用大模型 API 的细节入手，可以先看 [大模型 API 调用工程实践](https://javaguide.cn/ai/llm-basis/llm-api-engineering.html)；如果团队准备把模型调用统一成基础设施，建议把 [大模型网关详解](https://javaguide.cn/ai/system-design/llm-gateway.html) 单独读一遍。

### RAG、Memory 和 Tool 分别管理什么信息？为什么要分开治理？

检索文档、用户偏好和工具返回都会进入模型上下文，但它们的来源、更新方式和风险不同：

| 类型   | 存什么                                       | 生命周期         | 核心风险                               |
| ------ | -------------------------------------------- | ---------------- | -------------------------------------- |
| RAG    | 企业文档、产品手册、制度、代码文档、工单知识 | 由知识库更新决定 | 检索不到、越权召回、过期文档、引用错配 |
| Memory | 用户偏好、历史决策、长期画像、任务经验       | 随用户和会话演化 | 错误记忆固化、隐私泄露、过时记忆干扰   |
| Tool   | 查询订单、创建工单、发邮件、改配置、查数据库 | 运行时按需调用   | 参数错误、权限越界、敏感操作误执行     |

举个例子，差旅报销制度可以通过 RAG 检索。用户上次说过“金额统一按人民币展示”，这个偏好可以保存在 Memory 中。至于上个月提交的报销单有没有审批通过，直接调用报销系统提供的查询接口就可以了。

![长期记忆与 RAG（检索增强生成）的区别](https://oss.javaguide.cn/github/javaguide/ai/agent/agent-memory-rag-vs-memory.svg)

不要把 Memory 当成个人版 RAG 随便写入。记忆一旦写错，后续多轮对话都会受到影响。不同类型的 Memory 需要不同控制：用户明确确认的偏好可以同步写入；由模型抽取的长期事实更适合先做 Schema 校验、来源记录和置信度过滤，再按风险决定是否异步写入、设置过期时间或进入人工审核。

RAG 的基础概念可以从 [RAG 基础概念：检索、生成与工程取舍](https://javaguide.cn/ai/rag/rag-basis.html) 看起；文档如何解析、清洗和切 Chunk，可以看 [RAG 文档处理与切分策略](https://javaguide.cn/ai/rag/rag-document-processing.html)；检索效果调优看 [RAG 优化：从召回、重排到上下文工程](https://javaguide.cn/ai/rag/rag-optimization.html)。Memory 单独展开的话，可以看 [AI Agent 记忆系统：短期记忆、长期记忆与记忆演化机制](https://javaguide.cn/ai/agent/agent-memory.html)。

### Prompt Demo 到生产系统最大的差距是什么？

Demo 验证的是模型能否完成一次回答。生产系统还要处理超时和降级、租户与资源权限、Token 成本、调用 Trace、评测回放以及敏感数据留存。

### 同步、流式和异步任务怎么选？

先看用户能不能等到任务结束，再看能不能提前展示部分结果。查工单状态可以同步等接口返回。生成一篇较长的报告，可以边生成边展示。如果要分析上万张工单，用户关了页面还得继续处理，就先返回任务 ID，后台执行完再通知用户。

这几种做法可以组合使用。比如后端异步生成报告，用户打开页面后，通过 SSE 订阅当前进度。

### Java 业务服务与 Python Agent 服务如何协作？

**已有 Java 服务能够完成模型、检索和工具调用时，可以先在一个服务中实现。** Python 侧已有可复用的 Agent 流程、依赖特定运行环境，或者需要单独扩缩容时，再考虑拆分。引入第二种语言也会增加任务同步、部署和排障成本。

以“根据多份资料生成分析报告”为例，用户从 Java 服务提交任务，Python 服务负责 Agent 执行。两侧需要事先约定任务状态、字段和更新职责。

| 部分               | 职责                                                               |
| ------------------ | ------------------------------------------------------------------ |
| Java 业务服务      | 校验用户与资料权限，登记任务归属，提供状态查询、事件订阅和取消入口 |
| Python Agent 服务  | 执行分析，记录进度与检查点，保存结果，响应取消请求                 |
| 任务记录与结果存储 | 保存 taskId、状态、结果位置与错误原因；约定执行状态由哪个组件更新  |

普通短请求可以通过 HTTP 返回最终结果；流式请求逐步返回内容或事件；长任务则先返回受理结果和 `taskId`，执行过程与客户端连接分离。SSE 可以用来展示异步任务进度，但 SSE 连接本身不负责保存任务状态。

#### 一条异步任务怎么走完？

1. Java 校验资料权限并持久化任务，再通过可靠投递机制通知 Python 执行。受理只表示任务已登记，不表示报告已完成。任务登记和消息投递之间的失败需要补投递或事务消息方案处理。
2. Python 领取任务，更新为执行中，按照任务授权读取资料。请求中传递可关联的 `taskId` 和 Trace 上下文；租户身份来自可信服务端上下文，不能只相信模型或用户提供的字段。
3. 执行过程中输出“读取资料”“生成草稿”等进度。可恢复订阅的设计需要事件编号和事件存储；重连时按已接收位置继续读取，没有历史事件存储时只能重新查询当前状态。
4. Python 先保存报告，再将任务更新为成功并记录结果位置。Java 校验任务归属后返回报告，客户端收到的一段文字不能代替最终成功状态。
5. 用户取消时，Java 记录取消请求。执行器在可停止的位置响应，确认停止后再写入已取消；若任务已完成，则返回实际完成状态。

客户端断线只影响结果展示，是否继续执行取决于业务约定。Java 等待响应超时后，也不能直接推断 Python 没有执行，应使用原 `taskId` 查询状态。重复投递用同一个业务任务标识去重，避免创建多份报告或重复执行写操作。

| 观察到的状态       | 可以向用户说明什么                                 |
| ------------------ | -------------------------------------------------- |
| 已受理             | 请求已登记，尚未完成                               |
| 执行中             | 可以查询进度，可能仍在等待模型或工具               |
| 取消处理中         | 已提出停止请求，不能承诺执行器已经停止             |
| 成功、失败或已取消 | 返回最终状态、结果或原因；已发生的外部操作另行核对 |

实例宕机后的接管、执行权和检查点见 [多 Agent 协作系统设计](https://javaguide.cn/ai/agent/multi-agent.html)；重试与副作用处理见 [Agent 项目的稳定性设计](./agent-project-interview-guide.md#agent-项目的稳定性如何设计)。采用跨语言服务不会自动获得这些能力。

### Agent 服务部署多个实例时，任务状态和 Checkpoint 如何保存？实例宕机后，其他实例怎样接管任务并避免重复执行写操作？

先记下整次任务执行到哪一步、各角色试了几次和交付了什么，再记耗时、用量与失败原因。这样即使服务中断，接手的人也能区分“还没开始”“正在等结果”和“结果已经保存”。

```java
public record AgentRunState(
        String runId,
        String subject,
        RunStatus status,
        Map<AgentRole, RoleState> roles,
        Map<AgentRole, ArtifactRef> artifacts,
        BudgetUsage usage,
        List<FailureRecord> failures,
        ArtifactRef finalOutput) {
}

public record RoleState(
        AgentRole role,
        TaskStatus status,
        int attempt,
        String providerId,
        String modelName,
        Instant startedAt,
        Instant updatedAt,
        FailureRecord lastFailure) {
}
```

`roles` 记录各角色执行到了哪里，`artifacts` 指向已保存产物，`usage` 汇总消耗。角色自己的对话和工具进度还需要会话存储保存，不能仅凭 `RoleState` 重建。反过来，只存对话也无法知道其他角色是否已经完成。

角色拆成独立服务后，再补 `ownerAgentId`、`version`、`leaseUntil` 和 `fencingToken` 处理任务接管。这些字段属于分布式 Worker 层，进程内多 Agent 不需要提前照搬。

Spring AI Alibaba 的 `MemorySaver` 与 LangGraph 的 `InMemorySaver`（也有 `MemorySaver` 名称）都把记录放在内存里。进程还在时能恢复，不代表重启以后也行。需要落盘时，前者可以选 `RedisSaver`，后者可以选 `SqliteSaver`、`PostgresSaver` 等实现；具体部署还要配置相应存储。[LangGraph 的持久化文档](https://docs.langchain.com/oss/python/langgraph/persistence)专门说明了内存 Saver 重启后丢失记录的问题。

远程 Worker 提交结果时，需要确认自己仍拥有任务。下面的更新同时检查运行状态、Owner、Fencing Token 和版本。

```sql
UPDATE agent_task
SET status = 'SUCCEEDED',
    artifact_uri = :artifactUri,
    version = version + 1
WHERE task_id = :taskId
  AND status = 'RUNNING'
  AND owner_agent_id = :ownerAgentId
  AND fencing_token = :fencingToken
  AND version = :expectedVersion;
```

注意，这条 SQL 把检查和更新放在了一起。如果先 `SELECT` 查出自己还是任务负责人，再执行一条只按 `task_id` 更新的 SQL，两条语句之间就可能发生任务接管。

如果受影响行数为 0，说明没有记录满足全部条件。可能是任务已经被接管或取消，也可能是版本号变了。Worker 需要先查清楚原因，不能去掉条件再更新一次。

**有了检查点，节点里的操作就只会执行一次吗？**

假如创建售后单成功了，保存检查点之前进程却退出了。恢复后重跑这个节点，就可能又创建一张售后单。要避免重复创建，需要给这次业务操作分配稳定的标识，由售后服务做幂等处理。

参考[Workflow、Graph 与 Loop](https://javaguide.cn/ai/agent/workflow-graph-loop.html)、[Agent 项目的稳定性设计](./agent-project-interview-guide.md#agent-项目的稳定性如何设计)和[Worker 超时后的任务接管](./agent-interview-questions.md#agent-超时后怎么处理)。

### 如何设计一个支持长任务、工具调用、中断恢复和人工接管的 Agent 平台？

角色状态应该由外层执行策略管理，不能让模型自由填写。编排器需要根据依赖任务的状态决定下游能否运行，下面是一种通用的状态机设计。

| 状态               | 含义                     | 允许的主要后继状态                                               |
| ------------------ | ------------------------ | ---------------------------------------------------------------- |
| `PENDING`          | 已创建，依赖尚未满足     | `READY`、`CANCELED`                                              |
| `READY`            | 可以被调度               | `RUNNING`、`CANCELED`                                            |
| `RUNNING`          | 角色正在执行             | `WAITING_INPUT`、`SUCCEEDED`、`RETRYABLE_FAILED`、`FINAL_FAILED` |
| `WAITING_INPUT`    | 等待用户输入、审批或授权 | `READY`、`CANCELED`、`FINAL_FAILED`                              |
| `RETRYABLE_FAILED` | 确认是可重试故障         | `READY`、`FINAL_FAILED`                                          |
| `SUCCEEDED`        | 输出已保存并通过基本校验 | 终态                                                             |
| `FINAL_FAILED`     | 无法自动恢复             | 终态或人工重新开启                                               |
| `CANCELED`         | 被用户或系统取消         | 终态                                                             |

#### 在 Spring AI Alibaba 中，怎么让 Agent 停下来等用户确认？

可以在工具执行前用 [HumanInTheLoopHook](https://java2ai.com/docs/frameworks/agent-framework/advanced/human-in-the-loop/) 检查哪些操作需要确认，再用检查点保存暂停时的进度。

用户看完客服的答复，接着说：“那就帮我提交换货申请吧，顺便查一下发票现在是什么状态。”

这次用一个 `ReactAgent` 处理。模型在同一条回复里要求查发票、提交换货申请，只有提交申请需要审批。

#### 用户明天才点同意，怎么继续执行？

每次运行时，可以在 `RunnableConfig` 里传入稳定的 `threadId`。图通过 [Saver 保存检查点](https://java2ai.com/docs/frameworks/graph-core/core/persistence/)，记录当时的状态和执行进度。要让应用重启后还能继续，得用持久化的保存器。`MemorySaver` 里的记录会随进程退出而丢失。

应用通过 `invokeAndGetOutput` 拿到 `InterruptionMetadata`，就知道这次运行停下来等人确认了。除了会话的 `threadId`，还得保存这次中断的 ID 和每个待审调用的 ID。假设用户同时给两笔订单提交换货申请，光凭工具名可分不清同意的是哪一笔。

用户作出决定后，应用核对他的身份、订单和申请内容，给每个待审调用提供对应的决定。沿用原来的 `threadId`，通过 `addHumanFeedback` 带上这些决定，再用空输入恢复执行。批准的调用可以继续执行，被拒绝的调用会跳过，拒绝原因可以作为结果交还给模型。

**如果直接在图的某个节点前设置中断，也要提交工具审批结果吗？**

不用。比如我们让图在生成换货单之前暂停，等用户补充收件地址。用 Graph Core 的 `updateState` 写入新地址以后，可以在它返回的配置上调用 `withResume()`，让图从中断处继续。只沿用同一个 `threadId`、直接传入新消息，则是从入口开始新一轮执行。

同样用 `threadId` 找到了检查点，接下来给框架传什么，取决于上次停在了哪里。

| 上次停在了哪里？                     | 这次要做什么？                                               |
| ------------------------------------ | ------------------------------------------------------------ |
| `HumanInTheLoopHook` 拦下了工具请求  | 通过 `addHumanFeedback` 提交对应的审批决定，用空输入恢复     |
| 图在生成换货单前暂停，等用户补充地址 | 用 `updateState` 写入地址，在返回的配置上调用 `withResume()` |
| 上次问答已经结束，用户又问了一个问题 | 传入新消息，从入口开始新一轮执行                             |

这三种写法不能随意互换。工具还在等审批时，单独调用 `withResume()` 拿到的仍是原来的待审批次，直接发起新一轮对话也会被拒绝。

**用户点了同意，换货申请就一定创建成功了吗？** 还得看换货服务有没有返回申请编号。万一申请已经创建成功，程序还没保存结果就退出了，恢复时有可能再次调用换货接口。可以在第一次提交前确定业务申请编号，让换货服务按这个编号识别重复提交。

Java 和 Python 里都能用图保存进度、等待人工输入。具体到恢复时给框架传什么，可以对照 [Spring AI Alibaba Graph 和 LangGraph 的 API](https://javaguide.cn/ai/agent/workflow-graph-loop.html#框架概念对照)以及 [LangGraph 的中断恢复过程](https://javaguide.cn/ai/framework/langgraph.html#同一个-thread-id-怎么知道从哪儿接着执行)。

### Prompt 为什么要做版本管理？

Prompt 会改变输出、检索策略、工具调用和 Token 消耗。版本号使线上请求能够关联到具体内容，也让灰度、回滚、审计和离线回放有明确对象。

**Prompt 模板、变量和模型版本应该如何关联？**

要复现一次回答，得在调用时记下**这次请求实际用的 Prompt 版本**。比如报销问答把 v2 灰度给 10% 的员工，只查发布配置，很难判断某位员工昨天问报销标准时用的是 v1 还是 v2。

下面 4 张表分别保存模板、版本、发布配置和调用记录。

| 表名                 | 关键字段                                                                                                        | 作用                       |
| -------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------- |
| `ai_prompt_template` | `id`、`tenant_id`、`name`、`scene_code`、`type`、`status`                                                       | 管理 Prompt 逻辑名称       |
| `ai_prompt_version`  | `id`、`template_id`、`version_no`、`content`、`variables_schema`、`model_config`、`created_by`、`change_reason` | 保存可回放的 Prompt 内容   |
| `ai_prompt_release`  | `id`、`template_id`、`version_id`、`env`、`traffic_ratio`、`tenant_scope`、`status`                             | 控制灰度和回滚             |
| `ai_prompt_run`      | `id`、`request_id`、`version_id`、`variables_hash`、`input_tokens`、`output_tokens`、`created_at`               | 连接线上请求与 Prompt 版本 |

评测结果可以复用后面介绍的 `ai_eval_run` 和 `ai_eval_result`。例如，`target_type` 填 `PROMPT`，`target_version` 填对应的 `ai_prompt_version.id`，这样就能比较 v1 和 v2 在同一批问题上的表现。

注入变量时，用户输入、工具结果和检索片段都可能夹带指令。用标签分隔这些内容有助于模型识别其来源，后端仍要限制可调用的工具，并在执行前校验参数和权限。

另一类问题来自版本错配：Prompt 新增变量而代码没有传值，渲染结果就会缺少上下文。`variables_schema` 可以在运行时提前拦住这类请求。

`ai_prompt_run` 通常只保存变量摘要、Hash、Token 和关联 ID。完整用户输入、检索片段或工具返回含有 PII、业务敏感信息时，再按安全等级决定是否脱敏、加密和缩短留存期；不能为了回放方便把所有明文都写入表中。

一个最小接口示例：

```java
public interface PromptService {

    RenderedPrompt render(RenderPromptCommand command);

    PromptVersion publish(PublishPromptCommand command);

    void rollback(String templateId, String targetVersionId);
}
```

如果 Prompt 输出要被程序稳定解析，最好不要只靠“请返回 JSON”。结构化输出、JSON Schema、Function Calling 的工程细节可以看 [大模型结构化输出：从 JSON 契约到 Function Calling 落地](https://javaguide.cn/ai/llm-basis/structured-output-function-calling.html)。

#### 核心表设计

这组表不要求第一版全部建完，它主要说明生产系统里哪些数据要有归属。第一版至少要把请求 Trace、模型调用、Prompt 版本、RAG 召回记录落下来，后面排查问题才有材料。

| 表名               | 建议关键字段                                                                                                                                                          | 作用                                                     |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `ai_request_trace` | `id`、`request_id`、`tenant_id`、`user_id`、`scene_code`、`mode`、`status`、`total_latency_ms`、`error_code`、`created_at`                                            | 一次 AI 请求的主 Trace，记录用户、租户、场景、状态、耗时 |
| `ai_model_call`    | `id`、`request_id`、`provider`、`model_name`、`prompt_version_id`、`input_tokens`、`output_tokens`、`ttft_ms`、`latency_ms`、`finish_reason`、`error_code`            | 模型调用明细，记录模型、参数、Token、TTFT、错误          |
| `ai_context_item`  | `id`、`request_id`、`source_type`、`source_id`、`content_hash`、`token_count`、`inject_position`、`sensitivity_level`                                                 | 上下文条目，记录来源类型、来源 ID、Token、注入位置       |
| `ai_rag_chunk_hit` | `id`、`request_id`、`knowledge_base_id`、`doc_id`、`chunk_id`、`score`、`rank_no`、`acl_result`、`citation_url`                                                       | RAG 召回明细，记录分数、排名、文档权限、引用信息         |
| `ai_memory_item`   | `id`、`tenant_id`、`user_id`、`memory_type`、`content`、`source_type`、`source_id`、`evidence_hash`、`request_id`、`confidence`、`expires_at`、`status`、`updated_at` | 长期记忆条目，记录内容、来源证据、置信度、过期时间和状态 |
| `ai_tool_call`     | `id`、`request_id`、`tool_name`、`risk_level`、`arguments_hash`、`permission_result`、`confirm_status`、`execute_status`、`latency_ms`                                | 工具调用明细，记录工具、参数摘要、权限结果、执行结果     |
| `ai_eval_dataset`  | `id`、`name`、`scene_code`、`version_no`、`status`、`created_by`                                                                                                      | 评测集元信息                                             |
| `ai_eval_case`     | `id`、`dataset_id`、`input`、`expected_behavior`、`tags`、`difficulty`、`status`                                                                                      | 评测样本，包含输入、期望行为、标签                       |
| `ai_eval_run`      | `id`、`dataset_id`、`target_type`、`target_version`、`judge_config`、`status`、`started_at`、`finished_at`                                                            | 某次评测任务                                             |
| `ai_eval_result`   | `id`、`run_id`、`case_id`、`score`、`pass_status`、`judge_reason`、`error_code`                                                                                       | 单条样本评测结果                                         |

表设计有几个细节需要注意。

1. 同一次在线请求中的模型调用、工具调用和检索记录使用相同的 `request_id`。一个请求可能调用多次模型，所以不要把模型调用表的 `request_id` 设为唯一键。
2. 离线评测用 `run_id` 关联一批样本的结果。如果某个样本来自线上，可以额外保存原始请求的 `request_id`，便于定位当时的问题。
3. 大字段按需保存。确实需要保留 Prompt 原文、模型输出或工具返回值时，先脱敏，再放到有访问控制和保留期限的存储中。业务表里保留摘要或引用即可。
4. 按照常用的查询条件建索引。比如，经常按租户查询某段时间内的请求，可以考虑在 `ai_request_trace` 表上建立 `(tenant_id, created_at)` 联合索引。过期的调用记录也要定期清理或归档。

[AI 应用系统设计](https://javaguide.cn/ai/system-design/ai-application-architecture.html) 中有各层的职责划分和 Java 接口示例。 使用 Spring AI 的同学也可以对照 [Java AI 框架面试题](./java-ai-framework-interview-questions.md#spring-ai-的检索与工具调用)复习。

## 模型网关与调用治理

### :star: 有必要单独做一个模型网关吗？

一个应用只接入一种模型时，可以先把超时、重试和用量统计封装到公共客户端里。等到客服、搜索、报表等多个应用共用供应商配额，各自在进程内限流就可能出问题了。比如总额度是每分钟 100 次，三个应用各自放行 50 次，加起来就超了。可以通过共享限流器或统一的模型网关协调这部分额度。

### LLM Gateway 和 LLM Router 有什么区别？

**Router 负责选模型，Gateway 负责管理整个模型调用过程。**

| 维度     | LLM Router                           | LLM Gateway                                          |
| -------- | ------------------------------------ | ---------------------------------------------------- |
| 主要职责 | 模型选择                             | 统一接入、路由、限流、Fallback、观测、成本治理       |
| 决策粒度 | 单次请求选模型                       | 请求全生命周期治理                                   |
| 典型输入 | 用户问题、任务类型、预算、上下文长度 | 请求、用户、租户、场景、Prompt、模型、供应商、策略   |
| 典型输出 | 目标模型或模型集合                   | 完整调用结果、usage、日志、错误、成本、Fallback 轨迹 |
| 适合阶段 | 多模型调用开始变复杂                 | AI 应用进入生产                                      |

举个例子，在 Java 项目里写个 `selectModel(scene)` 方法，生成标题返回模型 A，生成长报告返回模型 B。这就实现了一个简单的 Router。

但模型 A 超时了能不能重试？这次调用要扣哪个租户的额度？这些事情可以交给 Gateway 处理。如果项目只用一个模型，Gateway 也可以先不做路由。

### 一个生产级 LLM Gateway 长什么样？

设计 LLM Gateway 时，可以先拆成这些组件：

| 组件                   | 职责                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------- |
| API Adapter            | 对外暴露统一 API，兼容 OpenAI 风格请求或内部标准请求                                     |
| Auth / Tenant          | 鉴权、租户识别、套餐和权限校验                                                           |
| Prompt Renderer        | 渲染 Prompt 模板，记录 Prompt 版本                                                       |
| Token Budget Estimator | 估算输入输出 Token，判断是否超预算                                                       |
| Model Registry         | 维护模型能力、价格、上下文、供应商、状态                                                 |
| Router                 | 根据场景、预算、延迟、风险选择模型                                                       |
| Provider Adapter       | 通过统一的 `ProviderClient` 接口适配各家协议差异，包括工具调用、流式事件、usage 和错误码 |
| Retry / Fallback       | 按错误类型做重试、降级和熔断                                                             |
| Rate Limiter           | 用户、租户、模型、供应商、Token 多维限流                                                 |
| Cost Tracker           | 记录 usage，计算成本，按租户和场景归因                                                   |
| Observability          | 输出指标、日志、Trace、告警                                                              |
| Audit Log              | 审计关键请求，支持脱敏、留存和回放                                                       |

第一版先完成统一 API、Provider Adapter 以及 usage、成本、错误和延迟日志。调用记录足够稳定后，再接规则路由、Fallback、Token 预算和租户配额；质量回放、审计和分类路由需要建立在这些数据之上。这样可以先验证模型调用是否被正确收口，再判断新增的路由复杂度是否值得维护。

### 多个模型供应商的请求参数、响应格式和错误码如何统一？

业务代码里最不该到处散落的，就是供应商 SDK 调用。

今天一个服务调 OpenAI，明天另一个服务调 DeepSeek，后天一个定时任务又接了 Gemini。短期看都能跑，时间一长就会变成一堆重复逻辑：API Key、超时、重试、流式解析、错误码、usage、日志格式、模型名映射，每个地方都处理一遍。

下面以 Java 为例，定义一下请求参数、返回值和接口。篇幅有限，这里省略了 `ChatMessage` 等业务类型的定义。

```java
public record LLMRequest(
        String requestId,
        String idempotencyKey,
        String tenantId,
        String userId,
        String scene,
        List<ChatMessage> messages,
        Map<String, Object> responseSchema,
        LLMOptions options
) {
}

public record LLMResponse(
        String requestId,
        String model,
        String provider,
        String content,
        TokenUsage usage,
        String finishReason,
        boolean fallbackUsed
) {
}

public interface ProviderClient {

    String providerName();

    boolean supports(String model);

    LLMResponse chat(LLMRequest request, RenderedPrompt prompt, ModelRoute route);

    Flux<LLMChunk> streamChat(LLMRequest request, RenderedPrompt prompt, ModelRoute route);
}

public interface LLMGateway {

    LLMResponse chat(LLMRequest request);

    Flux<LLMChunk> streamChat(LLMRequest request);
}
```

这里的 `LLMGateway` 面向业务代码，`ProviderClient` 则负责对接具体的模型服务。假设后续要接入一家新的供应商，通常只需要增加一个 `ProviderClient` 实现类，再补充模型配置和路由规则。

统一请求的入口形状，工程上常见的是 OpenAI Chat Completions 兼容风格。LiteLLM、DeepSeek、Qwen 等方案都提供了类似入口，Kong AI Gateway 这类网关也会用 OpenAI 兼容格式作为 AI 插件的通用入口之一。

对外暴露 OpenAI 兼容接口的好处很直接：业务方通常不用大改 SDK，改 `base_url` 或网关地址就能从直连供应商切到统一入口。

但这只是入口形状统一，不代表出口也统一。

Cloudflare AI Gateway 这类托管网关还要按它当前文档支持的 Provider Native、REST 或 Binding 集成方式接入，不能默认所有供应商都能被当成同一个 OpenAI 协议透传。OpenAI 协议也表达不了一些供应商的专属能力，比如 Anthropic 的 extended thinking、Gemini 的 grounding 元数据。这类能力通常要放进 `extra_body`、`metadata` 或内部扩展字段里，再由 Provider Adapter 转成目标供应商自己的请求格式。

Provider Adapter 的工作不止 endpoint 和鉴权头，工具调用、流式事件、系统提示、结构化输出、usage 和错误码也要正确转换。

| 维度         | OpenAI Chat Completions          | Anthropic Messages API                    | Gemini generateContent      |
| ------------ | -------------------------------- | ----------------------------------------- | --------------------------- |
| 工具调用字段 | `tool_calls`                     | `tool_use` content block                  | `functionCall` part         |
| 工具结果回传 | `role=tool` 消息                 | `role=user` + `tool_result` content block | `functionResponse` part     |
| 工具 Schema  | JSON Schema                      | JSON Schema 子集                          | OpenAPI 子集                |
| 系统提示位置 | `messages` 中的 system/developer | 顶层 `system` 字段                        | `systemInstruction`         |
| 多工具调用   | 原生支持                         | 原生支持                                  | 结合模型和 SDK 行为单独验证 |
| 专属能力扩展 | `metadata` / 扩展参数            | thinking、cache_control 等                | grounding、cachedContent 等 |

OpenAI 兼容接口解决的是业务侧的接入方式，不能消除供应商协议差异。是否支持 Claude、Gemini 或私有模型，主要取决于 Provider Adapter 能否正确转换请求和事件；产品文档中的“支持某类 Provider”也不代表每项专属能力都可以无损映射。

先收口模型调用，再逐步补齐路由、限流和审计，通常比一开始覆盖所有专属能力更容易验证。

OpenAI 官方限流文档建议对 rate limit error 使用随机指数退避，同时提醒失败请求也会计入每分钟限制；Anthropic 官方错误文档中明确列出了 429 rate limit、500 api error、504 timeout、529 overloaded 等错误类型。接入其他供应商时也需要按其错误码区分可重试、不可重试和过载状态。

### LLM Router 如何选择模型？

如果一个请求需要 1 万个 Token 的上下文，某个模型最多只能容纳 8 千个 Token，即使它的价格再低、响应再快，也应该先把它排除掉。剩下的模型再根据这类任务的准确率、成本和延迟来选。

[LLMRouter](https://github.com/ulab-uiuc/LLMRouter) 这类智能路由项目，思路是为每个查询动态选择更合适的模型，从而在质量、成本和延迟之间做取舍。它覆盖了单轮路由、多轮路由、个性化路由、Agentic 路由等方向，也提供 KNN、SVM、MLP、Matrix Factorization、Elo Rating、Graph-based routing 等策略。

刚开始用几条简单的规则就可以了。等积累了一批真实请求，再拿同一批请求分别跑规则路由和学习型路由，看看后者到底能省多少钱、答错的问题有没有变多。

常见路由策略有这几类：

| **路由策略**        | **怎么做**                                | **适合场景**                     | **风险**                 |
| ------------------- | ----------------------------------------- | -------------------------------- | ------------------------ |
| 固定规则路由        | 按业务场景、接口、租户套餐选择模型        | 第一版 Gateway，大多数业务足够用 | 规则维护靠人，容易滞后   |
| 成本优先 / 级联路由 | 默认走便宜模型，失败或低置信度再升级      | 分类、摘要、客服 FAQ             | 低成本模型误判会传导     |
| 语义 / 分类路由     | 根据 Query 语义、复杂度、风险等级选择模型 | 问题类型稳定、流量较大           | 阈值和分类器需要持续调优 |
| 学习型路由          | 基于历史质量、成本、延迟训练 Router       | 多模型、多任务、大流量           | 依赖评测数据和反馈闭环   |
| 个性化路由          | 结合用户偏好、历史交互选择模型            | C 端助手、教育、内容平台         | 隐私和一致性成本更高     |
| Agentic 路由        | 多轮任务里动态切换模型和工具              | 复杂 Agent、长链路任务           | 调试和成本控制难度高     |

第一版通常从固定规则开始。翻译、代码生成、默认对话分别绑定模型层级；不同套餐或风险等级再覆盖默认规则。规则会随着业务增长变多，但它可以被配置、被审计，也能随时回退，适合先把模型调用收口。

级联路由把低成本模型放在前面，只有结构化输出解析失败、置信度不足或业务校验不通过时才升级。它会增加一次推理或评估，适用于摘要、分类、客服 FAQ 等可以容忍额外等待的场景；实时语音和在线协作编辑通常不宜把它放在主链路。

语义/分类路由会用 embedding 与任务原型、模型 profile 的相似度，或轻量分类器给请求标记复杂度和风险等级。模型能力、用户表达和请求分布都会变化，因此阈值、误路由率和评测样本需要持续检查。学习型、个性化和 Agentic 路由更依赖这些数据：前两者还要处理隐私与可解释性，后者则要处理多轮步骤的成本上限和调试问题。

同一个接口背后有多个 Agent 时，还可以按角色选模型。假设生成面试报告时，负责给题目分类的 Agent 指定了模型 A，负责核对前后回答的 Agent 没有单独配置，就用面试报告的默认模型 B。这个场景也没配置时，才用系统默认值。

**没有配置模型，和配置的模型不可用，处理方式一样吗？** 前一种情况可以沿用默认值。后一种情况得先看这个角色允许用哪些备用模型。比如核对回答需要读完整场面试的记录，备用模型的上下文窗口装不下，就算健康检查通过了也不能选它。

还有个细节需要注意。假设模型 A 正在流式返回结果，期间它的健康检查失败了。新请求可以改用模型 B，但给这次请求计费时应该用哪个模型的价格呢？

当然是 A。每次调用都要保存当时选中的模型和供应商，拿到实际用量后，再根据这次调用的记录计算费用。如果结算时重新跑一次路由，就可能把模型 A 的费用算到模型 B 头上。

### 如何设计模型 fallback？哪些任务不能自动降级？

模型 A 超时了，再请求一次 A，叫**重试**。改用备用模型 B 处理同一项任务，是一种 **Fallback（降级）**。能不能换、换了有没有用，得看失败原因。

| 错误类型       | 是否适合 Fallback | 处理方式                                 |
| -------------- | ----------------- | ---------------------------------------- |
| 网络瞬断       | 适合              | 短重试后切备用模型                       |
| 供应商 5xx     | 适合              | 重试 + 熔断 + 切供应商                   |
| 429 限流       | 适合但要谨慎      | 读 `Retry-After`，必要时排队或切模型     |
| 上下文超限     | 不适合直接重试    | 压缩上下文、减少检索片段或换长上下文模型 |
| 参数错误       | 不适合            | 修请求，不要重复打供应商                 |
| 安全拒答       | 通常不适合        | 进入业务拒答或人工流程                   |
| 结构化解析失败 | 可有限修复        | 在同一 Schema 下重试、修复格式或明确失败 |

表中“切备用模型”表示由 Gateway 创建新的调用 attempt，不是让通用重试回调在异常后随意换一个客户端。一次请求已经执行过写操作、工具调用或扣费时，要先确认该步骤是否可重放；流式输出已经发给用户时，也不能把两个模型的片段直接拼成一段结果。

流式调用还要单独处理用户取消、TTFT 超时、连接断开和客户端重连。Gateway 需要保存流式响应的状态、序号和终止原因，避免把断流请求记成成功，也不能在重连后重复返回已经发送的片段。

![流式调用异常处理](https://oss.javaguide.cn/github/javaguide/ai/llm/llm-api-engineering-streaming-exceptions.webp)

一个 Fallback 链可以写成这样：

```text
优先模型可用 -> 正常调用
优先模型 429 -> 读取限流信息 -> 切备用同级模型
备用模型也不可用 -> 切轻量模型并缩短输出
仍不可用 -> 排队、返回降级提示或转人工
```

**换了模型，为什么还是调不通？** 假设 `model-a2` 和 `model-a1` 共用供应商 A 的接口。接口出了故障，切到 `model-a1` 还是会失败。要绕开这次故障，得换到一个可用的接口，比如事先验证过的供应商 B。

![供应商 A 的接口发生故障，换成共用该接口的另一个模型仍会失败，切换到可用的供应商 B 才能恢复](https://oss.javaguide.cn/projects/shared/model-vs-provider-failover.webp)

报告落库、工具执行和扣费这类带副作用的请求，Fallback 要和幂等机制一起设计。纯文本生成虽然不改变业务状态，重复调用仍会产生额外费用和不同版本的内容，因此每次 attempt 都应留下记录，并按场景决定是否复用结果。

降级后的语义也要可见。法务审核等高风险任务从强模型换到低成本模型，必须标记并纳入审核；没有满足质量约束的候选时，返回“当前系统繁忙，稍后重试”比悄悄返回低质量结论更合适。

**幂等键和请求摘要有什么区别？** 假设用户提交了请求 A，客户端超时后，用同一个幂等键又提交了一次。这时网关需要先查到第一次请求的记录，再判断两次提交的内容是否相同。

可以给 `(tenant_id, user_id, scene, idempotency_key)` 建一个联合唯一索引，把请求摘要 `request_fingerprint` 作为单独的字段保存。**如果把摘要也放进这个唯一索引，内容一改，两条记录就都能插入成功了。**

第一次请求尝试插入状态为 `running` 的记录。遇到唯一键冲突时，读取已有记录并比较请求摘要。

- 摘要不同，说明同一个幂等键对应了不同的请求，直接拒绝。
- 摘要相同，任务还在执行中，可以返回当前状态。
- 摘要相同，任务已经完成，校验当前访问权限后可以复用原结果。

还需要约定记录的有效期和超时任务的处理方式。特别是已经触发写操作的请求，不能因为本地记录过期就再执行一次。关于同一个幂等键如何处理参数变化，可以参考 [Stripe 的幂等请求文档](https://docs.stripe.com/api/idempotent_requests)。

![模型调用重试与幂等处理流程](https://oss.javaguide.cn/github/javaguide/ai/llm/llm-api-engineering-retry-idempotency.webp)

### 只限制请求数够吗？

不够。同样是每分钟 10 次请求，一组每次输入 500 个 Token，另一组每次输入 50000 个 Token，两组的输入量相差 100 倍。除了每分钟的请求数（RPM），还要看每分钟的 Token 数（TPM）。流式请求可能很久才释放连接，还得考虑同时执行的请求数。

### 智能客服流量突然增加，同时模型供应商开始限流，系统应该如何排队、降级和保护核心请求？

#### 限流的四层架构

| 层级     | 限制对象                     | 核心目的                     | 常见策略                       |
| -------- | ---------------------------- | ---------------------------- | ------------------------------ |
| 用户级   | 单个用户或账号               | 防止滥用、误操作、脚本刷接口 | 每分钟请求数、每日 Token 上限  |
| 租户级   | 企业、团队、项目             | 控制套餐成本和公平性         | 月度配额、并发上限、优先级队列 |
| 模型级   | 某个模型或模型族             | 避免热门模型被打满           | 模型维度令牌桶、降级到备用模型 |
| 供应商级 | OpenAI、Anthropic、Gemini 等 | 保护外部依赖和 API Key       | 全局 RPM、TPM、并发、熔断      |

![用户、租户、模型和供应商分层限流，80 条消息加 30 次重试会超出每分钟 100 次的配额](./images/llm-api-engineering/rate-limit-layers.svg)

Gemini 官方限流文档把限流维度拆成 RPM、输入 TPM、RPD，并说明限制按项目而不是单个 API Key 应用；OpenAI 官方文档也展示了请求数、Token 数、剩余额度等 rate limit header。具体数值和模型关系变化很快，生产系统不要把文档里的静态数字写死，要从控制台、响应头或配置中心动态管理。

#### 常见限流策略对比

| 策略       | 适合场景               | 优点                     | 缺点                      |
| ---------- | ---------------------- | ------------------------ | ------------------------- |
| 固定窗口   | 简单后台任务、管理接口 | 实现简单，容易统计       | 窗口边界容易突刺          |
| 滑动窗口   | 用户级请求限制         | 边界更平滑               | 实现和存储成本更高        |
| 令牌桶     | 模型调用、Token 预算   | 支持一定突发，工程上常用 | 参数需要调优              |
| 漏桶       | 严格平滑出流量         | 输出稳定，适合保护供应商 | 突发体验差                |
| 并发信号量 | 流式生成、长任务       | 能限制同时占用连接       | 不控制单个请求 Token 成本 |
| 优先级队列 | 多租户、多套餐         | 能保护高优先级请求       | 需要处理饥饿和超时        |

生产系统通常会组合这些策略：

- 用户级：滑动窗口 + 日 Token 上限。
- 租户级：令牌桶 + 月度预算
- 模型级：令牌桶 + 并发信号量
- 供应商级：全局令牌桶 + 熔断器
- 流式请求：并发信号量 + 总时长限制

关于限流算法的详细介绍，可以参考这篇文章：[服务限流详解](https://javaguide.cn/high-availability/limit-request.html)。

#### 收到 429 应该怎么处理

HTTP 429 表示请求过多。后端处理 429 时，建议按这个顺序：

1. **读取 `Retry-After` 或供应商 rate limit header**：有明确恢复时间就尊重它。
2. **标记限流维度**：是请求数打满，还是 Token 打满，还是日配额耗尽。
3. **短请求可排队**：例如后台摘要任务可以进延迟队列。
4. **用户交互请求少重试**：用户等不起时，直接提示稍后再试或切换轻量模型。
5. **供应商连续 429 时熔断**：不要让所有请求继续撞墙。

一个典型降级链路：

```text
优先模型可用 -> 正常调用
优先模型 429 -> 切备用同级模型
备用模型也限流 -> 切轻量模型并缩短输出
仍不可用 -> 排队或返回"当前请求繁忙"
```

这里要避免一个误区：降级不是偷偷变差。如果轻量模型会影响答案质量，要在业务层明确标记，例如“当前为快速模式，复杂问题建议稍后重试”。

### Token 成本如何归因到租户、用户、功能、模型和 Prompt 版本？

假设一次生成面试报告的请求先调用了模型 A，等到超时又调用了模型 B。用户只拿到一份报告，后台却可能产生两笔费用。

怎么把这两笔费用关联起来呢？同一次业务请求共用一个 `request_id`，每次实际调用模型分配一个新的 `attempt_id`。具体可以记录下面这些字段。

| 字段             | 说明                                        |
| ---------------- | ------------------------------------------- |
| `request_id`     | 一次业务请求的唯一 ID                       |
| `attempt_id`     | 一次模型调用尝试，fallback 或重试会产生多个 |
| `tenant_id`      | 租户或团队                                  |
| `user_id`        | 用户                                        |
| `scene`          | 业务场景，比如客服、摘要、代码生成          |
| `prompt_version` | Prompt 版本                                 |
| `provider`       | 供应商                                      |
| `model_tier`     | 路由选中的内部模型层级                      |
| `model`          | 实际调用模型                                |
| `input_tokens`   | 输入 Token                                  |
| `output_tokens`  | 输出 Token                                  |
| `cached_tokens`  | 命中 Prompt cache 或供应商缓存的 Token      |
| `cost`           | 按价格快照计算的成本                        |
| `price_version`  | 成本计算使用的价格版本或生效时间            |
| `latency_ms`     | 总延迟                                      |
| `ttft_ms`        | 首 Token 延迟                               |
| `fallback_used`  | 是否发生 fallback                           |
| `error_code`     | 错误类型                                    |

**缓存命中的 Token 要不要另外算钱？** 先看供应商返回的输入总量是否已经包含了缓存部分。

举个例子，假设输入共 1,000 个 Token，其中有 600 个命中了缓存，另外输出了 100 个 Token。为了方便计算，假设每千个 Token 的普通输入、缓存读取和输出价格分别为 1 元、0.1 元和 2 元，暂不考虑缓存写入等其他费用。这里的价格仅用于演示。

```text
普通输入费用 = (1,000 - 600) / 1,000 × 1   = 0.40 元
缓存读取费用 =           600 / 1,000 × 0.1 = 0.06 元
输出费用     =           100 / 1,000 × 2   = 0.20 元
总费用       = 0.40 + 0.06 + 0.20           = 0.66 元
```

如果先按 1,000 个普通输入 Token 计费，再加上缓存读取的费用，缓存命中的 600 个 Token 就重复算了。具体的字段含义以供应商文档为准，例如 [OpenAI Prompt Caching](https://developers.openai.com/api/docs/guides/prompt-caching) 中就有区分普通输入、缓存读取和写入的计算示例。

另外，价格可能会调整。除了计算好的金额，建议把当时的 `usage` 明细和价格版本一起保存，方便后续对账。

### 语义缓存适合哪些请求？如何处理数据时效和权限隔离？

“命中了缓存”有两种常见含义。命中**答案缓存**，网关可以直接返回之前的答案。命中**提示词缓存（Prompt Caching）**，模型可以复用对部分输入的计算结果，仍然需要根据这次请求生成回答。

| 缓存类型                 | 做法                                 | 适合场景                       | 风险                                       |
| ------------------------ | ------------------------------------ | ------------------------------ | ------------------------------------------ |
| 精确缓存                 | 请求完全一致时返回旧结果             | FAQ、固定说明、重复测试        | 个性化和权限场景容易错                     |
| OpenAI Prompt Caching    | 稳定长前缀自动命中缓存               | 长系统提示、稳定工具 Schema    | 支持模型、阈值和折扣以官方文档和价格表为准 |
| Anthropic Prompt Caching | 用 `cache_control` 标记可缓存块      | 长系统提示、大文档、多轮 Agent | 写入和读取的计费规则要按当前价格表核对     |
| Gemini Context Caching   | 通过 cached content 机制复用长上下文 | 长文档、视频、代码库、多轮问答 | 要管理缓存对象、TTL、存储成本和失效        |
| 语义缓存                 | 语义相似的问题复用旧答案             | 客服 FAQ、产品说明、低风险问答 | 相似不等于相同，容易答偏                   |
| 结果片段缓存             | 缓存中间摘要、检索结果、工具结果     | 长文档摘要、批处理             | 缓存失效和版本管理复杂                     |

客服 FAQ 这类问题很适合缓存：“怎么修改密码”“发票在哪里下载”“会员怎么退款”。这些答案稳定，个性化少，缓存收益明显。

带用户权限、实时状态、金融医疗法务建议、私密多轮对话，以及依赖当前时间、订单或库存状态的问题，都不适合直接复用通用答案。

语义缓存的键至少要隔离租户、权限范围、数据版本、场景和 Prompt 版本；向量相似度只能作为候选命中条件，不能替代这些边界。“我的订单为什么没发货”和“我的订单能不能退款”在向量空间里可能接近，但一个需要解释物流状态，另一个涉及售后规则；误命中会把用户带到错误流程。命中率应和业务校验、投诉率或转人工率一起看。

Prompt cache 也不是开了就赚。显式缓存通常要区分写入和读取；自动缓存也会受支持模型、最小前缀长度、价格表变化影响。如果你的 system prompt、工具 Schema 或上下文每次都夹带时间戳、随机 ID、用户临时状态，前缀一直变，缓存命中率上不去，成本收益就会很差。稳定内容放前面、动态内容放后面，是使用供应商缓存时最重要的 Prompt 结构原则。

### LLM Gateway 会不会增加延迟？

会有额外开销。应用内的网关要花时间做路由、Token 估算等工作。独立部署还多了一次网络调用。多了多少延迟，可以用相同的请求和相同的模型分别测试直连和经过网关两种情况。

不过，加了网关之后，用户的等待时间也可能变短。比如，意图分类交给响应更快的模型处理，重复的 FAQ 直接返回缓存结果。对于语音交互和在线客服，还可以优先选择首 Token 延迟（TTFT）较低的模型。

路由本身也有成本。每次请求都先调用强模型“判断该用什么模型”，很可能把节省下来的 Token 和时间又花回去。没有足够的请求量、评测集和质量反馈时，按场景配置规则或使用轻量分类器就够了。

路由和配额管理可以看 [大模型网关详解](https://javaguide.cn/ai/system-design/llm-gateway.html)，重试和断流处理见 [大模型 API 调用工程实践](https://javaguide.cn/ai/llm-basis/llm-api-engineering.html)。

## 安全、权限与审计

### Prompt Injection 应该怎么防？

回答时先说明它无法只靠一条 Prompt 彻底解决。外部内容分区、注入检测和模型训练用于降低模型受骗概率；后端鉴权、最小权限、审批、隔离和审计负责限制受骗后的实际影响。最后补充用对抗样本持续回归。

### RAG 检索如何避免召回当前用户无权查看的内容？

企业 RAG 常见的危险实现是：先从全量向量库取 Top-K，再在生成答案时提醒模型“不要泄露无权限内容”。只要越权文档已经进入上下文，它就可能出现在模型输出、Trace、缓存或后续工具参数里。

租户、用户组、文档 ACL 和数据密级应在检索阶段参与过滤：

```text
tenant_id = 当前登录租户
AND document_acl 与当前用户权限相交
AND document_status = PUBLISHED
AND effective_at <= 当前时间
```

检索记录中保留文档 ID、版本、权限过滤结果和内容 Hash，便于问题回放。跨租户数据最好从存储、索引、缓存键和加密密钥等多个层面隔离，不能只依赖 Prompt 里的租户名称。

### 如何设计一个带权限控制、引用溯源和知识库更新能力的企业 RAG 系统？

下面以基于向量检索的知识库问答为例。整个过程可以分为两个阶段，**离线索引**负责提前把文档处理好，**在线检索与生成**负责在用户提问时查找资料、生成回答。

![索引和检索阶段的简化流程图](https://oss.javaguide.cn/github/javaguide/ai/rag/rag-rag-engineering-link.png)

**离线索引阶段**拆开看有 6 步：

1. **文档接入与解析**：从 PDF、Word、网页、Markdown 或数据库记录中提取正文、表格和结构信息。
2. **清洗去噪**：把乱码、重复的页眉页脚、无意义的 HTML 标签等噪声先清理掉。
3. **元数据提取**：补充文档来源、更新时间、章节路径、租户和访问控制（ACL）等字段，方便后面做检索过滤和引用溯源。
4. **文档切分（Chunking）**：把长文档切成一个个较小的片段（Chunk）。切得太大，可能带入很多无关内容，甚至超出模型的输入限制。切得太小，又容易丢掉前提条件。具体可以看看 [RAG 文档处理篇](https://javaguide.cn/ai/rag/rag-document-processing.html)。
5. **向量化（Embedding Generation）**：调用 Embedding 模型，把每个文本块映射成高维稠密向量。常见的选择包括 OpenAI 的 `text-embedding-3-small` / `text-embedding-3-large`，以及 BGE、Qwen3-Embedding 等开源模型。
6. **写入索引存储**：把向量、原文片段和元数据一起写进 Milvus、pgvector、Elasticsearch / OpenSearch 等存储系统里。关于索引算法和向量库选型，详见 [RAG 向量库篇](https://javaguide.cn/ai/rag/rag-vector-store.html)。

离线索引既可以通过定时批处理来跑，也可以监听文档变更事件触发增量更新；如果是用户在对话里临时上传文件的场景，也可以在线实时解析并写入临时索引。

**在线检索与生成阶段**分为 5 步：

1. **接收查询与改写**：拿到用户的自然语言问题，必要时先做查询改写（Query Rewrite）、问题拆解，或者从中提取元数据过滤条件。
2. **查询向量化**：用与文档向量配套的编码器将问题转换成向量。通常使用同一个 Embedding 模型，有的模型对问题和文档要求使用不同的前缀。
3. **检索与重排（Retrieval & Rerank）**：按用户权限、版本等条件过滤，找出与问题相似的片段。这一步也叫作召回。还可以结合关键词检索，或用重排模型对候选片段重新排序。
4. **上下文组装（Augmentation）**：把精排后的片段、原始问题，以及系统指令（比如要求仅依据给定资料作答、标注引用来源）组装成完整的 Prompt。
5. **答案生成（Generation）**：LLM 基于组装好的上下文输出回答，并附上参考资料链接。

实际排查时，如果发现检索效果时好时坏，问题往往出在切分粒度、查询改写、混合召回或者重排这几个环节，具体的排查和优化思路可以参考 [RAG 优化篇](https://javaguide.cn/ai/rag/rag-optimization.html)。

**对用户来说，文档更新完成的标志是能查到新版本，查不到已经失效的旧版本。** 要做到这一点，有几个问题需要考虑。

- **什么时候能查到？** 先确定业务能接受多长的同步延迟，再决定定时更新还是监听变更事件。
- **怎么保证各处查到的都是同一版？** 除了向量库，还要考虑元数据库、全文索引和缓存。只更新其中一个，仍有可能查到旧内容。
- **更新到一半失败了怎么办？** 记录每个版本的处理进度，让失败的步骤可以单独重试。普通内容更新期间，可以让仍然有效的旧版本继续提供服务。
- **文档被删除或者用户权限被收回怎么办？** 应立即拦截对失效内容的访问，不能等后台把所有索引清理完。

给每个文本片段（Chunk）记下所属文档、版本和位置，检索后才能追到原文。更新时还要知道这段文字有没有变、原向量能否复用、当前用户有没有权读取它。下面是一份元数据示例。

```json
{
  "doc_id": "doc-uuid-001",
  "chunk_id": "chunk-uuid-001",
  "content_hash": "sha256:abc123...",
  "version_id": 3,
  "chunk_strategy": "semantic",
  "chunk_size": 512,
  "chunk_overlap": 50,
  "source_id": "confluence-page-123",
  "source_type": "confluence",
  "title": "订单中心接口文档",
  "section_path": "技术文档 / 订单系统 / 接口规范",
  "page": 5,
  "tenant_id": "tenant-001",
  "acl": ["role:admin", "team:order-team"],
  "created_at": "2025-03-01T10:00:00Z",
  "updated_at": "2025-04-15T14:30:00Z",
  "embedding_model": "text-embedding-3-large",
  "embedding_model_version": "v3",
  "embedding_dimension": 3072,
  "is_deleted": false
}
```

切分策略也要版本化。切分方式、重叠率、解析方式一旦变化，影响不比 Embedding 模型小，也应该触发重建或双索引灰度。记录 `chunk_strategy`、`chunk_size`、`chunk_overlap` 这些字段，后面做评估和回滚才有依据。

**正文内容没变，就可以跳过更新吗？** 不一定。

我们可以对实际送入 Embedding 模型的文本计算哈希值（例如 SHA-256），将结果存到 `content_hash` 字段。如果文本和编码配置都没变，就可以复用原来的向量。如果编码前还会拼接标题和章节路径，这些内容也得参与计算。

即使可以复用向量，文档的版本、页码、权限等信息也可能发生变化。一份仅管理员可见的文档和一份公开文档，哪怕有一段话完全相同，也要分别保留它们的来源和权限。

`version_id` 记录文档修改次数。每次文档更新，`version_id` 加一。它配合 `content_hash` 使用，可以追踪变更历史，也方便回滚。

`is_deleted` 是软删除标记。只从向量库删除记录而不在元数据库保留删除状态，会让审计、恢复和跨索引同步失去依据。收到删除事件时，可以先把 `is_deleted` 设为 `true`；重新上传时创建新版本或恢复记录，并重新计算 `content_hash`；查询时默认只保留 `is_deleted = false` 的记录。

软删除不只是为了区分新旧文档，它还给审计、误删恢复、延迟物理删除、跨系统一致性留了缓冲窗口。

`tenant_id` 和 `acl` 是多租户和权限控制的基础。所有会进入模型上下文的内容都必须先通过授权检查，通常在检索前或检索时按租户、角色、资源 ACL 过滤，避免无权限文档占用 Top-K 或泄露给模型。动态权限、跨组织继承等复杂规则可以在候选召回后再次校验，但二次校验必须发生在组装模型上下文之前；返回引用前还可以再核对一次，作为防御性检查。

#### 新增、修改、删除文档如何同步？

新增或修改文档时，先判断原向量能否复用，等各个索引和元数据都写好再发布。删除文档时，先让失效内容退出检索，再按保留策略清理，不用重新计算向量。

![文档变更时比较文本和编码配置决定是否复用向量，所有存储端就绪后再发布，失败则重试或转死信](./images/rag-knowledge-update/incremental-index-update.svg)

如果向量库写入成功，全文索引却写入失败，能不能把新版文档标记为可用呢？不能。可以在元数据库中分别记录各个存储端的写入状态，后台任务定期比对并补写失败的部分。等需要的索引都准备好，再发布新版本。

### 工具参数通过了 JSON Schema 校验，能直接查订单吗？

不能。订单号符合格式要求，只能说明它长得像一个订单号。至于这笔订单属于谁，需要服务端根据当前登录用户、租户和订单的归属关系进行校验。

模型给出的工具参数属于不可信输入。即使 `orderId` 的格式通过校验，也不能证明当前用户有权读取它。所有工具都要做参数和权限校验；会产生副作用的调用再增加二次确认与幂等控制。日志字段、超时和重试策略也要随风险等级调整。

### Agent 可以退款时，完整执行链是什么？

认证上下文确定用户和租户；工具目录按权限裁剪；模型生成退款提议；服务端校验 DTO，按租户重新读取订单，执行资源鉴权和退款规则；高风险操作绑定具体参数确认；使用幂等键调用支付系统；最后记录审计并查询实际结果。

### 用户已经确认过退款，执行前还要检查什么？

要确认这次操作和用户同意的是同一件事。比如用户确认的是订单 A 的 50 元退款，如果后续参数变成订单 B 或者 500 元，原来的确认就不能继续使用。即使参数没变，执行时也要重新检查订单状态和可退金额，避免等待确认期间订单已经退款。

### MCP 使用 OAuth 后是否就安全了？

OAuth 解决 Token 获取、传递和 scope 等授权框架问题。MCP Server 仍要校验 Token、用户、租户和资源权限，避免 Token Passthrough，并为下游 API 使用独立受限凭证。工具内容、依赖、文件权限和本地进程还属于另外的安全问题。

### Docker 能否完全解决代码执行风险？

不能。需要同时配置非 root、capabilities、seccomp、只读文件系统、挂载目录、网络出口和资源配额。高敏感场景还要评估更强的虚拟化隔离，并把工作区按任务或租户拆开。

### Agent Trace 为什么也有安全风险？

Trace 可能保存完整 Prompt、检索文档、工具参数、模型输出和 Token。排查能力越强，集中存放的敏感数据越多。默认记录版本、Hash 和决策元数据，完整内容按需加密留存，并设置访问控制、期限和删除机制。

### PII 脱敏应该放在输入、日志、模型调用还是输出环节？

#### 入口层：把用户请求变成可治理的任务

用户请求到达系统时，入口层先把它约束成后续服务能够处理的任务：

- 认证鉴权：确认用户、租户、角色、数据范围。
- 请求标准化：把 Web、App、API、Webhook、定时任务统一成内部任务模型。
- 限流与防刷：按用户、租户、模型能力和业务场景限流。
- 幂等控制：可重试的异步任务和带副作用的工具调用需要幂等键；只读查询是否需要去重，可按费用和一致性要求决定。
- 敏感内容预处理：PII 脱敏、恶意输入检测、Prompt 注入初筛。

权限校验通过不代表所有字段都应该发给模型。处理退款工单时，模型可能只需要订单状态、金额和退款政策，不需要完整身份证号、银行卡号或访问令牌。

可以按字段建立发送策略：

| 数据类型                 | 发送策略                                     |
| ------------------------ | -------------------------------------------- |
| 访问令牌、密码、私钥     | 禁止进入 Prompt、工具结果和 Trace            |
| 身份证、银行卡、健康数据 | 默认不发送；确需使用时脱敏、加密并记录授权   |
| 手机号、邮箱             | 按任务最小化，可使用掩码或内部引用 ID        |
| 订单状态、金额           | 按当前用户和订单权限读取，只发送任务必需字段 |
| 文档原文                 | 先做 ACL、密级和用途检查，再按片段提供       |

系统 Prompt 里不要保存 API Key、数据库密码或任何必须保密才能成立的安全规则。OWASP 2026 将旧版的 System Prompt Leakage 扩展为 Hidden Context Exposure。风险来自隐藏上下文中包含敏感数据，或者系统把安全控制只放在不可见提示词里；用户知道普通提示词文本本身，不应足以绕过权限。

#### Trace 默认记录元数据，原文按需留存

安全排查需要回放，隐私治理又要求减少留存。可以把记录分成两层：

| 默认记录                                                                                       | 受控留存                                         |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| request_id、模型、Prompt 版本、工具名、参数 Hash、策略结果、耗时、输入/输出 Token 用量、错误码 | 完整用户输入、模型输出、检索片段、工具参数和结果 |

完整内容只在确有回放或审计需求时保存，并配置加密、访问控制、用途、保留期限和删除机制。日志管道要统一屏蔽 `Authorization`、Cookie、Token、密码、密钥和高敏感字段。

Spring AI 的工具调用 Observation 默认不导出参数和结果；显式打开 `spring.ai.tools.observations.include-content` 后，这些内容会进入观测数据。生产环境开启前要先评估脱敏、访问权限和留存策略，不能把完整工具参数直接交给普通 APM。

评测集同样属于数据资产。线上 Badcase 进入 Golden Set 前要重新检查用户授权和脱敏结果，不能因为“只在测试环境使用”就复制完整生产数据。

多租户隔离也不能只做在 RAG 查询上。Memory 的 namespace、Prompt/响应缓存键、Trace 索引和评测数据都要带上租户及权限边界；缓存键还要考虑权限或策略版本。否则检索阶段没有越权，也可能在缓存命中、Trace 查询或 Memory 复用时泄露其他租户的数据。

下面以 [OpenAI Agents SDK](https://javaguide.cn/ai/framework/openai-agents-sdk.html) 的配件补寄流程为例。

假设用户只能给自己的订单申请补寄。我们给总客服配一个输入检查，再给补寄专员配一个输出检查。要知道这两道检查能拦住什么，得先看 [Guardrails](https://openai.github.io/openai-agents-python/guardrails/) 分别在什么时候执行。

#### 输入检查没通过，工具就一定没执行吗？

还真不一定。初始输入检查默认可以和 Agent 并行执行。假设检查也要调用一次模型，等它判断出问题时，提交补寄申请的工具可能已经执行完了。

有些检查必须先通过，才能开始处理请求。可以给相应的输入检查设置 `run_in_parallel=False`，让 `Runner` 等到检查通过以后再运行 Agent。

![同样是输入检查未通过，并行检查时补寄单可能已经创建，先等检查通过再运行时提交工具尚未执行](https://oss.javaguide.cn/github/javaguide/ai/framework/input-guardrail-timing.webp)

左边画的是一种可能的执行顺序。如果补寄服务先建了单，随后返回的检查结果就算是“不通过”，也不会自动撤单。

输出检查就更晚了。补寄单已经创建，生成的回复里却包含了完整手机号，输出检查可以拦下这条回复，已经创建的单子还在。

### 工具调用审计日志应该记录哪些字段？

要查清一笔退款是谁发起、谁批准、最终有没有执行，可以用同一个 `actionId` 把提议、权限判断、审批单和支付结果关联起来。

```java
public record ToolAuditEvent(
        String requestId,
        String actionId,
        String tenantId,
        String userId,
        String toolName,
        String argumentsHash,
        String riskLevel,
        String permissionDecision,
        String approvalId,
        String idempotencyKeyHash,
        String executionStatus,
        String resultCode,
        long latencyMs,
        Instant createdAt
) {}
```

原始参数中可能包含 PII，不必默认全文入库。审计表保存摘要和决策结果；需要完整回放时，将加密原文放到单独的受控存储，并设置更严格的访问权限和保留周期。

可以结合 [LLM 与 Agent 安全](https://javaguide.cn/ai/system-design/llm-security.html)、[工具调用与权限](https://javaguide.cn/ai/system-design/ai-application-architecture.html#工具调用与权限-让模型只提出动作-系统决定能不能做) 和 [Java 工具调用示例](https://javaguide.cn/ai/llm-basis/structured-output-function-calling.html) 阅读。

## 可观测、评测与发布

### AI 可观测性和传统可观测性最大的区别是什么？

传统可观测性更关注服务、请求和资源，AI 可观测性还要覆盖模型、Prompt、Token、检索、工具和 Agent 执行过程。因为 AI 输出具有概率性，接口成功也无法证明结果正确，所以还要把 Trace 与 Evaluation 结合起来。

### AI 应用的可观测指标应该包括哪些内容？

指标应该围绕用户体验、稳定性、成本和质量来设计。下面这些指标在大多数 AI 应用里都比较实用。

#### 请求层指标

- 请求量、成功率和并发数；
- 端到端 P50、P95、P99 延迟；
- 超时率、取消率和降级率；
- 首 Token 延迟和完整响应时间；
- 各入口、租户和版本的流量分布。

流式接口要区分首 Token 延迟与总耗时。用户通常更关心多久看到第一段内容，批处理任务则更关心整个任务何时结束。

#### 模型层指标

- 模型调用次数、错误率和限流率；
- 输入、输出和总 Token；
- 单次请求 Token 分布；
- 缓存命中 Token；
- 模型重试和回退次数；
- 按模型、场景和租户统计的成本。

平均 Token 用量很容易掩盖长尾，至少还要关注 P95 和最大值。某个 Agent 偶尔陷入循环时，平均值未必明显变化，高分位数会先暴露问题。

#### RAG 层指标

- 空召回率和有效文档数量；
- 检索、重排和上下文构建耗时；
- 相似度分数分布；
- 文档截断率和上下文 Token；
- 引用覆盖率、忠实度等离线或在线评测指标。

相似度高不代表答案一定正确，只能说明向量空间里的相关程度。检索质量最终还是要结合标注数据和答案评测。

#### Agent 和工具层指标

- 每个 Run 的模型调用次数、工具调用次数和迭代次数；
- 工具成功率、业务失败率和超时率；
- 无效工具调用、重复调用和被拒绝调用；
- 人工接管率、等待审批时长；
- 任务完成率、部分成功率和失败原因分布；
- 多 Agent 分支耗时、缺失结果和汇总降级比例。

指标阈值不能直接照搬其他项目。一次简单问答调用 6 次模型可能明显异常，复杂技术调研任务调用 6 次模型反而很正常。先按照场景和版本建立基线，再为偏离基线的变化设置告警，会比给所有 Agent 配同一个固定阈值可靠得多。

### Agent Trace 应该如何拆 Span？

先创建一次 Run 的根 Span，再按照模型调用、检索、重排、工具调用、子 Agent 和结果校验等关键阶段拆分子 Span。需要独立统计、重试、超时或定位的问题才单独建 Span，普通方法没有必要全部记录。

### 多 Agent 并行执行时如何保持调用链？

让各子 Agent Span 继承同一个工作流父上下文。跨线程时显式传播 Context 或使用框架提供的上下文传播能力，跨服务和消息队列时注入、提取 W3C Trace Context。聚合阶段还要记录实际使用了哪些子 Agent 结果。

### 头部采样和尾部采样怎么选？

头部采样开销小，适合在请求开始时控制上报量。要按最终耗时、错误状态或 Token 用量决定是否保留一条 Trace，可以用尾部采样。注意，应用侧已经丢弃的 Trace，后面的 Collector 无法恢复。

### :star: 模型说工单已创建，数据库里却没有，怎么排查？

先用请求 ID 找到这次请求的调用记录（Trace）。

1. 模型只返回了一段文字，没产生工具调用。检查这一轮是否提供了创建工单的工具，是否满足调用条件。
2. 模型返回了调用参数，工单服务却没收到请求。检查参数校验、权限校验和用户确认的结果。
3. 工单服务收到了请求。用业务请求号查处理结果，区分创建失败、仍在处理和已经成功但响应丢失。
4. 工具明确返回失败，模型却回复成功。检查工具结果是否传给了模型，以及应用如何生成最终提示。

对于“已创建”这类有明确业务含义的状态，可以直接根据工单服务返回的结果展示工单号。

**修复后怎么做回归测试？**

让测试环境里的工单接口分别返回成功、失败和超时，再检查用户看到的提示以及实际创建的工单数量。尤其要覆盖“写入成功但响应超时”，重试后也应该只有一张工单。

### 同一类 Agent 任务为什么突然变慢？

假设两个子 Agent 同时开始执行，一个耗时 2 秒，另一个耗时 3 秒。等它们都完成之后，汇总结果又用了 1 秒。用户一共等了多久？

忽略其他开销，用户等了 `max(2, 3) + 1 = 4` 秒。如果把第一个子 Agent 的耗时从 2 秒优化到 1 秒，用户还是得等 4 秒。

这也就是排查慢请求时为什么要看**关键路径**。先找输入规模相近、业务流程相同的两条 Trace，一条正常，一条较慢，再对照着看。

| 观察到的变化                      | 下一步核对                                                   |
| --------------------------------- | ------------------------------------------------------------ |
| 单次模型调用更慢，输入 Token 增加 | 历史消息、工具结果和检索片段是否持续累积，缓存命中是否变化   |
| 单次调用耗时接近，但调用次数变多  | 工具循环、校验失败、重新规划是否增加，有没有重复读取相同证据 |
| 工具 Span 变长                    | 工具服务的排队、连接池、下游请求与限流等待，而非只看模型耗时 |
| 相同操作出现多个 Attempt          | SDK、网关和业务层是否同时重试，退避等待是否被记录            |
| 子调用很短，整体任务却很长        | 编排排队、人工等待、事件消费延迟或未埋点区间                 |

模型、Prompt、检索配置和工具版本应随 Trace 保留，否则两次任务可能执行了不同流程。定位到耗时来源后再比较相应配置，不能只凭总耗时上涨就判断模型退化。

### 多 Agent 汇总为什么漏了一份结果？

先找到工作流 Span，再检查每个子 Agent 的状态和时间区间：

- 子 Agent 是否真正启动；
- 是成功、失败、超时，还是被取消；
- 结果有没有通过消息或共享状态写回；
- 汇总 Agent 启动时，依赖结果是否已经就绪；
- 汇总输入里实际包含了哪些 Agent 的结果 ID；
- 缺少结果时，系统走了失败、等待还是降级分支。

很多排查会漏掉“汇总输入”。只有子 Agent 的完成 Span，没有聚合阶段的输入清单，仍然不能判断结果是在传输时丢失，还是汇总 Agent 根本没有采用。

### RAG、Agent 和结构化输出为什么不能共用一套评测指标？

评测要有固定样本、明确的通过条件和可回放的目标版本。如何准备评测集、拆分 RAG 与 Agent 指标，以及把 LLM-as-Judge 接入 CI，可参见 [AI 应用评测体系](https://javaguide.cn/ai/llm-basis/llm-evaluation.html)。

只给最终答案打一个“好不好”的分数，无法解释问题发生在召回、生成还是工具执行。各环节可分别记录以下指标；不同平台名称可能不同，内部口径要保持一致：

- **Context Recall**：正确证据有没有被召回。
- **Context Precision**：放进上下文的片段有多少是有用的。
- **Faithfulness**：答案是否忠于给定证据。
- **Answer Relevancy**：答案是否回应了用户问题。
- **Tool Success Rate**：工具调用是否成功完成。
- **Format Valid Rate**：结构化输出是否能被解析。
- **Cost per Success**：每次成功回答的平均成本。

LLM-as-Judge 适合大规模初筛、回归对比和线上抽样，但它的判断不能代替关键业务的规则校验、人工复核和用户反馈。外部评测平台的接口和能力会变化，评测任务、样本和结果应保存在自己的数据模型中，平台负责执行或展示即可。

**Agent 评测为什么比 RAG 更复杂？**

Agent 会连续决策和调用工具，终点成功不代表过程可靠。退款、发信、改代码这类任务，要检查它选了什么工具、参数怎么填、失败后有没有恢复、Trace 里有没有越权或多余动作。研究和代码理解这类开放任务，则主要用 Trace 做诊断，避免把有效解法误判成失败。

指标设计前要先确认 Agent 在完成哪类任务。对话型和任务执行型 Agent 可以共用一部分指标，但发布门槛不会相同：

| Agent 类型       | 主要结果                                   | 优先检查的内容                                             |
| ---------------- | ------------------------------------------ | ---------------------------------------------------------- |
| 对话 / 信息型    | 给出答案、解释、检索结果或建议             | 事实正确、证据是否支持、时效性、拒答、表达和用户反馈       |
| 任务执行型       | 发信、退款、改代码、写数据库等外部状态变化 | Outcome、权限、工具与参数、关键步骤、错误恢复和副作用      |
| 对话与执行混合型 | 先通过多轮对话补齐信息，再调用工具完成任务 | 信息收集是否充分、执行前确认、最终状态、结果说明和可追溯性 |

#### 结构化输出怎么评测？

先检查程序能不能解析结果，再检查字段是否符合 Schema，最后对照人工标注，看模型分得对不对。用[工单分类的 Schema](https://javaguide.cn/ai/llm-basis/structured-output-function-calling.html#json-schema-负责定义什么) 测试 100 条用户反馈，假设得到下面的结果。

| 检查内容                      | 通过数 | 用全部请求作分母 | 用上一步通过数作分母 |
| ----------------------------- | -----: | ---------------: | -------------------: |
| 能解析成 JSON                 |     98 |              98% |                  98% |
| 字段、类型、枚举等符合 Schema |     95 |              95% |       95/98 ≈ 96.94% |
| 工单分类和人工标注一致        |     90 |              90% |       90/95 ≈ 94.74% |

**到底应该报 90% 还是 94.74%？** 要看你想了解什么。关心全部请求里有多少分对了，分母就得算上没通过解析或校验的 5 条，结果是 90%。只想检查通过校验之后分类还有多准，分母就是 95。

**分对了 90 条，就能直接派出 90 张工单吗？** 假设其中有 8 条，用户提供的信息不足，模型和人工都选了 `NEED_MORE_INFO`。这 8 条判断正确，还得追问用户。假设其余类别都能直接派单，那么 100 条反馈里，能直接派给对应业务组且派对的有 82 条。前面没通过解析或校验的 5 条，不能替模型填个 `NEED_MORE_INFO` 再拿去评分。

再举个例子，`confidence` 填了 0.95，通过了 0 到 1 的取值范围校验，能说明这张工单有 95% 的概率分对了吗？不能。可以把分值相近的样本分成一组，再对照人工标注，看看这一组实际分对了多少。

### 评测记录为什么要绑定模型、Prompt、检索配置和代码版本？

每份报告都应绑定数据集、Prompt、模型、检索配置、评分器、代码版本、目标时间和环境快照。RAG 的检索与生成分开计分；Agent 同时保存 Outcome 和 Trace；安全评测同时报告违规请求漏拦截与正常请求误拒；动态信息任务还要保存当时实际读取的证据。

灰度结论还要附样本量、效应量和不确定性。线上失败经人工确认后回流到回归集，下一次发布才能直接验证同类问题有没有再次出现。

#### Java 后端评测记录结构

```java
// 评测运行记录
public record EvalRecord(
        String evalId,            // 本次评测运行 ID
        String taskId,            // 评测任务 ID
        String trialId,           // 同一任务的第几次运行
        String promptVersion,     // Prompt 版本，关联 Prompt 仓库
        String modelId,           // 模型 ID，例如 gpt-4o-2024-08-06
        String datasetVersion,    // Golden Set 版本号
        Instant taskAsOf,         // 动态任务要求以哪个时间点为准
        String timezone,          // 任务时区，避免“今天”等相对时间歧义
        String environmentVersion, // 数据库种子、索引、工具 Mock 等环境版本
        String evidenceSnapshotUri, // 网页、检索结果和工具响应的快照地址
        String inputHash,         // 输入 hash，方便跨版本对比同一条用例
        String rawInput,          // 原始输入
        String referenceOutput,   // 参考答案（如果有）
        String actualOutput,      // 模型实际输出
        String transcriptUri,     // Trace / Transcript 存储地址
        String outcomeStatus,     // 最终状态，例如 SUCCESS、FAILED、PARTIAL
        Map<String, Double> scores,    // 各维度分数，key 为维度名
        String judgeModel,        // LLM-as-Judge 使用的模型
        String graderVersion,     // 评分器或 Judge Prompt 版本
        String judgeReasoning,    // Judge 的评分依据（便于复核）
        String errorCategory,     // 失败现象分类，便于 badcase 聚类
        String rootCauseLayer,    // DATA、MODEL、AGENT、TOOL、ENV、GRADER 等根因层
        Double confidence,        // 经校准的置信信号，低置信样本进入人工复核
        Instant evaluatedAt,      // 评测时间
        String gitCommit          // 对应的代码提交 SHA
) {}

// 评测运行汇总
public record EvalRunSummary(
        String runId,
        String promptVersion,
        String modelId,
        String datasetVersion,
        int totalCases,
        Map<String, Double> avgScores,       // 各维度平均分
        Map<String, Double> passRates,       // 各维度通过率（超过阈值的比例）
        Map<String, Double> baselineScores,  // 上一稳定版本的分数，用于对比
        boolean passedRegression,            // 是否通过回归检测
        List<String> regressionDetails,      // 退步的维度和幅度
        Instant startedAt,
        Instant completedAt
) {}
```

这些字段主要服务三类查询：

- 查版本：用同一个 `inputHash` 对比不同 `promptVersion` 的结果。
- 查趋势：按 `evaluatedAt` 统计各维度分数，画质量趋势图。
- 查回归：某个 `gitCommit` 之后哪些指标下降，再按维度排查。

### AI 应用如何设计灰度、回滚和失败样本回流？

要防止同一个错误在下一版重现，就把出错请求变成一道能反复检查的题。比如保存脱敏后的退款问题、当时适用的条款版本和正确的退款期限，下次改完检索逻辑就能重跑。

收到告警或用户反馈后，先查 Trace，确认错误出在哪一步。再把脱敏样本和人工标注的预期结果加进评测集。修复后先跑离线评测、回放线上样本，通过后再逐步放量。图中的灰度比例只是示例。

![离线评测和线上样本回放都达标才开始灰度，任一步未达标就暂停发布](./images/llm-evaluation/evaluation-gates.svg)

回放时需要区分两种目标。

第一种是**复现当时的问题**。这种回放要固定模型版本、Prompt、文档快照、工具响应、随机参数和超时配置，尽可能还原原始条件。

第二种是**验证新版本效果**。这时可以把同一批输入交给新 Prompt、新模型或新知识库，比较正确性、任务完成率、延迟和成本。

拿退款来说，几天后再查同一笔订单，订单状态很可能已经变了。回放时可以使用当时脱敏后的查询结果。涉及发起退款这类写操作，应该用测试替身（Mock）记录调用参数，避免回放时真的再退一次款。

关于 Golden Set、Agent 评测、线上 Badcase 回流和回归门禁，可以继续阅读[《大模型应用如何评测？》](https://javaguide.cn/ai/llm-basis/llm-evaluation.html)。

#### 阈值怎么定？

**绝对阈值**：将质量底线直接写入发布规则。例如，Faithfulness 低于 0.75 的结果不通过。

**相对阈值**：相比上一个稳定版本，指标下降不能超过一定比例。比如基线完成率是 80%，允许相对下降 5%，对应的下限是 `80% × (1 - 5%) = 76%`。如果允许下降 5 个百分点，下限则是 75%。它适合质量还在快速演进的早期阶段，不会把绝对分数锁得太死。

候选版本即使超过绝对阈值，也可能明显弱于上一个稳定版本，所以两种门槛可以同时检查。上述数值只是示例，实际门槛仍需结合业务风险和评测不确定性确定。

#### 持续监控

灰度通过后，评测也不能停。生产数据分布会变，用户行为会变，知识库内容会更新，模型供应商也可能静默升级底层版本。

回评采样率取决于日流量、Judge 成本、场景风险和希望检测的最小回归幅度。低频高风险场景可以全量评规则指标，并对语义质量做分层抽样；高流量低风险场景再按预算采样。告警条件应基于历史基线、置信区间或控制图设置，避免把“连续 3 天”写成所有业务都适用的规则。

**固定快照回归和实时能力探针有什么区别？**

用两条轨道分开回答。固定快照回归冻结目标时间、网页正文、工具响应、知识库索引和初始状态，用于判断 Prompt、模型或代码改动有没有回归。实时能力探针访问当前 Web 和 API，按运行时重新检查事实、证据时效、引证支持和来源要求，用于发现内容漂移与工具兼容问题。

固定快照回归和实时能力探针要同时保留。只有实时探针下降，先检查外部数据、工具协议和来源变化；两条轨道一起下降，再优先排查模型、Prompt、检索或 Agent 编排的共同改动。

### 模型或 Prompt 升级后，结构化输出成功率和答案质量下降，如何定位并回滚？

再看前面用来测试工单分类的 100 条用户反馈。换了模型以后，原来能分对的工单现在错在哪一步？是 JSON 解析失败、字段不符合 Schema，还是通过了校验却分错了类？

**出现 Badcase 后，怎么区分模型、第三方系统、架构和代码问题？**

“退款已处理”却没有退款单，无论先被回归测试、客服工单、质检、线上告警还是用户投诉发现，都需要补齐原始请求、执行记录和当时状态。用同一张 badcase 记录表保存这些证据，再补上复现结果、责任模块、修复动作和回归用例，排查时就不用去多个入口拼材料：

1. 证据字段：输入、输出、Trace、工具调用、检索结果、Prompt 版本、模型版本、环境快照和错误日志。
2. 现象字段：事实错误、答非所问、工具未调用、参数错误、过度承诺、格式错误等。
3. 定位字段：候选责任层、复现结果、对照实验和排除依据，不能只写一个猜测。
4. 根因字段：主根因、伴随因素、责任模块、问题枚举、置信度和修复建议。
5. 回流字段：负责人、修复动作、回归用例 ID 和验证运行 ID，把高风险、可复现、期望行为明确的样本沉淀到 Golden Set 或回归集。

常见现象可以先映射到候选层，再用 Trace 和对照实验缩小范围：

| 现象                             | 优先检查的层                                    | 需要的证据                                        |
| -------------------------------- | ----------------------------------------------- | ------------------------------------------------- |
| 关键资料没有进入上下文           | 文档解析、索引、检索、Reranker                  | 候选文档、分数、过滤条件、索引版本                |
| 资料正确，但回答仍然出现事实错误 | Prompt、上下文编排、生成模型                    | 实际 Prompt、上下文位置、模型版本、同证据重跑结果 |
| 应调用工具却没有调用             | 意图识别、Skill 路由、工具描述、Agent 规划      | 路由分数、工具 Schema、Transcript                 |
| 工具选对，但参数或调用顺序错误   | Agent 规划、参数生成、业务约束                  | 实际参数、必需参数、关键步骤断言                  |
| 工具返回成功，但外部状态没有变化 | 工具适配器、第三方系统、事务、幂等和结果核验    | API 响应、数据库状态、审计日志、幂等键            |
| 同一快照下多次 Trial 差异很大    | 模型采样、并发、共享状态、缓存和环境隔离        | 随机参数、Trial 初始状态、缓存键、并发日志        |
| 同一时间大量 Case 一起失败       | 外部服务、网络、配额、模型供应商或 Eval Harness | 状态码、超时、配额、Harness 日志、对照服务        |
| Judge 与人工长期分歧             | Rubric、Judge Prompt、Judge 模型或标注规范      | 人工校准集、分维度混淆矩阵、低置信样本            |

定位时先复现原始快照，再一次只替换一个变量：保留相同证据换模型、保留相同模型换检索结果、绕过 Agent 直接调用工具、固定被测输出只替换 Grader。这样得到的差异才能说明问题来自模型、第三方系统、架构、代码还是评分器。无法复现的外部超时和页面变化也要单独记录，不能为了让报表完整就归到“模型问题”。

一次线上失败处理完之后，它应该变成后续版本的自动回归用例，而不是只存在某个群聊截图里。

**如何回滚出问题的 Prompt？**

把 Prompt 写成 Java 字符串有什么问题吗？如果它和代码一起发布、一起回滚，通过 Git 就可以管理版本。麻烦的是，运营同学想单独修改 Prompt，先让一小部分用户试用，效果不好再切回去。这个时候就需要考虑下面几个问题。

- 模板版本：每次修改生成新版本，旧版本可回放。
- 变量注入：业务变量、用户输入、检索结果、工具结果分区注入。
- 灰度发布：按租户、用户比例、场景开关选择 Prompt 版本。
- 快速回滚：线上效果变差时能切回稳定版本。
- 审计记录：谁在什么时间改了什么，为什么改。
- 运行时绑定：每次请求记录使用的 Prompt 名称、版本和变量摘要。

Prompt 改动会改变回答内容，也可能改变检索、工具调用、成本和评测结果。因此，变更记录、运行 Trace 与评测结果需要能关联到同一个 Prompt 版本。Langfuse 把 Prompt Management、Tracing、Evaluation 放在同一套平台中，处理的正是这类关联；是否使用该工具取决于项目，但关联关系本身不能缺。

可以对照 [AI 可观测性与 Trace](https://javaguide.cn/ai/system-design/ai-observability.html)、[AI 应用评测体系](https://javaguide.cn/ai/llm-basis/llm-evaluation.html) 和 [AI 应用系统设计](https://javaguide.cn/ai/system-design/ai-application-architecture.html) 中的例子。 模型评测和上线验证可以看[大模型面试题中的应用评测](./llm-interview-questions.md#ai-应用评测)。

## 实时语音 Agent

假设你正在参加一场 AI 模拟面试。面试官问“`HashMap` 是线程安全的吗？”你回答“不是……”，刚停顿了一下，它就开始问下一题了。实际上，你还准备解释一下为什么。

这个时候，哪怕语音识别把“不是”两个字识别得完全正确，面试体验也好不到哪里去。

**怎么判断用户说完了？如果用户想插话，怎么让 AI 及时停下来？**

下面以 AI 模拟面试 2.0（interview-guide）的语音对话为例。

如果面试官问：“你怎么设计一个实时语音 Agent？”

可以按这个思路回答：

1. **先拆链路**：客户端采集音频，VAD 判断说话边界，ASR 流式转写，LLM 做意图理解和工具调用，TTS 流式合成，客户端边收边播。
2. **再讲难点**：实时语音核心难点是端到端延迟、用户打断、噪声环境、上下文状态和端云协同。
3. **再讲状态机**：需要管理 listening、thinking、speaking、interrupted 等状态，打断时要取消播放、取消生成，并处理已播放和未播放上下文。
4. **最后讲选型**：云端 API 上线快，本地模型可控但工程成本高；端云混合和 Speech-to-Speech API 是否合适，要根据延迟、合规、成本和可观测需求评估。

### 级联式 ASR + LLM + TTS 和原生 Speech-to-Speech 模型各有什么优缺点？

需要让用户校对转写、单独更换识别或合成服务时，级联方案更方便。要保留语气、停顿等声音信息，或者用户经常插话，可以用同一批录音评估原生实时模型，比较首段可听回复的延迟和打断效果。

#### 方案一：级联式 ASR + LLM + TTS

```
音频 -> VAD -> 流式 ASR -> LLM -> 流式 TTS -> 音频
```

优点：

- ASR 文本可以落库、审计、纠错
- LLM 输入输出都是文本，方便复用现有 Agent 框架
- TTS 可以独立替换音色和供应商
- 每个组件都能单独压测和优化

缺点：

- 每层都有延迟
- ASR 错误会传导到 LLM
- 文本中间层会丢失语气、停顿、情绪
- 打断要跨 ASR、LLM、TTS、播放器统一取消

interview-guide 就是这套方案。它适合的场景：企业知识问答、客服工单、需要合规审计的业务系统。

#### 方案二：原生 Realtime Speech-to-Speech

```
音频 -> 原生多模态模型 -> 音频
```

代表方案：OpenAI Realtime API、Gemini Live API、阿里通义 Qwen-Omni。

优点：

- 更低的端到端延迟
- 语气、停顿、情绪等副语言信息保留更多
- 可以统一处理音频输入、文本事件、工具调用

缺点：

- 中间过程更黑盒，问题定位更依赖供应商日志
- 文本审计和话术控制需要额外设计
- 成本模型可能按音频 token 或时长计费
- 如果业务强依赖私有化部署，供应商 API 未必满足要求

**连接方式选择**：

OpenAI Realtime API 当前文档提供三类连接方式：

| 连接方式  | 适用场景                                             |
| --------- | ---------------------------------------------------- |
| WebRTC    | 浏览器和移动端应用，适合直接采集麦克风并播放模型音频 |
| WebSocket | 服务端到服务端的中间件场景，低延迟且可控             |
| SIP       | VoIP 电话系统集成，适合呼叫中心、电话客服场景        |

#### 我的建议

高频、强实时、强调自然交互的语音产品，可以优先评估原生 Realtime API。需要逐步审计 ASR 文本、控制回复话术或私有化部署时，级联链路通常更容易观测和替换组件，但组件增多也会引入更多超时与故障点。

**不要第一天就做端云混合**。先把一条链路跑通，再逐步替换。

### 云端 API、本地模型和端云混合方案怎么选？

#### 端云混合

目前 interview-guide 基本是“云端为主”的设计。进阶方向是把更多能力下沉到端侧：

| 环节 | 当前                  | 演进方向                         |
| ---- | --------------------- | -------------------------------- |
| VAD  | 端侧 VAD + 服务端 VAD | 纯端侧 VAD，减少服务端压力       |
| ASR  | 纯云端                | 简单命令放端侧，复杂识别放云端   |
| LLM  | 纯云端                | 小模型端侧兜底，断网可用         |
| TTS  | 纯云端                | 固定提示音放端侧，自然对话放云端 |

端云混合不是把所有模型都塞到客户端。更稳的做法是：实时性强、隐私敏感、断网要兜底的能力优先下沉；需要大模型理解、复杂推理、统一审计的能力留在云端。

#### 本地模型部署

如果你对数据合规有要求，可以考虑本地部署 ASR 和 TTS：

- **ASR**：faster-whisper、FunASR、SenseVoice
- **TTS**：piper1-gpl（原 Piper 已归档）、Fish Speech、CosyVoice

**注意**：原 Piper 仓库（rhasspy/piper）已于 2025 年 10 月归档，开发已迁移到 [OHF-Voice/piper1-gpl](https://github.com/OHF-Voice/piper1-gpl)。piper1-gpl 采用 GPL-3.0，商业项目需要评估开源合规要求；项目目前也在招募新的维护者，长期支持存在不确定性。Fish Speech 不是 Apache 2.0：其当前模型、代码和文档受 [Fish Audio Research License](https://github.com/fishaudio/fish-speech/blob/main/LICENSE) 约束，研究和非商业用途可免费使用，商业用途需要另行取得 Fish Audio 的书面许可。CosyVoice 也应分别核对代码、模型权重和声音资源的许可证。

本地部署的优势是可控、可离线。劣势是**工程成本高**：GPU/内存/并发容量要自己压测，流式推理、模型热加载、显存回收都要自己做。

### 浏览器端音频前处理会影响哪些指标？

在语音 Agent 场景下，你主要用到浏览器音频前处理的这些能力：

```
麦克风输入
    │
    ▼
┌─────────────────────────┐
│  AEC (回声消除)          │  消除扬声器播放的声音
└─────────────────────────┘
    │
    ▼
┌─────────────────────────┐
│  NS (噪声抑制)            │  压低背景噪声
└─────────────────────────┘
    │
    ▼
┌─────────────────────────┐
│  AGC (自动增益控制)       │  让音量更稳定
└─────────────────────────┘
    │
    ▼
┌─────────────────────────┐
│  VAD (语音活动检测)       │  判断是否有人声
└─────────────────────────┘
    │
    ▼
编码输出
```

#### getUserMedia 的配置选择

interview-guide 用的是最基础的 `getUserMedia` 配置：

```typescript
navigator.mediaDevices.getUserMedia({
  audio: {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    sampleRate: 16000,
  },
});
```

但这不是唯一选择，不同场景有不同权衡：

| 参数             | true                             | false                          | 建议                                       |
| ---------------- | -------------------------------- | ------------------------------ | ------------------------------------------ |
| echoCancellation | 消除扬声器回声，但会损失部分音质 | 保留原始音质，但需要自己做 AEC | 开                                         |
| noiseSuppression | 压低噪声，但可能把用户声音也削掉 | 需要自己做 NS                  | 环境嘈杂时开，安静时关                     |
| autoGainControl  | 自动调整音量到合适范围           | 依赖麦克风原始音量             | 开                                         |
| sampleRate       | 越高音质越好，但数据量越大       | 16 kHz 对多数 ASR 已够用       | 按模型要求配置；浏览器不一定严格按约束输出 |

AEC/NS/AGC 在不同浏览器和设备上的表现差异较大。Chrome 桌面版、Safari 和移动端都要单独测试，测试场景至少覆盖外放、耳机、会议室和移动网络。

### 用户说完一句话，为什么过了几秒才听到回答？

从用户说完到听见第一句，等待可能出在判断说话结束、语音识别、模型生成、语音合成或客户端播放。级联式语音助手可以用语音活动检测（VAD）辅助判断用户是否说完，再把语音识别（ASR）的结果交给大模型（LLM），最后由语音合成服务（TTS）生成音频。

如果模型很快就返回了第一段文字，客户端却要等整段文字都合成语音后才播放，继续优化模型的首字延迟就收效甚微。可以分别记录用户说完、识别完成、收到首段文本、收到首段音频和开始播放的时间，看看时间花在了哪儿。

### 用户中途插话，暂停播放就够了吗？

还要清理待播放的旧音频，尽量取消上一轮生成，并用轮次 ID 丢弃迟到的音频片段。假如助手只读了第一句就被打断，下一轮也不能默认用户已经听过整段回答。

**`listening`、`thinking`、`speaking`、`interrupted` 等状态如何管理？**

假设 AI 准备说两句话，“第一题到这里。下面聊聊 ConcurrentHashMap。”用户在第一句刚播完时就插话了。如果打断时直接调用 `finishAiPlayback()`，`commitAiMessage()` 就会把第二句也记到聊天记录里。下一轮 AI 可能会以为自己已经问过第二题了。

怎么解决这个问题呢？可以给每轮回答分配一个 `responseId`，并记录每个音频片段的播放进度。检测到插话时，可以这样处理。

1. 立即停止播放，清空当前回答剩余的音频队列，记录已经播到哪个位置。
2. 用这次回答的 `responseId` 通知后端取消正在进行的模型调用和语音合成。收到这轮回答迟到的音频包时，直接丢弃。
3. 只把确认已经播完的句子写入对话历史。如果一句话只播放了一部分，又没有准确的字词时间戳，可以把它标记为“播放中断”。

不同接口处理播放进度的方式有所不同。比如，[OpenAI Realtime 的 WebSocket 示例](https://developers.openai.com/api/docs/guides/realtime-conversations)中，客户端需要告诉服务端这段音频实际播放了多少毫秒。

#### 状态机视角的打断

从状态机角度看，打断是一个几乎可以从任何状态进入的控制事件：

| 当前状态     | 用户打断     | 正确响应                                                           |
| ------------ | ------------ | ------------------------------------------------------------------ |
| listening    | 用户继续说话 | 继续收音和转写；这不属于打断                                       |
| thinking     | 用户补充     | 取消当前推理，用新输入重新触发                                     |
| speaking     | 用户插话     | 停止播放，清空队列                                                 |
| tool_calling | 用户说“算了” | 可取消的查询立即取消；已有副作用的操作进入幂等、补偿或人工确认流程 |

如果你的系统没有清晰的取消语义，很快就会出现“AI 一边听新问题，一边还在播旧答案”的混乱体验。

### 语音 Agent 的可观测数据应该包括哪些内容？

用户反馈“我说完了，半天没人接话”，先对齐提交、模型开始回复、首段音频到达和浏览器开始播放的时间。后端已经记录了 `app.voice.interview.turn.duration` 和 `app.voice.interview.tts.duration` 等指标，播放器什么时候真正出声，还得看前端。

interview-guide 用 Redis 缓存会话状态。一场面试有多轮问答，光有会话 ID 还不够。可以给每轮问答分配一个 `turnId`，用它关联这一轮的 ASR、LLM、TTS 请求和客户端播放记录，分别统计下面这些指标。

- 上行音频时长
- 有效人声时长
- ASR token 或分钟数
- LLM 输入输出 token
- TTS 字符数、音频秒数、被打断秒数
- 每轮端到端延迟和取消次数

比如，某一轮中 TTS 生成了 20 秒音频，用户实际只听了 3 秒。根据同一个 `turnId` 查到用户插话的时间和后端停止合成的时间，就能继续判断是提前合成了太多内容，还是取消消息没有及时生效。

### 如何设计一个支持实时打断、低延迟和故障降级的语音客服系统？

在级联方案里，ASR 把声音转成文字，应用决定何时把回答交给大模型，TTS 再把模型的回复念出来。**什么时候开始转写、什么时候提交、什么时候开始播放，是三个不同的决定。** 下面按职责拆开看，实际运行时有些步骤可以重叠。

1. 音频采集：麦克风采集原始音频
2. 前处理：AEC 消回声、NS 降噪、AGC 增益
3. VAD 检测语音活动，应用结合静音时长等信息判断轮次边界
4. 音频上传：把处理后的音频发到服务端
5. ASR 转写：把音频转成文字（流式输出增量结果）
6. 上下文组装：拼接系统指令、历史对话、工具定义
7. LLM 推理：理解意图、生成回复、必要时调用工具
8. TTS 合成：把回复文字转成音频（流式输出音频块）
9. 音频下行：客户端边收边播
10. 状态回写：记录本次对话，为下一轮准备上下文

要想缩短用户等待的时间，有些工作可以提前做。

- 用户刚开始说话时，先加载会话状态和工具定义
- ASR 出现稳定前缀后，提前做意图预判
- LLM 输出第一个短句时，TTS 立刻开始合成
- 工具调用较慢时，先播一句自然的过渡语

需要注意的是，中间转写结果可能会变。“帮我取消订单”和“帮我取消订单的短信提醒”是两个不同的操作。只听到前半句时，可以提前准备相关信息，不能直接把订单取消了。

如果要支持 **Barge-in（插话打断）**，用户说“等一下，不是这个意思”时，系统需要做下面几件事。

1. 识别出这是用户在说话，而不是背景噪声或扬声器回声
2. 立即停止本地播放队列，不能继续把旧回答播完
3. 取消服务端仍在生成的 LLM 和 TTS 流
4. 把已经播放、未播放、被打断的内容写进对话状态
5. 用新的用户音频开启下一轮理解

#### 1. 调整音频帧和上行分块

编解码和语音处理通常使用 10 ms、20 ms、30 ms 等帧长，应用层可以把多个帧合并成一次网络分块。帧长和上行分块是两个不同概念：处理帧太大会增加算法延迟，网络分块太小则会增加消息和编码开销。

interview-guide 的选择是 **200 ms 分块**：

```typescript
// pcm-processor.js
this.targetSampleRate = 16000;
this.samplesPerChunk = 3200; // 200 ms at 16 kHz
```

这里的 200 ms 是怎么算出来的呢？采样率为 16 kHz，单声道每秒有 16,000 个采样点。每攒够 3,200 个采样点发一次，刚好是 `3,200 / 16,000 = 0.2` 秒。

如果把 `samplesPerChunk` 改成 1,600，每隔 100 ms 就可以发送一次音频。第一个采样点等的时间缩短了，不过每秒发送的消息也从 5 条变成了 10 条。可以在相同的网络环境下对比两种配置的首次转写延迟和消息开销。

#### 2. 让 LLM 先说短句

语音回复不是写文章。用户不需要一上来听 500 字完整答案。

更好的策略：

- 先输出确认语：“我看一下”
- 工具调用期间播过渡语：“正在查最近一次订单”
- 查到结果后再给结论
- 长解释拆成多句，每句都能独立合成

#### 3. TTS 按语义边界切分

TTS 切分太碎听起来断断续续；切分太长首包延迟高。

建议按优先级切：

1. 句号、问号、感叹号
2. 分号、冒号
3. 较长逗号短语
4. 超长句强制切分

同时要避免把数字、英文缩写、代码名切坏。比如"GPT-4o-mini-tts"不能被随便拆成几段读。

interview-guide 当前采用的就是这个思路：LLM 流式输出过程中，只要检测到一个完整句子，就立刻提交给 `OrderedTtsChunkEmitter` 做句子级 TTS。前端收到 `audio_chunk` 后立即入队播放，收到 `audio_complete` 后再等待播放队列自然清空。这样首段语音不需要等整段回答生成和合成结束。

**第二句先合成完，能先播吗？** 不能。`OrderedTtsChunkEmitter` 按提交顺序取合成结果。第二句即使先完成，也得等第一句先发出去，或等它失败、超时后再继续。

![两句语音可以并行合成，第二句先完成也要等待，浏览器按原句序播放](https://oss.javaguide.cn/github/javaguide/ai/system-design/voice-tts-playback.svg)

后端用 `max-concurrent-tts-per-session` 控制单会话合成并发数，用 `tts-timeout-seconds` 限制等待时间。如果一个分片也没发出且连接仍在，后端还会尝试合成整段回复。

#### 4. 控制上下文长度

语音 Agent 很容易把所有转写、工具结果、播放状态都塞进上下文。短期看没事，长会话里会让延迟和成本一起上涨。

建议把上下文分成三层：

- **短期原文**：最近几轮完整转写和回答
- **会话摘要**：用户目标、已确认事实、未完成事项
- **事件状态**：当前播放进度、是否被打断、工具调用结果

比如，后续对话需要知道“第一题已经回答完了，第二题还没问”，没必要把播放队列中每个音频包的状态都发给模型。

参考[模型或工具持续不可用时怎么降级？](./agent-project-interview-guide.md#模型或工具持续不可用时怎么降级)

关于语音识别、合成和打断处理，可以看 [AI 语音技术详解](https://javaguide.cn/ai/system-design/ai-voice.html)。

**JavaGuide 原文**　[AI 系统设计面试题](https://javaguide.cn/ai/interview-questions/ai-system-design-interview-questions.html)、[Spring AI Alibaba 核心概念与架构](https://javaguide.cn/ai/framework/spring-ai-alibaba.html)、[RAG 基础概念](https://javaguide.cn/ai/rag/rag-basis.html)、[RAG 知识库更新](https://javaguide.cn/ai/rag/rag-knowledge-update.html)、[OpenAI Agents SDK](https://javaguide.cn/ai/framework/openai-agents-sdk.html)

<!-- @include: @article-footer.snippet.md -->
