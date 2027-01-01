---
title: Go 基础与运行时面试题：切片、map、接口、GMP 与 GC
shortTitle: Go 基础与运行时面试题
description: 精选 8 道 Go 基础与运行时面试题。从切片传参、append 覆盖和并发写 map，讲到 nil 接口、GMP 调度、逃逸分析与垃圾回收，附代码和配图。
category: Go
tag:
  - Go 面试
  - 语言基础
sitemap:
  changefreq: monthly
  priority: 0.8
head:
  - - meta
    - name: keywords
      content: Go基础面试题,Golang面试,切片,并发写map,nil接口,GMP,逃逸分析,垃圾回收
---

<!-- @include: @article-header.snippet.md -->

这 8 道题选自 JavaGuide 的[Go 基础](https://javaguide.cn/go/go-basic-questions.html)和[Go 运行时](https://javaguide.cn/go/go-runtime-questions.html)。

原文示例使用 Go 1.26.4（darwin/arm64），部分代码省略了包名和导入语句。调度策略、内存分配和垃圾回收的实现细节也以这个版本为准。

## 切片、map 与接口

假设你让 AI 取出切片 `a` 的前两个元素，再追加一个 30，要求不能改动原切片。AI 给出的代码只有一行，`b := append(a[:2], 30)`。

拿 `a := []int{1, 2}` 一测，没问题。换成 `a := []int{1, 2, 3}`，`b` 的结果还是预期的 `[1 2 30]`。不过，你再打印一下 `a`，**第三个元素还是 3 吗？**

### Go 是值传递还是引用传递？为什么函数里能修改切片？

**Go 只有值传递。** 调用函数时，实参的值会复制给形参。哪怕传的是指针，复制的也是指针的值。两个指针可以指向同一个变量。

可以把切片理解成一段对底层数组的描述，它记录了三个信息。

- **指向底层数组的指针**，指向切片在数组中的起始位置。
- **长度（len）**，当前切片有多少个元素。
- **容量（cap）**，从起始位置开始，切片最多能扩展到多长而无须更换底层数组。

把切片传给函数时，复制的就是这三项信息，底层数组仍然是同一个。回到开头那道题，咱们把 `append` 放到函数里，再加一行修改第一个元素的代码，看看函数外面能看到哪些变化。

```go
func change(s []int) {
    s[0] = 10
    s = append(s, 30)
    fmt.Println(s) // [10 2 30]
}

func main() {
    a := []int{1, 2, 3}
    b := a[:2]
    change(b)
    fmt.Println(b) // [10 2]
    fmt.Println(a) // [10 2 30]
}
```

函数刚开始执行时，`s` 和 `b` 的长度都是 2，容量都是 3。它们和 `a` 共用一个底层数组，`s[0] = 10` 的结果自然都能看到。追加 30 时，容量也够用，原来的 3 就被覆盖了。

**那为什么打印 `a` 能看到 30，打印 `b` 却看不到？**

![追加 30 后，形参 s 的长度变为 3，调用方 b 的长度仍是 2，二者共享底层数组](./images/slice-pass-by-value.svg)

`append` 返回的切片长度是 3，接收它的只有形参 `s`。`b` 的长度仍然是 2，试着打印一下 `b[:3]`，就能看到 30 了。

如果希望调用方也拿到追加后的切片，通常会让函数返回这个切片，调用方再用 `b` 接收。

### :star: append 一定会修改原来的底层数组吗？

把上面例子中的 `b := a[:2]` 改成 `b := a[:2:2]`，其他代码一行都不用动。这次 `a` 的内容会是什么？

答案是 `[10 2 3]`。第一个元素变了，第三个元素没变。

[完整切片表达式](https://go.dev/ref/spec#Slice_expressions) `a[low:high:max]` 可以限制切片的容量，长度为 `high-low`，容量为 `max-low`。`a[:2:2]` 的长度和容量都是 2。

执行 `s[0] = 10` 时，`s` 还和 `a` 共用底层数组。等到追加 30 时，容量不够了，`append` 才会分配新的底层数组，把 10 和 2 复制过去，再写入 30。

**把容量限制到当前长度，能避免追加元素时覆盖后面的数据，但不能阻止修改已有元素。**

现在去掉 `s[0] = 10`，只看追加元素对原切片的影响。两次都从 `a := []int{1, 2, 3}` 开始，分别试试 `b := append(a[:2], 30)` 和 `b := append(a[:2:2], 30)`。

![直接追加会把 a 中的 3 覆盖为 30，限制容量后再追加会分配新数组，保留原来的 3](./images/append-capacity.svg)

只检查 `b` 是不是 `[1 2 30]`，两种写法都能通过。再检查一下 `a` 的第三个元素是不是 3，就只有第二种写法能通过了。

**那两个 goroutine 分别对 `a[:2]` 追加一个元素，安全吗？** 还是拿 `a := []int{1, 2, 3}` 来说，两边都会往 `a[2]` 写数据，并发写就会发生数据竞争。如果提前分配好切片，让每个 goroutine 只读写自己负责的下标，就可以分开填充数据。

### :star: 两个 goroutine 写同一个 map 的不同 key，安全吗？

**不安全，两个 key 不同也一样。** [得物的一场 Go 面试](https://www.nowcoder.com/feed/main/detail/a53abaf07dfa43e289322d5dc0e5fdf9)还追问了一句，如果刚好不用扩容呢？

假设有两个 goroutine 分别给同一个 `map` 新增商品 A 和商品 B 的库存。即便两份库存数据写在不同的位置，也都要更新这个 `map` 的元素个数。光是更新同一个计数就可能发生数据竞争，和有没有触发扩容无关。

**如果 A 和 B 都已经存在，只改库存，连元素个数都不变呢？** 还是不安全。以 Go 1.26 的 [`map` 实现](https://go.dev/src/internal/runtime/maps/map.go)为例，更新已有的 key 也会读写同一个 `writing` 标志。它能帮运行时发现部分并发写入，不能替代锁。

普通 `map` 初始化好并安全地交给其他 goroutine 之后，[多个 goroutine 可以同时读](https://go.dev/doc/faq#atomic_maps)。如果有并发读写或者并发写入，就需要同步。运行时有可能直接报 `fatal error: concurrent map writes`，没有报错也不能证明程序安全。

常用的做法是用互斥锁保护 `map`。比如库存扣减，检查库存和修改库存要放在同一个临界区里。

```go
type Inventory struct {
    mu    sync.Mutex
    stock map[string]int
}

func (s *Inventory) BuyOne(id string) bool {
    s.mu.Lock()
    defer s.mu.Unlock()

    if s.stock[id] <= 0 {
        return false
    }
    s.stock[id]--
    return true
}
```

**读取和修改各加一次锁行不行？** 假设只剩一件商品，两个人先后查到的库存都为 1，两次检查就都通过了。即使每次访问 `map` 都加了锁，依然可能超卖。其他访问 `stock` 的代码也要遵守同一套加锁规则。这把锁只能保护当前进程中的这份库存。

### :star: 返回了一个 nil 指针，为什么 err != nil？

下面这段代码中，`check` 函数没有检查出任何错误，最后打印的结果是什么？

```go
type OrderError struct {
    ID int
}

func (e *OrderError) Error() string {
    return fmt.Sprintf("订单 %d 不存在", e.ID)
}

func check() error {
    var err *OrderError
    return err
}

func main() {
    err := check()
    fmt.Printf("%T %v\n", err, err == nil)
}
```

输出结果是 `*main.OrderError false`。

理解这道题，得分清楚**接口的动态类型和动态值**。`check` 中的局部变量 `err` 是一个值为 nil 的 `*OrderError` 指针。函数返回时，需要把这个指针赋给 `error` 接口。

| 返回语句     | 接口的动态类型 | 动态值   | 调用方判断 `err == nil` |
| ------------ | -------------- | -------- | ----------------------- |
| `return err` | `*OrderError`  | nil 指针 | false                   |
| `return nil` | 无             | 无       | true                    |

只有动态类型和动态值都没有时，[接口才等于 nil](https://go.dev/doc/faq#nil_error)。所以函数返回类型为 `error` 时，确认没有错误就直接 `return nil`。

## 调度、逃逸分析与垃圾回收

假设咱们要批量下载 100 张电子回单，银行那边要求，同一时间最多只能有 4 个下载请求。

你让 AI 帮忙改一下代码。它在程序开头加了一行 `runtime.GOMAXPROCS(4)`，后面还是每张回单启动一个 goroutine 去下载。

**前 4 个请求都发出去了，银行还没返回数据。第 5 个请求能发出去吗？**

能。前面 4 个 goroutine 等响应的时候，其他 goroutine 可以接着发请求。要弄清楚这行代码到底限制了什么，得先看看 Go 是怎么调度 goroutine 的。

官网的源码会随版本更新，想对照本机的实现，可以运行 `go env GOROOT`，到输出目录下的 `src/runtime` 里找对应文件。

### G、M、P 分别是什么？为什么要有 P？

执行 `go download(id)`，Go 运行时要安排一个线程来执行 `download`。这里涉及[调度器的三个核心数据结构](https://go.dev/src/runtime/HACKING.md)。

| 名称           | 代表什么                   | 和这次下载有什么关系                                            |
| -------------- | -------------------------- | --------------------------------------------------------------- |
| G（Goroutine） | 一个 goroutine             | 记录执行到哪里了、栈在哪里、当前是在运行还是等待                |
| M（Machine）   | 一个操作系统线程           | 真正执行下载代码的线程                                          |
| P（Processor） | 执行用户 Go 代码所需的资源 | 包含本地运行队列、内存分配缓存等，M 拿到 P 才能执行用户 Go 代码 |

假设把 100 个下载任务都放在同一个队列里，再用一把锁保护这个队列。线程越多，取放任务时就越容易发生锁竞争。给每个 P 分一个本地队列，大部分时候线程只需要操作当前 P 的队列。

![M 持有 P 执行下载任务 G1，G2 和 G3 还在 P 的本地队列里等着](https://oss.javaguide.cn/github/javaguide/go/gmp-download.webp)

**那把队列直接放到 M 上不就行了吗？** 假如图里的 M 执行 G1 时卡在了系统调用里，排在后面的 G2 和 G3 怎么办？

把队列放在 P 上，运行时就可以把这个 P 交给另一个 M，G2 和 G3 不用等原来的线程回来。内存分配缓存 `mcache` 也放在 P 上。这样即使线程数增加，也只需要维护 `GOMAXPROCS` 份这样的资源。

### :star: GOMAXPROCS 设为 1，多个 goroutine 还能并发执行吗？

可以。**`GOMAXPROCS` 决定 P 的数量，限制同一时刻能并行执行用户 Go 代码的线程数。** 已经发出去、还在等响应的请求有多少个，它管不着。

做个小实验。咱们用发送编号表示请求已经发出，用等待 `finish` 模拟等银行返回数据。只有收齐了 5 个编号，才允许这些下载结束。

```go
package main

import (
    "fmt"
    "runtime"
    "sync"
)

func main() {
    runtime.GOMAXPROCS(1)
    started := make(chan int)
    finish := make(chan struct{})
    var wg sync.WaitGroup
    for i := 1; i <= 5; i++ {
        wg.Go(func() {
            started <- i
            <-finish
        })
    }
    for range 5 {
        fmt.Println("开始下载", <-started)
    }
    fmt.Println("允许结束")
    close(finish)
    wg.Wait()
}
```

这里用到了 Go 1.25 新增的 `WaitGroup.Go`。一次运行的结果如下。

```text
开始下载 5
开始下载 1
开始下载 2
开始下载 3
开始下载 4
允许结束
```

编号的顺序可能会变。打印“允许结束”的那一刻，有几个任务已经开始了？又有几个任务结束了？

![只有一个 P，关闭 finish 前，5 个下载任务都已开始，尚无任务结束](./images/gomaxprocs-downloads.svg)

主 goroutine 已经收齐了 5 个编号，说明 5 个任务都开始了。可这时还没执行 `close(finish)`，谁也过不了 `<-finish` 这一行。

那怎么把同时下载的回单限制在 4 张以内呢？假设只有这一个进程负责下载，可以让 4 个 goroutine 从同一个任务队列取回单编号，每个 goroutine 下载完一张再取下一张。具体写法可以看[用 channel 实现协程池的例子](./go-backend-questions.md#如何用-channel-限制并发数-和协程池有什么区别)。如果启动了 3 个服务实例，每个实例都按这个办法限制为 4 个，银行那边就可能同时收到 12 个请求。

### :star: 什么是逃逸分析？返回局部变量的地址一定会分配堆内存吗？

函数返回后，调用方还能用它返回的指针。假如指针指向的对象放在已经失效的栈帧里，再去读就有问题了。[逃逸分析](https://go.dev/src/cmd/compile/internal/escape/escape.go)是编译器在编译时做的分析，用来判断对象的指针会流向哪里，能不能安全地把对象放在栈上。

下面两处都调用了 `newReceipt()`，一处只取回单号，另一处把指针保存到了全局变量里。大家猜一下，每次调用分别会在堆上分配几次内存？

```go
package main

import (
    "fmt"
    "testing"
)

type Receipt struct {
    ID   int64
    Size int64
}

func newReceipt() *Receipt {
    return &Receipt{ID: 42}
}

var id int64
var saved *Receipt

func main() {
    read := testing.AllocsPerRun(1000, func() {
        id = newReceipt().ID
    })
    keep := testing.AllocsPerRun(1000, func() {
        saved = newReceipt()
    })
    fmt.Println(read, keep)
}
```

保存为 `escape.go`，用 [`testing.AllocsPerRun`](https://pkg.go.dev/testing#AllocsPerRun) 统计每次执行匿名函数的平均分配次数。

```shell
go run escape.go
go run -gcflags=-l escape.go
```

第一条命令输出 `0 1`，第二条输出 `1 1`。只改了一个编译参数，为什么第一处就多了一次分配？

默认编译时，编译器把 `newReceipt` 的函数体直接展开到了调用处，这叫**内联**。第一处只用到了字段 `ID`，连整个结构体都可以省掉。第二处的指针保存在全局变量里，函数返回以后仍然能通过 `saved` 访问对象，所以发生了堆分配。

加上 `-l` 关闭内联，单独编译的 `newReceipt` 得把指针交给调用方，这个例子里两处调用就都产生了一次堆分配。

还可以运行 `go run -gcflags=-m escape.go` 看编译器的分析结果。你会同时看到 `&Receipt{...} escapes to heap` 和 `&Receipt{...} does not escape`。**看清楚每条信息对应的行号**，函数定义处和内联后的调用处可能有不同的结论。

### :star: Go 的 GC 会暂停整个程序吗？为什么停顿很短，接口也可能变慢？

会。Go 1.26 的垃圾回收器采用并发标记清扫，堆对象不分代，也不通过搬移存活对象来整理空间。即便标记和清扫的大部分工作可以和业务代码同时进行，仍然有需要暂停所有用户 Go 代码的阶段，也就是常说的 **STW（Stop The World）**。

一次正常的 GC 周期开始时，运行时会短暂停下来，收尾上一轮的清扫工作，开启写屏障并准备标记任务。随后恢复业务代码，并发标记存活对象。标记结束时还会再暂停一次，完成标记收尾，关闭写屏障，之后的清扫可以和业务代码并发进行。

回到回单下载服务。假设一批请求同时返回，每个请求都要给文件内容分配内存，后台 GC 来不及完成标记，怎么办？

运行时可以让申请内存的 goroutine 帮忙做一部分标记工作，这叫 **GC Assist**。

![两次 STW 之间，G1 可能要协助标记，G2 仍可继续执行业务代码](./images/gc-assist.svg)

图里的 G1 和 G2 都经历了两次 STW。可在两次停顿之间，G2 能继续执行业务代码，G1 却得先帮 GC 干一会儿活，才能接着下载回单。只看全局停顿时间，就会漏掉 G1 多花的这段时间。

接着看 [Go 并发与后端开发面试题](./go-backend-questions.md)。

[回到面试题目录](../home.md#编程语言)
