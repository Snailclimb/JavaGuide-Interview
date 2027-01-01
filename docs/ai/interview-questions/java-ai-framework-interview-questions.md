---
title: Java AI 框架面试题（Spring AI、LangChain4j 与 Spring AI Alibaba）
description: Spring AI 为什么会在一次问答中检索两次？LangChain4j 如何把接口方法变成模型请求？Spring AI Alibaba 两个节点写同一字段时怎么合并？通过售后客服的 Java 代码、执行顺序图和调用记录复习框架原理。
category: AI
tag:
  - Java面试
  - Spring AI
  - LangChain4j
  - Spring AI Alibaba
  - Agent面试
head:
  - - meta
    - name: keywords
      content: Java AI 框架面试题,Java面试,Spring AI,LangChain4j,Spring AI Alibaba,Agent面试
shortTitle: Java AI 框架面试题
sitemap:
  changefreq: monthly
  priority: 0.8
---

<!-- @include: @article-header.snippet.md -->

用户只问了一次“耳机拆封了还能退吗”，后端却查了两次向量库。要解释这两次检索，得把查订单、调用模型和检索退货政策的先后顺序画出来。

下面的例子分别取自 Spring AI 2.1.1、LangChain4j 1.25.0 和 Spring AI Alibaba 2.1.0.1。排查自己的项目时，先核对依赖版本。

## 框架选型

### Spring AI、LangChain4j 和模型 SDK 怎么选？

