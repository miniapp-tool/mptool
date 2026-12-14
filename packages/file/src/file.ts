import { MpError, env, logger } from "@mptool/shared";

/** 文件编码 */
type FileEncoding =
  | "ascii"
  | "base64"
  | "binary"
  | "hex"
  | "latin1"
  | "ucs2"
  | "ucs-2"
  | "utf8"
  | "utf-8"
  | "utf16le"
  | "utf-16le";

/** 文件管理器（惰性初始化，避免在非小程序环境下导入即报错） */
let fileManager: WechatMiniprogram.FileSystemManager | undefined;
/** 用户文件夹路径（惰性初始化） */
let userPath = "";

/** 在非小程序环境下调用文件 API 时抛出明确错误 */
const checkEnv = (): void => {
  if (env === "js") throw new MpError({ message: "File API is only available in wx environment" });
};

/**
 * Extract the message of a wx / file-system error.
 *
 * @param err - Error thrown by wx
 * @returns The error message
 */
const getErrorMessage = (err: unknown): string => {
  if (typeof err === "string") return err;

  const record =
    typeof err === "object" && err != null ? (err as { errMsg?: unknown; message?: unknown }) : {};

  if (typeof record.errMsg === "string") return record.errMsg;
  if (err instanceof Error) return err.message;

  return String(err);
};

/**
 * Whether an error means the target file / directory does not exist.
 *
 * A missing file is a normal branch for the read helpers; every other failure (permission, IO,
 * invalid path) must not be reported as "does not exist".
 *
 * @param err - Error thrown by wx
 * @returns Whether the target does not exist
 */
const isNotFoundError = (err: unknown): boolean => {
  const record = typeof err === "object" && err != null ? (err as { errCode?: unknown }) : {};

  // wx file-system APIs report "no such file or directory" with errCode 1300002
  if (record.errCode === 1300002) return true;

  return /(?:no such file or directory|ENOENT)/iu.test(getErrorMessage(err));
};

/**
 * Normalize a wx / file-system error into an `MpError`.
 *
 * @param path - Path passed to the API
 * @param err - Error thrown by wx
 * @returns Normalized error
 */
const createFileError = (path: string, err: unknown): MpError => {
  const record = typeof err === "object" && err != null ? (err as { errCode?: unknown }) : {};

  return new MpError({
    ...(typeof record.errCode === "number" ? { code: record.errCode } : {}),
    message: `File "${path}" failed: ${getErrorMessage(err)}`,
  });
};

/**
 * 获取文件管理器
 *
 * @returns 文件管理器实例
 */
const getFileManager = (): WechatMiniprogram.FileSystemManager => {
  checkEnv();

  return (fileManager ??= wx.getFileSystemManager());
};

/**
 * 获取用户文件夹路径
 *
 * @returns 用户文件夹路径
 */
const getUserPath = (): string => {
  checkEnv();

  return (userPath ||= wx.env.USER_DATA_PATH);
};

export const dirname = (path: string): string => path.split("/").slice(0, -1).join("/");

/**
 * Normalize a user-relative path and reject paths that escape the user data directory.
 *
 * Leading slashes are stripped (every API is documented as taking a path relative to
 * `wx.env.USER_DATA_PATH`), `.` segments are dropped and `..` segments are resolved. A path that
 * would climb above the user directory (e.g. `../other-file` or `a/../../b`) throws instead of
 * touching files outside the app sandbox.
 *
 * @param path - User-relative path
 * @returns Normalized relative path
 */
const normalizePath = (path: string): string => {
  const segments = path.replace(/^\/+/u, "").split("/");
  const normalized: string[] = [];

  for (const segment of segments) {
    if (segment === "" || segment === ".") continue;

    if (segment === "..") {
      if (normalized.length === 0)
        throw new MpError({ message: `Path "${path}" escapes the user data directory` });

      normalized.pop();
      continue;
    }

    normalized.push(segment);
  }

  return normalized.join("/");
};

/**
 * Resolve a user-relative path to a file system path inside the user data directory.
 *
 * @param path - User-relative path
 * @returns Absolute path inside the user data directory
 */
