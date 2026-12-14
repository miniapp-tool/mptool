/**
 * 字符串参数解析
 *
 * @param queryString - 需要解析的字符串
 * @param splitter - 分隔符
 * @returns 参数对象
 */
export const parse = (queryString = "", splitter = "&"): Record<string, string> => {
  /** 参数对象 */
  const queries: Record<string, string> = {};
  const splits = queryString ? queryString.split(splitter) : null;

  if (splits && splits.length > 0) {
    splits.forEach((item) => {
      if (item === "") return;

      const index = item.indexOf("=");
      const key = index === -1 ? item : item.slice(0, index);
      const value = index === -1 ? "" : item.slice(index + 1);

      if (key !== "") queries[key] = value;
    });
  }

  return queries;
};

/**
 * Query 对象转换字符串
 *
 * @param params - Query 对象
 * @param splitter - 分隔符
 * @param unencoded - 是否已经解码
 * @returns 解析的字符串
 */
export const stringify = (
  params: Record<string, string> = {},
  splitter = "&",
  unencoded = false,
): string =>
  Object.keys(params)
    .map((key) => {
      const value = params[key];

      return `${key}=${unencoded ? value : encodeURIComponent(value)}`;
    })
    .join(splitter);

/**
 * URL 添加 query
 *
 * @param path - 前部分路径
 * @param queries - Query对象
 * @param unencoded - 是否已经解码，默认为否
 * @returns 处理过的 url
 */
export const join = (path: string, queries: Record<string, string>, unencoded = false): string => {
  const queryString = stringify(queries, "&", unencoded);

  return queryString
    ? `${path}${/[?&]$/u.test(path) ? "" : path.includes("?") ? "&" : "?"}${queryString}`
    : path;
};
