---
title: Python 基础与运行时面试题：对象、装饰器、生成器与内存管理
shortTitle: Python 基础与运行时面试题
description: 精选 7 道 Python 基础与运行时面试题。结合客服聊天记录混用和权限缓存占用内存的案例，复习浅拷贝、装饰器、生成器、引用计数与循环垃圾回收。
category: Python
tag:
  - Python 面试
  - 语言基础
sitemap:
  changefreq: monthly
  priority: 0.8
head:
  - - meta
    - name: keywords
      content: Python面试题,Python基础,浅拷贝,装饰器,生成器,CPython,引用计数,垃圾回收
---

<!-- @include: @article-header.snippet.md -->

这 7 道题选自 JavaGuide 的[Python 基础](https://javaguide.cn/python/python-basic-questions.html)和[Python 运行时](https://javaguide.cn/python/python-runtime-questions.html)。

原文示例使用 64 位 CPython 3.14.6。涉及引用计数、垃圾回收和内存分配的实现细节，以这个版本默认开启 GIL 的构建为准。

## 对象、拷贝、装饰器与生成器

假设你让 AI 给智能客服写个函数，要求每次请求只带上当前用户的问题。请求模板是 `template = {"messages": []}`。AI 先用 `template.copy()` 复制一份字典，再往新字典的 `messages` 列表里追加一条消息。

用户 A 发来一句“查物流”，你检查了一下返回的字典 `a`，`a["messages"]` 里只有“查物流”，测试通过。接着，用户 B 发来一句“申请退货”，函数又返回了一个新字典 `b`。

先别急着看 `b`。**这时候再打印一下 `a["messages"]`，里面有几条消息？**

### ⭐️ 可变对象和不可变对象有什么区别？

区分两者，就看**对象创建之后，能不能在原对象上修改它的值**。

- **可变对象**常见的有列表（`list`）、字典（`dict`）和集合（`set`）。
- **不可变对象**常见的有整数（`int`）、浮点数（`float`）、字符串（`str`）和元组（`tuple`）。

假设 `a = [1, 2]`，执行 `b = a`，再执行 `b += [3]`，这时候 `a` 里有几个元素？如果把列表换成字符串，拼接后 `a` 的内容也会变吗？

![执行 b = a 后对 b 使用 +=，列表 a 和 b 都能读到新增的 3，字符串 a 仍是 Java，b 变成 JavaGuide](./images/python-basic-questions/plus-assign.svg)

同样是 `+=`，列表直接在原列表上追加元素。字符串的内容不能原地修改，拼接后 `b` 指向了另一个字符串。

**怎么判断两个变量指向的是不是同一个对象？**

用 `is`。比如，分别执行 `a = [1, 2]` 和 `b = [1, 2]`，`a == b` 为 `True`，两个列表的内容相同。要是问 `a is b` 呢？结果是 `False`，这里创建了两个列表。判断一个对象是不是 `None`，通常写成 `obj is None`。

**Python 函数的参数是怎么传递的？**

Python 官方 FAQ 把这种方式称为[通过赋值传递参数](https://docs.python.org/zh-cn/3.14/faq/programming.html#how-do-i-write-a-function-with-output-parameters-call-by-reference)。调用函数时，形参和调用方传进来的实参指向同一个对象。

比如，把购物车列表传给一个函数，形参叫 `items`。在函数里执行 `items.clear()`，调用方的购物车也空了。改成 `items = []`，只是让函数里的 `items` 指向一个新的空列表，原来的购物车里该有几件商品还是几件。

学过 Java 的朋友可以对照[为什么 Java 只有值传递？](https://javaguide.cn/java/basis/why-there-only-value-passing-in-java.html)里传递数组的例子来理解。

**为什么不建议用空列表作为函数的默认参数？**

假设有个函数 `add_item(item, items=[])`，每次把商品追加到 `items` 里再返回。第一次调用 `add_item("汉堡")`，第二次调用 `add_item("薯条")`。怎么第二次点的只有薯条，返回的列表里还有汉堡？

![两次调用 add_item 都省略了 items，第二次点薯条时，第一次点的汉堡还在同一个列表里](https://oss.javaguide.cn/github/javaguide/python/mutable-cart-default.webp)

因为[默认参数的值](https://docs.python.org/zh-cn/3.14/tutorial/controlflow.html#default-argument-values)在执行函数定义时就已经求出来了。两次调用都没传 `items`，用的自然是同一个列表。

如果希望每次省略参数时都得到一个新列表，可以把默认值设为 `None`，在函数里判断 `if items is None`，再创建空列表。这里别随手写成 `if not items`，否则调用方特意传进来的空列表也会被换掉。

### ⭐️ 赋值、浅拷贝和深拷贝有什么区别？

以一个包含列表的字典为例。

- **赋值**（`b = a`）让两个变量指向同一个字典。
- **浅拷贝**（`b = a.copy()`）创建一个新字典，里面的列表还是原来的列表。
- **深拷贝**（`b = copy.deepcopy(a)`）递归地拷贝对象。这里的字典和里面的列表都会有各自的副本。

回到文章开头那个智能客服的例子。下面两行 `print` 分别会输出什么？

```python
template = {"messages": []}

def build_request(question):
    body = template.copy()
    body["messages"].append(question)
    return body

a = build_request("查物流")
b = build_request("申请退货")
print(a is b, a["messages"] is b["messages"])
print(a["messages"])
```

第一行输出 `False True`。两次调用返回了不同的字典，字典里的 `messages` 却指向同一个列表。

所以，第二行输出的是 `['查物流', '申请退货']`。再看一下模板，里面也多了这两条消息。

![两次浅拷贝生成了两个新字典，三个字典的 messages 都指向同一个列表](./images/python-basic-questions/shallow-copy.svg)

**给 `build_request()` 加把锁能解决这个问题吗？**

解决不了。上面的代码本来就是先处理完 A 的请求，再处理 B 的请求。只要 B 往这个列表里追加消息，A 就能看到。

这个例子中，每个请求只需要一条新消息。把追加消息的那行改成 `body["messages"] = [question]` 就行了。新列表只赋给了当前字典的 `messages`，模板里的列表不会变。

**如果模板里原本就有一条系统消息呢？**

要保留它，可以用 `body["messages"] = [*template["messages"], question]` 创建新列表。和列表切片 `messages[:]` 一样，这种写法也只拷贝一层。假如每条消息又是一个字典，后面还要修改系统消息的内容，就得把要修改的字典也拷贝一份。

用 [`copy.deepcopy()`](https://docs.python.org/zh-cn/3.14/library/copy.html) 也能解决这里的共享问题。不过，如果请求模板里还有很多只读的配置，每次请求都把这些配置递归拷贝一遍就没必要了。

如果模板里的 `messages` 初始为空，**怎么写测试才能发现这个问题？** 我会等两次调用都结束，再检查 A 的列表里只有“查物流”，B 的列表里只有“申请退货”，模板里的列表仍然为空。只在第一次调用结束时检查 A，当然看不到后来追加的消息。

### ⭐️ Python 装饰器是什么？它是怎么实现的？

假设有十几个接口都要统计执行耗时，你会怎么做？写过 Spring 的朋友应该很容易想到用 AOP，在方法执行前后加上计时代码。Python 中可以用**装饰器**（Decorator）来实现。

Python 中的函数也是对象，可以作为参数传给另一个函数，也可以作为返回值返回。一个常见的函数装饰器接收原函数，返回一个包装函数，在包装函数里给原函数增加额外的功能。

下面这个装饰器可以统计普通同步函数的执行耗时。

```python
from functools import wraps
from time import perf_counter

def timed(func):
    @wraps(func)
    def wrapper(*args, **kwargs):
        start = perf_counter()
        try:
            return func(*args, **kwargs)
        finally:
            print(f"{func.__name__} 耗时 {perf_counter() - start:.6f} 秒")
    return wrapper
```

想看看效果，可以接着执行 `total = timed(sum)`，再调用 `total([1, 2, 3])`。除了打印耗时，还能拿到原来的求和结果 `6`。

用在查询订单的函数上，只需要在 `get_order` 的函数定义上方加上 `@timed`，效果相当于定义完函数后执行了 `get_order = timed(get_order)`。这里有两次函数调用容易混淆。

1. **定义函数时**，Python 调用 `timed`，传入原来的 `get_order`，把返回的 `wrapper` 绑定到名字 `get_order` 上。这时候还没开始查订单。
2. **调用 `get_order(1001, timeout=3)` 时**，实际执行的是 `wrapper`。它记下开始时间，把参数传给原函数，最后打印耗时。

这里的 `*args` 和 `**kwargs` 在定义 `wrapper` 时收集参数，在调用原函数时解包。比如这次查订单，`args` 是 `(1001,)`，`kwargs` 是 `{"timeout": 3}`。

**`timed` 都已经执行完了，为什么 `wrapper` 还能调用里面的 `func`？**

这里用到了**闭包**（Closure）。内部函数 `wrapper` 用到了外层函数的变量 `func`。即使外层函数已经返回，`wrapper` 仍然可以访问这个变量。给查询订单和查询物流两个函数分别加上 `@timed`，两次调用 `timed` 返回的包装函数各自保留了对应的 `func`。

再回头看这个装饰器，有两处代码值得注意。

- `return func(*args, **kwargs)` 里的 `return` 不能漏。漏掉以后，订单照样能查到，日志也会打印耗时，调用方拿到的却是 `None`。
- [`@wraps(func)`](https://docs.python.org/zh-cn/3.14/library/functools.html#functools.wraps) 会把原函数的名称、文档字符串等信息复制到包装函数上，还会通过 `__wrapped__` 属性保留对原函数的引用。去掉这个装饰器再打印 `get_order.__name__`，看到的就是 `wrapper`。

**一个函数上有多个装饰器，按什么顺序执行？**

假设上面一行是 `@timed`，下面一行是 `@cache`（来自 `functools` 模块），相当于 `get_order = timed(cache(get_order))`。调用时先计时，再查缓存，命中缓存也会打印耗时。把两行交换一下，缓存命中后就直接返回了，连计时的代码都不会执行。

![同样命中缓存，@timed 写在 @cache 上方会打印耗时，交换顺序后跳过计时](https://oss.javaguide.cn/github/javaguide/python/decorator-cache-hit.webp)

还有个问题，**如果把这个装饰器用到 `async def` 定义的协程函数上，测出来的时间准确吗？**

测不到实际查询耗时。调用协程函数会先返回一个协程对象，`wrapper` 打印耗时的时候，查询还没开始。要统计这次查询的耗时，包装函数也要改成 `async def`，并在计时范围内执行 `return await func(*args, **kwargs)`。

### ⭐️ 可迭代对象、迭代器和生成器有什么区别？

同一个列表用 `for` 循环遍历两次，两次都能拿到里面的元素。把列表换成生成器，第一次能拿到数据，第二次怎么就没了？

先来看看 `for` 循环是怎么工作的。

1. 调用 `iter()` 从**可迭代对象**（Iterable）获取一个**迭代器**（Iterator）。
2. 反复调用 `next()` 从迭代器取出下一个元素。迭代器会记住当前遍历到了哪里。
3. 没有更多元素时，迭代器抛出 `StopIteration` 异常，`for` 循环捕获这个异常后结束遍历。

列表是可迭代对象，每次对它调用 `iter()` 都能拿到一个新的列表迭代器。迭代器本身也可以迭代，不过对它调用 `iter()`，返回的是它自己。

**生成器（Generator）是一种特殊的迭代器。** 自己写一个迭代器，通常要实现 `__iter__()` 和 `__next__()`，还得自己记录遍历到了哪里。用[生成器函数](https://docs.python.org/zh-cn/3.14/tutorial/classes.html#generators)就省事多了，只需要在普通的 `def` 函数里用 `yield` 逐个给出元素。

```python
def order_ids():
    yield 1001
    yield 1002

ids = order_ids()
print(next(ids))  # 1001
print(list(ids))  # [1002]
print(list(ids))  # []
```

**`yield` 和 `return` 有什么区别？**

普通函数执行到 `return` 就把结果返回给调用方，函数随之结束。生成器函数执行到 `yield` 时会交出一个值，保留局部变量和执行位置，下次取值时还能接着往下执行。在生成器函数里写 `return` 则表示迭代结束。

调用 `order_ids()` 时，拿到的是生成器对象，函数体还没执行。第一次调用 `next(ids)`，生成器执行到 `yield 1001` 就暂停了。接下来的 `list(ids)` 先取到 `1002`，再取一次，发现函数已经执行完了。此时再调用 `list(ids)`，就只能得到一个空列表。

![第一次取走订单号 1001，第一次转成列表只剩 1002，再次转换得到空列表](./images/python-basic-questions/generator-consumption.svg)

这也解释了为什么有时候**只是加了一行日志，后面的业务代码就读不到数据了**。为了看看查到了哪些订单，你在遍历之前打印了 `list(ids)`。打印出来的数据没问题，可这一步已经把生成器里的数据取完了。想记录每笔订单，可以在原来的循环里顺手记一条日志。

**列表推导式和生成器表达式有什么区别？用生成器一定省内存吗？**

比如要从日志文件中过滤出包含 `ERROR` 的行。`[line for line in f if "ERROR" in line]` 会把符合条件的行全部放进一个列表。把方括号换成圆括号，就得到了生成器表达式，遍历时才会逐行查找。

如果只想找第一条错误日志，找到就可以停下来，后面的内容都不用读。要是先用 `f.readlines()` 把整个文件读进内存，再套一层生成器，读文件时占用的那部分内存可就省不下来了。

## 引用计数、循环引用与内存泄漏

假设每次请求都会创建一个新的查询对象，这个对象里存着 1 MiB 的请求数据。它有个方法 `allowed(self, user_id)`，根据用户 ID 判断用户有没有权限，返回 `True` 或者 `False`。

你想减少重复查询，让 AI 帮忙加个缓存。AI 只加了一行 `@lru_cache(maxsize=128)`。

拿同一个用户 ID 连续请求 1000 次，每次返回的结果都对。你估计一下，**这 1000 次请求，缓存命中了多少次？**

再多问一句。请求都处理完了，缓存的返回值也只是 `True` 或者 `False`，**那 1000 份请求数据，还有多少份留在内存里？**

### ⭐️ Python 的引用计数是怎么工作的？执行 del 就会释放内存吗？

假设你刚查到一笔订单，用变量 `order` 指向这个订单对象。为了避免重复查询，又把它放进了缓存，执行了 `cache[1001] = order`。

这时候执行 `del order`，还能通过 `cache[1001]` 拿到这笔订单吗？

当然可以。**`del order` 删除了名字 `order` 和订单对象之间的绑定，缓存里还保留着对订单对象的引用。**

上面这种会让对象继续存活的引用，叫作**强引用**。在默认开启 GIL 的 CPython 中，普通对象多了一个强引用，引用计数就会增加，少了一个强引用，引用计数就会减少。假设订单对象只有上面提到的两个引用，咱们顺着代码看一遍。

| 操作                  | 引用计数的变化                 |
| --------------------- | ------------------------------ |
| `order = Order()`     | 只有 `order` 引用它，计数为 1  |
| `cache[1001] = order` | 缓存也引用了它，计数增至 2     |
| `del order`           | 只剩缓存引用它，计数降到 1     |
| `del cache[1001]`     | 最后一个引用也没了，计数降到 0 |

普通对象的引用计数降到 0 时，CPython 通常就会立即开始销毁它，无须等下一次循环垃圾回收。

**把 `del order` 换成 `order = None` 呢？**

同样会去掉 `order` 对原来那个订单对象的引用。区别在于，`order` 这个名字还在，只是现在指向了 `None`。如果执行的是 `del order`，后面再直接使用这个名字，又找不到其他同名绑定，就会报错。

**为什么我用 `sys.getrefcount(order)` 查出的引用计数多了 1？**

假设 `Order` 是个普通类。在脚本的模块顶层执行 `order = Order()`，紧接着打印 [`sys.getrefcount(order)`](https://docs.python.org/zh-cn/3.14/library/sys.html#sys.getrefcount)，我这里得到的是 2。把对象作为参数传进去时，临时多了一个引用。

有意思的是，把这两行原样搬到函数里，让 `order` 成为局部变量，再调用这个函数，结果却是 1。用 [`dis` 模块](https://docs.python.org/zh-cn/3.14/library/dis.html) 查看这个函数的字节码，可以看到 CPython 3.14.6 在这里用的是 [`LOAD_FAST_BORROW`](https://docs.python.org/zh-cn/3.14/library/dis.html#opcode-LOAD_FAST_BORROW)，读取局部变量时可以借用已有的引用，无须给对象的引用计数加 1。

所以，不能简单地把读数减 1，当成程序里对这个对象的引用数。交互式环境也可能保留上一次计算的结果。还有一些对象是 CPython 的永生对象（Immortal Object），引用计数很大，没法据此判断有多少地方在用它。

假设一个服务批量处理了 100 万笔订单，处理完之后清空了列表。你确认过，这批订单对象确实都被回收了。可打开监控一看，**进程的常驻内存（RSS）怎么还这么高？**

这里得分开看两件事。**对象销毁后，它原来占的空间可以留给下一个对象使用。操作系统什么时候能把这部分内存收回去，还得看分配器是怎么管理这块空间的。**

**既然对象销毁时可以执行 `__del__()`，能把关闭数据库连接的操作写在里面吗？**

你能确定最后一个引用什么时候消失吗？万一上面的缓存一直没清，连接可能也跟着一直没释放。连接用完就该归还，优先用连接池提供的上下文管理器，或者在 `finally` 里显式归还。至于退出 `with` 时到底会执行什么操作，可以看 JavaGuide 主站的 [`with` 语句和上下文管理器](https://javaguide.cn/python/python-basic-questions.html#with-语句有什么用-什么是上下文管理器)。

### ⭐️ 什么是循环引用？为什么有了引用计数还需要垃圾回收？

假设有两个节点 A 和 B，A 通过 `child` 指向 B，B 又通过 `parent` 指向 A。这就形成了**循环引用**。

一开始，还有一个外部变量 `root` 指向 A。执行 `del root` 之后，程序其他地方已经访问不到这两个节点了。可 A 还被 B 引用，B 也还被 A 引用，两个对象的引用计数都是 1，谁也降不到 0。

所以，CPython 还需要一个**循环垃圾回收器**来处理这类情况。

**怎么判断这两个对象还有没有用呢？**

假设这次检查的对象只有 A 和 B。咱们先抄一份它们的引用计数，接下来只在这份临时记录上做减法。

A 指向 B，给 B 的临时计数减 1。B 指向 A，再给 A 的临时计数减 1。这样，两个节点之间的引用就都扣掉了，剩下的是从这组对象外面指进来的引用。

![保留 root 和删除 root 时，扣除 A、B 之间的引用后，两组临时计数与回收结果不同](./images/python-runtime-questions/cycle-counts.svg)

看看图里的第一种情况。B 的临时计数已经是 0 了，为什么还要保留它？

因为还有 `root` 指向 A，顺着 A 的 `child` 就能找到 B。要是把 B 回收了，下一次访问 `root.child` 怎么办？

所以，扣掉内部引用之后，[CPython 还会从有外部引用的对象出发，继续找出它们能访问到的对象](https://github.com/python/cpython/blob/v3.14.6/Python/gc.c#L443-L580)。第二种情况下，唯一的外部引用也没了，这两个节点才都可以回收。

Java 的[可达性分析算法](https://javaguide.cn/java/jvm/jvm-garbage-collection.html#可达性分析算法)从 GC Roots 出发，沿引用关系往下找。两个对象即使相互引用，只要从 GC Roots 出发都到不了它们，也可以被判定为不可达。

**对象定义了 `__del__()`，又碰上循环引用，就一定回收不了吗？**

有些老文章里会这么说。Python 3.4 引入了 [PEP 442](https://peps.python.org/pep-0442/)，现在普通 Python 对象即使定义了 `__del__()`，形成的引用环通常也能被回收。不过，如果 `__del__()` 又把自己放进了一个全局列表，对象重新有了外部引用，也就不能回收了。

**能不能从一开始就避免这两个节点互相持有强引用？**

可以考虑[弱引用（Weak Reference）](https://docs.python.org/zh-cn/3.14/library/weakref.html)。假设父节点负责管理子节点，子节点偶尔需要找一下父节点，但没有必要为了子节点一直保留父节点。可以让子节点保存 `weakref.ref(parent)`。弱引用不会阻止父节点被回收，使用时要先取出它指向的对象，父节点已经被回收的话，拿到的就是 `None`。

### ⭐️ Python 有垃圾回收机制，为什么还会出现内存泄漏？

**全局变量一直没有被回收，算内存泄漏吗？**

假设服务启动时加载了一份省市区编码表，每次处理收货地址都要查，服务运行多久，这份数据就用多久。你总不能因为它一直占着内存，就说这里有内存泄漏吧？

再看另一个全局变量。为了方便排查问题，开发人员把每次请求的详细信息都追加到一个全局列表里。实际排查时只看最近 10 分钟的记录，半年前的记录早就用不上了，列表却还在不断增长。

![只查最近 10 分钟的请求，全局列表却还引用着半年前的记录，垃圾回收器无法回收这些旧记录](https://oss.javaguide.cn/github/javaguide/python/history-retention.webp)

从业务上讲，那些旧记录已经没用了。从垃圾回收器的角度看，顺着全局列表还能找到每一条记录。**程序已经不需要的对象，却因为还有引用而长期占着内存，就可能造成内存泄漏。**

**内存泄漏和内存溢出是一回事吗？**

内存泄漏描述的是用不上的内存迟迟没被释放。内存溢出（OOM）说的是程序需要的内存超出了可用的范围。泄漏持续下去，确实可能导致 OOM。可一个只有 1 GiB 内存可用的服务，非要把一个 5 GiB 的文件一次性读进内存，即使之前没有任何泄漏，也可能抛出 `MemoryError`，或者被操作系统终止。

**那把列表换成有容量上限的缓存，问题就解决了吗？**

再看前面那 1000 次权限查询。这里用 `bytearray` 模拟每次请求携带的 1 MiB 数据，权限查询也简化成了一个判断。

```python
from functools import lru_cache

class Query:
    def __init__(self):
        self.data = bytearray(1024 * 1024)

    @lru_cache(maxsize=128)
    def allowed(self, user_id):
        return user_id == 117

for _ in range(1000):
    Query().allowed(117)

print(Query.allowed.cache_info())
```

打印结果是 `CacheInfo(hits=0, misses=1000, maxsize=128, currsize=128)`。

**同一个用户请求了 1000 次，缓存一次都没命中。** 怎么回事？

调用 `q.allowed(117)` 时，除了咱们显式传进去的 `117`，还有一个参数 `self`，也就是 `q`。[`lru_cache` 会把 `self` 也算进缓存键](https://docs.python.org/zh-cn/3.14/library/functools.html#functools.lru_cache)。这里的 `Query` 沿用了默认的相等性判断和哈希方式，每次新建的实例都和前面的实例不同，缓存键自然也不同。

那为什么还有 128 份请求数据留在内存里呢？

![缓存键中的 self 分别引用了 128 个 Query 实例，每个实例又保留了 1 MiB 请求数据](./images/python-runtime-questions/method-cache.svg)

`lru_cache` 会保留对函数参数和返回值的引用，直到对应的条目被淘汰或者缓存被清空。虽然返回值只有一个 `True`，但顺着缓存键里的 `self`，就能找到整个查询对象，再顺着 `self.data`，还能找到那份请求数据。

第 129 次请求进来，最早的那条记录被淘汰，第 1 个查询对象才有机会被释放。等 1000 次请求都处理完了，缓存里还留着第 873 到第 1000 次请求的记录。光这些实例引用的数据就有 **128 MiB**。

**这个例子该怎么改？**

先看判断结果究竟依赖哪些数据。这个简化例子里只用到了 `user_id`，可以把查询提取成一个普通函数，只接收用户 ID，再给这个函数加缓存。

为了确认改动有没有用，我用一个 `weakref.WeakSet` 记录每次创建的查询对象。这个集合只持有弱引用，不会为了统计而让对象一直活着。两种写法分别跑完 1000 次请求，再执行一次 `gc.collect()`，结果如下。

| 检查项                  | 缓存实例方法 | 缓存普通函数 |
| ----------------------- | -----------: | -----------: |
| 缓存命中次数            |            0 |          999 |
| 缓存条目数              |          128 |            1 |
| 仍存活的 `Query` 实例数 |          128 |            0 |

原来的写法再执行一次 `Query.allowed.cache_clear()`，存活的实例数也降到了 0。

原来的缓存达到 128 条之后，旧条目还能被淘汰，内存不会随着请求次数无限增长。可这个缓存一次都没命中，还长期占着 128 MiB 数据，显然值得改。**给缓存限制了条目数，能限制住它占用的字节数吗？** 把每次请求的数据换成 10 MiB，再算一遍就知道了。

实际的权限查询还得考虑租户、资源、操作类型等条件。两个租户下可能恰好都有一个用户叫 `117`，要是也只按用户 ID 缓存，结果就可能串了。用户权限发生了变化，旧结果怎么失效，同样得想清楚。

接着看 [Python 并发与后端开发面试题](./python-backend-questions.md)。

[回到面试题目录](../home.md#编程语言)
