import type { bind } from "../bridge.js";
import type { RefMap } from "../component/index.js";
import type { InstanceEmitterMethods } from "../emitter/index.js";
import type { NavigatorMethods } from "../navigator/index.js";

export type PageQuery = Record<string, string>;

export interface PageState {
  /** 是否是打开的第一个页面 */
  firstOpen: boolean;

  /**
   * 业务自定义状态
   *
   * 每个页面实例会在 `onLoad` 时得到一份独立的 `$state`，初始值取自页面定义上由实例创建前生命周期（`onAppLaunch` / `onPreload` /
   * `onNavigate`）**同步**写入的状态；异步回调中写入的状态不会在 `onLoad` 时被继承。
   *
   * Custom page state. Every page instance receives its own copy of `$state` when `onLoad` fires,
   * seeded from the state written by the pre-instance lifecycles (`onAppLaunch` / `onPreload` /
   * `onNavigate`), so it is safe to store per-instance data here.
   */
  [key: string]: unknown;
}

export interface ExtendedPageLifeCycles {
  /**
   * 在页面注册时调用
   *
   * 此时页面的 this 还不可用
   */
  onRegister: () => void;

  /**
   * 在 `App.onLaunch` 触发时调用
   *
   * @param App.onLaunch - 参数
   */
  onAppLaunch: (options: WechatMiniprogram.App.LaunchShowOption) => void | Promise<void>;

  /**
   * 小程序在切入后台后被唤醒
   *
   * @param time - 休眠时间 (单位 ms)
   */
  onAwake: (time: number) => void | Promise<void>;

  /**
   * 页面预加载时触发
   *
   * 可在其他页面中使用 `this.$preload(pageNameWithArgs|pageUrl)` 触发特定页面的预加载周期
   *
   * @param options - Url 参数对象
   */
  onPreload: (options: PageQuery) => void | Promise<void>;

  /**
   * 页面即将被导航时触发
   *
   * 需要在调用页面中使用框架提供的跳转方式 `this.$go(pageNameWithArgs|pageUrl)` 才能正确触发 `onNavigate`
   *
   * 另外需要特别注意第一次进入一个分包界面 或者是通过微信小程序二维码或微信内分享直接跳转到小程序子页面时同样不会触发
   */
  onNavigate: (options: PageQuery) => void | Promise<void>;
}

export interface ExtendedPageProperties {
  /** 当前页面名称 */
  $name: string;
  /** 一些由框架生成的页面状态 */
  $state: PageState;

  /**
   * 指定了 `ref` 的子组件实例映射
   *
   * 示例:
   *
   * ```html
   * <custom-component binding="$" ref="customComp" />
   * ```
   *
   * ```js
   * $Page({
   *   onLoad() {
   *     this.$refs.customComp; // 根据ref属性获取子组件的实例引用
   *   },
   * });
   * ```
   */
  $refs: RefMap;
}

export interface ExtendedPageMethods<
  Data extends WechatMiniprogram.IAnyObject,
  Custom extends WechatMiniprogram.IAnyObject,
>
  extends InstanceEmitterMethods, NavigatorMethods {
  /** 绑定组件函数 */
  // oxlint-disable-next-line id-length
  $: typeof bind;
  /** 获取当前页面实例，页面栈为空时返回 `undefined`。 */
  $currentPage: () => PageInstance<Data, Custom> | undefined;

  /**
   * 获得页面路径
   *
   * @param name - 页面简称
   */
  $getPath: (name: string) => string;

  /**
   * 提前预加载指定页面 (会触发对应页面的 `onPreload` 生命周期)
   *
   * 预加载依赖 `onPreload` 生命周期，仅 `@mptool/enhance` 提供；`@mptool/skyline-enhance` 不支持 预加载，因此该成员只声明在
   * enhance 的页面类型上。
   *
   * 该方法是**同步**的：只负责派发 `onPreload` 事件，不返回 Promise。
   *
   * @param pageName - 页面名称或页面的路径，可以带上 `queryString`
   *
   *   示例：
   *
   *   ```js
   *   this.$preload("main?id=xxx&target=xxx");
   *   this.$preload("/page/main?userName=xxx&action=xxx");
   *   ```
   */
  $preload: (pageName: string) => void;
}

export type PageInstance<
  Data extends WechatMiniprogram.IAnyObject,
  Custom extends WechatMiniprogram.IAnyObject,
> = WechatMiniprogram.OptionalInterface<WechatMiniprogram.Page.ILifetime & ExtendedPageLifeCycles> &
  WechatMiniprogram.Page.InstanceProperties &
  WechatMiniprogram.Page.InstanceMethods<Data> &
  ExtendedPageMethods<Data, Custom> &
  ExtendedPageProperties &
  WechatMiniprogram.Page.Data<Data> &
  Custom;

export type PageOptions<
  Data extends WechatMiniprogram.IAnyObject,
  Custom extends WechatMiniprogram.IAnyObject,
> = (Custom &
  Partial<WechatMiniprogram.Page.Data<Data>> &
  Partial<WechatMiniprogram.Page.ILifetime & ExtendedPageLifeCycles> &
  Partial<ExtendedPageProperties> & {
    options?: WechatMiniprogram.Component.ComponentOptions;
  }) &
  ThisType<PageInstance<Data, Custom>>;

export type PageConstructor = <
  Data extends WechatMiniprogram.IAnyObject,
  Custom extends WechatMiniprogram.IAnyObject,
>(
  name: string,
  options: PageOptions<Data, Custom>,
) => void;

export type TrivialPageInstance = PageInstance<
  WechatMiniprogram.IAnyObject,
  WechatMiniprogram.IAnyObject
>;

export type TrivialPageOptions = PageOptions<
  WechatMiniprogram.IAnyObject,
  WechatMiniprogram.IAnyObject
>;
