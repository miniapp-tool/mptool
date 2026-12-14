// oxlint-disable typescript/no-explicit-any
/**
 * 包装函数，先执行 wrapper ，然后执行原函数
 *
 * @param original - 原函数
 * @param pre - 预执行函数
 * @returns 包装函数 E.g.:
 *
 *   ```ts
 *   const a = () => console.log("a");
 *   const b = () => console.log("b");
 *   const c = wrapFunction(a, b);
 *   c(); // expect to output 'a', and then output 'b'
 *   ```
 */
export function wrapFunction<ThisType>(
  original: ((this: ThisType, ...args: any[]) => void) | undefined,
  pre: (this: ThisType, ...args: any[]) => void,
): (this: ThisType, ...args: any[]) => void;
export function wrapFunction<ThisType>(
  original: ((this: ThisType, ...args: any[]) => Promise<void>) | undefined,
  pre: (this: ThisType, ...args: any[]) => void,
): (this: ThisType, ...args: any[]) => Promise<void>;
export function wrapFunction<ThisType, ReturnType extends void | Promise<void>>(
  original: ((this: ThisType, ...args: any[]) => ReturnType) | undefined,
  pre: (this: ThisType, ...args: any[]) => void,
) {
  return function wrapper(this: ThisType, ...args: any[]): Promise<void> | void {
    pre.apply(this, args);

    if (original) return original.apply(this, args);
  };
}

/**
 * 锁定某个函数使其无法被再次执行直到函数自己解锁
 *
 * @param fn - 需要锁定的函数, 形式为 `(release: () => void, ...args: A) => R`
 * @param ctx - 可选的上下文环境
 * @returns 封装函数，形式为 `(...args: A) => R`
 *
 *   ```ts
 *   let count = 0;
 *   const func = (release: () => void) => {
 *     count += 1;
 *     setTimeout(() => {
 *       release();
 *     }, 10);
 *   };
 *   const fn = tool.lock(func);
 *   fn(); // count is 1
 *   fn(); // count is still 1 because it's not released
 *   setTimeout(() => {
 *     fn(); // count is 2 because it's released
 *     fn(); // count is still 2 because it's locked again
 *   }, 15);
 *   ```
 */
export const lock = <ThisType, Args extends unknown[], ReturnType>(
  fn: (this: ThisType, release: () => void, ...args: Args) => ReturnType,
  ctx?: ThisType,
): ((this: ThisType, ...args: Args) => ReturnType | undefined) => {
  let pending: boolean;

  return function lockFun(this: ThisType, ...args: Args): ReturnType | undefined {
    // oxlint-disable-next-line no-undefined
    if (pending) return undefined;

    pending = true;

    try {
      return fn.apply(ctx ?? this, [
        (): void => {
          pending = false;
        },
        ...args,
      ]);
    } catch (err) {
      // release the lock on a synchronous error so it cannot get stuck
      pending = false;

      throw err;
    }
  };
};

/**
 * 包装函数保证其之被调用一次
 *
 * @param func - 调用的函数
 * @param ctx - 可选的上下文环境
 * @returns 包装过的函数 E.g.:
 *
 *   ```ts
 *   let count = 0;
 *   const counter = once(() => count++);
 *   counter(); // count is 1
 *   counter(); // count is still 1
 *   ```
 */
export const once = <ThisType, Args extends unknown[], ReturnType>(
  func: (...args: Args) => ReturnType,
  ctx?: ThisType,
): ((this: ThisType, ...args: Args) => ReturnType | undefined) => {
  let called: boolean;

  return function onceFunc(this: ThisType, ...args: Args): ReturnType | undefined {
    // oxlint-disable-next-line no-undefined
    if (called) return undefined;
    called = true;

    return func.apply(ctx ?? this, args);
  };
};

export interface Task<ArgType extends unknown[] = unknown[], This = unknown> {
  /** 函数本身 */
  func: (this: This, next: () => void, ...args: ArgType) => void;
  /** 函数的运行上下文 */
  ctx: This;
  /** 函数的参数 */
  args: ArgType;
}

/** 一个队列，在上一个函数执行完毕后执行 `next()` 才会开始执行下一个函数。 */
export class Queue {
  constructor(
    /** 允许同时并行的任务数 */
    public capacity = 1,
  ) {}

  /** 回调队列 */
  funcQueue: Task[] = [];

  /** 正在运行的数量 */
  running = 0;

  /** 执行下一个函数 */
  next(): void {
    /** 即将执行的任务 */
    const task = this.funcQueue.shift();

    if (task) {
      const { func, ctx, args } = task;
      let released = false;

      // Idempotent release: a task may call `next()` more than once, or throw after calling it.
      // Releasing twice would decrease `running` twice and break the concurrency limit.
      // 幂等释放：任务可能重复调用 `next()`，或在调用后抛错；重复释放会让 running 多减一次，
      // 破坏并发上限。
      const release = (): void => {
        if (released) return;

        released = true;
        this.running -= 1;
        this.next();
      };

      const taskFunc = (): void => {
        try {
          func.apply(ctx, [
            release,
            // oxlint-disable-next-line typescript/no-unsafe-assignment
            ...Array.prototype.slice.call(args, 0),
          ]);
        } catch (err) {
          // continue the queue on a synchronous error so it cannot get stuck
          release();
          console.error(err);
        }
      };

      this.running += 1;
      taskFunc();
    }
  }

