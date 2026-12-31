window.__ModuleLoader__.load({
	id: "dsh-skill-trail",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		var __cache = new Map();
		var __modules = {
			"src/client/index.tsx": function (module, exports, require) {
			"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.inject = exports.SESSION_ID = exports.LIVE_ID = exports.TURN_ID = exports.SESSION_SLOT = exports.LIVE_SLOT = exports.TURN_SLOT = void 0;
exports.apply = apply;
/**
 * 浏览器半边：把两个界面位置挂上去。
 *
 *   1. `conversation.chat.turnTail` —— 每条回答末尾一行技能胶囊（主功能）；
 *   2. `conversation.input.right`   —— 一轮还在跑时，输入框右侧一颗极小提示。
 *
 * 为什么是这两个座位（0.2.2-rc.5 源码核实，见 `docs/M0-扩展点核实.md`）：
 *   - turnTail 是官方 list 座位、session 作用域、`replaceRisk: none`，渲染在
 *     「已完成回合的操作行之前」；我们返回 null 时整块不占位；
 *   - turnTail 的节点要等 `turn/end` 才生成，所以「跑的时候也要看到」只能
 *     落到输入框右侧这个内联座位（对话内其它能在回合中渲染的座位都要顶掉
 *     内置渲染器，会跟 DSH 升级打架）。
 *
 * 失败策略：注册包 try/catch。插件从 `apply` 抛出会让 cordis fiber 进 FAILED，
 * 连带整个 GUI 起不来；坏掉的入口必须退化成「少这两小块」，不能变成白屏。
 */
const LiveSkills_tsx_1 = __dshRequire("src/client/LiveSkills.tsx");
const SessionTrail_tsx_1 = __dshRequire("src/client/SessionTrail.tsx");
const TurnSkills_tsx_1 = __dshRequire("src/client/TurnSkills.tsx");
/** 回答末尾那一排的座位名（与 README / 排查文档同口径）。 */
exports.TURN_SLOT = 'conversation.chat.turnTail';
/** 输入框右侧实时提示的座位名。 */
exports.LIVE_SLOT = 'conversation.input.right';
/** 会话头部那一颗「本会话技能」的座位名（标题旁、状态芯片之后）。 */
exports.SESSION_SLOT = 'conversation.session.header.actions';
/** 三个入口在各自座位里的 id。 */
exports.TURN_ID = 'skill-trail-turn';
exports.LIVE_ID = 'skill-trail-live';
exports.SESSION_ID = 'skill-trail-session';
/**
 * 本插件依赖的服务。
 *
 * **必须声明，且必须被产物导出**：cordis 4 有服务访问守卫，没在 `inject` 里声明过
 * 的服务，`ctx.xxx` 一读就抛「cannot get property "slots" without inject」。
 *
 * 这条是 2026-11-29 真机排查出来的根因：第一版写成 `ctx.slots ?? ctx.get('slots')`，
 * 左边先抛异常、被 try/catch 吞掉，于是 `apply` 静默返回、界面一片空白 ——
 * 没有报错、没有宿主日志，只有「看不到技能调用」这一个现象。
 */
exports.inject = ['slots'];
/**
 * 在 slots 服务形状可接受时取出来。
 *
 * 先用 `get`（不受注入守卫限制）取，取不到再退回属性访问 —— 两条都是防御性的，
 * 正常路径走 `get`，这样即便哪天 `inject` 声明被产物弄丢，也还能挂上。
 * @param ctx - 客户端上下文。
 * @returns slots 服务面；不可用返回 null。
 */
function slotsOf(ctx) {
    let candidate;
    try {
        candidate = typeof ctx?.get === 'function' ? ctx.get('slots') : undefined;
    }
    catch {
        candidate = undefined;
    }
    if (candidate === undefined) {
        try {
            candidate = ctx?.slots;
        }
        catch {
            candidate = undefined;
        }
    }
    if (candidate === null || candidate === undefined || typeof candidate !== 'object')
        return null;
    const face = candidate;
    if (typeof face.register !== 'function' || typeof face.inject !== 'function')
        return null;
    return face;
}
/**
 * 注册一个入口；任何异常只影响这一块，不影响另一块和整个插件。
 * @param slots - slots 服务面。
 * @param slot - 座位名。
 * @param options - 注册参数。
 * @param component - 组件。
 * @param what - 出错时打日志用的说法。
 */
function mount(slots, slot, options, component, what) {
    try {
        slots.inject(slot, () => slots.register(options, component));
    }
    catch (error) {
        console.warn(`[skill-trail] ${what}注册失败：`, error);
    }
}
/**
 * 客户端插件主体。
 * @param ctx - 客户端上下文。
 * @returns 无。
 */
function apply(ctx) {
    let slots = null;
    try {
        slots = slotsOf(ctx);
    }
    catch (error) {
        console.warn('[skill-trail] 取 slots 服务出错：', error);
        return;
    }
    if (slots === null) {
        console.warn('[skill-trail] slots 服务不可用，未挂载技能显示');
        return;
    }
    mount(slots, exports.TURN_SLOT, { name: exports.TURN_SLOT, id: exports.TURN_ID, order: 20, label: () => '本轮技能' }, TurnSkills_tsx_1.TurnSkills, '回答末尾技能行');
    mount(slots, exports.LIVE_SLOT, { name: exports.LIVE_SLOT, id: exports.LIVE_ID, order: 120, label: () => '技能加载中' }, LiveSkills_tsx_1.LiveSkills, '输入框右侧实时提示');
    // order 30：头部这一排 `创造模式` 是 -10、`1 个后台任务` 是 20，30 正好排在它们右边。
    mount(slots, exports.SESSION_SLOT, { name: exports.SESSION_SLOT, id: exports.SESSION_ID, order: 30, label: () => '本会话技能' }, SessionTrail_tsx_1.SessionTrail, '会话头部技能入口');
}

			},
			"src/client/LiveSkills.tsx": function (module, exports, require) {
			"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LiveSkills = LiveSkills;
const jsx_runtime_1 = __dshRequire("\u0000jsx-runtime");
/**
 * 输入框右侧的极小实时提示（`conversation.input.right`）。
 *
 * 为什么需要它：对话内的 `turn-tail` 节点要等 `turn/end` 才生成（`turn-tail.ts`
 * 无 `turn/end` 就返回 null），所以「回答还在生成时就看到技能」只能在对话外补。
 * 这里只做一颗内联胶囊，不做浮层、不量坐标 —— 与参考插件那套
 * `getBoundingClientRect` 手算位置的写法刻意不同。
 *
 * 触发条件：最新一轮还在跑（计时没有 `endTime`）**且**这一轮已经有技能。
 * 一轮结束就自动消失，让位给回答末尾那一排，不重复占地方。
 *
 * 与末尾那排共用同一本账本（`projection.ts`），所以交接时末尾那排一出现就是
 * 完整内容，不会先空一下再补。
 */
const react_1 = require("react");
const projection_ts_1 = __dshRequire("src/client/projection.ts");
const trail_module_css_1 = __importDefault(__dshRequire("src/client/trail.module.css"));
/**
 * 外壳：不调 hook，只判断选择器在不在。
 * @param props - 座位 props。
 * @returns 实时提示或 null。
 */
function LiveSkills(props) {
    const useChat = props?.useChat;
    if (typeof useChat !== 'function')
        return null;
    return (0, jsx_runtime_1.jsx)(LiveSkillsBody, { useChat: useChat });
}
/**
 * 主体：只有「技能集合」变化时才重渲染（选择器返回字符串）。
 * @param props - 选择器。
 * @returns 实时提示或 null。
 */
function LiveSkillsBody({ useChat }) {
    const key = useChat(projection_ts_1.liveKeyOf);
    const items = (0, react_1.useMemo)(() => (0, projection_ts_1.parseKey)(key), [key]);
    if (items.length === 0)
        return null;
    const first = items[0];
    const rest = items.length - 1;
    const full = items.map((item) => `${item.gesture ? '/' : ''}${item.name}`).join('、');
    return ((0, jsx_runtime_1.jsxs)("div", { className: trail_module_css_1.default.live, title: `正在加载技能：${full}`, children: [(0, jsx_runtime_1.jsx)("span", { className: trail_module_css_1.default.dot, "aria-hidden": "true" }), (0, jsx_runtime_1.jsxs)("span", { className: trail_module_css_1.default.liveText, children: [first.gesture ? `/${first.name}` : first.name, rest > 0 ? ` +${rest}` : ''] })] }));
}

			},
			"src/client/SessionTrail.tsx": function (module, exports, require) {
			"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SessionTrail = SessionTrail;
const jsx_runtime_1 = __dshRequire("\u0000jsx-runtime");
/**
 * 会话头部那一颗「本会话技能」入口（`conversation.session.header.actions`）。
 *
 * 折叠态：`技能 最近用的名字 +其余种数 ▾`
 * 展开态：下拉清单，按最后使用倒序，同名多次显示 `×N`。
 *
 * 为什么落在这个座位：头部这一排 `创造模式` 的 order 是 -10、`1 个后台任务` 是 20，
 * 我们取 30 就正好排在它们右边（老板红框的位置）。
 *
 * 为什么必须门户：座位声明里写明「overflow is clipped and faded before the
 * utilities, so overlays must portal」——直接画在头部里会被裁掉。`react-dom`
 * 在客户端种子模块表里（`react` / `react-dom` / `react-dom/client` 都预置），
 * 所以用 `createPortal` 挂到 `document.body`，按按钮矩形定位。
 *
 * 失败姿态：拿不到 `useChat`、会话没有技能 → 不渲染；量不到按钮矩形 → 只显示
 * 折叠态、不弹面板（宁可点不开，也不弹到错的地方）。
 */
const react_1 = require("react");
const react_dom_1 = require("react-dom");
const projection_ts_1 = __dshRequire("src/client/projection.ts");
const trail_module_css_1 = __importDefault(__dshRequire("src/client/trail.module.css"));
/** 面板与按钮的间距、面板最大宽度。 */
const PANEL_GAP = 6;
const PANEL_WIDTH = 260;
/**
 * 外壳：只判断选择器在不在，不调 hook。
 * @param props - 座位 props。
 * @returns 入口或 null。
 */
function SessionTrail(props) {
    const useChat = props?.useChat;
    const sessionId = typeof props?.sessionId === 'string' ? props.sessionId : '';
    if (typeof useChat !== 'function')
        return null;
    return (0, jsx_runtime_1.jsx)(SessionTrailBody, { useChat: useChat, sessionId: sessionId });
}
/**
 * 主体：订阅本会话的技能汇总，变了才重渲染。
 * @param props - 选择器与会话 id。
 * @returns 折叠按钮（打开时附带门户面板）。
 */
function SessionTrailBody({ useChat, sessionId }) {
    const key = useChat((snapshot) => (0, projection_ts_1.sessionKeyOf)(snapshot, sessionId));
    const view = (0, react_1.useMemo)(() => (0, projection_ts_1.parseSessionKey)(key), [key]);
    const [open, setOpen] = (0, react_1.useState)(false);
    const [anchor, setAnchor] = (0, react_1.useState)(null);
    const triggerRef = (0, react_1.useRef)(null);
    const panelRef = (0, react_1.useRef)(null);
    // 打开时：点面板外、按 Esc 都收起。监听器只在打开期间存在。
    (0, react_1.useEffect)(() => {
        if (!open)
            return undefined;
        const onPointerDown = (event) => {
            const target = event.target;
            if (target === null)
                return;
            if (triggerRef.current?.contains(target) === true)
                return;
            if (panelRef.current?.contains(target) === true)
                return;
            setOpen(false);
        };
        const onKeyDown = (event) => {
            if (event.key === 'Escape')
                setOpen(false);
        };
        document.addEventListener('mousedown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('mousedown', onPointerDown, true);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [open]);
    if (view.skills.length === 0)
        return null;
    const latest = view.skills[0];
    const others = view.skills.length - 1;
    const full = view.skills
        .map((skill) => `${skill.gesture ? '/' : ''}${skill.name}${skill.count > 1 ? ` ×${skill.count}` : ''}`)
        .join('\n');
    const toggle = () => {
        if (open) {
            setOpen(false);
            return;
        }
        const rect = triggerRef.current?.getBoundingClientRect();
        if (rect === undefined) {
            setAnchor(null);
            setOpen(false);
            return;
        }
        const width = Math.min(PANEL_WIDTH, Math.max(180, window.innerWidth - 24));
        setAnchor({
            top: Math.round(rect.bottom + PANEL_GAP),
            left: Math.max(8, Math.min(Math.round(rect.right - width), window.innerWidth - width - 8)),
            width,
        });
        setOpen(true);
    };
    const trigger = ((0, jsx_runtime_1.jsxs)("button", { ref: triggerRef, type: "button", className: trail_module_css_1.default.trigger, onClick: toggle, "aria-expanded": open, title: full, "data-skill-trail-session": view.skills.length, children: [(0, jsx_runtime_1.jsx)("span", { className: trail_module_css_1.default.triggerLabel, children: "\u6280\u80FD" }), (0, jsx_runtime_1.jsx)("span", { className: trail_module_css_1.default.triggerName, children: latest.gesture ? `/${latest.name}` : latest.name }), others > 0 ? (0, jsx_runtime_1.jsx)("span", { className: trail_module_css_1.default.triggerMore, children: `+${others}` }) : null, (0, jsx_runtime_1.jsx)("span", { className: trail_module_css_1.default.caret, "aria-hidden": "true", children: "\u25BE" })] }));
    const panel = open && anchor !== null
        ? (0, react_dom_1.createPortal)((0, jsx_runtime_1.jsxs)("div", { ref: panelRef, className: trail_module_css_1.default.panel, style: { top: `${anchor.top}px`, left: `${anchor.left}px`, width: `${anchor.width}px` }, role: "dialog", "aria-label": "\u672C\u4F1A\u8BDD\u6280\u80FD", children: [(0, jsx_runtime_1.jsx)("div", { className: trail_module_css_1.default.panelHead, children: `本会话 · ${view.skills.length} 个技能 · 共 ${view.totalCalls} 次` }), (0, jsx_runtime_1.jsx)("div", { className: trail_module_css_1.default.panelBody, children: view.skills.map((skill) => ((0, jsx_runtime_1.jsxs)("div", { className: trail_module_css_1.default.row, children: [(0, jsx_runtime_1.jsx)("span", { className: trail_module_css_1.default.rowName, children: skill.gesture ? `/${skill.name}` : skill.name }), skill.count > 1 ? (0, jsx_runtime_1.jsx)("span", { className: trail_module_css_1.default.rowCount, children: `×${skill.count}` }) : null] }, skill.name))) })] }), document.body)
        : null;
    return ((0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [trigger, panel] }));
}

			},
			"src/client/TurnSkills.tsx": function (module, exports, require) {
			"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TurnSkills = TurnSkills;
const jsx_runtime_1 = __dshRequire("\u0000jsx-runtime");
/**
 * 回答末尾那一排技能胶囊（`conversation.chat.turnTail`）。
 *
 * 口径：只回答「这一轮用了哪些技能」，不列 pwsh / read / write 这些底层工具。
 * 一轮没用技能就返回 null —— 座位本身在 `tail === null` 时不占位，所以界面上
 * 不会有任何空白痕迹。
 *
 * 为什么这样做就够（0.3.0-rc.2 源码核实）：
 *   - 座位是 session 作用域，标准 props 自带 `useChat` 选择器（`slots.ts`
 *     的 `SessionStandardProps`），不需要像参考插件那样用 global store 中转；
 *   - 选择器返回**字符串**，值没变 React 不重渲染；
 *   - 投影结果记在按会话锚定的账本里、只增不减，所以窗口滑动或组件重挂载
 *     不会让已经出现过的技能消失（旧版「每帧重算」的老毛病）。
 *
 * 失败姿态：拿不到 `useChat`、拿不到回合号、数据形状不认识 → 一律不渲染。
 * 组件从 render 抛出会把整条对话打白屏，这是不能接受的最坏结果。
 */
const react_1 = require("react");
const projection_ts_1 = __dshRequire("src/client/projection.ts");
const trail_module_css_1 = __importDefault(__dshRequire("src/client/trail.module.css"));
/**
 * 外壳：只做条件判断，不调 hook。hook 全部下沉到 `TurnSkillsBody`，
 * 这样「有 useChat / 没 useChat」不会改变同一次挂载里 hook 的调用数量。
 * @param props - 座位 props。
 * @returns 胶囊行或 null。
 */
function TurnSkills(props) {
    const turn = (0, projection_ts_1.turnNumberOf)(props?.turn);
    const useChat = props?.useChat;
    if (turn === null || typeof useChat !== 'function')
        return null;
    return (0, jsx_runtime_1.jsx)(TurnSkillsBody, { turn: turn, useChat: useChat });
}
/**
 * 主体：订阅这一轮，技能集合变了才重渲染。
 * @param props - 回合号与选择器。
 * @returns 胶囊行或 null。
 */
function TurnSkillsBody({ turn, useChat }) {
    const key = useChat((snapshot) => (0, projection_ts_1.keyOf)(snapshot, turn));
    const items = (0, react_1.useMemo)(() => (0, projection_ts_1.parseKey)(key), [key]);
    if (items.length === 0)
        return null;
    return ((0, jsx_runtime_1.jsxs)("div", { className: trail_module_css_1.default.trail, "data-skill-trail": turn, children: [(0, jsx_runtime_1.jsx)("span", { className: trail_module_css_1.default.lead, children: "\u6280\u80FD" }), items.map((item) => ((0, jsx_runtime_1.jsx)("span", { className: item.gesture ? `${trail_module_css_1.default.chip} ${trail_module_css_1.default.chipGesture}` : trail_module_css_1.default.chip, title: item.gesture ? `你指定的技能：/${item.name}` : `模型加载的技能：${item.name}`, children: item.gesture ? `/${item.name}` : item.name }, item.name)))] }));
}

			},
			"\u0000jsx-runtime": function (module, exports, require) {
			"use strict";
const React = require("react");
function jsx(type, props, key) {
  if (key === undefined) return React.createElement(type, props);
  return React.createElement(type, Object.assign({}, props, { key: key }));
}
exports.jsx = jsx;
exports.jsxs = jsx;
exports.Fragment = React.Fragment;
			},
			"src/client/projection.ts": function (module, exports, require) {
			"use strict";
/**
 * 纯逻辑层：从 Chat 快照里投影出「某一轮用了哪些技能」。
 *
 * 这里不 import React、不碰 DOM、不读宿主服务，所以能在 Node 里直接断言
 * （`scripts/model-check.mjs`），不用等真机试才知道口径对不对。
 *
 * ## 0.3.0 起的两条口径
 *
 * 1. **手势（`/技能名`）只认宿主给的事实**：宿主在 `agent/pre-step` 里把技能正文
 *    注入成 `source.kind === 'skill-invocation'` 的用户消息，Chat 投影再把名字挂到
 *    同批次用户消息节点的 `data.skillNames` 上（`chat-snapshot-builder.ts` 的
 *    `SkillNameProjector`）。本模块直接读这个字段，**不再自己拿正则扫文本** ——
 *    宿主自己的手势语法是「`/name` 后面必须是空白或行尾」，插件若按更宽的正则猜，
 *    就会把「打了 `/x中文`、宿主根本没加载」的情况显示成已加载。
 * 2. **模型加载的技能看 `skill` 工具调用**：工具名匹配 `isSkillTool`，名字从参数
 *    `{"name":"…"}` 取；流式未闭合时用正则兜一次。DSH 0.4.1 的智能体模式（`ptc`
 *    preset）下根调用是 `run_code`，技能调用作为 PTC 子调用挂在 `root.subCalls` 里，
 *    这里递归整棵工具树收集（`skillCallsInTool`），不只看根工具名。
 * 3. **轮次是否在跑**（实时提示）：0.4.1 起看 `snapshot.timeline.turns` 的
 *    `TurnLocation.status === 'open'`；旧快照没有 `turns` 时退回 `snapshot.legacy`。
 *
 * ## 为什么不再是「每次重算」
 *
 * 旧版按快照重新数一遍节点，缓存键是「回合号 + 本轮第一个节点 key」。上下文压缩
 * 让窗口滑动后，第一个节点换了 → 缓存键对不上 → 从头算 → 被裁掉的节点读不到 →
 * 算成「没用技能」→ 界面上的胶囊行闪一下就不见了。
 *
 * 现在改成**账本**：结果按回合记在内存里，只增不减；每次发布只处理「节点对象换了
 * 的那几个」（同一节点的对象引用不变就直接跳过）。窗口滑动、组件重挂载、上下文
 * 压缩都不会让已经出现过的技能消失。
 *
 * 账本锚点用 `snapshot.nodes` 这个对象：它是每个会话一份、跨发布不换引用的
 * （`ChatSnapshotBuilder.store`），所以既隔离会话，又能在会话销毁时被 WeakMap 回收。
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.EMPTY_KEY = exports.SKILL_TOOL = void 0;
exports.isSkillTool = isSkillTool;
exports.skillNameFromArgs = skillNameFromArgs;
exports.viewOf = viewOf;
exports.collectTurnSkills = collectTurnSkills;
exports.turnCountsOf = turnCountsOf;
exports.keyOf = keyOf;
exports.parseKey = parseKey;
exports.runningTurnOf = runningTurnOf;
exports.sessionViewOf = sessionViewOf;
exports.sessionKeyOf = sessionKeyOf;
exports.parseSessionKey = parseSessionKey;
exports.liveKeyOf = liveKeyOf;
exports.turnNumberOf = turnNumberOf;
/** 技能调用的工具名（DSH 里技能加载就是一次工具名 = skill 的调用）。 */
exports.SKILL_TOOL = 'skill';
/** 序列化分隔符。技能名只含 `[a-z0-9-]`，不可能撞上 `|`。 */
const SEP = '|';
/** 空结果：同一个只读实例，省掉每次新建数组。 */
const EMPTY = Object.freeze([]);
/** 渲染项的空结果（与 EMPTY 分开，避免类型断言）。 */
const EMPTY_ITEMS = Object.freeze([]);
/** 编码后的空结果（与 EMPTY 同义，便于阅读）。 */
exports.EMPTY_KEY = '';
/* ------------------------------ 基础判定 ------------------------------ */
/**
 * 工具名是不是「加载技能」这一类。
 *
 * 精确 `skill` 是大头；顺带容忍 `mcp__x__skill` 这类带命名空间的写法，
 * 免得换了执行器前缀就整条失效。`skills`（复数）不算。
 * @param toolName - 工具名（可能为 undefined / 空）。
 * @returns 是否属于技能加载。
 */
function isSkillTool(toolName) {
    if (typeof toolName !== 'string' || toolName === '')
        return false;
    const lower = toolName.toLowerCase();
    return lower === exports.SKILL_TOOL || /(^|[.:_/-])skill$/u.test(lower);
}
/**
 * 从工具调用参数里取技能名。
 *
 * 参数在快照里可能是字符串（原始 JSON），也可能因为流式还没闭合而残缺；
 * 残缺时用正则兜一次，再兜不到就当这一条没名字（不显示噪音）。
 * @param argsRaw - 原始参数文本或已解析对象。
 * @returns 技能名；取不到返回空串。
 */
function skillNameFromArgs(argsRaw) {
    if (argsRaw === null || argsRaw === undefined)
        return '';
    let parsed = argsRaw;
    if (typeof parsed === 'string') {
        if (parsed === '')
            return '';
        try {
            parsed = JSON.parse(parsed);
        }
        catch {
            const match = /"name"\s*:\s*"([^"\\]+)"/u.exec(parsed);
            return match?.[1] !== undefined ? match[1].split('\n')[0].trim() : '';
        }
    }
    if (parsed !== null && typeof parsed === 'object') {
        const name = parsed.name;
        if (typeof name === 'string' && name !== '')
            return name.split('\n')[0].trim();
    }
    return '';
}
/** 单个会话账本里最多保留多少轮（超了从最早的丢）。 */
const TURN_LIMIT = 5000;
/**
 * 会话 → 账本。
 *
 * 键是 `snapshot.nodes`：每个会话一份、跨发布不换引用，会话销毁后自动回收，
 * 所以既不会串会话，也不会无限涨内存。
 */
const LEDGERS = new WeakMap();
/* ------------------------------ 小工具 ------------------------------ */
/**
 * 把任意值收窄成「可以点属性的对象」。
 * @param value - 待收窄的值。
 * @returns 记录对象；不是对象时返回 null。
 */
function asRecord(value) {
    return value !== null && typeof value === 'object' ? value : null;
}
/**
 * 取快照的节点存储。
 * @param snapshot - Chat 快照根对象。
 * @returns 节点存储对象；形状不对返回 null。
 */
function nodesOf(snapshot) {
    const root = asRecord(snapshot);
    const nodes = asRecord(root?.nodes);
    if (nodes === null || typeof nodes.get !== 'function')
        return null;
    return nodes;
}
/**
 * 取（必要时创建）某一轮的账本。
 * @param snapshot - Chat 快照。
 * @param turn - 回合号。
 * @returns 账本；快照形状不认识时返回 null。
 */
function recordOf(snapshot, turn) {
    const nodes = nodesOf(snapshot);
    if (nodes === null || !Number.isFinite(turn) || turn < 0)
        return null;
    const store = asRecord(snapshot)?.nodes;
    let ledger = LEDGERS.get(store);
    if (ledger === undefined) {
        ledger = { turns: new Map() };
        LEDGERS.set(store, ledger);
    }
    const existing = ledger.turns.get(turn);
    if (existing !== undefined)
        return existing;
    const created = {
        order: [],
        counts: new Map(),
        seenNodes: new WeakMap(),
        seenIds: new Set(),
        encoded: null,
        scanKeys: null,
        scanCount: -1,
        scanFirst: null,
        scanLast: null,
    };
    ledger.turns.set(turn, created);
    if (ledger.turns.size > TURN_LIMIT) {
        const oldest = ledger.turns.keys().next().value;
        if (oldest !== undefined)
            ledger.turns.delete(oldest);
    }
    return created;
}
/**
 * 记一次技能出现。
 *
 * 「同一次出现只算一次」由 `id` 保证：调用传 callId，手势传「节点 key + 名字」。
 * 同名既被手打又被模型调用时，只累加一次并保留「你指定的」标记（手势语义更明确）。
 * @param record - 这一轮的账本。
 * @param name - 技能名。
 * @param gesture - 是否来自用户 `/技能名` 手势。
 * @param id - 去重标识；空串表示不参与去重。
 */
function push(record, name, gesture, id) {
    if (typeof name !== 'string' || name === '')
        return;
    if (id !== '') {
        if (record.seenIds.has(id))
            return;
        record.seenIds.add(id);
    }
    const hit = record.counts.get(name);
    if (hit === undefined) {
        record.counts.set(name, { count: 1, gesture });
        record.order.push(name);
        record.encoded = null;
        return;
    }
    if (hit.gesture !== gesture) {
        hit.gesture = true;
        record.encoded = null;
        return;
    }
    hit.count += 1;
}
/* ------------------------------ 单节点投影 ------------------------------ */
/** 子调用树最大深度（与宿主投影的 256 层上限同量级，防畸形数据卡死）。 */
const MAX_TOOL_TREE_DEPTH = 256;
/**
 * 单个工具调用块对应的技能名（只看这一块，不递归）。
 * @param block - 一个 ToolCallBlock（preparing / start / tool-result）。
 * @returns 技能名；不是技能调用或名字未知时返回空串。
 */
function skillNameOfToolBlock(block) {
    if (!isSkillTool(block.name))
        return '';
    // 已落地：参数挂在 `call` 上；调用头滑出窗口时 `call` 为 null，名字不可知。
    const call = asRecord(block.call);
    if (call !== null) {
        const name = skillNameFromArgs(call.argsRaw);
        if (name !== '')
            return name;
        if (call.argsRaw === undefined)
            return '';
    }
    // 执行中（phase: 'start'）参数在顶层。
    return skillNameFromArgs(block.argsRaw);
}
/**
 * 递归收集一个 `tool-call` 节点里的技能调用。
 *
 * 0.4.1 的智能体模式（`ptc` preset）下，模型的根工具调用是 `run_code`，
 * 模型通过 `tools.skill(...)` 发出的技能调用挂在 `root.subCalls`（PTC 子调用）里；
 * 传统/旧版程序化调用则直接把 `skill` 作为根调用。两种形态都要认。
 * @param root - `data.root`（ToolCallBlock）。
 * @returns 技能名与 callId 列表，按深度优先、出现顺序排列。
 */
function skillCallsInTool(root) {
    const found = [];
    const first = asRecord(root);
    if (first === null)
        return found;
    const visited = new WeakSet();
    /** 显式栈：避免畸形深链把调用栈打爆。先压后面的子调用，弹出时才是从左到右。 */
    const stack = [{ block: first, depth: 1 }];
    while (stack.length > 0) {
        const item = stack.pop();
        const block = item.block;
        if (item.depth > MAX_TOOL_TREE_DEPTH || visited.has(block))
            continue;
        visited.add(block);
        const name = skillNameOfToolBlock(block);
        if (name !== '') {
            const callId = typeof block.callId === 'string' ? block.callId : '';
            found.push({ name, callId });
        }
        const subCalls = block.subCalls;
        if (Array.isArray(subCalls)) {
            for (let index = subCalls.length - 1; index >= 0; index -= 1) {
                const child = asRecord(subCalls[index]);
                if (child !== null)
                    stack.push({ block: child, depth: item.depth + 1 });
            }
        }
    }
    return found;
}
/**
 * 收下助手块里的技能调用（流式进行中的半成品走这条路）。
 * @param record - 这一轮的账本。
 * @param blocks - `AssistantBlock[]`。
 * @param prefix - 去重标识前缀（区分节点来源）。
 */
function foldBlocks(record, blocks, prefix) {
    if (!Array.isArray(blocks))
        return;
    for (let index = 0; index < blocks.length; index += 1) {
        const block = asRecord(blocks[index]);
        if (block === null || block.kind !== 'tool-call')
            continue;
        if (!isSkillTool(block.name))
            continue;
        const name = skillNameFromArgs(block.argsRaw);
        if (name === '')
            continue;
        const callId = typeof block.callId === 'string' ? block.callId : '';
        push(record, name, false, callId !== '' ? callId : `${prefix}:${index}:${name}`);
    }
}
/**
 * 把「宿主已确认的手势技能」收进账本。
 *
 * 名字来自用户消息节点的 `data.skillNames`（0.3.0 起由 `SkillNameProjector` 挂上），
 * 是宿主真正注入过技能的权威名单，插件不再扫文本猜。
 * @param record - 这一轮的账本。
 * @param names - `data.skillNames`。
 * @param key - 节点 key（去重用：同一节点的同一名字只算一次）。
 */
function foldGestureNames(record, names, key) {
    if (!Array.isArray(names))
        return;
    for (const candidate of names) {
        if (typeof candidate !== 'string')
            continue;
        push(record, candidate, true, `g:${key}:${candidate}`);
    }
}
/**
 * 处理一个节点（只在节点对象换过引用时调用）。
 * @param record - 这一轮的账本。
 * @param key - 节点 key。
 * @param node - Chat 节点。
 */
function foldNode(record, key, node) {
    const kind = node.kind;
    const data = asRecord(node.data);
    if (kind === 'tool-call') {
        for (const hit of skillCallsInTool(data?.root)) {
            push(record, hit.name, false, hit.callId !== '' ? hit.callId : `k:${key}:${hit.name}`);
        }
        return;
    }
    if (kind === 'user' || kind === 'steering') {
        foldGestureNames(record, data?.skillNames, key);
        return;
    }
    if (kind === 'assistant-step') {
        foldBlocks(record, data?.blocks, key);
    }
}
/* ------------------------------ 折叠入口 ------------------------------ */
/**
 * 取某一回合的节点 key 列表（形状不认识时返回空）。
 * @param snapshot - Chat 快照根对象。
 * @param turn - 回合号。
 * @returns 节点 key 列表。
 */
function turnKeysOf(snapshot, turn) {
    const locations = asRecord(snapshot.locations);
    if (locations === null || typeof locations.getTurn !== 'function')
        return EMPTY;
    const keys = locations.getTurn.call(locations, turn);
    return Array.isArray(keys) ? keys : EMPTY;
}
/**
 * 把这一轮里「新增或换过引用」的节点折进账本。
 *
 * 增量两层：
 * 1. `seenNodes` 记住上次处理的节点对象，引用没变就整格跳过（不重新解析）；
 * 2. 整轮快速通道 —— 扫完一轮后记下这一轮 `getTurn` 返回的键数组引用、节点数、
 *    首尾节点对象；下次三样全都没变就整轮不扫，只看 partial。
 *
 * 快速通道依赖宿主的事实（0.3.0-rc.2 源码）：内容变化走 `touch`，它会把该轮的键数组
 * `[...keys]` 复制一份换新引用；结构变化走 `rebuild`，键序列变了就换新数组；节点
 * 内容变了对象引用也变（`tool.ts` 的 `buildViewNode` 只在 root 相同才复用当前节点，
 * `withSkillNames` 换名单时也是 `{ ...candidate, data }` 新建）。所以键数组引用相同 +
 * 首尾节点对象相同 = 整轮没动过。唯一的薄弱假设是 `replace` 全量重建：它键序列
 * 没变可能复用旧数组，但重建出来的节点是新对象、首尾会失配，仍然走全扫。
 * 这样每帧代价从「全部回合的全部节点」降回「回合数 + 正在变的那一轮节点数」。
 * 若宿主哪天换成一个每次都新建键数组的实现，这里只是退回全扫，不会算错。
 * @param snapshot - Chat 快照根对象。
 * @param turn - 回合号。
 * @param record - 这一轮的账本。
 */
function foldTurn(snapshot, turn, record) {
    const nodes = nodesOf(snapshot);
    if (nodes === null)
        return;
    const keys = turnKeysOf(snapshot, turn);
    const count = keys.length;
    const get = nodes.get;
    const first = count > 0 ? asRecord(get.call(nodes, keys[0])) : null;
    const last = count > 1 ? asRecord(get.call(nodes, keys[count - 1])) : first;
    const unchanged = record.scanKeys === keys && record.scanCount === count
        && record.scanFirst === first && record.scanLast === last;
    if (!unchanged) {
        for (const key of keys) {
            const node = asRecord(get.call(nodes, key));
            if (node === null)
                continue;
            if (record.seenNodes.has(node))
                continue;
            record.seenNodes.set(node, true);
            foldNode(record, String(key), node);
        }
        record.scanKeys = keys;
        record.scanCount = count;
        record.scanFirst = first;
        record.scanLast = last;
    }
    // 流式兜底：正在写的这一步还没落成节点时，从 partial 里捞。
    const legacy = asRecord(snapshot.legacy);
    const partial = asRecord(legacy?.partial);
    if (partial !== null && partial.turn === turn) {
        foldBlocks(record, partial.blocks, 'p');
    }
}
/**
 * 编码一轮账本：`['/ppt-master', 'dsh-doc']` → `"/ppt-master|dsh-doc"`。
 *
 * 只有一个数据来源，所以不需要第二套真值；编码结果为原始值，React 用
 * `Object.is` 比较，值没变就不重渲染。数组本身按账本缓存，引用也稳定。
 * @param record - 这一轮的账本。
 * @returns 编码后的条目；没有技能时返回空数组。
 */
function encodeTurn(record) {
    if (record.order.length === 0)
        return EMPTY;
    const cached = record.encoded;
    if (cached !== null)
        return cached;
    const encoded = record.order.map((name) => (record.counts.get(name)?.gesture === true ? `/${name}` : name));
    record.encoded = encoded;
    return encoded;
}
/**
 * 取一轮的账本（并先把新节点折进去）。
 * @param snapshot - Chat 快照。
 * @param turn - 回合号。
 * @returns 账本；拿不到时返回 null。
 */
function bucketOf(snapshot, turn) {
    const record = recordOf(snapshot, turn);
    if (record === null)
        return null;
    const root = asRecord(snapshot);
    if (root !== null)
        foldTurn(root, turn, record);
    return record;
}
/* ------------------------------ 对外投影 ------------------------------ */
/**
 * 某一轮实际加载的技能，按首次出现顺序、同名只留一条（回答末尾那一排用）。
 * @param snapshot - Chat 快照。
 * @param turn - 回合号。
 * @returns 编码后的条目（账本没变时返回同一实例）。
 */
function viewOf(snapshot, turn) {
    const record = bucketOf(snapshot, turn);
    return record === null ? EMPTY : encodeTurn(record);
}
/**
 * 兼容入口：与 `viewOf` 同义，保留给离线断言使用。
 * @param snapshot - Chat 快照。
 * @param turn - 回合号。
 * @returns 编码后的条目。
 */
function collectTurnSkills(snapshot, turn) {
    return viewOf(snapshot, turn);
}
/**
 * 某一轮每个技能被调了几次（会话头部累计用）。
 * @param snapshot - Chat 快照。
 * @param turn - 回合号。
 * @returns 名字 → 次数与来源。
 */
function turnCountsOf(snapshot, turn) {
    const record = bucketOf(snapshot, turn);
    return record === null ? new Map() : record.counts;
}
/**
 * 选择器返回值：把一回合的技能压成一个字符串。
 *
 * 返回原始值而不是数组，是为了让 React 的 `Object.is` 能判定「没变」。
 * @param snapshot - Chat 快照。
 * @param turn - 回合号。
 * @returns 以 `|` 连接的条目串；空回合为空串。
 */
function keyOf(snapshot, turn) {
    const names = viewOf(snapshot, turn);
    return names.length === 0 ? exports.EMPTY_KEY : names.join(SEP);
}
/**
 * 把选择器返回的串拆回渲染项。
 * @param key - `keyOf` 的输出。
 * @returns 渲染项列表；空串得到空列表。
 */
function parseKey(key) {
    if (typeof key !== 'string' || key === '')
        return EMPTY_ITEMS;
    const items = [];
    for (const part of key.split(SEP)) {
        if (part === '')
            continue;
        items.push(part.startsWith('/')
            ? { name: part.slice(1), gesture: true }
            : { name: part, gesture: false });
    }
    return items;
}
/**
 * 还在进行中的回合号（用于输入框右侧的实时提示）。
 *
 * 判定顺序：最后一轮的计时没有 `endTime` → 在跑；计时表缺失时退回
 * 「有流式半成品或有运行中的调用」。
 * @param snapshot - Chat 快照。
 * @returns 回合号；没有进行中的回合返回 null。
 */
function runningTurnOf(snapshot) {
    const root = asRecord(snapshot);
    if (root === null)
        return null;
    const timeline = asRecord(root.timeline);
    const order = timeline?.turnOrder;
    if (!Array.isArray(order) || order.length === 0)
        return null;
    const turn = order[order.length - 1];
    if (typeof turn !== 'number')
        return null;
    // 0.4.1 起 ChatSnapshot 不再有 legacy：轮次开闭直接看 timeline.turns 的 TurnLocation.status。
    // open = 起点在窗口内且没有结束事件；closed = 已有 turn/end；unknown = 起止都不可知。
    const turns = timeline?.turns;
    if (turns !== null && turns !== undefined && typeof turns.get === 'function') {
        const location = asRecord(turns.get(turn));
        if (location !== null) {
            if (location.status === 'open')
                return turn;
            if (location.status === 'closed')
                return null;
        }
    }
    // 0.3.x 兼容：旧快照没有 timeline.turns，退回 legacy 计时表与运行中调用。
    const legacy = asRecord(root.legacy);
    const timings = legacy?.turnTimings;
    if (timings !== null && timings !== undefined && typeof timings.get === 'function') {
        const timing = asRecord(timings.get(turn));
        if (timing !== null) {
            // 有计时、且已有结束时刻 → 这一轮已经结束，实时提示让位给回答末尾那排。
            if (timing.endTime !== undefined && timing.endTime !== null)
                return null;
            return turn;
        }
    }
    const partial = asRecord(legacy?.partial);
    const running = legacy?.runningCalls;
    if (partial !== null || (Array.isArray(running) && running.length > 0))
        return turn;
    return null;
}
/** 空汇总。 */
const EMPTY_VIEW = { skills: EMPTY, totalCalls: 0 };
/**
 * 本会话（所有回合）的技能汇总，按最后使用倒序。
 *
 * 只读账本、不扫节点：每轮的账本已经在 `bucketOf` 里增量折好，这里只是把
 * 现有回合按顺序拼起来，所以没有再需要「节流」来压成本，也不会出现数字晚半拍。
 * @param snapshot - Chat 快照。
 * @param sessionId - 会话 id（保留参数：账本已按节点存储隔离会话）。
 * @returns 汇总；没有技能时返回空汇总。
 */
function sessionViewOf(snapshot, sessionId) {
    void sessionId;
    const root = asRecord(snapshot);
    if (root === null)
        return EMPTY_VIEW;
    const timeline = asRecord(root.timeline);
    const order = timeline?.turnOrder;
    if (!Array.isArray(order) || order.length === 0)
        return EMPTY_VIEW;
    /** 名字 → 累计次数、来源、最后一次出现的序号。 */
    const acc = new Map();
    let ordinal = 0;
    let totalCalls = 0;
    for (const turn of order) {
        if (typeof turn !== 'number')
            continue;
        const record = bucketOf(root, turn);
        if (record === null)
            continue;
        for (const [name, stat] of record.counts) {
            ordinal += 1;
            totalCalls += stat.count;
            const hit = acc.get(name);
            if (hit === undefined) {
                acc.set(name, { gesture: stat.gesture, count: stat.count, last: ordinal });
                continue;
            }
            hit.count += stat.count;
            if (stat.gesture)
                hit.gesture = true;
            hit.last = ordinal;
        }
    }
    if (acc.size === 0)
        return EMPTY_VIEW;
    const skills = [...acc]
        .sort((left, right) => right[1].last - left[1].last)
        .map(([name, stat]) => ({ name, gesture: stat.gesture, count: stat.count }));
    return { skills, totalCalls };
}
/**
 * 选择器返回值：把会话汇总压成一个字符串。
 *
 * 编码：`[/]名字*次数`，多项用 `|` 连接；空会话为空串。返回原始值，React 用
 * `Object.is` 判定，值没变就不重渲染。
 * @param snapshot - Chat 快照。
 * @param sessionId - 会话 id。
 * @returns 编码串。
 */
function sessionKeyOf(snapshot, sessionId) {
    const view = sessionViewOf(snapshot, sessionId);
    if (view.skills.length === 0)
        return exports.EMPTY_KEY;
    return view.skills
        .map((skill) => `${skill.gesture ? '/' : ''}${skill.name}*${skill.count}`)
        .join(SEP);
}
/**
 * 把选择器返回值拆回渲染项。
 * @param key - `sessionKeyOf` 的输出。
 * @returns 汇总；空串返回空汇总。
 */
function parseSessionKey(key) {
    if (typeof key !== 'string' || key === '')
        return EMPTY_VIEW;
    const skills = [];
    let totalCalls = 0;
    for (const part of key.split(SEP)) {
        if (part === '')
            continue;
        const star = part.lastIndexOf('*');
        const raw = star === -1 ? part : part.slice(0, star);
        const parsed = star === -1 ? 1 : Number.parseInt(part.slice(star + 1), 10);
        const count = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
        const gesture = raw.startsWith('/');
        const name = gesture ? raw.slice(1) : raw;
        if (name === '')
            continue;
        skills.push({ name, gesture, count });
        totalCalls += count;
    }
    return { skills, totalCalls };
}
/**
 * 实时提示的选择器：只在「最新一轮还在跑」时返回非空串。
 * @param snapshot - Chat 快照。
 * @returns 技能串；不在跑或没技能时为空串。
 */
function liveKeyOf(snapshot) {
    const turn = runningTurnOf(snapshot);
    if (turn === null)
        return exports.EMPTY_KEY;
    return keyOf(snapshot, turn);
}
/**
 * 从座位下发的 `turn` 里取回合号。
 *
 * 0.3.0 给的是 `TurnLocation` 对象（取 `.turn`）；旧版本若直接给数字也认。
 * @param value - `TurnLocation` 或数字。
 * @returns 回合号；取不到返回 null。
 */
function turnNumberOf(value) {
    if (typeof value === 'number')
        return Number.isFinite(value) ? value : null;
    const record = asRecord(value);
    if (record === null)
        return null;
    const inner = record.turn;
    return typeof inner === 'number' && Number.isFinite(inner) ? inner : null;
}

			},
			"src/client/trail.module.css": function (module, exports, require) {
			"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const css = "/* dsh-skill-trail 的全部样式。\n *\n * 只用 DSH 的主题变量（`--dsw-alias-*`），每个都带兜底色，所以浅色/深色主题\n * 都跟着走，换主题不用改这里。类名在构建时按文件名加前缀，不会和别的插件撞。\n */\n\n/* ---------- 回答末尾那一排 ---------- */\n\n.trail_trail {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 4px;\n}\n\n/* 极淡的引导字：让「一排胶囊」一眼读成技能，而不是某种状态徽章 */\n.trail_lead {\n  font-size: 11px;\n  line-height: 16px;\n  color: var(--dsw-alias-label-tertiary, rgba(255, 255, 255, 0.45));\n  user-select: none;\n}\n\n.trail_chip {\n  display: inline-block;\n  max-width: 260px;\n  padding: 0 7px;\n  border: 1px solid var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.14));\n  border-radius: 999px;\n  background: transparent;\n  color: var(--dsw-alias-label-secondary, rgba(255, 255, 255, 0.72));\n  font-size: 11px;\n  line-height: 16px;\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  cursor: default;\n}\n\n/* 手势来源：沿用 DSH 自己的 `/名字` 记号，边框略实一点以便和模型调用的分开 */\n.trail_chipGesture {\n  border-color: var(--dsw-alias-border-l3, rgba(255, 255, 255, 0.28));\n  color: var(--dsw-alias-label-primary, #f2f3f5);\n}\n\n/* ---------- 会话头部那颗入口 ---------- */\n\n/* 与相邻的 `创造模式` / `1 个后台任务` 完全同档：12px、label-tertiary、无边框、\n   透明底（那两路的 CSS 就是 border: 0 + transparent）。只有 hover/展开时提亮，\n   不再有任何胶囊描边。 */\n.trail_trigger {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  max-width: 220px;\n  min-height: 28px;\n  padding: 3px 2px;\n  border: 0;\n  border-radius: var(--dsw-radius-sm);\n  background: transparent;\n  color: var(--dsw-alias-label-tertiary);\n  font-size: 12px;\n  line-height: 18px;\n  cursor: pointer;\n}\n\n.trail_trigger:focus-visible {\n  color: var(--dsw-alias-label-secondary);\n}\n\n.trail_trigger[aria-expanded='true'] {\n  color: var(--dsw-alias-label-secondary);\n}\n\n@media (hover: hover) {\n  .trail_trigger:hover {\n    color: var(--dsw-alias-label-secondary);\n  }\n}\n\n.trail_triggerLabel {\n  flex: none;\n  color: inherit;\n}\n\n.trail_triggerName {\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  color: inherit;\n}\n\n.trail_triggerMore {\n  flex: none;\n  color: inherit;\n  opacity: 0.8;\n}\n\n.trail_caret {\n  flex: none;\n  font-size: 10px;\n  line-height: 1;\n  color: inherit;\n  opacity: 0.7;\n}\n\n/* ---------- 门户面板 ---------- */\n\n.trail_panel {\n  position: fixed;\n  z-index: 80;\n  border: 1px solid var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.14));\n  border-radius: 10px;\n  background: var(--dsw-alias-bg-base, #232427);\n  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.34);\n  color: var(--dsw-alias-label-primary, #f2f3f5);\n  font-size: 12px;\n  line-height: 18px;\n  overflow: hidden;\n}\n\n.trail_panelHead {\n  padding: 8px 10px;\n  border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.08));\n  color: var(--dsw-alias-label-tertiary, rgba(255, 255, 255, 0.5));\n  font-size: 11px;\n}\n\n.trail_panelBody {\n  max-height: 280px;\n  overflow-y: auto;\n  padding: 4px;\n}\n\n.trail_row {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  padding: 5px 8px;\n  border-radius: 6px;\n}\n\n.trail_row:hover {\n  background: color-mix(in oklab, var(--dsw-alias-label-primary, #fff) 7%, transparent);\n}\n\n.trail_rowName {\n  flex: 1 1 auto;\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.trail_rowCount {\n  flex: none;\n  color: var(--dsw-alias-label-tertiary, rgba(255, 255, 255, 0.5));\n  font-variant-numeric: tabular-nums;\n}\n\n/* ---------- 输入框右侧的实时提示 ---------- */\n\n.trail_live {\n  display: inline-flex;\n  align-items: center;\n  gap: 5px;\n  max-width: 200px;\n  height: 24px;\n  padding: 0 8px;\n  border: 1px solid var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.14));\n  border-radius: 999px;\n  color: var(--dsw-alias-label-secondary, rgba(255, 255, 255, 0.72));\n  font-size: 11px;\n  line-height: 16px;\n  cursor: default;\n}\n\n.trail_liveText {\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.trail_dot {\n  flex: none;\n  width: 6px;\n  height: 6px;\n  border-radius: 50%;\n  background: currentColor;\n  animation: skillTrailBlink 1.4s ease-in-out infinite;\n}\n\n@keyframes skillTrailBlink {\n  0%,\n  100% {\n    opacity: 0.25;\n  }\n  50% {\n    opacity: 1;\n  }\n}\n\n/* 系统开了「减少动效」就不闪，改成常亮 —— 纯 CSS，不占 JS 时间片 */\n@media (prefers-reduced-motion: reduce) {\n  .trail_dot {\n    animation: none;\n    opacity: 0.8;\n  }\n}\n";
const tagId = "dsh-skill-trail/trail";
if (typeof document !== "undefined" && document.querySelector("style[data-plugin-css=" + JSON.stringify(tagId) + "]") === null) {
  const style = document.createElement("style");
  style.setAttribute("data-plugin-css", tagId);
  style.textContent = css;
  document.head.appendChild(style);
}
exports.default = {"trail":"trail_trail","lead":"trail_lead","chip":"trail_chip","chipGesture":"trail_chipGesture","trigger":"trail_trigger","triggerLabel":"trail_triggerLabel","triggerName":"trail_triggerName","triggerMore":"trail_triggerMore","caret":"trail_caret","panel":"trail_panel","panelHead":"trail_panelHead","panelBody":"trail_panelBody","row":"trail_row","rowName":"trail_rowName","rowCount":"trail_rowCount","live":"trail_live","liveText":"trail_liveText","dot":"trail_dot"};
			},
		};
		function __dshRequire(id) {
			var cached = __cache.get(id);
			if (cached !== undefined) return cached.exports;
			var factory = __modules[id];
			if (factory === undefined) throw new Error("dsh-skill-trail: unknown bundled module " + id);
			var record = { exports: {} };
			__cache.set(id, record);
			factory(record, record.exports, __dshModuleRequire);
			return record.exports;
		}
		// A bundled factory calling require() must reach the platform table for
		// seeded specifiers and the internal registry for everything bundled.
		function __dshModuleRequire(id) {
			if (__modules[id] !== undefined) return __dshRequire(id);
			return require(id);
		}
		// The entry module owns the bundle's public exports. Dispatching it with
		// THIS module object (rather than a fresh record) is what makes the
		// loader see the real export surface.
		var __entryFactory = __modules["src/client/index.tsx"];
		if (__entryFactory === undefined) throw new Error("dsh-skill-trail: entry module src/client/index.tsx is missing from the bundle");
		__cache.set("src/client/index.tsx", module);
		__entryFactory(module, exports, __dshModuleRequire);
		return module.exports;
	}
});
