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
 * 为什么这样做就够（0.2.2-rc.5 真机核实）：
 *   - 座位是 session 作用域，标准 props 自带 `useChat` 选择器（`slots.ts:403`），
 *     不需要像参考插件那样用 global store 中转；
 *   - 选择器返回**字符串**，值没变 React 不重渲染；投影结果按快照缓存，
 *     多个组件问同一个回合只算一次。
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
 * 数据从哪来（0.2.2-rc.5 源码依据，见 `docs/M0-扩展点核实.md`）：
 *   - 一轮的节点清单：`snapshot.locations.getTurn(turn)`（不用从头扫全表）；
 *   - 工具调用：`snapshot.nodes.get(key)` 的 `tool-call` 节点，技能名在
 *     `data.root` 里（已落地取 `root.call.argsRaw`，执行中取 `root.argsRaw`）；
 *   - 流式中的半成品：`snapshot.legacy.partial.blocks`（同一回合时兜底）；
 *   - 用户手势：这一轮用户消息文本里的 `/技能名`（宿主会直接把技能正文注入，
 *     不产生 `skill` 工具调用）。
 *
 * 编码约定（决定了这里为什么不需要第二个真值来源）：
 *   一个回合的技能序列被压成**一个字符串** —— `['/ppt-master', 'dsh-doc']`
 *   → `"/ppt-master|dsh-doc"`。带 `/` 前缀的是用户手势，不带的是模型自己调的。
 *   字符串是原始值：React 用 `Object.is` 比较选择器返回，值没变就不重渲染。
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.EMPTY_KEY = exports.SKILL_TOOL = void 0;
exports.isSkillTool = isSkillTool;
exports.skillNameFromArgs = skillNameFromArgs;
exports.skillsInText = skillsInText;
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
/**
 * 用户手打的技能手势：`/技能名`。
 *
 * 前面必须是行首或空白；后面允许行尾、空白、中文标点或汉字 —— 中文输入法里
 * 「/ppt-master做PPT」不带空格是常态，旧规则要求后面必须空白，这种写法会被漏掉。
 * 斜杠和点仍然不算边界，所以 `/usr/local/bin`、`1/2` 这类不会被误认。
 */