只给工单做一次分类，用模型 SDK 就能满足要求，我会先用 SDK。已有 Spring Boot 项目里，问答、摘要、客服等多个入口都要复用消息处理、检索和工具管理，可以考虑 Spring AI。如果希望用 Java 接口声明输入和返回值，让框架生成代理对象，也可以看看 [LangChain4j 的 AI Services](https://docs.langchain4j.dev/tutorials/ai-services/)。

两种框架都能复用现有的 Java 服务，调用方看到的接口差别比较大。具体可以对照 [LangChain4j 如何生成接口代理](https://javaguide.cn/ai/framework/langchain4j.html#没有写实现类-接口的方法是谁执行的)和 [Java、Python 项目的框架选型](https://javaguide.cn/ai/framework/ai-framework-selection.html#java-和-python-项目怎么选框架)。

### Spring AI Alibaba 和 AgentScope Java 怎么选？

假如换货申请必须先查订单、核对配送范围，两项都通过以后再等用户确认，我会先看 [Spring AI Alibaba 的图编排](https://javaguide.cn/ai/framework/spring-ai-alibaba.html#图里的节点怎么共享数据)。团队已经用上 Spring AI 的模型和工具，还可以接着用。这里最需要写清楚的是哪些步骤可以并行，结果放在哪里，缺了哪项就不能继续。

假如换货流程早就在售后系统里了，现在要给客服加一个“停止生成”按钮，同一个会话里一条请求正在处理，另一条还在排队，我会先看 [AgentScope Java 的 AgentRun](https://javaguide.cn/ai/framework/agentscope-java.html#怎样找到要停止的那次调用)。根据 `runId` 找到对应的调用，才能只停掉用户选中的那一次。更多 Java 选项可以参考 [Java AI 开源项目选型](https://javaguide.cn/open-source-project/machine-learning.html)。

## Spring AI 的检索与工具调用

### ChatClient、ChatModel 和 Advisor 分别有什么用？

业务代码可以通过 `ChatClient` 组织提示词、指定工具并取得回答。`ChatModel` 负责和具体的模型服务交互。想在发送请求之前补充相关文档，或者在收到回答之后保存会话消息，可以通过 `Advisor` 来处理。

举个例子，用户上一轮问的是耳机，这一轮只问“拆封了还能退吗”。如果检索组件拿到的只有后半句话，就可能查到其他商品的政策。需要检查执行顺序，以及检索时实际使用了哪些信息。

### Advisor 顺序为什么会影响结果？

**`getOrder()` 越小，越早处理请求，越晚处理响应。** 如果 B 检索时需要 A 补充的消息，A 就得排在 B 前面。

假设有 A、B 两个 Advisor，A 的 `getOrder()` 返回 10，B 返回 20。两者都把请求往下传，模型只调用一次，执行顺序就是下面这样。

```text
A 处理请求
  → B 处理请求
    → 调用模型
  ← B 处理响应
← A 处理响应
```

把 A 和 B 换成读取历史消息和检索政策，就能看出顺序的重要性了。

用户第一句说“我买的是入耳式耳机”，第二句问“拆封了还能退吗”。如果先拿第二句话检索，再补上第一轮对话，模型最后虽然知道用户买了什么，检索出来的却可能是手机的退货政策。

**把记忆 Advisor 放到检索 Advisor 前面就行了吗？** 假设记忆 Advisor 已经补上了第一轮对话。下面两种写法，检索器实际拿到的查询词一样吗？

![只取最后一句时查询里没有商品名，结合历史改写后，查询里多了入耳式耳机这个条件](https://oss.javaguide.cn/github/javaguide/ai/framework/history-query-rewrite.webp)

左边的检索组件只取最后一条用户消息，调整顺序后查的还是“拆封了还能退吗”。右边先结合历史消息，把问题改写为“入耳式耳机拆封后的退货条件”。排查时，可以先看**实际送去检索的那句话**里有没有商品名。

### 直接调用 ChatModel 也会执行工具吗？

在 Spring AI 2.x 中，直接调用 [ChatModel](https://docs.spring.io/spring-ai/reference/tools/chatmodel.html) 拿到工具调用请求后，需要由调用方继续处理。维护 1.x 项目时要注意，原来放在各个 `ChatModel` 实现里的工具调用循环，在 2.x 中交给了 `ChatClient` 的 Advisor。

订单详情页已经选定了订单，每次判断退货资格都得查签收时间，后端直接调用 `orderService` 就能省掉一次模型调用。换成首页的通用客服，用户可能只想了解退货政策，这时候再让模型按需选择工具。

### 为什么用户只问了一次，向量库却查了两次？

在这个例子中，检索 Advisor 默认排在工具调用 Advisor 后面。程序把查单结果交回模型时，又走了一遍检索逻辑，所以向量库也查了两次。

还是判断耳机能不能退。我们给 `ChatClient` 提供一个查签收时间的工具，用 `QuestionAnswerAdvisor` 检索退货规定，两个 Advisor 都用默认顺序。先不考虑缓存、重试和查询改写。一次问答可能留下这样一组调用记录。

| 调用了什么         | 调用次数 |
| ------------------ | -------- |
| 客服接口           | 1 次     |
| 大模型             | 2 次     |
| 订单查询接口       | 1 次     |
| 向量数据库检索接口 | 2 次     |

第一次调用模型，模型要求查订单。拿到订单数据后，再调一次模型生成回答。把两个 Advisor 的执行顺序展开，就能看到这两次检索分别发生在哪儿了。

```text
ChatClient
└─ ToolCallingAdvisor
   ├─ 第一轮
   │  ├─ 检索退货政策
   │  └─ 模型要求查订单
   ├─ 执行订单查询工具
   └─ 第二轮（带上查到的订单）
      ├─ 再次检索退货政策
      └─ 模型给出回答
```

`ToolCallingAdvisor` 拿到工具执行结果后，会再调用一次排在它后面的 Advisor。**检索 Advisor 恰好排在它后面，所以也跟着执行了两次。**

如果你去看这两个 Advisor 的默认顺序值，会发现检索 Advisor 是 0，`ToolCallingAdvisor` 是 `Ordered.HIGHEST_PRECEDENCE + 300`。0 怎么还排在后面？

这里加 300 的起点是 `Integer.MIN_VALUE`。加完还是一个很小的负数，自然排在 0 前面。两种常用检索 Advisor 默认都在工具循环内，详见 [Spring AI 的 RAG 文档](https://docs.spring.io/spring-ai/reference/rag/index.html)。

那把检索 Advisor 的顺序值设得比 `ToolCallingAdvisor.DEFAULT_ORDER` 小，放到工具循环外，检索一次不就行了？

![模型调用两轮时，放在工具循环内的检索执行两次，放在循环外的检索只执行一次](./images/spring-ai/advisor-retrieval-loop.svg)

这取决于**第二次检索时，查询条件有没有变化**。

- 用户已经选好商品，店铺和政策版本都已确定，两轮需要的条款一样，可以考虑把检索放到循环外。
- 第一次只知道用户买了耳机，查完订单才知道是哪家店。此时更合适的做法可能是先查订单，再按店铺检索。即使保留两次检索，也得让第二次检索用上新查到的店铺信息。

模型能看到工具返回的店铺信息，检索器用的店铺过滤条件却还得由应用生成。排查时要看第二次检索到底用了哪些条件。

对照一下 [LangChain4j 的同步 AI Services 调用](https://javaguide.cn/ai/framework/langchain4j.html#工具执行完-还要再检索一次吗)。同样是查一次订单、调两次模型，代理在进入工具循环前就把资料补到了用户消息里，所以只做了一次检索增强。

### ChatMemory 能代替聊天记录表吗？

不能。比如会话窗口只保留最近 10 条消息，第 11 条写入后，最早的那条可能就被淘汰了。用户翻历史记录仍然要看到它。至于工单有没有创建成功，还得查工单系统。

### 流式回答和任务完成有什么区别？

`chatClient.prompt().user(question).stream().content()` 返回的是 `Flux<String>`。应用可以把陆续收到的文本发给页面。普通文本可以边生成边显示，如果要把整段 JSON 转成 Java 对象，得先收齐内容，再做转换和校验。

**换成 `stream()`，查订单的方法也会变成非阻塞的吗？** 不会。按照 [ChatClient 的实现说明](https://docs.spring.io/spring-ai/reference/chatclient/index.html)，流式调用中执行阻塞工具时，Spring AI 会把这部分工作安排到 Reactor 的 `boundedElastic` 调度器。订单接口要等两秒才能返回，依赖这个结果的回答还是得等。

还有一种情况，页面已经显示“正在提交退货申请”，用户随后关掉了页面。申请到底提交成功没有？要按申请编号查业务记录。对于需要后台继续执行的长任务，可以把任务编号交给客户端，后续查询进度，具体见 [AI 应用系统设计](https://javaguide.cn/ai/system-design/ai-application-architecture.html#同步、流式、异步三种交互模式怎么选)。

### 回答出错时，先看哪些记录？

假设助手把不支持退货的订单回答成了“可以退”，只看这句话，很难知道错在哪里。可以沿着这次请求往前查。

- 订单查询返回的是下单时间还是签收时间？是否查到了用户选中的那笔订单？
- 两次检索分别用了什么查询词、店铺和政策版本？送给模型的条款是哪一份？
- 如果订单和条款都对，业务系统的资格判断是什么？模型解释的时候有没有漏掉例外条件？

[Spring AI 的可观测性组件](https://docs.spring.io/spring-ai/reference/observability/index.html)可以记录 `ChatClient`、Advisor、模型和向量存储等操作。默认情况下，Prompt、回答正文、工具参数和结果不会随观测数据一起导出。排查上面的问题时，应用可以另外记录脱敏后的订单标识、政策编号和业务判断结果，再按同一条 [Trace](https://javaguide.cn/ai/system-design/ai-observability.html) 查找。

## LangChain4j 的接口与记忆

### ChatModel 和 AI Services 有什么区别？

如果只想把一句话发给模型，直接用 [ChatModel](https://docs.langchain4j.dev/tutorials/chat-and-language-models/) 就可以了。假设 `model` 是已经配置好的 `ChatModel`，`message` 是用户的提问。

```java
String reply = model.chat(message);
```

`chat(String)` 用起来很方便，不过如果你还想知道模型为什么停止生成、这次用了多少 Token，光看返回的字符串就不够了。

用 `chat(ChatRequest)` 这个重载方法，可以把消息列表、可用的工具、期望的输出格式等一起组织成请求。拿到的 `ChatResponse` 里有模型返回的 `AiMessage`，还可以从响应元数据里读取模型厂商提供的 Token 用量、结束原因等信息。

有了 `model.chat(message)`，我们为什么还要定义一个 `Assistant` 接口呢？

如果参数和返回值都是 `String`，确实看不出能省多少事。假如我们希望调用方传入一段文字，拿到一个枚举值或者一个 Java 对象列表呢？这时候就得告诉模型按照什么格式回答，再把模型的回答转换成相应的 Java 类型。

这些工作可以交给 [AI Services](https://docs.langchain4j.dev/tutorials/ai-services/)。**AI Services 在内部也会调用 ChatModel。** 它会根据 Java 方法的声明和传入的参数组装请求，再把模型的回复转换成方法声明的返回值。

![直接调用 ChatModel 时应用可以自己组装请求，AI Services 则把 Java 方法调用转换成模型请求，再把回复解析成方法的返回值](https://oss.javaguide.cn/github/javaguide/ai/framework/chat-model-ai-services.webp)

左边的 `chat(ChatRequest)` 把 `ChatResponse` 交给调用方处理。右边调用方拿到的可以直接是枚举值或对象列表。

### 没有写实现类，接口的方法是谁执行的？

LangChain4j 生成了一个实现 `Assistant` 接口的代理对象。调用 `assistant.chat(message)` 时，代理会把这次方法调用转换成模型请求。

```java
Assistant assistant = AiServices.builder(Assistant.class)
    .chatModel(model)
    .build();

String reply = assistant.chat(message);
```

这个 `assistant` 和 MyBatis 里的 Mapper 一样，用到了[动态代理](https://javaguide.cn/java/basis/proxy.html#_3-1-jdk-动态代理机制)。以 LangChain4j 1.25.0 的默认实现为例，在 [DefaultAiServices](https://github.com/langchain4j/langchain4j/blob/1.25.0/langchain4j/src/main/java/dev/langchain4j/service/DefaultAiServices.java#L227-L258) 里可以看到熟悉的 `Proxy.newProxyInstance`。

`build()` 返回的就是这个代理对象。等你调用 `assistant.chat(message)`，代理的 `InvocationHandler` 就能拿到这次调用对应的 `Method` 和实参数组 `args`。

- 通过 `Method` 可以拿到方法和参数上的注解，知道提示词里哪些地方要填数据。
- 通过 `args` 可以拿到用户传进来的消息。
- 通过 `Method.getGenericReturnType()` 可以拿到返回类型。即使方法返回的是 `List<String>`，也可以读到列表里的元素类型。

你看，**还没调用大模型，代理就已经知道最后要给调用方返回什么类型了**。它当然可以在准备请求时就用上这个信息。

### Java 方法的参数怎么变成消息？

`Assistant.chat` 只有一个字符串参数，直接拿来当用户消息就行。给工单分类时，每次都要告诉模型按什么规则分。我们可以把这条固定指令写在接口上，调用时只传用户的留言。

```java
interface TicketRouter {

    @SystemMessage("判断用户的主要诉求。")
    @UserMessage("用户留言：{{text}}")
    String classify(@V("text") String text);
}
```

`@SystemMessage` 给出模型要遵循的要求。`@UserMessage` 定义用户消息的模板。参数上的 `@V("text")` 把这个参数和模板里的 `{{text}}` 对应起来。

和创建 `Assistant` 一样，把 `TicketRouter.class` 和 `model` 交给 `AiServices` 就能得到代理对象 `router`。调用 `router.classify("发票抬头写错了，能重开吗？")` 时，代理替换完变量，模型就能收到下面两条消息。

| 消息类型      | 消息内容                             |
| ------------- | ------------------------------------ |
| SystemMessage | 判断用户的主要诉求。                 |
| UserMessage   | 用户留言：发票抬头写错了，能重开吗？ |

如果直接把方法参数当作用户消息，不需要再加“用户留言”这几个字，`@UserMessage` 也可以标在参数上。

有个容易弄混的地方。Java 代码里带 `@` 的 `@UserMessage` 是 `dev.langchain4j.service` 包里的注解。最后放进请求的 `UserMessage` 是 `dev.langchain4j.data.message` 包里的消息对象。前者告诉代理怎么组装后者。

如果方法里还有一个会话 ID，要不要也把它填进提示词里？这个参数是给框架找对话记录用的，可以用后面要介绍的 `@MemoryId` 单独标记。

### 每个会话都要创建一个 AI Service 吗？

不用。假设我们给客服定义了下面这个接口。

```java
interface Support {

    String reply(
        @MemoryId String id,
        @UserMessage String text
    );
}
```

和前面的 `@V` 不同，`@MemoryId` 标记的参数可以用来找这次对话的记忆。配置 `chatMemoryProvider` 以后，第一次遇到某个 ID，框架可以通过它创建一份 `ChatMemory`。后续再用这个 ID 调用方法，就能取回相应的记忆。

```java
Support support = AiServices.builder(Support.class)
    .chatModel(model)
    .chatMemoryProvider(id ->
        MessageWindowChatMemory.withMaxMessages(12))
    .build();
```

假设同一个用户同时开了两个客服窗口，左边在问订单 A 的发票，右边在问订单 B 的换货。你会直接把用户 ID 当成这里的 `id` 吗？

如果这么做，两个窗口就会共用一份记忆。右边刚问完换货，左边接着问“那需要提供什么材料”，模型完全有可能告诉他要上传耳机的故障照片。想让两个窗口各聊各的，可以给每次会话分配独立的 ID，并在服务端校验这个会话归谁所有。

![同一用户的两个窗口用用户 ID 时共用一份记忆，分别用会话 ID 时各自保留发票和换货记录](./images/langchain4j/chat-memory-identity.svg)

还有两个细节值得注意。

- 给 `chatMemory(...)` 直接传一个记忆实例，使用的是一份共享记忆。配置了 `chatMemoryProvider`，方法却没用 `@MemoryId` 指定 ID，默认会用 `"default"`。同一个方法的不同调用仍然可能共用记忆。
- 给不同会话分配 ID 解决了记忆隔离问题。同一个会话里，用户上一条消息还没处理完，又发来一条，AI Services [不会自动把两次调用排好队](https://github.com/langchain4j/langchain4j/blob/1.25.0/langchain4j/src/main/java/dev/langchain4j/service/AiServices.java#L87-L110)。假如后一条消息依赖上一条的回答，应用可以按会话串行处理。

### 最多保留 12 条消息，能记住 6 轮问答吗？

先不算系统消息。假如用户问一句，模型直接答一句，一轮占两条消息，12 条刚好能放 6 轮。要是每次回答前都得查一次订单呢？

![暂不计系统消息，普通问答每轮占 2 条消息，每轮查一次订单还要记录工具请求和结果，12 条消息只能放下 3 轮这样的问答](https://oss.javaguide.cn/projects/shared/message-window-tool-rounds.webp)

用户在聊天窗口里看到的还是一问一答。翻一下会话记忆，提问和回答之间还多了两条消息。一条是模型发出的查单请求，另一条是工具返回的查询结果。这样一轮就占了 4 条消息，**12 条只能放下 3 轮**。如果窗口里还有系统消息，它也要占位置。

[MessageWindowChatMemory](https://docs.langchain4j.dev/tutorials/chat-memory/) 按消息条数管理窗口，超出限制就要淘汰旧消息。如果某条模型消息因为窗口限制被移除了，和它配对的工具结果也得一起处理。否则，模型只看到工具返回“已开票”，连当时查的是哪笔订单都不知道了。

一条消息里可以只有“好的”，也可以有好几页发票说明。如果更关心这些内容占用多少 Token，可以用 `TokenWindowChatMemory`，配合 Token 估算器管理窗口。要让用户在页面上翻到几个月前的对话，还得另外保留[聊天记录](https://javaguide.cn/ai/agent/agent-memory.html)。

## Spring AI Alibaba 的状态管理

### StateGraph 和 OverAllState 有什么区别？

**`StateGraph` 描述图里有哪些节点、节点之间怎么走、各个字段的更新怎么合并。`OverAllState` 保存的是执行过程中各个节点要用的数据。**

比如，订单查询节点拿到订单号，查出签收时间以后，可以只返回这一项更新。

```java
return Map.of("signedAt", signedAt);
```

政策检索节点也只返回自己查到的内容。

```java
return Map.of("policy", policy);
```

程序通过 `addNode` 注册节点，用 `addEdge` 声明固定的执行顺序，需要根据状态选择下一步时可以添加条件边。调用 `compile()` 得到 `CompiledGraph`。等到图真正执行，两个节点的更新合并到状态里，后面的节点就能同时读取 `signedAt` 和 `policy`。

### 两个节点都返回 answer 怎么办？

想让汇总节点拿到换货和发票两份答复，最简单的办法是让两个节点写不同的字段。如果都返回 `Map.of("answer", ...)`，能不能保留两份就取决于 `answer` 的合并规则了。

Spring AI Alibaba 可以通过 [KeyStrategy](https://java2ai.com/docs/frameworks/graph-core/core/core-library/) 给不同的状态字段指定不同的合并规则。

- **ReplaceStrategy** 用新值替换原来的值。用户修改了这次换货的收件地址，后续提交时应该用新地址。
- **AppendStrategy** 把新增内容追加到列表里。用户又补交了一张故障照片，只需要交回这张照片的信息。
- 如果已经有了申请编号，相同编号的进度更新需要合并，不同编号的申请又要分开，可以自己实现 `KeyStrategy`。

拿 `ReactAgent` 来说，它的 [`messages` 字段](https://github.com/alibaba/spring-ai-alibaba/blob/v2.1.0.1/spring-ai-alibaba-agent-framework/src/main/java/com/alibaba/cloud/ai/graph/agent/ReactAgent.java#L816-L828)用的是 `MessageIdStrategy`。没有消息 ID 的消息可以追加，有相同消息 ID 的消息可以在原位置更新。我们自己指定的 `outputKey` 对应的字段，默认用的是替换策略。

假设先写入换货答复，再写入发票答复。下面三种写法，汇总节点读到的内容各不相同。

![先写换货再写发票时，替换 answer 只留下发票答复，追加到列表能保留两份答复，分开写入则能按字段取出各自的答复](https://oss.javaguide.cn/github/javaguide/ai/framework/state-answer-write-strategies.webp)

左边用的是替换策略，后写入的发票答复把换货答复覆盖了。要是写入顺序反过来，留下的就是换货答复。中间的列表保留了两份答复，汇总时还得分清各自的来源。这里最简单的办法是像右边这样，给两个 Agent 分别设置 `outputKey`，汇总时按 `returnAnswer` 和 `invoiceAnswer` 取就行了。

如果你用过 Python 的 LangGraph，可能会想到 [Reducer](https://javaguide.cn/ai/framework/langgraph.html#reducer-是怎么合并状态的)。两者都能指定某个字段收到更新以后怎么合并。不过，上面说的覆盖有个前提，两个更新是先后写入的。在 LangGraph 的同一个执行步里，两个节点同时更新一个没有指定合并规则的普通字段，框架会直接报错。

### 写进状态的数据，模型都能看到吗？

不会。假设图里有用户的收货地址、订单编号、故障照片和发票抬头。负责解答发票问题的模型通常用不上耳机的故障照片。

给模型组织请求时，可以通过 `instruction` 引用它需要的字段。比如前一个节点把换货规定存到了 `policy`，后面的 Agent 可以用 `"请根据以下规定回答换货问题：{policy}"` 作为任务指令。框架在运行到这里时才拿状态里的值填进去。

这里还得看子 Agent 是否继承了父流程的消息。只给它写了一句“请处理发票问题”，原始对话里如果带着收货地址，模型仍然有可能看到。需要限制它能读取哪些内容，就得检查实际传过去的消息和工具权限。更多细节可以看[多 Agent 之间怎样通信和共享状态](https://javaguide.cn/ai/agent/multi-agent.html#agent-之间应该怎样通信和共享状态)。

**JavaGuide 原文**　[Spring AI 面试题](https://javaguide.cn/ai/interview-questions/ai-system-design-interview-questions.html#spring-ai-应用实践)、[Spring AI](https://javaguide.cn/ai/framework/spring-ai.html)、[框架选型](https://javaguide.cn/ai/framework/ai-framework-selection.html)、[LangChain4j](https://javaguide.cn/ai/framework/langchain4j.html)、[Spring AI Alibaba](https://javaguide.cn/ai/framework/spring-ai-alibaba.html)

<!-- @include: @article-footer.snippet.md -->
