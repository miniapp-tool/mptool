import { describe, expectTypeOf, it } from "vitest";

import { $Component } from "../src/index.js";

describe($Component, () => {
  it("should return string", () => {
    expectTypeOf($Component({})).toBeString();
  });

  it("should allow common fields", () => {
    $Component({
      behaviors: [""],

      props: {
        myProperty: {
          type: String,
          default: "",
        },
        freeType: {
          type: null,
          default: "d",
        },
        myProperty2: String,
        min: {
          type: Number,
          default: 0,
        },
        test: {
          type: String,
          default: "",
        },
        max: {
          type: Number,
          default: 0,
        },
        lastLeaf: {
          type: [String, Object, Number],
          default: 0,
        },
      },

      data: {
        text: "init data",
        array: [{ msg: "1" }, { msg: "2" }],
        logs: [] as string[],
      },

      observers: {
        "numberA, numberB"(numberA: number, numberB: number) {
          this.setData({
            sum: numberA + numberB,
          });
        },
      },

      lifetimes: {
        created() {},
        attached() {},
        moved() {},
        detached() {},
        error(err) {
          expectTypeOf(err).toEqualTypeOf<Error>();
        },
      },

      pageLifetimes: {
        show() {
          // is current $Component but not the page
          expectTypeOf(this.data.myProperty).toEqualTypeOf<string>();
          expectTypeOf(this.is).toEqualTypeOf<string>();
        },
      },

      methods: {
        onMyButtonTap() {
          expectTypeOf(this.data.text).toEqualTypeOf<string>();
          expectTypeOf(this.data.min).toEqualTypeOf<number>();

          this.triggerEvent(
            "tap",
            { a: 1 },
            {
              bubbles: true,
              composed: true,
              capturePhase: true,
            },
          );
        },
        _myPrivateMethod() {
          this.setData({
            "A[0].B": "myPrivateData",
          });
        },
        _propertyChange(newVal: number, oldVal: number) {
          expectTypeOf(newVal).toEqualTypeOf<number>();
          expectTypeOf(oldVal).toEqualTypeOf<number>();
        },
      },
      export() {
        expectTypeOf(this.is).toEqualTypeOf<string>();
        expectTypeOf(this.onMyButtonTap()).toEqualTypeOf<void>();

        return {};
      },
    });

    $Component({
      methods: {
        f() {
          this.triggerEvent("someEvent", {
            a: "test",
            b: 123,
            c: {
              t: "test",
            },
          });
        },
      },
    });

    expectTypeOf(
      $Component({
        // @ts-expect-error: custom does not exist on $Component
        custom: 1,
        methods: {
          f() {
            // oxlint-disable-next-line no-unused-expressions -- 刻意访问以验证属性不存在
            this.custom;
          },
        },
      }),
    ).toBeString();

    $Component({
      props: {
        n: Number,
        a: Array,
      },
      methods: {
        f() {
          expectTypeOf(this.data.n).toEqualTypeOf<number | undefined>();
          expectTypeOf(this.data.a).toEqualTypeOf<any[] | undefined>();
        },
      },
    });

    expectTypeOf(
      $Component({
        data: {
          a: 1,
        },
        methods: {
          someMethod() {
            this.setData({
              // @ts-expect-error: a should be string
              a: "",
            });
          },
        },
      }),
    ).toBeString();

    $Component({
      options: {
        pureDataPattern: /^_/u,
      },
      data: {
        a: true, // 普通数据字段
        _b: true, // 纯数据字段
      },
      methods: {
        myMethod() {
          // oxlint-disable-next-line no-unused-expressions -- 刻意访问以验证类型
          this.data._b; // 纯数据字段可以在 this.data 中获取
          this.setData({
            c: true, // 普通数据字段
            _d: true, // 纯数据字段
          });
        },
      },
    });

    $Component({
      props: {
        a: {
          type: Number,
          default: 1,
        },
      },
      methods: {
        onAChange() {},
      },
    });

    $Component({
      methods: {
        animate() {
          this.animate(
            "#container",
            [
              { opacity: 1, rotate: 0, backgroundColor: "#FF0000" },
              { opacity: 0.5, rotate: 45, backgroundColor: "#00FF00" },
              { opacity: 0, rotate: 90, backgroundColor: "#FF0000" },
            ],
            5000,
            () => {
              this.clearAnimation("#container", { opacity: true, rotate: true }, () => {
                console.log("清除了#container上的opacity和rotate属性");
              });
            },
          );

          this.animate(
            ".block",
            [
              { scale: [1, 1], rotate: 0, ease: "ease-out" },
              { scale: [1.5, 1.5], rotate: 45, ease: "ease-in", offset: 0.9 },
              { scale: [2, 2], rotate: 90 },
            ],
            5000,
            () => {
              this.clearAnimation(".block", () => {
                console.log("清除了.block上的所有动画属性");
              });
            },
          );
        },
      },
    });

    $Component({
      methods: {
        animate() {
          this.animate(
            ".avatar",
            [
              {
                borderRadius: "0",
                borderColor: "red",
                transform: "scale(1) translateY(-20px)",
                offset: 0,
              },
              {
                borderRadius: "25%",
                borderColor: "blue",
                transform: "scale(.65) translateY(-20px)",
                offset: 0.5,
              },
              {
                borderRadius: "50%",
                borderColor: "blue",
                transform: "scale(.3) translateY(-20px)",
                offset: 1,
              },
            ],
            2000,
            {
              scrollSource: "#scroller",
              timeRange: 2000,
              startScrollOffset: 0,
              endScrollOffset: 85,
            },
          );

          this.animate(
            ".search_input",
            [
              {
                opacity: "0",
                width: "0%",
              },
              {
                opacity: "1",
                width: "100%",
              },
            ],
            1000,
            {
              scrollSource: "#scroller",
              timeRange: 1000,
              startScrollOffset: 120,
              endScrollOffset: 252,
            },
          );
        },
      },
    });

    $Component({
      methods: {
        test() {
          const channel = this.getOpenerEventChannel();

          expectTypeOf(channel).toEqualTypeOf<
            WechatMiniprogram.EventChannel | WechatMiniprogram.EmptyEventChannel
          >();

          channel.emit?.("test", {});
          channel.on?.("xxx", () => {});

          // @ts-expect-error: key should not be number
          expectTypeOf(channel.emit?.(1, 2)).toBeVoid();
        },
      },
    });

    // oxlint-disable-next-line typescript/no-generated-empty-object-type -- deliberate empty-object type
    $Component<Record<never, never>, Record<never, never>, { fn: () => void }, []>({
      methods: {
        fn() {
          // @ts-expect-error: notExists
          // oxlint-disable-next-line typescript/no-unsafe-call
          expectTypeOf(this.notExists()).toBeVoid();
        },
      },
    });

    {
      const data = {
        a: 1,
        b: "",
      };
      const props = {
        c: String,
        d: {
          type: Number,
          default: 4,
        },
      };

      $Component<
        typeof data,
        typeof props,
        /* methods= */ { fn: () => string },
        /* behaviors= */ [],
        // oxlint-disable-next-line typescript/no-generated-empty-object-type -- deliberate empty-object type
        /* customProperties= */ Record<never, never>,
        /* isPage= */ true
      >({
        data,
        props,
        methods: {
          onLoad(q) {
            expectTypeOf(q).toEqualTypeOf<Record<string, string | undefined>>();
          },
          fn() {
            expectTypeOf(this.onShow).toEqualTypeOf<() => void | Promise<void>>();

            // @ts-expect-error: notExists
            expectTypeOf(this.notExists).toBeVoid();

            return "test";
          },
        },
      });
    }

    $Component({
      props: {
        b: {
          type: Boolean,
          default: true,
        },
      },
      methods: {
        test() {
          expectTypeOf(this.data.b).toBeBoolean();
        },
      },
    });

    $Component({
      lifetimes: {
        attached() {
          this.setUpdatePerformanceListener({ withDataPaths: true }, (res) => {
            expectTypeOf(res.dataPaths).toEqualTypeOf<string[]>();
            expectTypeOf(res.updateProcessId).toBeNumber();
          });
          this.setUpdatePerformanceListener({}, (res) => {
            expectTypeOf(res.dataPaths).toBeUndefined();
            expectTypeOf(res.updateProcessId).toBeNumber();
          });
          this.setUpdatePerformanceListener({});
        },
      },
    });

    interface CustomProperties {
      customProp: string;
    }

    $Component<
      // oxlint-disable-next-line typescript/no-generated-empty-object-type -- deliberate empty-object type
      Record<never, never>,
      // oxlint-disable-next-line typescript/no-generated-empty-object-type -- deliberate empty-object type
      Record<never, never>,
      // oxlint-disable-next-line typescript/no-generated-empty-object-type -- deliberate empty-object type
      Record<never, never>,
      [],
      CustomProperties
    >({
      lifetimes: {
        created() {
          this.customProp = "customProp";
        },
      },
    });
  });
});