  /**
   * 添加函数
   *
   * @param func - 函数
   * @param ctx - 函数运行上下文
   * @param args - 函数参数
   */
  // oxlint-disable-next-line typescript/no-explicit-any
  add<Args extends any[], T>(
    func: (next: () => void, ...args: Args) => void,
    ctx?: T,
    ...args: Args
  ): void {
    this.funcQueue.push({
      // @ts-expect-error: func is not typed
      func,
      ctx,
      args: Array.prototype.slice.call(args, 0),
    });

    // 开始第一个队列
    if (this.running < this.capacity) this.next();
  }

  /** 清除队列，不再执行尚未执行的函数 */
  clear(): void {
    this.funcQueue = [];
  }
}

/**
 * 在调用函数的时候启用队列，在上一个函数执行完毕后执行 `next()` 才会开始执行下一个函数。
 *
 * @async
 * @param fn - 处理的函数
 * @param capacity - 允许同时并行的任务数
 * @returns 包装过的函数
 */
export const funcQueue = <Args extends unknown[], T = unknown>(
  fn: (next: () => void, ...args: Args) => void,
  capacity = 1,
): ((this: T, ...args: Args) => void) => {
  const queue = new Queue(capacity);

  return function queueFunc(this: T, ...args: Args): void {
    queue.add(fn, this, ...args);
  };
};

export interface PromiseQueue<StopMessage = void> {
  /**
   * 运行队列中的函数，直到所有函数执行完毕或调用 `stop` 方法停止队列。
   *
   * @async
   * @returns 一个 Promise，解析为一个对象，表示队列是否被中断以及中断时的消息（如果有的话）。
   *
   *   - 如果队列正常执行完毕，Promise 解析为 `{ interrupted: false }`。
   *   - 如果队列被 `stop` 方法中断，Promise 解析为 `{ interrupted: true; msg: T }`，其中 `msg` 是通过 `stop` 方法传递的消息。
   */
  run: () => Promise<{ interrupted: false } | { interrupted: true; msg: StopMessage }>;

  /** 停止队列，正在执行的函数会继续执行完毕，但尚未执行的函数将不再执行。 */
  stop: (msg: StopMessage) => void;
}

/**
 * 一个队列，支持可控并发和中断
 *
 * @param actionList - 任务列表，形式为 `(() => Promise<void>)[]`
 * @param capacity - 允许同时并行的任务数
 * @returns 拥有 `run` 和 `stop` 方法的对象
 */
export const createQueue = <StopMessage>(
  actionList: (() => Promise<void>)[],
  capacity = 1,
): PromiseQueue<StopMessage> => {
  let shouldCancel = false;
  let stopMessage: StopMessage | void = void 0;
  let cancelActive: ((msg: StopMessage) => void) | undefined;
  /** Whether a `run()` has started at least once */
  let started = false;

  return {
    run: (): Promise<{ interrupted: false } | { interrupted: true; msg: StopMessage }> =>
      new Promise((resolve) => {
        // Snapshot the action list on every run, so tasks pushed to the caller's array after
        // `createQueue()` (or a task added between two runs) are included.
        // 每次运行时复制任务列表，使创建后追加的任务也能被执行。
        const queue = [...actionList];

        started = true;

        // A `stop()` called before `run()` applies to this run only; reset the pending markers so
        // the queue can be run again instead of staying cancelled forever.
        // 运行前调用的 `stop()` 只影响本次运行；重置标记，避免队列重跑时永久取消。
        const cancelledAtStart = shouldCancel;
        const queuedMessage = stopMessage;

        shouldCancel = false;
        stopMessage = void 0;

        let running = 0;
        let stopped = cancelledAtStart;
        let message = queuedMessage;
        let done = false;

        const finish = (): void => {
          if (done) return;

          done = true;
          cancelActive = void 0;

          if (stopped) resolve({ interrupted: true, msg: message as StopMessage });
          else resolve({ interrupted: false });
        };

        /** 执行下一个函数，或在没有在途任务时结束 */
        const next = (): void => {
          if (stopped) {
            // `stop()` 后不再启动新任务，但要等所有在途任务结束再 resolve
            if (running === 0) finish();

            return;
          }

          /** 即将执行的任务 */
          const task = queue.shift();

          if (task) {
            running += 1;
            void task()
              // 忽略单个任务的错误，队列不应被失败任务卡死
              .catch(() => {
                // A failing task must not stall the queue, so its rejection is intentionally ignored.
                // 任务的拒绝被有意忽略，避免单个失败任务让队列停摆。
              })
              .then(() => {
                running -= 1;
                // oxlint-disable-next-line promise/no-callback-in-promise
                next();
              });
          } else if (running === 0) {
            finish();
          }
        };

        // `stop()` while this run is active: stop scheduling new tasks but keep waiting for the
        // in-flight ones before resolving.
        cancelActive = (msg: StopMessage): void => {
          stopped = true;
          message = msg;

          if (running === 0) finish();
        };

        if (stopped) {
          finish();

          return;
        }

        for (let counter = 0; counter < capacity; counter += 1) next();
      }),
    stop: (msg: StopMessage): void => {
      if (cancelActive) {
        cancelActive(msg);
      } else if (!started) {
        // Before the first `run()`: apply the stop to that upcoming run only.
        // 首次运行前的 `stop()` 只作用于即将开始的那次运行。
        shouldCancel = true;
        stopMessage = msg;
      }

      // A late `stop()` after a run already completed has nothing to cancel; ignoring it keeps a
      // subsequent `run()` from being poisoned.
      // 运行已结束后的迟到 `stop()` 无任务可取消，忽略以免影响下一次运行。
    },
  };
};
