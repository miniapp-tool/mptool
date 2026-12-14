import type { TrivialComponentOptions } from "../component/index.js";
import type { TrivialPageOptions } from "../page/index.js";

export interface AppConfigCommonOptions {
  /** 主页页面名称或路径 */
  home?: string;

  /**
   * 跳转延迟执行的最长时间，单位 ms
   *
   * 异步 onNavigate 方法用时过久会直接调转
   *
   * @default 200
   */
  maxDelay?: number;

  /**
   * 允许进行跳转据页面首屏渲染后的最小间隔时间，单位 ms
   *
   * @default 100
   */
  minInterval?: number;

  /**
   * 导航锁的最长持有时间，单位 ms
   *
   * 目标页未能触发 `onReady` 时，锁会在该时间后强制释放，避免导航永久失效。
   *
   * @default 5000
   */
  lockTimeout?: number;

  /**
   * 自定义扩展组件
   *
   * 时机在框架执行扩展之前，可为每个组件挂载实例方法
   *
   * @param options - 组件选项
   */
  extendComponent?: (options: TrivialComponentOptions) => void;

  /**
   * 自定义注入组件
   *
   * 时机在框架执行扩展之后、组件注册之前，仅执行一次，这意味着你可以覆盖框架的方法
   *
   * @param options - 组件选项
   */
  injectComponent?: (options: TrivialComponentOptions) => void;

  /**
   * 自定义扩展页面，在框架执行扩展之前
   *
   * @param name - 页面名称
   * @param options - 页面选项
   */
  extendPage?: (name: string, options: TrivialPageOptions) => void;

  /**
   * 自定义注入页面
   *
   * 在框架执行扩展之后，这意味着你可以覆盖框架的方法
   *
   * @param name - 页面名称
   * @param options - 页面选项
   */
  injectPage?: (name: string, options: TrivialPageOptions) => void;

  /**
   * 页面热更新代码地址模板，`$name` 会被替换为页面名称
   *
   * 开启后，框架会在页面注册时检测 `globalThis` 上由 `@mptool/run` 的 `installGlobal()` 挂载的 `createFunction`；
   * 若存在，则异步拉取该地址的代码并执行，将返回的方法对象（对象属性即页面方法）合并到页面实例上。
   *
   * 热更新是尽力而为的，不阻塞页面注册与加载；拉取或执行失败时静默跳过。
   *
   * @example
   *   `https://example.com/hotReloadCode/$name`;
   */
  hotReloadPattern?: string;

  /**
   * 页面热更新拉取的超时时间，单位 ms
   *
   * 超时后视为该页面没有可用热更新，并释放等待中的页面实例；晚到的响应会被忽略。
   *
   * @default 10000
   */
  hotReloadTimeout?: number;
}
export interface RoutePathConfig {
  /**
   * 当你给出的页面路径或简称无法通过 routeMap 解析时，会回退到此路径
   *
   * 填入小程序路径模式，小程序路径模式是一个路径字符串，用 `$name` 表示小程序简称的位置
   *
   * 例子: 你可以填入 `/pages/$name/$name` 来表达:
   *
   * - `main': '/pages/main/main`
   * - `user': '/pages/user/user`
   */
  defaultPage: string;

  /**
   * 你可以直接以对象形式表示简称到路径的映射。如:
   *
   * ```js
   * {
   *   main: "/pages/main/main",
   *   cart: "/pages/cart/cart",
   *   user: "/pages/user/user"
   * }
   * ```
   *
   * 也支持以在页面复杂的情况下数组格式表示小程序路径映射，数组的元素有两种填写方式:
   *
   * - `[页面简称, 小程序路经]`
   * - `[页面简称数组, 小程序路经模式]`
   *
   *   小程序路径模式是一个路径字符串，用 `$name` 表示小程序简称的位置
   *
   * 如:
   *
   * ```js
   * [
   *   [["main", "cart", "user"], "/pages/$name/$name"],
   *   [["search", "details", "order"], "/shop/$name/$name"],
   *   ["about", "/others/about/about"],
   * ];
   * ```
   *
   * 等效于:
   *
   * ```js
   * {
   *   main: "/pages/main/main",
   *   cart: "/pages/cart/cart",
   *   user: "/pages/user/user",
   *   search: "/shop/search/search",
   *   details: "/shop/details/details",
   *   order: "/shop/order/order",
   *   about: "/others/about/about"
   * }
   * ```
   *
   * 无法解析的路径会回退到 `defaultPage`
   */
  pages?: Record<string, string> | [string | string[], string][];
}

export interface RouteCustomConfig {
  /**
   * 获得页面路径
   *
   * @param pageName - 页面简称
   * @returns 页面路径
   */
  getPath: (pageName: string) => string;
}

export type AppConfigOptions = AppConfigCommonOptions & (RoutePathConfig | RouteCustomConfig);
