
// ---- src/index.ts ----
/**
 * 宿主半边：本插件没有任何宿主能力。
 *
 * 存在的唯一理由：Loader 按包名挂一行 entry，需要一个能 import 的 ESM 入口，
 * 并从中取 `apply`。真正的界面全在浏览器半边（`src/client`）。
 *
 * 刻意的约束（「极致轻量」的落点）：
 *   - 不注入任何服务，宿主侧零内存占用；
 *   - 不注册任何 `/api` 路由，不读文件，不联网；
 *   - 只导出 `apply`，加载开销就是一次空函数调用。
 *
 * @returns 无。
 */
function apply() { }


export { apply };
