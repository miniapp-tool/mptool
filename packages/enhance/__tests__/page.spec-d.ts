// oxlint-disable vitest/no-conditional-in-test
import { describe, expectTypeOf, it } from "vitest";

import { $Page } from "../src/index.js";

describe($Page, () => {
  it("simple constructor", () => {
    expectTypeOf($Page("example", {})).toEqualTypeOf<void>();
  });

  it("has data field", () => {
    expectTypeOf(getCurrentPages()[0].data).toEqualTypeOf<Record<string, any>>();
  });

  it("page instance", () => {
    const app = getApp<{
      globalData: {
        userInfo?: WechatMiniprogram.UserInfo;
      };
      userInfoReadyCallback: (userInfo: WechatMiniprogram.UserInfo) => void;
    }>();

    expectTypeOf(app.globalData.userInfo).toEqualTypeOf<WechatMiniprogram.UserInfo | undefined>();

    $Page("example", {
      data: {
        motto: "点击 “编译” 以构建",
        userInfo: {},
        hasUserInfo: false,
        canIUse: wx.canIUse("button.open-type.getUserInfo"),
      },
      bindViewTap() {
        void wx.navigateTo({
          url: "../logs/logs",
        });
      },
      onLoad() {
        if (app.globalData.userInfo) {
          this.setData({
            userInfo: app.globalData.userInfo,
            hasUserInfo: true,
          });
        } else if (this.data.canIUse) {
          app.userInfoReadyCallback = (res): void => {
            this.setData({
              userInfo: res,
              hasUserInfo: true,
            });
          };
        } else {
          wx.getUserInfo({
            success: (res) => {
              app.globalData.userInfo = res.userInfo;
              this.setData({
                userInfo: res.userInfo,
                hasUserInfo: true,
              });
            },
          });
        }
      },

      getUserInfo(e: any) {
        this.selectComponent("test");
        app.globalData.userInfo = e.detail.userInfo;
        this.setData({
          userInfo: e.detail.userInfo,
          hasUserInfo: true,
        });
      },
    });

    $Page("example", {
      data: {
        text: "init data",
        array: [{ msg: "1" }, { msg: "2" }],
        logs: [] as string[],
      },
      onLoad(options) {
        expectTypeOf(options).toEqualTypeOf<Record<string, string | undefined>>();
        expectTypeOf(options.from).toEqualTypeOf<string | undefined>();

        const appInstance = getApp<{
          globalData: { userInfo: WechatMiniprogram.UserInfo };
        }>();

        expectTypeOf(appInstance.globalData.userInfo).toEqualTypeOf<WechatMiniprogram.UserInfo>();
        expectTypeOf(appInstance.globalData.userInfo.nickName).toEqualTypeOf<string>();
      },
      onReady() {
        this.setData({
          // oxlint-disable-next-line typescript/prefer-nullish-coalescing
          logs: (wx.getStorageSync<number[] | undefined>("logs") || []).map((log: number) =>
            new Date(log).toString(),
          ),
        });
      },
      onShow() {},
      onUnload() {},
      onPullDownRefresh() {},
      onShareAppMessage(res) {
        expectTypeOf(res).toEqualTypeOf<WechatMiniprogram.Page.IShareAppMessageOption>();
        expectTypeOf(res.from).toEqualTypeOf<"button" | "menu">();

        if (res.from === "button") expectTypeOf(res.webViewUrl).toEqualTypeOf<string | undefined>();

        return {
          title: "自定义转发标题",
          path: "/page/user?id=123",
        };
      },
      onPageScroll() {},
      onResize() {},
      onTabItemTap(item) {
        expectTypeOf(item).toEqualTypeOf<WechatMiniprogram.Page.ITabItemTapOption>();
        expectTypeOf(item.index).toEqualTypeOf<number>();
        expectTypeOf(item.pagePath).toEqualTypeOf<string>();
        expectTypeOf(item.text).toEqualTypeOf<string>();
      },
      viewTap() {
        this.setData(
          {
            text: "Set some data for updating view.",
            "array[0].text": "changed data",
            "object.text": "changed data",
            "newField.text": "new data",
          },
          () => {},
        );

        expectTypeOf(this.data.text).toEqualTypeOf<string>();
        expectTypeOf(this.route).toEqualTypeOf<string>();

        this.viewTap();

        const p = getCurrentPages()[1] as WechatMiniprogram.Page.Instance<
          { a: number },
          { customData: { b: number } }
        >;

        p.customData.b = p.data.a;
      },
      customData: {
        hi: "MINA",
      },
    });

    $Page("example", {
      data: {
        a: 1,
      },
      onLoad(q) {
        expectTypeOf(q).toEqualTypeOf<Record<string, string | undefined>>();
        expectTypeOf(this.data.a).toEqualTypeOf<number>();

        // @ts-expect-error: a does not exist
        // oxlint-disable-next-line no-unused-expressions
        this.a;
      },
      jump() {
        const query = wx.createSelectorQuery();

        query.select("#a").boundingClientRect((res) => {
          expectTypeOf(res).toEqualTypeOf<WechatMiniprogram.BoundingClientRectCallbackResult>();
        });
        query.selectViewport().scrollOffset((res) => {
          expectTypeOf(res).toEqualTypeOf<WechatMiniprogram.ScrollOffsetCallbackResult>();
        });
        query.exec((res) => {
          expectTypeOf(res).toEqualTypeOf<any>();
        });
      },
      jumpBack() {
        void wx.navigateBack({});
      },
    });

    $Page("example", {
      f() {
        expectTypeOf(this.data).toEqualTypeOf<Record<string, any>>();
      },
    });

    $Page("example", {
      data: {},
      f() {
        // oxlint-disable-next-line typescript/no-generated-empty-object-type -- deliberate empty-object type
        expectTypeOf(this.data).toEqualTypeOf<Record<never, never>>();

        this.setData({ a: 1 });
      },
    });

    $Page("example", {
      onLoad(q) {
        // oxlint-disable-next-line no-unused-expressions -- 刻意访问以验证类型
        q;
      },
      f() {
        void this.onLoad();
      },
    });

    interface DataType {
      logs: string[];
    }
    interface CustomOption {
      getLogs: () => string[];
    }

    $Page<DataType, CustomOption>("example", {
      data: {
        logs: [],
      },
      getLogs() {
        return (wx.getStorageSync<number[] | undefined>("logs") ?? []).map((log: number) =>
          new Date(log).toString(),
        );
      },
      onLoad() {
        const logs = this.getLogs();

        expectTypeOf(logs).toEqualTypeOf<string[]>();

        this.setData({ logs });

        // @ts-expect-error: log doesn't exist
        expectTypeOf(this.logs).toBeAny();
        expectTypeOf(this.data.logs).toEqualTypeOf<string[]>();
      },
    });

    $Page("example", {
      test() {
        const channel = this.getOpenerEventChannel();

        expectTypeOf(channel).toEqualTypeOf<
          WechatMiniprogram.EventChannel | WechatMiniprogram.EmptyEventChannel
        >();

        channel.emit?.("test", {});
        channel.on?.("xxx", () => {});

        // @ts-expect-error: key should not be number
        channel.emit?.(1, 2);
      },
    });

    $Page("example", {
      onAddToFavorites(res) {
        // webview 页面返回 webViewUrl
        if (res.webViewUrl) console.log("WebViewUrl:", res.webViewUrl);

        return {
          title: "自定义标题",
          imageUrl: "http://demo.png",
          query: "name=xxx&age=xxx",
        };
      },
    });

    $Page("example", {
      data: { a: "123" },
      onShow() {
        expectTypeOf(this.fn).toEqualTypeOf<() => number>();
      },
      fn() {
        const a = Math.random();

        return a;
      },
      onShareAppMessage(): WechatMiniprogram.Page.ICustomShareContent {
        return { title: this.data.a, imageUrl: "", path: "" };
      },
    });

    $Page("example", {
      f() {
        // $preload is enhance-only (skyline-enhance has no onPreload lifecycle)
        expectTypeOf(this).toHaveProperty("$preload");
        expectTypeOf(this.$preload("main")).toEqualTypeOf<void>();
        // $all is a raw event map, it is not exposed on instances
        expectTypeOf(this).not.toHaveProperty("$all");
      },
    });

    $Page("example", {
      f() {
        // `$state` is a framework managed object that also accepts custom data
        expectTypeOf(this.$state.firstOpen).toEqualTypeOf<boolean>();

        this.$state.custom = { id: "1" };

        expectTypeOf(this.$state.custom).toEqualTypeOf<unknown>();
        expectTypeOf(this.$state.id).toEqualTypeOf<unknown>();
      },
    });
  });
});
