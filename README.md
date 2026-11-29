# dsh-skill-trail · 对话里的技能痕迹

把「这一轮到底用了哪些技能」显示在对话里：**每条回答末尾一行技能胶囊**，跑的时候在**输入框右侧**给一颗极小实时提示，会话头部再给一个**本会话技能总览**（点开看全部，同名的显示 ×次数）。只读会话快照 —— 零网络请求、零宿主服务、零定时器、零 DOM 查询。

- 包名 `dsh-skill-trail`，版本 `0.2.2`，MIT
- 实测环境：DSH 桌面端 `0.2.2-rc.5`（Windows）
- 交互定位参考 [`dsh-skill-palette`](https://github.com/AlLHHH/dsh-skill-palette)：它把「本轮用了哪些技能」放在回答末尾，这个位置选得对；实现路径与它完全不同（见下）

## 它显示什么

```
[这条回答的正文……]

技能  /jianhao-travel-planner  ppt-master  dsh-doc        ← 新增的就是这一行
                                             [复制] [分支]
```

- **带 `/` 前缀**的：你在输入框里打 `/技能名` 指定的（宿主会把技能正文直接注入，不产生工具调用）
- **不带前缀**的：模型自己调 `skill` 工具加载的
- 同一轮里同一个技能出现两次，只显示一条
- **一轮没用技能就整行不出现**，不留空白、不占高度
- 鼠标停上去有原生提示，说明是「你指定的」还是「模型加载的」
- 回答还在生成时，输入框右侧会出现一颗极小提示（带呼吸圆点，最多显示第一个技能 + `+N`），这一轮结束就自动消失，不跟回答末尾重复占地方

### 会话头部：本会话总览

在会话标题那一排（`创造模式`、`1 个后台任务` 之后）有一颗入口：

```
[技能  dsh-doc  +3  ▾]
```

- 折叠时只显示**最近用过**的那个技能，`+3` 是其余技能种数
- 点开是下拉清单，**按最后使用倒序**，最新的在最上面
- 同一个技能用过多次显示 **×N**（只显示一次的不加）
- 表头给出本会话的技能种数与总调用次数；超过 8 行内部滚动
- 点面板外或按 Esc 收起；点清单里的行没有任何动作（纯展示）
- 本会话一个技能都没用 → 整颗入口不出现

## 为什么这么轻

| 项 | 本插件 | 参考插件 |
|---|---|---|
| 客户端产物 | **49 KB**（含全部中文注释与门户清单） | 105 KB |
| 宿主半边 | **596 B**，一个空 `apply`，零服务、零路由、零依赖 | 15.5 KB，3 条 `/api` 路由 + 4 个服务依赖 |
| 网络请求 | **0** | 翻译/版本检查要联网 |
| 每次快照变化 | 按回合缓存，指纹含「最后节点参数长度」，只有真变了的回合才重算；已定型的回合命中率接近 100% | 遍历两遍全表，每个挂载组件各一遍 |
| 重渲染 | 选择器返回**字符串**，值不变不重渲染 | 数组每次新建实例 |
| 定时器 / DOM 查询 / localStorage | 0 / 0 / 0 | 有（浮层坐标靠 `getBoundingClientRect`） |

## 数据从哪来（0.2.2-rc.5 源码依据）

- 座位 `conversation.chat.turnTail`：`kind: 'list'`、`scope: 'session'`、`replaceRisk: none`，渲染在「已完成回合的操作行之前」，组件返回 `null` 时整块不占位
- session 作用域的标准 props **自带 `useChat`**（`dsh-client-ui-chat` 的 `contract/slots.ts` 里 `SessionStandardProps` 声明），所以不需要像参考插件那样再造一个全局 store 中转
- `snapshot.locations.getTurn(turn)` 直接给出本回合的节点 key，不用从头扫全表
- 技能名来自 `tool-call` 节点的 `data.root`：已落地取 `root.call.argsRaw`，执行中取 `root.argsRaw`，流式半成品兜底走 `legacy.partial.blocks`

## 安装

```powershell
# 从 GitHub 装
dsh plugin add github:zhaoxiagongsi001/dsh-skill-trail

# 本地改代码时用 link:（符号链接，重新构建即可热更新）
dsh plugin add link:<你 clone 的目录>
```

装完刷新页面（Ctrl+R，或「应用菜单 → 重启应用」）。插件自带 `cordis.patch.yml`，会自动插一行 `skill-trail`，不用手改配置。

卸载：

```powershell
dsh plugin remove dsh-skill-trail
```

> ⚠️ **本地目录不要用 `file:` 装**。`file:` 是**拷贝**进 profile，之后 `node scripts/build.mjs` 改的是工作区，应用里跑的永远是安装那一刻的旧产物，症状是「改了没反应」，很容易误判成逻辑 bug。`link:` 才是符号链接。

## 出问题先查这两条

1. **`apply` 里读服务必须先在 `inject` 里声明**。cordis 4 有服务访问守卫，未声明的服务
   `ctx.xxx` 一读就抛 `cannot get property "…" without inject`。写成
   `ctx.slots ?? ctx.get('slots')` 时，左边先抛、兜底永远轮不到；异常再被 `try/catch`
   吞掉，表现就是「插件装了、没报错、界面上什么都没有」。
   本插件导出了 `inject = ['slots']`，取值也改成先 `get()` 再退回属性访问，并有
   `bundle-smoke` 断言守着（`inject` 被构建丢掉会当场红）。
2. **是不是用 `file:` 装的**（见上）。

## 自检

```powershell
node scripts/typecheck.mjs      # 类型：无未定义名字 / 提前使用
node scripts/build.mjs          # 构建两个半边，报体积
node scripts/bundle-smoke.mjs   # 产物冒烟：用假 loader/DOM/React 真的执行 lib/client.js
node scripts/model-check.mjs    # 纯逻辑断言，不进浏览器
```

- `bundle-smoke`（20 条）：两个座位都注册、`inject` 没被构建丢掉、服务访问守卫抛异常时仍能挂上、按快照渲染出正确胶囊、空回合与缺 `useChat` 时不渲染
- `model-check`（51 条）：什么算技能、名字从哪取、手势识别边界（`1/2`、`/usr/local/bin`、`/2` 都不算）、同名去重、流式未闭合参数、调用头滑出窗口、缓存命中、实时提示起停、产物契约

两者都不需要启动 DSH，改完直接跑。

## 已知限制

1. **对话内的实时显示做不到**：`turn-tail` 节点要等 `turn/end` 才生成，所以「跑的时候看到」只能落在输入框右侧（对话内其它能在回合中渲染的座位都要顶掉内置渲染器，会跟 DSH 升级打架）
2. **手势识别是正则**，不查技能目录（查目录要联网，与「零请求」冲突）。形如 `/xxx`、前面是行首或空白才算；后面允许空白、行尾、中文或中文标点（`/ppt-master做PPT` 也认），但后面紧跟 `/` 或 `.` 的不算，所以 `/usr/local/bin` 不会被误认
3. **不显示失败状态**：技能调用出错时不打标记（保持极简）
4. **统计口径：宁多勿少，但同一次调用不重复**。一次技能调用在快照里会出现两份（独立 `tool-call` 节点 + 助手消息 `blocks` 里的同一 `callId`），插件按 `callId` 只算一次；你手打 `/x` 又让模型调了 `x`，也只算一次并保留「你指定的」标记。上下文压缩会把老回合的调用头裁掉（`call` 变 null），这一轮就再也读不出技能名。插件改成：先算出来的结果记在内存里，之后即使被裁掉也沿用——统计不会因为窗口滑动而变少。代价是**冷启动第一次打开一个已经压缩过的老会话时，被裁掉的那些轮仍读不回来**（数据本身已经不在快照里）；刷新应用不会更准，但也不会更少
5. **头部统计有 180ms 节流**：进行中的回合只要没有新增节点，数字最多晚半拍刷新（顺滑优先）；新增节点时立即刷新
6. 界面文案写死中文，没走 client locale 服务（自用插件，省一个服务依赖）
7. 只在 DSH `0.2.2-rc.5` 上实测。真出问题也只是这两小块不显示，不影响对话本身

## 目录

```
src/index.ts                 宿主半边：空 apply（占位，零能力）
src/client/index.tsx         注册两个座位
src/client/projection.ts     纯逻辑：会话快照 → 本轮技能（可离线断言）
src/client/TurnSkills.tsx    回答末尾那一行
src/client/LiveSkills.tsx    输入框右侧那颗实时提示
src/client/SessionTrail.tsx   会话头部那颗入口与下拉清单（门户渲染）
src/client/trail.module.css  全部样式（只用主题变量，带兜底色）
scripts/                     构建 / 类型自检 / 产物冒烟 / 纯逻辑自检
lib/                         构建产物（安装时被加载，随仓库提供）
```

## 许可证

[MIT](LICENSE)