const resolvePath = (path: string): string => `${getUserPath()}/${normalizePath(path)}`;

/**
 * 判断文件或文件夹是否存在
 *
 * @param path - 文件或文件夹路径
 * @returns 是否存在
 */
export const exists = (path: string): boolean => {
  // Resolve outside the try block: an escaping path must throw, not be reported as "missing"
  const target = resolvePath(path);

  try {
    getFileManager().statSync(target, false);

    return true;
  } catch (err) {
    // Only "no such file" means the target does not exist; surface permission / IO errors
    if (isNotFoundError(err)) return false;

    throw createFileError(path, err);
  }
};

/**
 * 是否是文件
 *
 * @param path - 文件路径
 * @returns 是否是文件
 */
export const isFile = (path: string): boolean =>
  exists(path) &&
  (getFileManager().statSync(resolvePath(path)) as WechatMiniprogram.Stats).isFile();

/**
 * 是否是文件夹
 *
 * @param path - 文件夹路径
 * @returns 是否是文件夹
 */
export const isDir = (path: string): boolean =>
  exists(path) &&
  (getFileManager().statSync(resolvePath(path)) as WechatMiniprogram.Stats).isDirectory();

/**
 * 删除文件或文件夹
 *
 * 传入 `type` 可以略微提升删除性能
 *
 * @param path - 要删除的文件或文件夹路径
 * @param type - 要删除的类型
 */
export const rm = (path: string, type: "dir" | "file" = isDir(path) ? "dir" : "file"): void => {
  const target = resolvePath(path);
  const deleteLog = (): void => {
    logger.debug(`Deleted ${path}`);
  };
  const errorLog = (err: unknown): void => {
    logger.error(`Error deleting ${path}:`, err);
  };

  if (type === "dir") {
    try {
      getFileManager().rmdirSync(target, true);
      deleteLog();
    } catch (err) {
      errorLog(err);
    }
  } else {
    try {
      getFileManager().unlinkSync(target);
      deleteLog();
    } catch (err) {
      errorLog(err);
    }
  }
};

/**
 * 列出目录下内容
 *
 * @param path - 目录路径
 * @returns 目录下的文件和文件夹列表，若目录不存在则返回空数组
 */
export const ls = (path: string): string[] => {
  const target = resolvePath(path);

  try {
    const fileList = getFileManager().readdirSync(target);

    logger.debug(`Listing ${path} folder:`, fileList);

    return fileList;
  } catch (err) {
    // A missing directory is a normal branch; other failures must not look like an empty folder
    if (isNotFoundError(err)) return [];

    logger.error(`Error listing ${path} folder:`, err);

    throw createFileError(path, err);
  }
};

interface ReadFile {
  (path: string): string | undefined;
  <T extends FileEncoding>(
    path: string,
    encoding: T,
  ): (T extends "binary" ? ArrayBuffer : string) | undefined;
}

/**
 * 文件管理器读取文件包装
 *
 * @param path - 待读取文件相对用户文件夹的路径
 * @param encoding - 文件的编码格式，默认 `utf-8`
 * @returns 文件内容
 */
export const readFile = (<T extends FileEncoding>(
  path: string,
  encoding: T = "utf-8" as T,
): (T extends "binary" ? ArrayBuffer : string) | undefined => {
  const target = resolvePath(path);

  try {
    // The real `readFileSync(path, "binary")` returns a string; binary data must be read without
    // an encoding (the runtime then returns an ArrayBuffer). Keep the public `binary` ⇄
    // `ArrayBuffer` contract of this helper while using the real runtime semantics underneath.
    const content =
      encoding === "binary"
        ? getFileManager().readFileSync(target)
        : getFileManager().readFileSync(target, encoding);

    return content as (T extends "binary" ? ArrayBuffer : string) | undefined;
  } catch (err) {
    // A missing file is a normal branch; permission / IO errors must be observable
    if (isNotFoundError(err)) {
      logger.warn(`Cannot read ${path}`, err);

      // oxlint-disable-next-line no-undefined
      return undefined;
    }

    logger.error(`Cannot read ${path}`, err);

    throw createFileError(path, err);
  }
}) as ReadFile;

