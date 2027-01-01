---
title: AI Agent 面试指南：大模型、RAG、系统设计与项目复盘
description: 准备 AI 应用开发面试，怎么把大模型、Agent、RAG 和系统设计放在同一个项目里讲清楚？这份指南从智能客服处理退货申请讲起，沿着查询退货政策、核对订单、创建工单的过程，分析面试官可能追问的技术细节。你可以根据项目经验选择复习重点，结合五个专题的面试题和项目复盘表，练习讲清技术选型、故障排查和效果评估。
category: AI
tag:
  - AI面试
  - 大模型面试
  - Agent面试
  - RAG面试
head:
  - - meta
    - name: keywords
      content: AI应用开发面试指南,AI工程师面试,后端转AI,AI项目面试,大模型应用开发,AI系统设计
shortTitle: AI Agent 面试指南
sitemap:
  changefreq: monthly
  priority: 0.8
---

<!-- @include: @article-header.snippet.md -->

“我用 Spring AI 做了个智能客服，支持知识库问答，还能帮用户创建售后工单。”

如果简历上写了这么一个项目，你觉得面试官会接着问什么？

比如，用户问“我这副耳机还能退吗”，客服查到了退货政策，为什么还要查订单？用户接着说“那帮我退了吧”，创建工单的接口超时了，能不能直接重试？

这两个问题就涉及检索、工具调用、上下文和幂等。下面按专题整理了常见问题，大家也可以直接从自己的项目看起。

## 面试题目录

五个专题共 219 道详解。简历里写了哪个功能，就先从对应的专题看起。

| 面试题模块                                                                                        | 主要内容                                                                            | 适合重点复习的人群                   |
| ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------ |
| [AI Agent 面试题（70 道详解）](./interview-questions/agent-interview-questions.md)                | Agent Loop、记忆与上下文、MCP、Skills、工作流恢复、多 Agent 协作                    | 做过智能助手或自动化工作流的人       |
| [大模型面试题（32 道详解）](./interview-questions/llm-interview-questions.md)                     | Token 预算、采样参数、API 调用、流式输出、结构化输出、Function Calling、AI 应用评测 | 所有准备 AI 应用开发面试的人         |
| [RAG 面试题（51 道详解）](./interview-questions/rag-interview-questions.md)                       | 文档切分、向量索引、召回与重排、GraphRAG、知识库更新、检索与生成评测                | 做过知识库问答或搜索的人             |
| [AI 系统设计面试题（49 道详解）](./interview-questions/ai-system-design-interview-questions.md)   | 服务协作、模型网关、权限与审计、调用链、故障排查、语音 Agent                        | 负责过线上服务或准备系统设计面试的人 |
| [Java AI 框架面试题（17 道详解）](./interview-questions/java-ai-framework-interview-questions.md) | Spring AI、LangChain4j、Spring AI Alibaba、工具调用与会话管理                       | 用 Java 开发 AI 应用的人             |

## 一笔退货申请会被追问什么

可以顺着一笔退货申请来讲。先区分哪些信息要查政策、哪些要查订单，再说明模型和程序各做了什么，最后讲清楚如何确认工单只创建了一次。

**为什么查了退货政策，还要查订单？**

