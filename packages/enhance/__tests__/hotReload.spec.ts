/* oxlint-disable typescript/no-dynamic-delete -- test cleanup of the global hook via dynamic key */
import "@mptool/mock";
import { createFunction } from "@mptool/run";
import { afterEach, describe, expect, it, vi } from "vitest";

import { $Config } from "../src/config/index.js";
import { ON_PAGE_READY, ON_PAGE_UNLOAD } from "../src/constant.js";
import { appEmitter } from "../src/emitter/index.js";
import {
  HOT_RELOAD_FUNCTION_KEY,
  clearHotReloadCache,
  getPendingHotReloadCount,
} from "../src/hotReload.js";
import { $Page } from "../src/page/index.js";

describe("page hot reload", () => {
  // oxlint-disable-next-line vitest/no-hooks -- reset hot-reload cache and timers between cases
  afterEach(() => {
    // 清理缓存、定时器与全局钩子，避免用例之间的状态泄漏（shuffle-safe）
    clearHotReloadCache();
    vi.useRealTimers();
    delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
  });

  /**
   * 模拟 wx.request 立即返回指定代码
   *
   * @param code - 返回的响应体代码
   * @param statusCode - 响应状态码，默认 200
   */
  const mockRequest = (code: string, statusCode = 200): void => {
    (globalThis as unknown as { wx: Record<string, unknown> }).wx.request = (option: {
      success?: (result: {
        statusCode: number;
        data: unknown;
        header: Record<string, string>;
        cookies: string[];
      }) => void;
    }): void => {
      option.success?.({
        statusCode,
        data: code,
        header: {},
        cookies: [],
      });
    };
  };

  /**
   * 捕获 wx.request 的 success 回调，返回手动触发回调的闭包（用于模拟异步拉取完成）
   *
   * @returns 返回触发 success 回调的闭包
   */
  const captureRequest = (): ((code: string, statusCode?: number) => void) => {
    let onSuccess: ((result: { statusCode: number; data: unknown }) => void) | undefined;

    (globalThis as unknown as { wx: Record<string, unknown> }).wx.request = (option: {
      success?: (result: { statusCode: number; data: unknown }) => void;
    }): void => {
      onSuccess = option.success;
    };

    return (code: string, statusCode = 200): void => {
      onSuccess?.({ statusCode, data: code });
    };
  };

  /**
   * 捕获 wx.request 的 success / fail 回调，用于手工制造各种终态
   *
   * @returns 触发 success / fail 的闭包
   */
  const captureRequestHandlers = (): {
    success: (code: string, statusCode?: number) => void;
    fail: (errMsg: string) => void;
  } => {
    let onFail: ((result: { errMsg: string }) => void) | undefined,
      onSuccess: ((result: { statusCode: number; data: unknown }) => void) | undefined;

    (globalThis as unknown as { wx: Record<string, unknown> }).wx.request = (option: {
      success?: (result: { statusCode: number; data: unknown }) => void;
      fail?: (result: { errMsg: string }) => void;
    }): void => {
      onSuccess = option.success;
      onFail = option.fail;
    };

    return {
      success: (code: string, statusCode = 200): void => {
        onSuccess?.({ statusCode, data: code });
      },
      fail: (errMsg: string): void => {
        onFail?.({ errMsg });
      },
    };
  };

  /**
   * 捕获 $Page 注册的页面选项
   *
   * @returns 返回读取注册页面选项的闭包
   */
  const capturePageOptions = (): (() => {
    onLoad?: (...args: unknown[]) => void;
    onReady?: (...args: unknown[]) => void;
    onUnload?: (...args: unknown[]) => void;
  }) => {
    let pageOptions: {
      onLoad?: (...args: unknown[]) => void;
      onReady?: (...args: unknown[]) => void;
      onUnload?: (...args: unknown[]) => void;
    } = {};

    (globalThis as unknown as { Page: unknown }).Page = (options: {
      onLoad?: (...args: unknown[]) => void;
      onReady?: (...args: unknown[]) => void;
      onUnload?: (...args: unknown[]) => void;
    }): void => {
      pageOptions = options;
    };

    return () => pageOptions;
  };

  it("should fetch and apply hot reload methods to the page instance", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    mockRequest("return { hotMethod() { return this.data.n + 1; } };");
    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: { n: 41 } };

    try {
      $Page("hotIndex", {});

      // 拉取在注册时同步完成（mock 同步回调），onLoad 时应用到实例
      getOptions().onLoad?.call(instance);

      expect((instance as unknown as { hotMethod: () => number }).hotMethod()).toBe(42);
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should bound the execution options of remote code", () => {
    const received: unknown[] = [];

    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = (
      args: string[],
      body: string,
      options?: {
        global?: boolean;
        maxSteps?: number;
        maxStack?: number;
        maxSourceLength?: number;
      },
    ): ((...callArgs: unknown[]) => unknown) => {
      received.push(options);

      return createFunction(args, body, options);
    };
    mockRequest("return { bounded() { return 1; } };");
    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = {};

    try {
      $Page("hotBounded", {});
      getOptions().onLoad?.call(instance);

      expect(received[0]).toStrictEqual({
        global: true,
        maxSteps: 200_000,
        maxStack: 128,
        maxSourceLength: 512 * 1024,
      });
      expect((instance as unknown as { bounded: () => number }).bounded()).toBe(1);
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should apply the returned method object directly", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    mockRequest("return { extra() { return this.data.v; } };");
    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: { v: 7 } };

    try {
      $Page("hotDirect", {});

      getOptions().onLoad?.call(instance);

      expect((instance as unknown as { extra: () => number }).extra()).toBe(7);
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should not fetch when createFunction is not mounted", () => {
    const spy = {
      calls: 0,
    };

    (globalThis as unknown as { wx: Record<string, unknown> }).wx.request = (): void => {
      spy.calls += 1;
    };
    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    $Page("hotNone", {});

    expect(spy.calls).toBe(0);
  });

  it("should not fetch when hotReloadPattern is not configured", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    const spy = {
      calls: 0,
    };

    (globalThis as unknown as { wx: Record<string, unknown> }).wx.request = (): void => {
      spy.calls += 1;
    };
    $Config({ defaultPage: "/pages/$name" });

    try {
      $Page("hotNoPattern", {});

      expect(spy.calls).toBe(0);
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should silently ignore invalid hot reload payloads", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    mockRequest("return 42;");
    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: { n: 1 } };

    try {
      $Page("hotInvalid", {});

      // 非法载荷不抛错，onLoad 正常执行
      expect(() => getOptions().onLoad?.call(instance)).not.toThrow();
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should ignore non-200 responses even when success fires", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    mockRequest("return { bad() { return 1; } };", 404);
    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} };

    try {
      $Page("hotNotFound", {});

      // 非 200 时 success 仍会触发，但不应应用热更新
      getOptions().onLoad?.call(instance);

      expect((instance as { bad?: () => number }).bad).toBeUndefined();
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should ignore empty responses and retry on the next registration", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    const spy = { calls: 0 };

    (globalThis as unknown as { wx: Record<string, unknown> }).wx.request = (option: {
      success?: (result: { statusCode: number; data: unknown }) => void;
    }): void => {
      spy.calls += 1;
      option.success?.({ statusCode: 200, data: "" });
    };
    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    try {
      $Page("hotEmpty", {});
      $Page("hotEmpty", {});

      // 200 空响应体（文件不存在）被忽略且不写入缓存，再次注册同一页面会重新拉取
      expect(spy.calls).toBe(2);
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should defer onHotReload to onReady when applied during onLoad", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    mockRequest("return { onHotReload() { this.data.applied = true; } };");
    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} };

    try {
      $Page("hotHookDeferred", {});

      // onLoad 应用热更新：此时尚未 ready，钩子应延迟到 onReady 时触发
      getOptions().onLoad?.call(instance);

      expect((instance.data as { applied?: boolean }).applied).toBeUndefined();

      // onReady 时自动触发钩子（以页面实例作为 this）
      getOptions().onReady?.call(instance);

      expect((instance.data as { applied?: boolean }).applied).toBe(true);
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should trigger onHotReload immediately when hot reload resolves after onReady", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    const resolveRequest = captureRequest();
    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} };

    try {
      $Page("hotHookLate", {});

      // 拉取尚未完成：onLoad 仅登记实例；页面随后完成 onReady
      getOptions().onLoad?.call(instance);
      getOptions().onReady?.call(instance);

      // 拉取在 onReady 之后完成：页面已 ready，应立即触发 onHotReload
      resolveRequest("return { onHotReload() { this.data.applied = true; } };");

      expect((instance.data as { applied?: boolean }).applied).toBe(true);
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should defer onHotReload to onReady when hot reload resolves after onLoad", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    const resolveRequest = captureRequest();
    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} };

    try {
      $Page("hotHookBetween", {});

      // 拉取在 onLoad 之后、onReady 之前完成：方法已应用，但钩子应挂起到 onReady
      getOptions().onLoad?.call(instance);
      resolveRequest("return { onHotReload() { this.data.applied = true; } };");

      expect((instance.data as { applied?: boolean }).applied).toBeUndefined();

      // onReady 时自动触发钩子
      getOptions().onReady?.call(instance);

      expect((instance.data as { applied?: boolean }).applied).toBe(true);
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should not break the page lifecycle when onHotReload throws or rejects", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    mockRequest('return { onHotReload() { throw new Error("boom"); } } };');
    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} };
    let userOnReadyCalled = false;

    try {
      $Page("hotHookThrows", {
        onReady(): void {
          userOnReadyCalled = true;
        },
      });

      getOptions().onLoad?.call(instance);

      // onHotReload 抛异常不应阻断用户 onReady
      expect(() => getOptions().onReady?.call(instance)).not.toThrow();
      expect(userOnReadyCalled).toBe(true);

      // 异步 onHotReload 返回被拒绝的 Promise 时同样被吞掉，不产生 unhandled rejection
      mockRequest('return { async onHotReload() { throw new Error("async boom"); } };');
      $Page("hotHookAsyncRejects", {});

      const asyncInstance = { data: {} };

      getOptions().onLoad?.call(asyncInstance);

      expect(() => getOptions().onReady?.call(asyncInstance)).not.toThrow();
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should not keep page instances waiting when createFunction is not mounted", () => {
    delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} };

    $Page("hotReloadNoFunction", {});

    getOptions().onLoad?.call(instance);

    // createFunction 未挂载：代码永远无法执行，实例不应被登记 (否则永久泄漏)
    expect(getPendingHotReloadCount()).toBe(0);
  });

  it("should release waiting instances when the response body is empty", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    const handlers = captureRequestHandlers();

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} };

    try {
      $Page("hotReloadPendingEmpty", {});

      getOptions().onLoad?.call(instance);

      expect(getPendingHotReloadCount()).toBe(1);

      // nginx 对不存在的文件返回 200 空响应体：确定没有热更新，释放实例
      handlers.success("", 200);

      expect(getPendingHotReloadCount()).toBe(0);
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should release waiting instances on non-200 responses", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    const handlers = captureRequestHandlers();

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} };

    try {
      $Page("hotReloadPending404", {});

      getOptions().onLoad?.call(instance);

      expect(getPendingHotReloadCount()).toBe(1);

      handlers.success("return {};", 404);

      expect(getPendingHotReloadCount()).toBe(0);
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should release waiting instances when the payload is not an object", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    const handlers = captureRequestHandlers();

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} };

    try {
      $Page("hotReloadPendingInvalid", {});

      getOptions().onLoad?.call(instance);

      expect(getPendingHotReloadCount()).toBe(1);

      handlers.success("return 42;", 200);

      expect(getPendingHotReloadCount()).toBe(0);
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should release waiting instances when the code fails to execute", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    const handlers = captureRequestHandlers();

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} };

    try {
      $Page("hotReloadPendingThrow", {});

      getOptions().onLoad?.call(instance);

      expect(getPendingHotReloadCount()).toBe(1);

      handlers.success("return {", 200);

      expect(getPendingHotReloadCount()).toBe(0);
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should release waiting instances when the request fails", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    const handlers = captureRequestHandlers();

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} };

    try {
      $Page("hotReloadPendingFail", {});

      getOptions().onLoad?.call(instance);

      expect(getPendingHotReloadCount()).toBe(1);

      handlers.fail("request:fail timeout");

      expect(getPendingHotReloadCount()).toBe(0);
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should clear the pending instance after a successful fetch", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    const handlers = captureRequestHandlers();

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} };

    try {
      $Page("hotReloadPendingSuccess", {});

      getOptions().onLoad?.call(instance);

      expect(getPendingHotReloadCount()).toBe(1);

      handlers.success("return { method() { return 1; } };");

      expect(getPendingHotReloadCount()).toBe(0);
      expect((instance as { method?: () => number }).method?.()).toBe(1);
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should drop waiting instances when the page unloads", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    const handlers = captureRequestHandlers();

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} };

    try {
      $Page("hotReloadUnload", {});

      getOptions().onLoad?.call(instance);

      expect(getPendingHotReloadCount()).toBe(1);

      // 页面在拉取完成前卸载：实例不得继续等待，否则晚到的方法会补挂到已关闭页面
      getOptions().onUnload?.call(instance);

      expect(getPendingHotReloadCount()).toBe(0);

      handlers.success("return { onHotReload() { this.data.applied = true; } };");

      expect((instance.data as { applied?: boolean }).applied).toBeUndefined();
      expect((instance as { onHotReload?: unknown }).onHotReload).toBeUndefined();
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should not fire a deferred onHotReload after the page unloads", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    const resolveRequest = captureRequest();

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} };

    try {
      $Page("hotReloadUnloadReady", {});

      // 拉取在 onLoad 之后、onReady 之前完成：方法已应用，钩子挂起到 onReady
      getOptions().onLoad?.call(instance);
      resolveRequest("return { onHotReload() { this.data.applied = true; } };");

      getOptions().onUnload?.call(instance);

      // 即便随后再触发 onReady，也不得执行已卸载页面的钩子
      getOptions().onReady?.call(instance);

      expect((instance.data as { applied?: boolean }).applied).toBeUndefined();
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should dedupe concurrent fetches for the same page", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    let requestCount = 0;

    (globalThis as unknown as { wx: Record<string, unknown> }).wx.request = (): void => {
      requestCount += 1;
    };

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    capturePageOptions();

    $Page("hotReloadInflight", {});

    // 拉取未返回时再次注册同一页面：不应重复发请求
    $Page("hotReloadInflight", {});

    expect(requestCount).toBe(1);
  });

  it("should release pending instances and allow a retry when the fetch times out", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    let requestCount = 0;

    (globalThis as unknown as { wx: Record<string, unknown> }).wx.request = (): void => {
      requestCount += 1;
    };

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
      hotReloadTimeout: 50,
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} };

    vi.useFakeTimers();

    $Page("hotReloadTimeout", {});

    getOptions().onLoad?.call(instance);

    expect(getPendingHotReloadCount()).toBe(1);

    // 超时：等待中的实例被释放，晚到的响应不会再补挂
    vi.advanceTimersByTime(50);

    expect(getPendingHotReloadCount()).toBe(0);

    // 超时后允许重新注册并重新拉取
    $Page("hotReloadTimeout", {});

    expect(requestCount).toBe(2);
  });

  it("should refetch after clearHotReloadCache", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    let requestCount = 0;

    (globalThis as unknown as { wx: Record<string, unknown> }).wx.request = (option: {
      success?: (result: { statusCode: number; data: string }) => void;
    }): void => {
      requestCount += 1;
      option.success?.({ statusCode: 200, data: "return { method() { return 1; } };" });
    };

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    capturePageOptions();

    $Page("hotReloadClear", {});

    expect(requestCount).toBe(1);

    // OTA 场景：清掉缓存后重新注册会再次拉取
    clearHotReloadCache("hotReloadClear");

    $Page("hotReloadClear", {});

    expect(requestCount).toBe(2);
  });

  it("should reuse the cached methods without fetching again", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    let requestCount = 0;

    (globalThis as unknown as { wx: Record<string, unknown> }).wx.request = (option: {
      success?: (result: { statusCode: number; data: string }) => void;
    }): void => {
      requestCount += 1;
      option.success?.({ statusCode: 200, data: "return { method() { return 1; } };" });
    };

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = {};

    $Page("hotReloadCached", {});

    expect(requestCount).toBe(1);

    // 已有缓存：重复注册直接复用，不再发请求
    $Page("hotReloadCached", {});

    expect(requestCount).toBe(1);

    getOptions().onLoad?.call(instance);

    expect((instance as { method?: () => number }).method?.()).toBe(1);
  });

  it("should patch every instance waiting for the same page", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    const handlers = captureRequestHandlers();

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const first = { data: {} };
    const second = { data: {} };

    try {
      $Page("hotReloadMulti", {});

      // 同一页面注册多个实例：都登记在同一个等待集合里
      getOptions().onLoad?.call(first);
      getOptions().onLoad?.call(second);

      expect(getPendingHotReloadCount()).toBe(2);

      handlers.success("return { method() { return 1; } };");

      expect(getPendingHotReloadCount()).toBe(0);
      expect((first as { method?: () => number }).method?.()).toBe(1);
      expect((second as { method?: () => number }).method?.()).toBe(1);
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should keep the other instances waiting when one instance unloads", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    const handlers = captureRequestHandlers();

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const first = { data: {} };
    const second = { data: {} };

    try {
      $Page("hotReloadMultiUnload", {});

      getOptions().onLoad?.call(first);
      getOptions().onLoad?.call(second);

      expect(getPendingHotReloadCount()).toBe(2);

      // 只卸载一个实例：等待集合仍然保留，另一个实例照常补挂
      getOptions().onUnload?.call(first);

      expect(getPendingHotReloadCount()).toBe(1);

      handlers.success("return { onHotReload() { this.data.applied = true; } };");

      // 钩子在 onReady 时触发；已卸载的实例不得被补挂
      getOptions().onReady?.call(second);

      expect(getPendingHotReloadCount()).toBe(0);
      expect((second.data as { applied?: boolean }).applied).toBe(true);
      expect((first.data as { applied?: boolean }).applied).toBeUndefined();
      expect((first as { onHotReload?: unknown }).onHotReload).toBeUndefined();
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should ignore responses arriving after the fetch timed out", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    const handlers = captureRequestHandlers();

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
      hotReloadTimeout: 50,
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} };

    vi.useFakeTimers();

    try {
      $Page("hotReloadLateResponse", {});

      getOptions().onLoad?.call(instance);

      expect(getPendingHotReloadCount()).toBe(1);

      vi.advanceTimersByTime(50);

      expect(getPendingHotReloadCount()).toBe(0);

      // 超时后到达的成功 / 失败回调都不再被处理
      handlers.success("return { method() { return 1; } };");
      handlers.fail("request:fail timeout");

      expect((instance as { method?: () => number }).method).toBeUndefined();
      expect(getPendingHotReloadCount()).toBe(0);
    } finally {
      vi.useRealTimers();
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should clear the pending fetch timeout when the page cache is cleared", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    let requestCount = 0;

    (globalThis as unknown as { wx: Record<string, unknown> }).wx.request = (): void => {
      requestCount += 1;
    };

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
      hotReloadTimeout: 500,
    });

    capturePageOptions();

    vi.useFakeTimers();

    try {
      $Page("hotReloadClearTimer", {});

      expect(requestCount).toBe(1);
      expect(vi.getTimerCount()).toBe(1);

      // 清除单个页面的缓存时也要清掉它的超时定时器，避免残留 timer
      clearHotReloadCache("hotReloadClearTimer");

      expect(vi.getTimerCount()).toBe(0);

      // 清除后重新注册会重新拉取
      $Page("hotReloadClearTimer", {});

      expect(requestCount).toBe(2);
    } finally {
      vi.useRealTimers();
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should ignore stale in-flight completion when cache is cleared and refetched", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    const callbacks: ((result: { statusCode: number; data: string }) => void)[] = [];

    (globalThis as unknown as { wx: Record<string, unknown> }).wx.request = (option: {
      success: (result: { statusCode: number; data: string }) => void;
    }): void => {
      callbacks.push(option.success);
    };

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();

    try {
      // 第一次注册启动 Fetch #1
      $Page("hotReloadABA", {});

      expect(callbacks).toHaveLength(1);

      // Fetch #1 仍在途时清除缓存并重新注册，启动 Fetch #2
      clearHotReloadCache("hotReloadABA");
      $Page("hotReloadABA", {});

      expect(callbacks).toHaveLength(2);

      const instance = { data: {} } as { data: Record<string, unknown>; ver?: () => number };

      getOptions().onLoad?.call(instance);

      expect(getPendingHotReloadCount()).toBe(1);

      // Fetch #1 的过期响应先返回：必须被忽略，不能结束或覆盖 Fetch #2
      callbacks[0]({ statusCode: 200, data: "return { ver() { return 1; } };" });

      expect(getPendingHotReloadCount()).toBe(1);
      expect(instance.ver).toBeUndefined();

      // Fetch #2 的响应返回：正常生效
      callbacks[1]({ statusCode: 200, data: "return { ver() { return 2; } };" });

      expect(getPendingHotReloadCount()).toBe(0);
      expect(instance.ver?.()).toBe(2);
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should keep other pending instances when an unknown instance unloads", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;

    (globalThis as unknown as { wx: Record<string, unknown> }).wx.request = (): void => {};

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} };
    const otherInstance = { data: {} };

    try {
      $Page("hotReloadUnknownUnload", {});

      getOptions().onLoad?.call(instance);

      expect(getPendingHotReloadCount()).toBe(1);

      // 卸载一个没有登记过的实例：不得误删其它等待中的实例
      getOptions().onUnload?.call(otherInstance);

      expect(getPendingHotReloadCount()).toBe(1);
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should ignore a stale timeout callback after the fetch settled", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
    const resolveRequest = captureRequest();

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
      hotReloadTimeout: 1000,
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} };

    try {
      $Page("hotReloadStaleTimer", {});

      const [[timeoutCallback]] = setTimeoutSpy.mock.calls;

      getOptions().onLoad?.call(instance);

      // 响应先到并结束拉取，超时定时器被清理；即使其回调仍然被触发，也必须被忽略
      resolveRequest("return { settled() { return 1; } };");

      expect(getPendingHotReloadCount()).toBe(0);

      expect(timeoutCallback).toBeTypeOf("function");
      expect(() => {
        timeoutCallback();
      }).not.toThrow();

      expect((instance as { settled?: () => number }).settled?.()).toBe(1);
    } finally {
      setTimeoutSpy.mockRestore();
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should skip a hook that is no longer a function at onReady", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    mockRequest("return { onHotReload() { this.data.applied = true; } };");

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance: { data: Record<string, unknown>; onHotReload?: unknown } = { data: {} };

    try {
      $Page("hotReloadHookRemoved", {});

      getOptions().onLoad?.call(instance);

      // 页面在 ready 之前覆盖掉钩子：onReady 时必须跳过，而不是调用非函数值
      instance.onHotReload = undefined;

      expect(() => {
        getOptions().onReady?.call(instance);
      }).not.toThrow();

      expect(instance.data.applied).toBeUndefined();
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should skip a hot reload hook that is not a function", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    const resolveRequest = captureRequest();

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} };

    try {
      $Page("hotReloadAccessor", {});

      getOptions().onLoad?.call(instance);
      getOptions().onReady?.call(instance);

      // 远程载荷用 getter 暴露 onHotReload：Object.assign 读到的是 undefined，
      // 而钩子判断读到的是函数。补挂后钩子不是函数时必须跳过而不是抛错。
      resolveRequest(
        "var reads = 0;" +
          "return {" +
          "  ping() { return 1; }," +
          "  get onHotReload() {" +
          "    reads += 1;" +
          "    return reads === 1 ? undefined : function () { this.data.applied = true; };" +
          "  }" +
          "};",
      );

      // 载荷已执行：其它方法正常补挂
      expect((instance as { ping?: () => number }).ping?.()).toBe(1);
      // 钩子不是函数：跳过，不抛错、不执行
      expect((instance.data as { applied?: boolean }).applied).toBeUndefined();
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should chain hot reload lifecycles after the framework hooks and replace user lifecycles", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    mockRequest(
      "return {" +
        "  onLoad() { this.data.hotLoad = true; }," +
        "  extra() { return this.data.n + 1; }" +
        "};",
    );
    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const userOnLoad = vi.fn<() => void>();

    try {
      $Page("hotLifecycleMerge", {
        onLoad: userOnLoad,
      });

      const options = getOptions();

      // 真实小程序中页面实例继承页面定义上的生命周期方法
      const instance = Object.create(options) as {
        data: Record<string, unknown>;
        $state?: unknown;
        onLoad?: (this: unknown) => void;
        extra?: () => number;
      };

      instance.data = { n: 41 };
      options.onLoad?.call(instance);

      // 框架 onLoad 逻辑照常执行（$state 初始化），且当前首次 onLoad 即执行热更新版本并替换原始 userOnLoad
      expect(instance.$state).toBeDefined();
      expect(instance.data.hotLoad).toBe(true);
      expect(userOnLoad).not.toHaveBeenCalled();
      expect(instance.onLoad).not.toBe(options.onLoad);
      // 非生命周期方法保持覆盖语义
      expect(instance.extra?.()).toBe(42);

      // 合并后的 onLoad 会先执行框架逻辑，再执行热更新 onLoad
      const anotherInstance = Object.create(options) as {
        data: Record<string, unknown>;
        $state?: unknown;
      };

      anotherInstance.data = {};
      instance.onLoad?.call(anotherInstance);

      expect(anotherInstance.$state).toBeDefined();
      expect(anotherInstance.data.hotLoad).toBe(true);
      expect(userOnLoad).not.toHaveBeenCalled();
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should keep framework bookkeeping while running hot reload onReady / onUnload", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    mockRequest(
      "return { onReady() { this.data.hotReady = true; }, onUnload() { this.data.hotUnload = true; } };",
    );
    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const readyHandler = vi.fn<() => void>();
    const unloadHandler = vi.fn<() => void>();
    const userOnReady = vi.fn<() => void>();
    const userOnUnload = vi.fn<() => void>();

    appEmitter.on(ON_PAGE_READY, readyHandler);
    appEmitter.on(ON_PAGE_UNLOAD, unloadHandler);

    try {
      $Page("hotLifecycleBookkeeping", {
        onReady: userOnReady,
        onUnload: userOnUnload,
      });

      const options = getOptions();

      // 真实小程序中页面实例继承页面定义上的生命周期方法
      const instance = Object.create(options) as {
        data: Record<string, unknown>;
        $refs?: Map<string, unknown>;
        onReady?: (this: unknown) => void;
        onUnload?: (this: unknown) => void;
      };

      instance.data = {};
      options.onLoad?.call(instance);

      // 生命周期已合并：不再是页面定义上的框架包装函数本身
      expect(instance.onReady).not.toBe(options.onReady);

      instance.onReady?.();

      // 框架逻辑（发出 ON_PAGE_READY）与热更新 onReady 都执行，且原始 userOnReady 被替换不执行
      expect(readyHandler).toHaveBeenCalledTimes(1);
      expect(instance.data.hotReady).toBe(true);
      expect(userOnReady).not.toHaveBeenCalled();

      instance.$refs?.set("child", {});
      instance.onUnload?.();

      // 框架逻辑（发出 ON_PAGE_UNLOAD、清理 $refs）与热更新 onUnload 都执行，且原始 userOnUnload 被替换不执行
      expect(unloadHandler).toHaveBeenCalledTimes(1);
      expect(instance.data.hotUnload).toBe(true);
      expect(instance.$refs?.size).toBe(0);
      expect(userOnUnload).not.toHaveBeenCalled();
    } finally {
      appEmitter.off(ON_PAGE_READY, readyHandler);
      appEmitter.off(ON_PAGE_UNLOAD, unloadHandler);
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should keep overwrite semantics for a non-function lifecycle payload", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    mockRequest("return { onLoad: 1, extra() { return 2; } };");
    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();

    try {
      $Page("hotNonFunctionLifecycle", {});

      const options = getOptions() as { onLoad?: (this: unknown) => void };
      const instance = Object.create(options) as {
        onLoad?: unknown;
        extra?: () => number;
      };

      options.onLoad?.call(instance);

      // 非法载荷（生命周期不是函数）保持覆盖语义
      expect(instance.onLoad).toBe(1);
      expect(instance.extra?.()).toBe(2);
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });

  it("should assign a hot reload lifecycle when the instance has none", () => {
    (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY] = createFunction;
    const resolveRequest = captureRequest();

    $Config({
      defaultPage: "/pages/$name",
      hotReloadPattern: "https://example.com/hotReloadCode/$name",
    });

    const getOptions = capturePageOptions();
    const instance = { data: {} } as {
      data: Record<string, unknown>;
      onReady?: () => void;
    };

    try {
      $Page("hotLifecycleMissing", {});

      // 原始对象没有框架包装的生命周期：先登记等待，拉取完成后直接赋值
      getOptions().onLoad?.call(instance);

      resolveRequest("return { onReady() { this.data.hotReady = true; } };");

      expect(instance.onReady).toBeTypeOf("function");

      instance.onReady?.();

      expect(instance.data.hotReady).toBe(true);
    } finally {
      delete (globalThis as Record<PropertyKey, unknown>)[HOT_RELOAD_FUNCTION_KEY];
    }
  });
});