/**
 * 读取并解析 JSON 文件
 *
 * @param path - JSON 文件路径，无需后缀
 * @param encoding - 文件的编码格式，默认 `utf-8`
 * @returns JSON 文件内容
 */
export const readJSON = <T = unknown>(
  path: string,
  encoding: FileEncoding = "utf-8",
): T | undefined => {
  let data: T | undefined;

  const target = `${resolvePath(path)}.json`;

  try {
    const fileContent = getFileManager().readFileSync(target, encoding);

    try {
      data = JSON.parse(fileContent as string) as T;
      logger.debug(`Read ${path}.json success:`, data);
    } catch {
      // 调试
      logger.warn(`Parse ${path}.json failed`);
    }
  } catch (err) {
    // A missing file is a normal branch; permission / IO errors must be observable
    if (!isNotFoundError(err)) {
      logger.error(`Cannot read ${path}.json`, err);

      throw createFileError(`${path}.json`, err);
    }

    // 调试
    logger.warn(`${path}.json doesn't exist`);
  }

  return data;
};

/**
 * 创建目录
 *
 * @param path - 要创建的目录路径
 * @param recursive - 是否递归
 */
export const mkdir = (path: string, recursive = true): void => {
  const target = resolvePath(path);

  try {
    getFileManager().mkdirSync(target, recursive);
  } catch (err) {
    // 调试
    logger.debug(`Cannot create folder ${path}`, err);
  }
};

/**
 * 保存文件
 *
 * @param tempFilePath - 缓存文件路径
 * @param path - 保存文件路径
 * @returns 保存后的文件路径
 * @throws {MpError} 保存失败时抛出
 */
export const saveFile = (tempFilePath: string, path: string): string => {
  const target = resolvePath(path);

  mkdir(dirname(path));

  try {
    return getFileManager().saveFileSync(tempFilePath, target);
  } catch (err) {
    logger.error(`Saving to ${path} failed:`, err);

    throw new MpError({ message: `saveFile:fail ${path}` });
  }
};

/**
 * Promise returned by `saveOnlineFile`, with the underlying download task attached.
 *
 * 保存在线文件返回的 Promise，附带底层下载任务。
 */
export type SaveOnlineFilePromise = Promise<string> & {
  /** 底层下载任务，可用于取消或监听进度 / Underlying task for abort or progress */
  readonly task: WechatMiniprogram.DownloadTask;
};

/**
 * 保存在线文件
 *
 * @param onlinePath - 在线文件路径
 * @param localPath - 本地保存路径
 * @returns 本地文件路径，并附带底层下载任务
 */
export const saveOnlineFile = (onlinePath: string, localPath: string): SaveOnlineFilePromise => {
  const target = resolvePath(localPath);

  mkdir(dirname(localPath));

  let downloadTask: WechatMiniprogram.DownloadTask | undefined;

  const promise = new Promise<string>((resolve, reject) => {
    downloadTask = wx.downloadFile({
      url: onlinePath,
      filePath: target,
      // 传入 filePath 时微信返回 filePath 字段，未传入时返回 tempFilePath
      success: ({ statusCode, filePath, tempFilePath }) => {
        if (statusCode === 200) {
          logger.debug(`${onlinePath} saved`);

          resolve(filePath ?? tempFilePath);
          return;
        }

        logger.error(`Download ${onlinePath} failed with statusCode ${statusCode}`);

        reject(
          new MpError({
            code: statusCode,
            message: `Download failed with status code ${statusCode}`,
          }),
        );
      },
      fail: ({ errMsg }) => {
        logger.error(`Download ${onlinePath} failed:`, errMsg);

        reject(new MpError({ message: errMsg }));
      },
    });
  }) as SaveOnlineFilePromise;

  void Object.defineProperty(promise, "task", {
    configurable: true,
    enumerable: false,
    get: (): WechatMiniprogram.DownloadTask =>
      // oxlint-disable-next-line typescript/no-non-null-assertion
      downloadTask!,
  });

  return promise;
};