知识库能查到退货规则，判断这笔订单是否满足规则还得看订单记录。假设从[知识库](./interview-questions/rag-interview-questions.md#什么是-rag)查到“签收后 7 天内可以申请退货”，还得核对这副耳机的签收时间。用户说的是“上周买的”，下单和签收可不一定是同一天。

**模型返回了订单号，说明它已经查过订单了吗？**

仅凭订单号判断不了。模型可能只是把用户提供的订单号填进了工具参数。还要由程序校验权限，执行查询，把签收时间等结果返回给模型。这就是 [Function Calling](./interview-questions/llm-interview-questions.md#结构化输出与工具调用) 的一次典型用法。

**这里一定得用 Agent 吗？**

不一定。订单详情页已有订单号，查订单、判断资格、等待确认这几步都可以事先写好。即使查出两笔订单，也可以规定一律请用户选择。假如把“先查商品明细缩小范围，还是直接请用户选一笔”交给模型根据对话来决定，这一步才用到了 Agent。面试时可以用这个例子讲清 [Agent 和 Workflow 的区别](./interview-questions/agent-interview-questions.md#agent-和-workflow-有什么区别)。

**用户只问了一次，为什么向量库查了两次？**

如果用 Spring AI 接入订单查询工具，可以画一下 [Advisor 的执行顺序](./interview-questions/java-ai-framework-interview-questions.md#为什么用户只问了一次-向量库却查了两次)。查完订单，再把结果交给模型时，排在工具调用后面的检索逻辑可能又执行了一次。

**用户确认后，创建工单的接口超时了，怎么办？**

超时只能说明调用方没按时拿到结果。假如工单已经创建成功，再提交一次就可能多出一张。可以用同一个业务请求号查询原来的处理结果，确实需要重试时也沿用这个请求号，由工单服务负责去重。具体可以看[创建工单超时为什么会产生重复记录？](./interview-questions/agent-project-interview-guide.md#创建工单超时为什么会产生重复记录)和[系统设计中的故障排查](./interview-questions/ai-system-design-interview-questions.md#可观测、评测与发布)。

## 按经验选择复习深度

- **刚接触大模型**，可以先解释清楚一条问答是怎么完成的。哪些信息来自用户，哪些来自知识库，哪些必须查业务系统？
- **做过个人项目**，可以拿一次实际运行的记录说明问题。比如检索返回了哪几段原文，最后发给模型的是哪几段，回答错了怎么复现？
- **负责过线上服务**，可以结合自己处理过的问题，说明怎样发现故障、影响了哪些请求、如何恢复，以及修复后用什么数据验证。

## 面试题页和专题文章怎么配合

可以先挑一道和项目有关的题，试着用自己的话答一遍，再对照解答找出漏掉的步骤。想进一步看原理、代码和图解，可以按需查阅[大模型基础](https://javaguide.cn/ai/llm-basis/)、[AI Agent](https://javaguide.cn/ai/agent/)、[RAG](https://javaguide.cn/ai/rag/)、[AI 系统设计](https://javaguide.cn/ai/system-design/) 和 [AI 应用框架](https://javaguide.cn/ai/framework/)。

准备介绍自己的项目时，建议先填一下[项目复盘表](./interview-questions/agent-project-interview-guide.md#项目复盘表应该写什么)。比如你只负责订单查询工具，就可以重点准备参数校验、订单归属判断、超时处理和相关测试用例。

## 项目经历常见追问

- [项目为什么选择当前模型？更换模型需要比较哪些指标？](./interview-questions/agent-project-interview-guide.md#模型怎么选)
- [RAG 出现召回不到、排序错误或答案不忠实时，分别怎么排查？](./interview-questions/rag-interview-questions.md#rag-答非所问-怎么排查)
- [Agent 调错工具、参数不合法或写操作超时时，系统如何处理？](./interview-questions/agent-project-interview-guide.md#agent-项目的-badcase-应该怎么复盘)
- [如何证明一次 Prompt、模型或检索配置调整带来了改善？](./interview-questions/llm-interview-questions.md#更换模型或修改-prompt-后-如何用离线评测、trace-回放和线上灰度验证效果)
- [模型供应商限流或不可用时，如何排队、降级和切换？](./interview-questions/ai-system-design-interview-questions.md#智能客服流量突然增加-同时模型供应商开始限流-系统应该如何排队、降级和保护核心请求)
- [知识库和工具调用如何做租户隔离、权限校验与审计？](./interview-questions/ai-system-design-interview-questions.md#安全、权限与审计)
- [项目上线后记录了哪些质量、成本、延迟和错误指标？](./interview-questions/ai-system-design-interview-questions.md#ai-应用的可观测指标应该包括哪些内容)

[JavaGuide 原文](https://javaguide.cn/ai/interview-questions/ai-interview-guide.html)

<!-- @include: @article-footer.snippet.md -->
