---
title: Python 并发与后端开发面试题：GIL、asyncio、FastAPI 与连接池
shortTitle: Python 并发与后端开发面试题
description: 精选 9 道 Python 并发与后端开发面试题。用同步 SDK、批量请求和文件下载案例讲解 GIL、asyncio、并发限制、超时取消、FastAPI 请求处理与 SQLAlchemy 连接池。
category: Python
tag:
  - Python 面试
  - 并发编程
sitemap:
  changefreq: monthly
  priority: 0.8
head:
  - - meta
    - name: keywords
      content: Python并发面试题,GIL,asyncio,FastAPI,Uvicorn,SQLAlchemy,连接池
---

<!-- @include: @article-header.snippet.md -->

这 9 道题选自 JavaGuide 的[Python 并发编程](https://javaguide.cn/python/python-concurrency-questions.html)和[Python 后端开发](https://javaguide.cn/python/python-backend-questions.html)。

原文示例使用 CPython 3.14.6，连接池实验使用 FastAPI 0.168.3 和 SQLAlchemy 2.0.59。

## GIL、协程与超时取消

假设你接入了一个只提供同步方法的 SDK，要求同一时间最多只能有一个调用在执行。你让 AI 帮忙改了一下代码。它用 `asyncio.Semaphore(1)` 给了一个名额。协程拿到名额后，用 `asyncio.to_thread()` 把同步调用交给工作线程，等到结果或者超时就归还名额。

拿两个都能很快返回的请求一测，确实是一个跑完才轮到另一个。

现在换一组数据。A 的同步调用要跑 3 秒，协程只等 1 秒。B 已经在排队，线程池里还有空闲线程。**从 A 开始算，B 最早什么时候能调用 SDK？1 秒后，还是 3 秒后？**

### ⭐️ Python 有 GIL，为什么多线程还有用？

GIL（Global Interpreter Lock，全局解释器锁）是 CPython 用来保护解释器内部数据的一把锁。在默认开启 GIL 的 CPython 中，线程要先拿到这把锁，才能执行 Python 字节码。**同一个解释器里，同一时刻只有一个线程能执行 Python 字节码。**

假设用两个线程分别调用两个耗时 1 秒的 HTTP 接口，绝大部分时间都花在等网络响应上。线程 A 发完请求，阻塞在读取响应的操作上时，CPython 会[释放 GIL](https://docs.python.org/zh-cn/3.14/c-api/threads.html#thread-states-and-the-global-interpreter-lock)。线程 B 就有机会拿到 GIL，发出另一个请求。

这样一来，两次网络请求等待响应的时间就可以重叠，顺利的话，1 秒多就能拿到两个结果。

![线程 A 等网络响应时释放 GIL，线程 B 可以发出请求，两个线程等响应的时间能重叠](./images/python-concurrency-questions/gil-network-wait.svg)

把任务换成用纯 Python 循环做大量计算，两个线程都得争着拿 GIL 执行字节码。即使机器有多个 CPU 核心，也很难靠增加线程数来加速这部分计算。有些 C 扩展会在计算期间释放 GIL，情况又不一样。

**有 GIL，操作共享变量就一定是线程安全的吗？**

不一定。举个例子，两个线程都去查本地缓存，没查到就从数据库加载数据，再写回缓存。线程 A 查缓存时没有这条记录，去查数据库了。等它拿到结果之前，线程 B 也查了一遍缓存，同样没查到，又访问了一次数据库。

哪怕单次读写字典没出问题，**GIL 也不能保证“查缓存、加载数据、写入缓存”这几步作为一个整体原子执行**。

**听说 Python 已经去掉 GIL 了？**

CPython 从 3.13 开始提供可选的[自由线程构建版](https://docs.python.org/zh-cn/3.14/howto/free-threading-python.html)（Free-threaded Python），从 [3.14 开始正式支持](https://docs.python.org/zh-cn/3.14/whatsnew/3.14.html#free-threaded-python-is-officially-supported)。装了 Python 3.14，默认用的仍然是开启 GIL 的版本。面试时讨论 GIL 对性能的影响，最好先把这个前提说清楚。

### ⭐️ 为什么写了 async def，接口还是会阻塞？

用 `async def` 定义协程函数，**里面调用的同步方法依然可能阻塞事件循环所在的线程**。比如，`time.sleep(1)` 会让整个线程停 1 秒，`await asyncio.sleep(1)` 只会挂起当前任务。

假设一个 FastAPI 服务只开了一个工作进程。`/chat` 调用模型接口要等 5 秒，`/health` 直接返回一个 `"ok"`。两个接口都是用 `async def` 定义的。

如果 `/chat` 里直接调用了 `requests.post()`，等待响应的这 5 秒，运行事件循环的线程也在等。此时再去访问 `/health`，这么简单的接口也可能要等好几秒。

**前面刚说过，等待网络 I/O 时会释放 GIL，怎么还会阻塞呢？**

释放 GIL 后，其他**线程**有机会执行 Python 代码。可 `/health` 要靠**当前这个线程**上的事件循环来调度。这个线程还没从 `requests.post()` 里返回，谁来调度它呢？

**同样是等了 5 秒，怎么判断这段代码有没有阻塞事件循环？**

可以把这次调用单独放进一个本地脚本，用 `asyncio.run(main(), debug=True)` 开启[调试模式](https://docs.python.org/zh-cn/3.14/library/asyncio-dev.html#debug-mode)。默认情况下，单次回调执行超过 100 毫秒，`asyncio` 就会记录一条慢回调日志。这个阈值可以通过 `loop.slow_callback_duration` 调整。

拿协程来说，**要看任务这一次连续执行了多久**。直接调用 `requests.post()`，任务占着事件循环等了 5 秒，日志里就能看到这 5 秒。换成异步客户端，任务挂起后等响应的 5 秒就不会算进这次回调的执行时间。

![同一 worker 中，/chat 直接调用 requests.post 会让 /health 等待，改用异步客户端后 /health 可以先返回 200 OK](https://oss.javaguide.cn/github/javaguide/python/event-loop.webp)

如果手头的 SDK 只有同步方法，可以用 `await asyncio.to_thread(client.query, order_id)`，让工作线程去等。注意传进去的是 `client.query`。写成 `client.query(order_id)`，还没等 `to_thread()` 接手，查询就在当前线程里执行了。

你可能还见过 `loop.run_in_executor()`。调用它就会向指定的执行器提交任务，可以自己选线程池或者进程池。`asyncio.to_thread()` 用起来更简单，还会把当前的 `contextvars` 上下文传到工作线程，比如保存在里面的请求 ID。不过，[`to_thread()`](https://docs.python.org/zh-cn/3.14/library/asyncio-task.html#asyncio.to_thread) 本身是协程函数，只调用它，工作还没提交。

**把 `async def` 改成普通的 `def` 就可以了吗？**

要看改的是哪个函数。对于用 `def` 定义的路由处理函数，[FastAPI 会安排在线程池中执行](https://fastapi.tiangolo.com/zh/async/)。如果改的是你自己封装的 `query_order()`，仍然在异步接口里直接调用它，FastAPI 可不会自动帮你切换线程。

**FastAPI 的同步接口和 `asyncio.to_thread()` 共用一个线程池吗？**

不共用。FastAPI 通过 Starlette 把同步路由处理函数、同步依赖和同步后台任务交给 AnyIO 的工作线程执行。在同一个事件循环里，它们[默认共享 40 个名额](https://starlette.dev/threadpool/)。`asyncio.to_thread()` 用的是事件循环的默认执行器。

假设把 `/chat` 改成了 `def`，40 个请求正在等模型返回，占满了这 40 个名额。这时，异步接口 `/health` 依然可以很快返回。可要是给它加一个用 `def` 写的鉴权依赖呢？光是等着执行鉴权就得排队。调大 `asyncio` 的默认线程池也没用，鉴权等的是 AnyIO 的名额。

![同一事件循环里 40 个同步聊天请求占满了 AnyIO 的名额，异步健康检查可以直接响应，加了同步鉴权依赖却要排队](./images/python-concurrency-questions/anyio-capacity.svg)

再多问一句，**机器只有一个 CPU 核心，还有必要把耗时的计算移出事件循环吗？**

有必要。假设一次计算要 2 秒，直接在事件循环里算，其他请求就可能跟着等 2 秒。把它放到另一个进程里，操作系统可以在两个进程之间分配 CPU 时间，事件循环还有机会响应其他请求。单核下计算本身未必更快，改善的是其他请求的响应时间。

### ⭐️ 一次要发送 1000 个请求，如何限制最多同时执行 10 个？

可以用 [`asyncio.Semaphore`](https://docs.python.org/zh-cn/3.14/library/asyncio-sync.html#asyncio.Semaphore)（信号量）。创建信号量时给它 10 个名额。每个任务发请求之前先拿一个名额，请求结束后再归还。名额用完了，后面的任务就挂起等待。

假设要批量查 1000 笔订单的物流，下面用 `asyncio.sleep()` 模拟一次异步查询。

```python
import asyncio

async def main():
    sem = asyncio.Semaphore(10)

    async def query(order_id):
        async with sem:
            await asyncio.sleep(0.01)
            return order_id

    results = await asyncio.gather(*(query(i) for i in range(1000)))
    print(len(results))

asyncio.run(main())
```

`asyncio.gather()` 把这 1000 个查询一起交给事件循环调度，能同时进入 `async with sem` 执行查询的任务最多只有 10 个。

**1000 个任务要共用同一个信号量**。如果把 `sem = asyncio.Semaphore(10)` 移到 `query()` 里面，每个任务都能拿到 10 个名额，还有谁需要排队呢？

另外，`async with sem` 要包住真正占用资源的那段操作。进入代码块时获取名额，离开时归还名额。即使中间抛出异常，或者任务响应取消后退出代码块，名额也会归还。假如只把 `create_task()` 放到里面，任务一创建好就归还名额，限制的就只是创建任务这一步了。

**上面打印出了 1000，就说明并发控制生效了吗？**

把信号量删掉，照样能打印出 1000。可以在进入查询时给一个计数器加 1，记下它的最大值，在 `finally` 里减 1。让一批查询同时等着返回，看看第 11 个能不能进来。要是调用的是开头那个同步 SDK，计数器放在哪儿就更有讲究了。

### ⭐️ asyncio 怎么设置超时？超时后任务一定会立即结束吗？

假设查一次物流最多愿意等 1 秒，可以写成 `await asyncio.wait_for(query_logistics(), timeout=1)`。

**过了 1 秒，调用方一定能收到 `TimeoutError` 吗？**

不一定。到时间了，[`wait_for()`](https://docs.python.org/zh-cn/3.14/library/asyncio-task.html#asyncio.wait_for) 会请求取消正在等待的查询，接下来还得等查询处理这次取消。假设查询在 `finally` 里关闭连接又花了 200 毫秒，调用方拿到 `TimeoutError` 时，就已经过去 1.2 秒左右了。要是事件循环本身被同步代码阻塞了，连发出取消请求的时间都可能推迟。

![等待物流 1 秒后请求取消，finally 关闭连接又用了 200 毫秒，调用方约 1.2 秒后收到 TimeoutError](./images/python-concurrency-questions/wait-for-cleanup.svg)

**查订单和查物流加起来只能等 1 秒，怎么办？**

可以用 Python 3.11 新增的 [`asyncio.timeout()`](https://docs.python.org/zh-cn/3.14/library/asyncio-task.html#asyncio.timeout)，把两次查询都放到 `async with asyncio.timeout(1)` 里面。`wait_for()` 限制的是等一次查询的时间，`timeout()` 可以给整段代码设置超时。

**为什么在 `async with` 里面捕获不到这次超时抛出的 `TimeoutError`？**

到时间后，`asyncio.timeout()` 会请求取消当前任务。代码块里收到的是 `CancelledError`，等退出上下文时，`asyncio.timeout()` 才会把这次超时引起的取消异常转换成 `TimeoutError`。想捕获它，得把 `try` 放在 `async with` 外面。

**只想看看 1 秒内哪些任务完成了，剩下的还要接着跑呢？**

用 `await asyncio.wait(tasks, timeout=1)` 就可以。等待超时后，它会返回 `done` 和 `pending` 两个集合，既不会因为这次等待超时抛出异常，也不会取消还没完成的任务。

### ⭐️ 请求已经超时或者用户已经取消了，为什么后台任务还在运行？

上面等的是异步查询。回到开头的同步 SDK，协程用 `asyncio.to_thread()` 把查询交给了工作线程。A 的同步调用要跑 3 秒，协程只等 1 秒。信号量只有一个名额，B 最早什么时候能调用 SDK？

**第 1 秒刚过就可以。** 假设 B 愿意一直等到结果，B 的同步调用耗时 1 秒。咱们把信号量和两个工作线程放到一起看。

![协程 A 超时释放名额，线程 1 中的同步调用还在执行，两个同步调用重叠了 1 秒](./images/python-concurrency-questions/thread-timeout.svg)

第 0 秒，协程 A 进入 `async with sem`，拿到唯一的名额。假设用 `work = asyncio.to_thread(client.query, "A")` 创建协程，接着执行 `await asyncio.wait_for(work, 1)`。线程 1 开始查 A。

第 1 秒，协程 A 等待超时，退出 `async with`，归还名额。B 拿到名额，线程 2 开始查 B。可线程 1 里的同步方法早已开始执行，[取消等待并不能中断正在执行的同步调用](https://docs.python.org/zh-cn/3.14/library/concurrent.futures.html#concurrent.futures.Future.cancel)。所以，B 在第 2 秒都查完了，A 还要再跑 1 秒。

从头到尾，信号量都只发出去一个名额。问题在于，**协程占用名额的时间只有 1 秒，工作线程执行同步调用却用了 3 秒**。

**如果要求两个同步调用绝对不能重叠，怎么改？**

假设只有一个进程，可以在服务启动时给这个 SDK 建一个 `ThreadPoolExecutor(max_workers=1)`，所有请求都通过 `loop.run_in_executor()` 把调用提交到同一个线程池。A 的协程等了 1 秒就返回了，唯一的工作线程还在查 A。B 就算已经提交了，也得等到第 3 秒才能开始。

![共用一个工作线程时，B 在第 1 秒提交，排队 2 秒，第 3 秒等 A 执行完才开始调用 SDK](./images/python-concurrency-questions/thread-pool-single.svg)

如果 B 从第 1 秒提交后也只愿意等 1 秒呢？这时候 B 还在排队，超时后取消等待，排队的任务就有可能被取消，SDK 压根儿没收到 B 这次调用。A 和 B 的区别就在于，取消时工作线程有没有开始执行这次调用。

这时候还得给 SDK 本身设置连接、读取等超时，限制排队的请求数。否则，一个同步调用迟迟不返回，后面的请求就只能一直等。假如要求限制的是对方服务器上同时处理的请求数，还要看对方有没有提供取消、查询任务状态等能力。本地连接断了，对方可能还在处理。

**怎么排查到底是哪一步没停？**

假设用户点了“停止生成”，页面确实不再显示新内容了。可以拿同一个请求 ID 去对照几处日志。

1. 服务端有没有收到断开连接或者取消的通知？收到之后，有没有调用对应任务的 `cancel()`？
2. 协程有没有退出？可以在创建任务时用 `name` 标记它，在当前事件循环中用 [`asyncio.all_tasks()`](https://docs.python.org/zh-cn/3.14/library/asyncio-task.html#asyncio.all_tasks) 找出还没结束的任务，用 `task.print_stack()` 看它停在哪一行。
3. 同步 SDK 什么时候返回的？如果调用已经发到远端，对方有没有确认终止？涉及计费时，还得核对实际用量。

如果每次请求结束后，都留下一个没人再等、也永远等不到结果的任务，时间一长就会造成**任务泄漏**。要是日志里出现 [`Task exception was never retrieved`](https://docs.python.org/zh-cn/3.14/library/asyncio-dev.html#detect-never-retrieved-exceptions)，情况又不一样。这个任务已经异常结束了，只是一直没人读取它的异常。

开头这个例子里，负责等待 A 的协程已经结束了，线程 1 还在查 A。只看 `asyncio.all_tasks()`，看不到工作线程里正在执行的同步调用。

所以，要验证 AI 写的这段代码，我会把统计并发数的计数器放到**工作线程实际调用 SDK 的地方**，用 `threading.Lock` 保护计数器的更新。调用开始时加 1，返回或抛出异常时减 1。

再用开头那组数据测一次。原来的写法能看到峰值是 2，换成单线程的专用线程池，峰值才是 1。**要是只在 `async with sem` 里面统计，两次测出来的峰值都是 1。**

## FastAPI 与数据库连接池

假如你介绍的是一个文件下载接口，查一下数据库，确认用户有权限，再把文件发给他。面试官接着问，**文件还没发完，刚才查权限用的数据库连接，能给别的请求用吗？**

咱们把问题简化一下。一个 FastAPI 服务只启动了一个工作进程，下载和登录两个接口共用一个数据库连接池，最多能同时借出两条连接。

你让 AI 写了个下载接口。查权限只花了 5 毫秒，接下来从文件存储服务读取数据，分块发给用户，整个发送过程要 30 秒。你拿有权限和没权限的账号分别测了一遍，该下载的能下载，该拒绝的也拒绝了。

现在，两个用户同时下载文件，权限都查完了，文件还在发。这时候，第三个用户来登录，等了 1 秒就报错了。翻了一下日志，**登录接口连一条 SQL 都没发出去，怎么就超时了？**

这里的时间和连接数是为了方便说明问题设定的。

### ⭐️ 一个 HTTP 请求到达 FastAPI 之后，经历了哪些过程？

咱们以 `GET /orders/1001` 为例，假设用 Uvicorn 启动了一个 FastAPI 应用。

1. **Uvicorn 接收请求。** 它监听端口，解析 HTTP 请求，把请求方法、路径、请求头等信息交给应用。请求体可以通过后续的消息分块读取。
2. **请求经过中间件，匹配路由。** FastAPI 基于 Starlette 构建，路由会根据路径、请求方法等信息找到对应的处理函数。假设匹配到的是 `/orders/{order_id}`，路径参数的值就是字符串 `"1001"`。
3. **FastAPI 解析依赖、校验参数。** 比如，先通过依赖获取当前用户，再借助 Pydantic 把 `order_id` 解析为整数。假如参数校验失败，默认会返回 422，查询订单的处理函数不会执行。
4. **处理函数查询订单，返回结果。** 假设返回的是一个普通字典，并且声明了响应模型，FastAPI 会按模型校验、过滤和序列化数据，再由 Uvicorn 把响应发出去。

**FastAPI 怎么知道 Uvicorn 会把请求交给它？换个服务器还能用吗？**

这就涉及 ASGI（Asynchronous Server Gateway Interface）了。它约定了 Python Web 服务器和应用之间怎么交互。服务器调用应用时传入 `scope`、`receive` 和 `send`。应用从 `scope` 里取这次请求的基本信息，通过 `receive` 收消息，通过 `send` 发送响应头和响应体等消息。

![Uvicorn 接收 GET /orders/1001，FastAPI 匹配路由，将订单号转成整数，查询后按响应模型处理结果，再由 Uvicorn 发回响应](https://oss.javaguide.cn/github/javaguide/python/fastapi-order-request.webp)

熟悉 Java 的朋友可以联系一下 Tomcat 和 Spring MVC。Tomcat 和 Spring MVC 之间有 Servlet 规范，Uvicorn 和 FastAPI 之间也有一套双方都遵守的接口规范。只要支持 ASGI，应用就可以换到其他兼容的服务器上运行。

**ASGI 和 WSGI 有什么区别？**

传统的 WSGI 应用接收请求环境和一个设置响应状态、响应头的函数，返回一个可迭代对象，服务器迭代它取得响应体。所以，**WSGI 也能分块返回文件**。ASGI 采用异步收发消息的方式，应用可以在等待下一块数据时挂起，还能通过同一套接口规范支持 WebSocket 等长连接。

### ⭐️ 数据库连接池有什么用？连接池大小应该怎么设置？

每次访问数据库都重新建立连接，要反复进行网络连接、身份认证等操作。连接池会把用完的连接留下来，后续请求可以直接借用。池子还可以限制应用同时占用多少条数据库连接。

比如，用 SQLAlchemy 查 1001 号订单，只需要调用 `session.get(Order, 1001)`。代码里只出现了一个 `session`，连接池在哪儿呢？

- **Engine** 负责和数据库打交道，知道使用哪种数据库和驱动，管理着一个连接池。通常在每个工作进程里创建好，后续请求复用它。
- **Connection** 代表应用从 Engine 获取的一条连接。通过它可以执行 SQL、管理数据库事务。用完关闭这个 Connection，正常情况下，底层数据库连接就回到了池子里。
- **Session** 是 ORM 提供的会话。它会跟踪查出来的订单对象，记录哪些对象需要新增、修改、删除，并在需要访问数据库时通过 Engine 获取连接。

先用订单服务的连接池算一笔账。以 SQLAlchemy 的 `QueuePool` 和异步版本 `AsyncAdaptedQueuePool` 为例，假设配置如下。

| 参数            | 示例值 | 作用                                         |
| --------------- | ------ | -------------------------------------------- |
| `pool_size`     | `5`    | 池里最多长期保留 5 条连接供复用              |
| `max_overflow`  | `5`    | 5 条连接都被借走时，还允许额外建立 5 条连接  |
| `pool_timeout`  | `1`    | 到了上限还借不到连接，最多等 1 秒            |
| `pool_recycle`  | `1800` | 下次借出时，建好已超过 1800 秒的连接会被替换 |
| `pool_pre_ping` | `True` | 借出已有连接前，先检查它还能不能用           |

**服务一启动，就会和数据库建立 5 条连接吗？**

不会。[连接池按需建立连接](https://docs.sqlalchemy.org/en/20/core/pooling.html)。假设一直只有一个请求在查数据库，一条连接就够复用了。忙起来时，上面这个池子最多可以同时借出 10 条连接。等 10 条连接都还回来，最多留下 5 条空闲连接，多出来的会被关闭。

第 11 个请求到了，等了 1 秒还没借到连接，连接池就会报超时。这个请求连 SQL 都还没发出去，调大 SQL 执行超时时间自然没用。

**数据库重启过，池子里留下来的连接还能用吗？**

可以通过 `pool_pre_ping` 在借出时发现已经断开的连接，重新建连。`pool_recycle` 则看连接建了多久，借出去的连接到了时间也不会被强行收回。假如断连发生在事务执行过程中，这两个参数都没法替你恢复执行到一半的事务。

**池子里只有 10 条连接，接口最多就能处理 10 个并发请求吗？**

假设一个请求耗时 1 秒，前 20 毫秒查数据库，归还连接后，剩下的时间都在等物流接口。即使有 100 个请求同时在处理，也可能只有几个正在用数据库连接。

估算池子大小，可以先看业务高峰时每秒借多少次连接、每次平均借多久。假设流量平稳，每秒借 100 次，每次平均占用 20 毫秒，平均就有 `100 × 0.02 = 2` 条连接在用。要是一直等到物流接口返回才还连接，每次平均占用 1 秒，要维持同样的吞吐量，平均就得占用 100 条连接。

![每秒借用 100 次，查完就还平均只占 2 条连接，等物流返回再还平均需要 100 条](./images/python-backend-questions/pool-hold.svg)

这个数是平均值。请求集中到达、偶尔出现长事务，都会让一部分请求排队。还得结合获取连接的等待时间、数据库能承受的并发量和服务进程数来定上限。要是数据库已经忙不过来了，调大连接池反而会让更多查询一起挤进数据库。

### ⭐️ FastAPI 启动多个 worker 之后，全局变量和数据库连接池会怎样？

假设你在全局字典里保存了登录状态。本地测试，登录以后访问个人主页，一切正常。上线开了 4 个 worker，刷新几次页面，有时提示登录成功，有时又要重新登录。

**刚刚写进字典的数据，怎么一会儿有，一会儿没有？**

登录请求交给了 worker 1，登录状态存在它的字典里。下次请求可能交给 worker 2，读到的是另一个字典。写过 Java 的朋友可以想一下，同一台机器上启动了 4 个 JVM，其中一个 JVM 往静态变量里放了个对象，其他 3 个 JVM 能直接读到吗？

需要在多个进程间共享的登录状态，可以放到 Redis 等共用的存储里。数据库连接池又该怎么办呢？

FastAPI 提供了 `lifespan`，方便我们在应用启动时初始化资源，在应用关闭时做清理。[每个 Uvicorn worker 都会独立执行应用的 lifespan](https://uvicorn.dev/concepts/lifespan/)。假如每个 worker 都在启动时创建一个 Engine，那就有 4 个独立的连接池。使用先加载应用再 `fork` 的部署方式时，也要注意[别让父子进程共用已经建立好的数据库连接](https://docs.sqlalchemy.org/en/20/core/pooling.html#using-connection-pools-with-multiprocessing-or-os-fork)。

**还记得上面那个最多能借出 10 条连接的池子吗？** 假设部署了两个副本，每个副本 4 个 worker，都连同一个数据库。

![两个副本各有四个独立的连接池，每个池最多借出 10 条连接](./images/python-backend-questions/worker-pools.svg)

算下来，整个服务最多可以同时借出 `2 × 4 × (5 + 5) = 80` 条连接。如果数据库只给这个服务预留了 60 条，平时用量小，可能一直都没问题。流量高峰时，有的池子还没到自己的上限，数据库就可能拒绝新的连接了。

滚动发布时，新副本启动了，旧副本还在处理已有的请求。要是临时多出一个同样配置的副本，光这三个副本的连接上限加起来就到了 120。规划时还得给后台任务、管理工具等其他客户端留出余量。

**把数据库迁移和每天只执行一次的对账任务也放进 `lifespan`，行吗？**

这么写，8 个 worker 启动时都会尝试迁移数据库，也可能启动 8 个调度器。数据库迁移可以作为发布流程中的独立步骤执行，对账任务可以交给独立的调度服务，业务上也要考虑重复执行怎么处理。

### ⭐️ 数据库负载并不高，为什么 FastAPI 服务的连接池却耗尽了？

再看本节开头的下载接口。下载和登录共用一个异步 Engine，连接池最多能借出两条连接，配置为 `pool_size=2`、`max_overflow=0`、`pool_timeout=1`。

使用异步数据库驱动时，可以用 `async_sessionmaker` 绑定这个 Engine，得到会话工厂 `SessionFactory`。调用 `SessionFactory()` 就能创建一个 `AsyncSession`。

在 FastAPI 项目里，经常能看到下面几行代码。

```python
async def get_session():
    async with SessionFactory() as session:
        yield session
```

接口通过 `Depends(get_session)` 声明依赖。FastAPI 执行到 `yield` 时，把这个 Session 交给后面的代码使用。等到清理依赖时，再退出 `async with`，关闭 Session。即使处理请求的过程中抛出了异常，退出时也会做清理。

下载接口查完权限，直接返回 `StreamingResponse`。文件来自独立的存储服务，发送过程中不再查数据库。**既然数据已经查完，连接怎么还没归还？**

执行完一条 SELECT，结果已经读完了，**只要当前事务还没结束，Session 就可能一直占着刚才那条连接**。等事务提交或回滚，连接归还给池子。同一个 Session 后面再查数据库，还可以重新借连接。

这里查完权限后没有提交或回滚事务，Session 一直占着连接。处理函数执行到 `return StreamingResponse(...)` 就返回了，后面还得不断读取文件、发送数据，直到最后一块发完。

| 带 `yield` 的依赖                        | 正常返回时，什么时候执行清理代码   |
| ---------------------------------------- | ---------------------------------- |
| `Depends(get_session)`                   | 默认是请求级，在应用发送完响应之后 |
| `Depends(get_session, scope="function")` | 处理函数返回之后、发送响应之前     |

这里要留意 [FastAPI 的版本差异](https://fastapi.tiangolo.com/advanced/advanced-dependencies/)。从 0.118.0 起，FastAPI 恢复了响应发送后清理的行为。从 0.121.0 起，可以通过 `scope="function"` 指定函数级作用域。

下载接口用的是默认的 `Depends(get_session)`。**两个用户的文件都还没发完，两个 Session 也就都没关闭，登录请求只能等着借连接。**

![下载请求占着两条连接，登录等了 1 秒超时，文件发完后连接才归还](./images/python-backend-questions/download-timeout.svg)

图里从两个请求都查完权限开始计时。接下来的 30 秒，数据库完全可以闲着。登录请求只要在这段时间里等满 1 秒还拿不到连接，SQLAlchemy 就会抛出连接池超时异常。连查询账号的 SQL 都没机会发出去，慢查询日志里当然也找不到它。

**怎么确认是这两个请求一直没还连接？**

可以给这几个请求加上请求 ID，再记录三个时间点。

1. 应用开始申请连接。
2. 连接池触发 `checkout` 事件，连接已经借出。
3. 连接池触发 `checkin` 事件，连接归还。

从第 1 步到第 2 步，可以看到获取连接花了多久，这里面还可能包括新建连接、检查连接是否可用的时间。从第 2 步到第 3 步，才是这次连接被借走的时间。如果只监听 [SQLAlchemy 连接池事件](https://docs.sqlalchemy.org/en/20/core/events.html#sqlalchemy.events.PoolEvents.checkout)，等了 1 秒也没借到连接的那次登录，连 `checkout` 事件都不会有。获取失败的次数和耗时也要单独记录。

再看看流量降下来以后发生了什么。

- 两个文件发完，连接就都还了。连接借得太久，和借了不还要分开查。
- 请求早就结束了，也没有后台任务在用这些连接，借出数却一直不降。可以重点检查异常分支有没有漏掉清理，或者有没有把 Session 长期保存在其他对象里。
- 每次都能很快归还，高峰期仍然排队。再结合数据库负载、各个 worker 的连接池使用情况，判断是否需要调整容量。

**如果只能改下载接口，怎么改？**

只在鉴权时用数据库，可以在权限检查函数内部用 `async with` 管理 Session，查完就把后面需要的文件路径等普通数据取出来，退出上下文后再发送文件。也可以给只在处理函数里使用的会话依赖指定 `scope="function"`。别等到 Session 关闭以后，又去访问一个需要临时查数据库的 ORM 属性。

这里能提前归还连接，是因为文件来自独立的存储服务。如果响应体是从数据库游标里一批一批读出来的，你把连接提前还了，后面的数据从哪儿读呢？

**怎么测这次修改有没有用呢？**

不用真的找两个大文件。这里用 SQLite 文件数据库和异步驱动 aiosqlite 做了个对照实验。在应用进程里直接请求 FastAPI，用 `SELECT 1` 代替查权限和查账号。两个下载请求发出第一块数据后，每秒再发一块，持续 30 秒。等两个请求都发出第一块数据，马上请求登录接口。

| 下载接口的依赖作用域 | 登录前借出的连接数 | 登录时的查询                 |
| -------------------- | ------------------ | ---------------------------- |
| 默认的 `request`     | 2                  | 等了约 1 秒，获取连接超时    |
| 改成 `function`      | 0                  | 两个下载都没结束，查询已成功 |

这里观察的是连接有没有归还。以这个实验用的 [SQLite 驱动默认事务模式](https://docs.sqlalchemy.org/en/20/dialects/sqlite.html#legacy-transaction-mode-with-the-sqlite3-driver)为例，单独执行 `SELECT 1` 不会让驱动发出 `BEGIN`。即使数据库没有开启显式事务，SQLAlchemy 的 Session 仍然可以占着连接。

两个文件都发完后，再去请求登录接口，两种写法都能成功。所以，这个测试里最关键的一步是**趁两个下载还在进行时，检查第三个请求能不能拿到连接**。

回顾 [Python 基础与运行时面试题](./python-basic-questions.md)。

[回到面试题目录](../home.md#编程语言)
