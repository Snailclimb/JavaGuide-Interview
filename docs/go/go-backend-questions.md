---
title: Go 并发与后端开发面试题：Context、goroutine、Gin 与数据库
shortTitle: Go 并发与后端开发面试题
description: 精选 8 道 Go 并发与后端开发面试题。用双副本询价、图片处理和店铺接单开关练习 Context 取消、goroutine 泄漏、并发控制、Gin 中间件、连接池和 GORM 更新。
category: Go
tag:
  - Go 面试
  - 并发编程
sitemap:
  changefreq: monthly
  priority: 0.8
head:
  - - meta
    - name: keywords
      content: Go并发面试题,Context,goroutine泄漏,channel,Gin中间件,数据库连接池,GORM
---

<!-- @include: @article-header.snippet.md -->

这 8 道题选自 JavaGuide 的[Go 并发编程](https://javaguide.cn/go/go-concurrency-questions.html)和[Go 后端开发](https://javaguide.cn/go/go-backend-questions.html)。

原文示例使用 Go 1.26.4、Gin v1.11.0 和 GORM v1.31.1，部分代码省略了包名和导入语句。

## Context、goroutine 泄漏与并发控制

假设你让 AI 帮你写一段 Go 代码，同时向两个只读副本查询商品价格，调用方先收到哪份结果就用哪份。

AI 给出的方案挺简单。创建一个无缓冲的 channel，启动两个 goroutine，各查一次价格，把结果发到同一个 channel。调用方收到第一份结果就返回。

两个副本查到的都是 99 元，接口也确实返回了 99 元。**那另一个 goroutine 呢？它查完价格之后，还能正常退出吗？**

### :star: Context 有什么用？调用 cancel 就能停止 goroutine 吗？

一个请求进来，后端可能要查数据库、调用其他服务，还要启动几个 goroutine 并行处理。调用方已经取消了请求，怎么通知这些任务可以停下来了？

Go 的 [`context.Context`](https://pkg.go.dev/context#Context) 可以沿着调用链传递取消信号、截止时间和请求相关的数据。平时看到的 `ctx context.Context` 通常就是函数的第一个参数。

| 方法         | 作用                                                                            |
| ------------ | ------------------------------------------------------------------------------- |
| `Done()`     | 返回一个只读 channel，取消时会关闭。永远不会取消的 Context 可以返回 nil         |
| `Err()`      | 还没取消时返回 nil，取消后返回 `context.Canceled` 或 `context.DeadlineExceeded` |
| `Deadline()` | 返回截止时间，以及是否设置了截止时间                                            |
| `Value(key)` | 获取和当前请求相关的值                                                          |

把下面这段代码放进 `main` 函数。调用 `cancel()` 之后，为什么还要等 `exited` 关闭？

```go
ctx, cancel := context.WithCancel(context.Background())
exited := make(chan struct{})

go func() {
    defer close(exited)
    <-ctx.Done()
    fmt.Println(ctx.Err()) // context canceled
}()

cancel()
<-exited
```

这段代码里，`cancel()` 发出取消通知，`<-exited` 等待 goroutine 收尾。把最后一行删掉，`main` 有可能在打印之前就返回了。

**`cancel()` 不会强制终止 goroutine，也不会等待它退出。** 如果 goroutine 正在执行耗时计算，就需要在合适的位置检查 `ctx.Err()`。如果卡在一次网络请求里，就要让网络调用也能感知取消。

### :star: 什么是 goroutine 泄漏？只取第一个查询结果，另一个 goroutine 怎么办？

回到开头那道题。假设查询副本 B 的 goroutine 先查到了价格，但还没来得及发送，调用方就收到了副本 A 的 99 元并返回了。这时 B 这边再发结果，谁来接收呢？

两个 goroutine 各尝试发送一次，调用方只接收一次。由于 channel 没有缓冲，等两次查询都返回了，总有一个 goroutine 会卡在发送结果的那一行。

**一个 goroutine 已经没有继续工作的必要，却一直无法退出，这就是一种 goroutine 泄漏。** 如果每次请求都留下一个，服务运行得越久，等待发送的 goroutine 就越多。它们还可能一直引用着本来可以被回收的数据。

最简单的改法是给结果 channel 加缓冲。这里只有两次发送，且调用方保证会取走一个值，容量为 1 就能容纳剩下的那份结果。**如果调用方超时后可能一个都不取呢？** 这时容量为 1 就不够了。即便把容量加到 2，另一个副本也可能还在做一次已经用不上的查询。

咱们换个做法。收到第一份结果就通知另一个查询停止。如果另一个已经查完，正在等着发结果，也要给它一个退出的机会。

```go
func first(parent context.Context,
    query func(context.Context, string) (int, error),
) (int, error) {
    type result struct {
        price int
        err   error
    }
    ctx, cancel := context.WithCancel(parent)
    defer cancel()

    out := make(chan result)
    for _, replica := range []string{"A", "B"} {
        go func() {
            price, err := query(ctx, replica)
            select {
            case out <- result{price, err}:
            case <-ctx.Done():
            }
        }()
    }

    select {
    case r := <-out:
        return r.price, r.err
    case <-ctx.Done():
        return 0, ctx.Err()
    }
}
```

这里用的是 [Go 1.22 起的循环变量语义](https://go.dev/blog/loopvar-preview)。`for _, replica := range ...` 用 `:=` 声明了循环变量，每轮都有自己的一份 `replica`，两个 goroutine 分别查询 A 和 B。

还是假设调用方先收到了 A 的 99 元。`first` 返回前会执行 `cancel()`。B 那边即使已经查到了价格，正等着往 `out` 里发，也能走 `<-ctx.Done()` 这个分支退出。

![调用方只收 A 的结果。B 直接发送会一直阻塞，用 select 同时监听取消信号就可以退出](./images/first-result.svg)

**如果 B 还卡在 `query` 里面呢？** 它连发送结果的 `select` 都没执行到，这就得靠 `query` 本身支持取消了。类似的问题也会出现在流水线处理中，Go 官方的 [Pipelines and cancellation](https://go.dev/blog/pipelines) 里有更详细的例子。

题目还有个条件值得确认。上面的代码取**最先收到的结果**，其中也包括错误。如果要求取最先成功的结果，第一个副本报错时，还得等另一个副本成功、失败或者请求被取消。

### 怎么写测试，才能发现上面这个 goroutine 泄漏？

只检查 `price == 99`，有问题的写法也能通过。咱们把查询换成一个立即返回 99 的函数，用 Go 1.25 正式加入标准库的 [`testing/synctest`](https://pkg.go.dev/testing/synctest) 来测。

在 Go 1.26 的模块里新建 `first_test.go`。如果用空目录做实验，可以先执行 `go mod init example.com/first`。文件开头写上 `package first`，导入 `context`、`testing` 和 `testing/synctest`，把上面的 `first` 函数和下面的测试都放进去，执行 `go test -run TestFirst`。

```go
func TestFirst(t *testing.T) {
    synctest.Test(t, func(t *testing.T) {
        query := func(context.Context, string) (int, error) {
            return 99, nil
        }
        price, err := first(context.Background(), query)
        if err != nil || price != 99 {
            t.Fatalf("price = %d, err = %v", price, err)
        }
    })
}
```

把发送结果的整个 `select` 换成一句 `out <- result{price, err}`，再运行一次。价格检查依然能通过，但测试会报告死锁。`synctest.Test` 会等测试范围内启动的 goroutine 全部退出，第二个发送方一直在等一个已经不存在的接收方。

这个测试能复现例子里的 channel 阻塞。真正的数据库和网络请求能否及时响应取消，还要另外验证。

### :star: 如何用 channel 限制并发数？和协程池有什么区别？

假设有一万张图片需要生成缩略图，最多允许 8 张图片同时处理。可以用一个容量为 8 的 channel，发送一个空结构体表示占用一个名额，任务结束时接收一个值归还名额。

```go
func resizeAll(files []string, resize func(string)) {
    slots := make(chan struct{}, 8)
    var wg sync.WaitGroup
    for _, file := range files {
        slots <- struct{}{}
        wg.Go(func() {
            defer func() { <-slots }()
            resize(file)
        })
    }
    wg.Wait()
}
```

[Go 1.25 新增的 `WaitGroup.Go`](https://pkg.go.dev/sync#WaitGroup.Go) 会登记一个任务，启动新的 goroutine 执行传入的函数，函数返回后这个任务就完成了。这里每个任务处理一张图片，`wg.Wait()` 会等所有任务完成。

**把 `slots <- struct{}{}` 移到 goroutine 里面，效果一样吗？**

两种写法都能限制同时执行 `resize` 的任务数。不过，放在里面时，一万个 goroutine 可能都已经启动了，大部分在等名额。放在外面时，名额用完，提交任务的循环就会停下来等。

如果面试官要求手写一个简单的协程池，可以固定启动 8 个 goroutine，让它们反复从任务队列里取文件。

```go
func resizeWithPool(files []string, resize func(string)) {
    jobs := make(chan string)
    var wg sync.WaitGroup
    for range 8 {
        wg.Go(func() {
            for file := range jobs {
                resize(file)
            }
        })
    }

    for _, file := range files {
        jobs <- file
    }
    close(jobs)
    wg.Wait()
}
```

假设前 8 张图片都还在处理，**提交第 9 张图片时，谁在等？** 协程池里的 `jobs` 没有缓冲区，8 个 worker 都在忙，提交方就会卡在 `jobs <- file` 这一行。

![提交第 9 张图时，先占名额会阻塞提交方，先启动任务会阻塞新任务。协程池里，提交方等空闲 worker 接收任务](https://oss.javaguide.cn/github/javaguide/go/resize-strategies.webp)

图里的第一种和第三种写法都会阻塞提交方，区别在于**谁来处理第 9 张图片**。`resizeAll` 拿到名额后会新启动一个 goroutine，`resizeWithPool` 则把图片交给刚空闲下来的 worker。哪怕处理一万张图片，协程池用的还是这 8 个 goroutine。

上面两段代码都假设 `resize` 能安全地并发调用，并且会正常返回。

还要注意限制的范围。把上面的函数放到 HTTP 接口里，每个请求都会有自己的一组名额。10 个请求同时进来，最多可能有 80 张图片在处理。如果希望整个进程最多同时处理 8 张，就得让这些请求共用一组名额或者同一个协程池。

## Gin、连接池与 GORM

今天咱们来给一家外卖店做个接单开关。老板关掉开关后，顾客再下单，接口就要拒绝这笔订单，返回 503。

你让 AI 写了个 Gin 中间件，又让它补了个测试。关掉开关，请求 `POST /orders`，返回 503，测试通过。

**这时候去数据库里查，有没有可能多了一笔订单？**

### :star: Gin 中间件里已经 return 了，为什么还会执行后面的处理函数？

先看控制店铺接单的中间件。为了方便测试，这里注册路由时就把开关的值传进来，实际需要动态切换时，可以在处理请求时读取店铺的接单状态。

```go
func orderGate(open bool) gin.HandlerFunc {
    return func(c *gin.Context) {
        if !open {
            c.JSON(http.StatusServiceUnavailable, gin.H{"msg": "暂停接单"})
            return
        }
        c.Next()
    }
}
```

假如你是面试官，只看到了测试返回的 503，还想让对方验证什么？

我会让他在下单函数里加个计数器。下面这个测试可以直接放在同一个包的 `_test.go` 文件里，先不用连数据库。

```go
func TestOrderGate(t *testing.T) {
    calls := 0
    r := gin.New()
    r.POST("/orders", orderGate(false), func(c *gin.Context) {
        calls++
        c.Status(http.StatusCreated)
    })

    w := httptest.NewRecorder()
    req := httptest.NewRequest(http.MethodPost, "/orders", nil)
    r.ServeHTTP(w, req)

    if w.Code != http.StatusServiceUnavailable || calls != 0 {
        t.Fatalf("status=%d, calls=%d", w.Code, calls)
    }
}
```

运行结果是 `status=503, calls=1`。**下单函数执行了一次，只是响应状态码已经写出去了，后面再改成 201 也没用。**

问题出在哪儿呢？Gin 会把匹配到的中间件和处理函数组成一条调用链。看一下 Gin 的 [handleHTTPRequest](https://github.com/gin-gonic/gin/blob/v1.11.0/gin.go) 方法就知道了，匹配到路由后，Gin 自己就调用了一次 `c.Next()`。这个方法会循环执行调用链里剩下的函数。

`return` 退出了当前中间件，外层循环还会继续。把 `if !open` 里面的代码换成下面这两行，测试就能通过了。

```go
c.AbortWithStatusJSON(http.StatusServiceUnavailable, gin.H{"msg": "暂停接单"})
return
```

![同样返回 503，只用 c.JSON 时下单函数执行了 1 次，改用 c.AbortWithStatusJSON 后执行了 0 次](./images/gin-abort.svg)

两次请求的状态码都是 503，变的是 `calls`。如果只检查状态码，两种写法都能通过测试。

**[`c.Abort()`](https://pkg.go.dev/github.com/gin-gonic/gin#Context.Abort) 阻止后续处理函数执行，`return` 负责结束当前函数。** 只调用 `Abort`，写在它后面的代码照样会执行。`AbortWithStatusJSON` 顺便把状态码和 JSON 响应也写好了。

### BindJSON 和 ShouldBindJSON 有什么区别？

两者都能把 JSON 请求体绑定到 Go 变量上。区别主要在[绑定失败时怎么处理](https://gin-gonic.com/en/docs/binding/binding-and-validation/)。

- `BindJSON` 绑定失败时会中止后续处理，并直接写入错误状态码。JSON 格式有误或参数校验失败通常是 400。如果用 `http.MaxBytesReader` 限制了请求体大小，解码时返回了 `*http.MaxBytesError`，[Gin v1.11.0](https://github.com/gin-gonic/gin/blob/v1.11.0/context.go#L790-L804) 会写入 413。此时再想改成 422 就晚了。
- `ShouldBindJSON` 把错误返回给调用方，适合自己统一处理错误码和响应格式。

举个容易出错的例子。商家切换接单状态时，前端必须传 `open`，传 `true` 表示接单，传 `false` 表示暂停接单。下面这个字段定义有问题吗？

```go
type Settings struct {
    Open bool `json:"open" binding:"required"`
}
```

用 `{"open":false}` 请求一下就知道了，校验过不了。对于 `bool` 类型，`false` 是零值，通不过这里的 `required` 校验。

把字段类型换成 `*bool`，标签不变。每次请求都用一个新的 `Settings` 变量接收数据，就可以区分下面几种情况了。

| 请求体                  | Open 的值         | 校验结果 |
| ----------------------- | ----------------- | -------- |
| `{}` 或 `{"open":null}` | nil               | 失败     |
| `{"open":false}`        | 指向 false 的指针 | 通过     |
| `{"open":true}`         | 指向 true 的指针  | 通过     |

### :star: GORM 更新成功了，为什么数据库里的 true 没改成 false？

接着看商家暂停接单的请求。前端传了 `{"open":false}`，Gin 校验通过后，咱们要把这个 `false` 写进数据库。假设店铺表只有 `id` 和 `open` 两列，1 号店目前正在接单。

```go
type Shop struct {
    ID   int64
    Open bool
}

func updateShop(db *gorm.DB) error {
    return db.Model(&Shop{}).Where("id = ?", 1).
        Updates(Shop{Open: false}).Error
}
```

用 GORM 的传统 API 调用 [`Updates`](https://gorm.io/docs/update.html) 时，如果传入结构体，默认只更新非零值字段。`false` 被跳过了，剩下的 `ID` 也是零值，最后就没有需要更新的字段了。

下面三种写法都用同一个模型，分别在 SQLite 中把 1 号店初始化为接单状态，再执行一次更新。

| 更新方式                                    | Error | RowsAffected | 重新查到的 open |
| ------------------------------------------- | ----- | -----------: | --------------- |
| `Updates(Shop{Open: false})`                | nil   |            0 | true            |
| `Select("Open").Updates(Shop{Open: false})` | nil   |            1 | false           |
| `Updates(map[string]any{"open": false})`    | nil   |            1 | false           |

只改一个字段，直接用 `Update("open", false)` 也可以。使用 map 更新多个字段时，在服务端明确列出允许修改的字段，别把请求里的所有键值直接交给 GORM。

**`RowsAffected == 0` 一定代表记录不存在吗？** 这个例子就能说明问题。还要结合实际生成的 SQL、更新条件以及数据库驱动对受影响行数的定义来判断。

### :star: SQL 只执行了 5 ms，为什么 Go 里查一次数据库要 500 ms？

这里用 Go 标准库 `database/sql` 来查订单。`sql.Open` 返回的 `*sql.DB` 管理着一个[数据库连接池](https://go.dev/doc/database/manage-connections)，可以被多个 goroutine 共享。

从调用 `db.QueryContext` 到读完结果，中间还要从池里取连接、收发数据、把结果读到 Go 变量里。数据库记录的 SQL 执行时间只占其中一部分。

举个例子，连接池上限（`MaxOpenConnections`）是 20。咱们隔一分钟取两次 [`db.Stats()`](https://pkg.go.dev/database/sql#DBStats)，假设拿到下面这组数据。

![连接池从空闲 2 条变成全部占用，一分钟里累计等待时长增加 40 秒，等待次数增加 100 次](./images/db-pool-wait.svg)

10 点整有 18 条连接在使用（`InUse`），还空闲 2 条（`Idle`）。一分钟后 20 条都在使用，第 21 个请求就得等了。光看这两个时刻的连接数，没法知道这一分钟里一共等了多久。

再看右边两个累计值。`WaitDuration` 增加了 40 秒，`WaitCount` 增加了 100 次，平均每次等待约 **400 ms**。

**刚才那次耗时 500 ms 的查询，光等连接就用了 400 ms 吗？** 不能这么算。这是整个连接池的统计，跨越采样时间的等待也会影响计算。想定位具体请求，可以给获取连接、执行查询、读取结果分别计时。比如在排查时用 `db.Conn(ctx)` 单独测获取连接的耗时，后续用拿到的 `conn` 查询，用完调用 `conn.Close()` 归还连接。

如果等待数持续上涨，先看看慢查询、长事务和没关掉的结果集。直接把连接上限翻倍，可能只是让更多请求一起到数据库里排队。

回顾 [Go 基础与运行时面试题](./go-basic-questions.md)。

[回到面试题目录](../home.md#编程语言)