/**
 * 是否是二进制数据（`ArrayBuffer` 或 `ArrayBuffer` 视图）
 *
 * @param data - 待判断的数据
 * @returns 是否是二进制数据
 */
const isBinaryData = (data: unknown): data is ArrayBuffer | ArrayBufferView =>
  data instanceof ArrayBuffer || ArrayBuffer.isView(data);

/**
 * 转为 `ArrayBuffer`，并保留视图的偏移与长度
 *
 * @param data - 待转换的视图
 * @returns 只包含该视图可见字节的 `ArrayBuffer`
 */
const toArrayBuffer = (data: ArrayBufferView): ArrayBuffer =>
  data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;

/**
 * 写入文件
 *
 * - 字符串按原样写入，不会 JSON 序列化（`"a"` 不会变成 `"\"a\""`）
 * - `ArrayBuffer` / `TypedArray` / `DataView` 按二进制原样写入
 * - 其他数据按 JSON 序列化写入（与旧版本行为一致），无法序列化时写入空字符串
 *
 * @param path - 写入文件的路径，若父文件夹不存在会自动创建
 * @param data - 写入文件的数据，可接受字符串、二进制数据或任意可序列化的数据
 * @param encoding - 文件编码选项，二进制数据默认 `binary`，其余默认 `utf-8`
 */
export const writeFile = <T = unknown>(
  path: string,
  data: T,
  encoding: FileEncoding = isBinaryData(data) ? "binary" : "utf-8",
): void => {
  const content: string | ArrayBuffer =
    typeof data === "string"
      ? data
      : data instanceof ArrayBuffer
        ? data
        : ArrayBuffer.isView(data)
          ? toArrayBuffer(data)
          : // JSON.stringify() may return undefined (e.g. for functions), keep the write valid
            (JSON.stringify(data) ?? "");

  mkdir(dirname(path));
  getFileManager().writeFileSync(resolvePath(path), content, encoding);
};

/**
 * 写入 JSON 文件
 *
 * `JSON.stringify()` cannot represent `undefined`, functions or symbols (it returns `undefined` for
 * them, or throws on circular structures); writing such a value would silently store
 * `undefined`/`null` instead. Those inputs are rejected with an `MpError` so the mistake is visible
 * at the call site.
 *
 * @param path - 写入文件的路径，不含 `.json`，若父文件夹不存在会自动创建
 * @param data - 写入文件的数据，必须是可 JSON 序列化的数据
 * @param encoding - 文件编码选项，默认 `utf-8`
 * @throws {MpError} 数据不可 JSON 序列化时抛出
 */
export const writeJSON = <T = unknown>(
  path: string,
  data: T,
  encoding: FileEncoding = "utf-8",
): void => {
  let jsonString: string | undefined;

  try {
    jsonString = JSON.stringify(data) as string | undefined;
  } catch (err) {
    throw new MpError({
      message: `writeJSON("${path}") failed: ${err instanceof Error ? err.message : String(err)}`,
    });
  }

  if (typeof jsonString !== "string")
    throw new MpError({ message: `writeJSON("${path}") requires a JSON-serializable value` });

  mkdir(dirname(path));
  getFileManager().writeFileSync(`${resolvePath(path)}.json`, jsonString, encoding);
};

/**
 * 解压文件
 *
 * @param zipFilePath - 压缩文件路径
 * @param targetPath - 解压路径
 * @param successFunc - 回调函数
 */
export const unzip = (zipFilePath: string, targetPath: string): Promise<void> =>
  new Promise((resolve, reject) => {
    getFileManager().unzip({
      zipFilePath: resolvePath(zipFilePath),
      targetPath: resolvePath(targetPath),
      success: () => {
        resolve();
      },
      fail: ({ errCode, errMsg }) => {
        logger.error(`Unzip ${zipFilePath} failed:`, errMsg);

        reject(new MpError({ code: errCode, message: errMsg }));
      },
    });
  });