const GESTURE = /(^|[\s\u3000])\/([a-z0-9][a-z0-9._-]*)(?=$|[\s\u3000，。、；：！？）】》“”‘’"']|[\u4e00-\u9fff])/gu;
/** 空结果：同一个只读实例，省掉每次新建数组。 */
const EMPTY = Object.freeze([]);
/** 渲染项的空结果（与 EMPTY 分开，避免类型断言）。 */
const EMPTY_ITEMS = Object.freeze([]);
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
/**
 * 从一段文本里取用户手打的 `/技能名`。
 * @param text - 用户消息正文。
 * @returns 技能名列表，按出现顺序，已去重。
 */
function skillsInText(text) {
    if (typeof text !== 'string' || text.indexOf('/') === -1)
        return EMPTY;
    const found = [];
    const pattern = new RegExp(GESTURE.source, GESTURE.flags);
    let match = pattern.exec(text);
    while (match !== null) {
        const name = match[2];
        // 纯数字（`/2`）与斜杠路径（`/.cache`）不是技能名。
        if (name !== '' && /[a-z]/u.test(name) && found.indexOf(name) === -1)
            found.push(name);
        match = pattern.exec(text);
    }
    return found.length === 0 ? EMPTY : found;
}
/* ------------------------------ 快照读取 ------------------------------ */
function asRecord(value) {
    return value !== null && typeof value === 'object' ? value : null;
}
/** 空结果（同一实例）。 */
const EMPTY_SKILL = { name: '', callId: '' };
/**
 * 一个 `tool-call` 节点（或 `runningCalls` 项）对应的技能名。
 * @param root - `data.root` / 运行中的调用对象。
 * @returns 技能名与 callId；不是技能调用或名字未知时都为空串。
 */
function skillOfToolRoot(root) {
    const record = asRecord(root);
    if (record === null)
        return EMPTY_SKILL;
    if (!isSkillTool(record.name))
        return EMPTY_SKILL;
    const callId = typeof record.callId === 'string' ? record.callId : '';
    // 已落地：参数挂在 `call` 上；调用头滑出窗口时 `call` 为 null，名字不可知。
    const call = asRecord(record.call);
    if (call !== null) {
        const name = skillNameFromArgs(call.argsRaw);
        if (name !== '')
            return { name, callId };
        if (call.argsRaw === undefined)
            return { name: '', callId };
    }
    // 执行中（phase: 'start'）参数在顶层。
    return { name: skillNameFromArgs(record.argsRaw), callId };
}
/**
 * 助手块里的技能调用（流式进行中的半成品走这条路）。
 *
 * 注意：同一个调用会同时出现在 `tool-call` 节点和助手消息的 `blocks` 里，
 * 两处 `callId` 相同，由 `push` 去重。
 * @param blocks - `AssistantBlock[]`。
 * @param push - 收下一条（带 callId）。
 */
function collectFromBlocks(blocks, push) {
    if (!Array.isArray(blocks))
        return;
    for (const block of blocks) {
        const record = asRecord(block);
        if (record === null)
            continue;
        if (record.kind !== 'tool-call')
            continue;
        if (!isSkillTool(record.name))
            continue;
        const name = skillNameFromArgs(record.argsRaw);
        if (name !== '')
            push(name, typeof record.callId === 'string' ? record.callId : '');
    }
}
/**
 * 人类消息里的技能手势。
 * @param content - `ContentBlock[]`。
 * @param push - 收下一条（手势）。
 */
function collectFromContent(content, push) {
    if (!Array.isArray(content))
        return;
    for (const block of content) {
        const record = asRecord(block);
        if (record === null)
            continue;
        if (record.type !== 'text' || typeof record.text !== 'string')
            continue;
        for (const name of skillsInText(record.text))
            push(name);
    }
}
/** 人类发言的节点种类（现版本是 user，另三种是同一语义的邻居）。 */
const HUMAN_KINDS = new Set(['user', 'steering', 'turn-trigger', 'context']);
/** 空账本：同一实例，省掉每次新建。 */
const EMPTY_BUCKET = { counts: new Map(), keys: EMPTY };
/**
 * 收集某一轮加载的技能与次数。
 *
 * 同名既被手打又被模型调用时，`gesture` 置真（手势语义更明确），次数照常累加。
 * @param snapshot - Chat 快照（形状宽松，缺字段一律当空）。
 * @param turn - 回合号。
 * @param keyList - 该回合的节点 key 列表（调用方已取好，避免重复 `getTurn`）。
 * @returns 该轮账本。
 */
function computeTurnBucket(snapshot, turn, keyList = EMPTY) {
    if (!Number.isFinite(turn) || turn < 0)
        return EMPTY_BUCKET;
    const root = asRecord(snapshot);
    if (root === null)
        return EMPTY_BUCKET;
    const counts = new Map();
    /** 已计过的 callId：同一个调用在快照里有两份（独立节点 + 助手块），只算一次。 */
    const seenCalls = new Set();
    const push = (name, gesture, callId = '') => {
        if (typeof name !== 'string' || name === '')
            return;
        if (callId !== '') {
            if (seenCalls.has(callId))
                return;
            seenCalls.add(callId);
        }
        const hit = counts.get(name);
        if (hit === undefined) {
            counts.set(name, { count: 1, gesture });
            return;
        }
        // 同名但来源不同（你手打 `/x`，模型又调了 x）只算一次，保留「你指定的」标记。
        if (hit.gesture !== gesture) {
            hit.gesture = true;
            return;
        }
        hit.count += 1;
    };
    const nodes = asRecord(root.nodes);
    const keys = keyList;
    if (Array.isArray(keys)) {
        for (const key of keys) {
            const node = typeof nodes?.get === 'function'
                ? asRecord(nodes.get(key))
                : null;
            if (node === null)
                continue;
            const kind = node.kind;
            if (kind === 'tool-call') {
                const data = asRecord(node.data);
                const hit = skillOfToolRoot(data?.root);
                if (hit.name !== '')
                    push(hit.name, false, hit.callId);
                continue;
            }
            if (kind === 'assistant-step') {
                const data = asRecord(node.data);
                collectFromBlocks(data?.blocks, (name, callId) => push(name, false, callId));
                continue;
            }
            if (typeof kind === 'string' && HUMAN_KINDS.has(kind)) {
                const data = asRecord(node.data);
                collectFromContent(data?.content ?? node.content, (name) => push(name, true));
            }
        }
    }
    // 流式兜底：正在写的这一步还没落成 tool-call 节点时，从 partial 里捞。
    const legacy = asRecord(root.legacy);
    const partial = asRecord(legacy?.partial);
    if (partial !== null && partial.turn === turn) {
        collectFromBlocks(partial.blocks, (name, callId) => push(name, false, callId));
    }
    if (counts.size === 0)
        return EMPTY_BUCKET;
    const encoded = [];
    for (const [name, stat] of counts)
        encoded.push(stat.gesture ? `/${name}` : name);
    return { counts, keys: encoded };
}
/* ------------------------------ 缓存与选择器 ------------------------------ */
/** 取某一回合的节点 key 列表（形状不认识时返回空）。 */
function turnKeysOf(snapshot, turn) {
    const locations = asRecord(snapshot.locations);
    const keys = typeof locations?.getTurn === 'function'
        ? locations.getTurn(turn)
        : EMPTY;
    return Array.isArray(keys) ? keys : EMPTY;
}
/**
 * 一个节点的「内容细节」：阶段 + 参数长度（或 assistant 块数 + 末块参数长度）。
 *
 * 关键点：**参数到达不会新增节点**，只会让同一个节点的内容变长。旧版指纹只看
 * 「节点个数 + 最后节点锚号」，于是参数到了也判成「没变」，统计要等下一个节点
 * 出现才刷新 —— 这就是「技能用了、统计反应一会才出来」的根因。
 * @param node - Chat 节点。
 * @returns 细节串。
 */
function turnDetailOf(node) {
    const record = asRecord(node);
    if (record === null)
        return '';
    const anchor = typeof record.anchorSeq === 'number' ? record.anchorSeq : '';
    const data = asRecord(record.data);
    const root = asRecord(data?.root);
    if (root !== null) {
        const phase = typeof root.phase === 'string' ? root.phase : '';
        const call = asRecord(root.call);
        const args = typeof root.argsRaw === 'string'
            ? root.argsRaw
            : typeof call?.argsRaw === 'string' ? call.argsRaw : '';
        return `${String(anchor)}:${phase}:${args.length}`;
    }
    const blocks = data?.blocks;
    if (Array.isArray(blocks)) {
        const last = asRecord(blocks[blocks.length - 1]);
        const args = typeof last?.argsRaw === 'string' ? last.argsRaw.length : 0;
        return `${String(anchor)}:b${blocks.length}:${args}`;
    }
    return String(anchor);
}
/**
 * 一轮的内容指纹：节点个数 + 最后节点 key + 最后节点的内容细节。
 *
 * 相对旧版多出来的就是「内容细节」，让「同一节点参数变长」也能被感知；
 * 已定型的回合（回合结束后内容不再变）命中率接近 100%，成本 O(1)。
 * @param snapshot - Chat 快照根对象。
 * @param keyList - 该回合节点 key 列表。
 * @returns 指纹串。
 */
function turnStampOf(snapshot, keyList) {
    if (keyList.length === 0)
        return '0';
    const last = keyList[keyList.length - 1];
    const nodes = asRecord(snapshot.nodes);
    const node = typeof nodes?.get === 'function'
        ? nodes.get(last)
        : null;
    return `${keyList.length}:${String(last)}:${turnDetailOf(node)}`;
}
/**
 * 一回合的缓存键：回合号 + 该回合第一个节点 key。
 *
 * 节点 key 是全局唯一的事件标识，所以跨会话不会串；不含节点个数，是为了让
 * 「压缩后窗口变短」仍能找回同一轮之前算出的结果。
 * @param turn - 回合号。
 * @param keyList - 该回合节点 key 列表。
 * @returns 缓存键。
 */
function turnCacheKey(turn, keyList) {
    const first = keyList.length > 0 ? String(keyList[0]) : '';
    return `${turn}|${first}`;
}
/**
 * 跨快照的回合账本缓存。
 *
 * 旧版是「快照 → 回合」的 WeakMap，等于每个新快照都要把所有回合重算一遍；
 * 长会话里每回合一个组件，流式时每帧几百次重算。改成按回合缓存后，只有
 * 指纹真的变了的回合才重算。
 */
const TURN_CACHE = new Map();
/** 缓存上限：超了从最早的开始丢（Map 保持插入顺序）。 */
const TURN_CACHE_LIMIT = 4000;
/**
 * 带缓存的账本入口。
 *
 * 内容被裁（上下文压缩后调用头丢失、`call` 变 null）导致这一轮算空时，
 * **沿用之前记住的非空结果** —— 统计宁可多，不能因为窗口滑动就凭空变少。
 * @param snapshot - Chat 快照。
 * @param turn - 回合号。
 * @returns 该轮账本。
 */
function bucketOf(snapshot, turn) {
    const root = asRecord(snapshot);
    if (root === null || !Number.isFinite(turn) || turn < 0)
        return EMPTY_BUCKET;
    const keyList = turnKeysOf(root, turn);
    const cacheKey = turnCacheKey(turn, keyList);
    const stamp = turnStampOf(root, keyList);
    const cached = TURN_CACHE.get(cacheKey);
    if (cached !== undefined && cached.stamp === stamp)
        return cached.bucket;
    const computed = computeTurnBucket(root, turn, keyList);
    // 这一轮以前有技能、现在算不出来（调用头被裁）→ 用记住的那份，别让统计变少。
    if (computed.counts.size === 0 && cached !== undefined && cached.bucket.counts.size > 0) {
        // 顺手把指纹前进到当前值：下次同样的快照直接命中，不再重复做一次空计算。
        TURN_CACHE.set(cacheKey, { stamp, bucket: cached.bucket });
        return cached.bucket;
    }
    TURN_CACHE.set(cacheKey, { stamp, bucket: computed });
    if (TURN_CACHE.size > TURN_CACHE_LIMIT) {
        const oldest = TURN_CACHE.keys().next().value;
        if (oldest !== undefined)
            TURN_CACHE.delete(oldest);
    }
    return computed;
}
/**
 * 某一轮实际加载的技能，按首次出现顺序、同名只留一条（回答末尾那一排用）。
 * @param snapshot - Chat 快照。
 * @param turn - 回合号。
 * @returns 编码后的条目（同一快照同一回合返回同一实例）。
 */
function viewOf(snapshot, turn) {
    return bucketOf(snapshot, turn).keys;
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
    return bucketOf(snapshot, turn).counts;
}
/**
 * 选择器返回值：把一回合的技能压成一个字符串。
 *
 * 返回原始值而不是数组，是为了让 React 的 `Object.is` 能判定「没变」——
 * 数组每次新建实例，会让每个快照都重渲染一次。
 * @param snapshot - Chat 快照。
 * @param turn - 回合号。
 * @returns 以 `|` 连接的条目串；空回合为空串。
 */
function keyOf(snapshot, turn) {
    const names = viewOf(snapshot, turn);
    return names.length === 0 ? '' : names.join(SEP);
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
 * 头部统计的节流窗口（毫秒）。
 *
 * 进行中的回合只要「没有新增节点」（指纹不变），窗口内复用上一次汇总 ——
 * 出字时不再逐帧扫全表，数字最多晚半拍。换了新节点立即重算。
 */
const SWEEP_MS = 180;
const SWEEP = new Map();
/**
 * 本会话（所有回合）的技能汇总，按最后使用倒序。
 *
 * 每回合走 `bucketOf` 的跨快照缓存（指纹含「最后节点参数长度」，参数到达即失效），
 * 所以统计不再等下一个节点出现才刷新；上下文压缩丢了调用头时，用记住的历史兜底。
 * @param snapshot - Chat 快照。
 * @param sessionId - 会话 id（节流分桶用；为空时按单一桶处理）。
 * @returns 汇总；没有技能时返回空汇总。
 */
function sessionViewOf(snapshot, sessionId) {
    const root = asRecord(snapshot);
    if (root === null)
        return EMPTY_VIEW;
    const timeline = asRecord(root.timeline);
    const order = timeline?.turnOrder;
    if (!Array.isArray(order) || order.length === 0)
        return EMPTY_VIEW;
    const bucketKey = sessionId === '' ? '_' : sessionId;
    const running = runningTurnOf(root);
    const now = Date.now();
    const runningKeys = running === null ? EMPTY : turnKeysOf(root, running);
    const runningStamp = running === null ? '' : turnStampOf(root, runningKeys);
    const throttleKey = running === null ? '' : `${bucketKey}|${running}`;
    const swept = SWEEP.get(bucketKey);
    if (swept !== undefined
        && running !== null
        && swept.throttleKey === throttleKey
        && swept.stamp === runningStamp
        && now - swept.at < SWEEP_MS) {
        return swept.view;
    }
    /** 名字 → 累计次数、来源、最后一次出现的序号。 */
    const acc = new Map();
    let ordinal = 0;
    let totalCalls = 0;
    for (const turn of order) {
        if (typeof turn !== 'number')
            continue;
        const bucket = bucketOf(root, turn);
        for (const [name, stat] of bucket.counts) {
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
    if (acc.size === 0) {
        SWEEP.set(bucketKey, { at: now, throttleKey, stamp: runningStamp, view: EMPTY_VIEW });
        return EMPTY_VIEW;
    }
    const skills = [...acc]
        .sort((left, right) => right[1].last - left[1].last)
        .map(([name, stat]) => ({ name, gesture: stat.gesture, count: stat.count }));
    const view = { skills, totalCalls };
    SWEEP.set(bucketKey, { at: now, throttleKey, stamp: runningStamp, view });
    return view;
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
        return '';
    return view.skills
        .map((skill) => `${skill.gesture ? '/' : ''}${skill.name}*${skill.count}`)
        .join('|');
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
    for (const part of key.split('|')) {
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
        return '';
    return keyOf(snapshot, turn);
}
/** 供组件与测试复用的空串常量。 */
exports.EMPTY_KEY = '';
/**
 * 从座位下发的 `turn` 里取回合号。
 *
 * 0.2.2-rc.5 给的是 `TurnLocation` 对象（取 `.turn`）；旧版本若直接给数字也认。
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
