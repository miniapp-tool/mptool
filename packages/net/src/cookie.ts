import type { CookieType } from "./typings.js";
import { getCookieScopeDomain, normalizeDomain } from "./utils.js";

// oxlint-disable-next-line no-control-regex -- cookie names / values must reject control characters
const INVALID_COOKIE_CHAR = /[\u0000-\u001F\u007F;]/u;

/**
 * @param name - Cookie name / Cookie 名称
 * @returns Whether the cookie name is valid / 名称是否合法
 */
export const isValidCookieName = (name: string): boolean =>
  name.length > 0 && !INVALID_COOKIE_CHAR.test(name);

/**
 * @param value - Cookie value / Cookie 值
 * @returns Whether the cookie value is valid / 值是否合法
 */
export const isValidCookieValue = (value: string): boolean => !INVALID_COOKIE_CHAR.test(value);

/**
 * Convert a date, treating an invalid date as a session cookie
 *
 * @param date - The date to convert
 * @returns The valid date, or "session" if the date is invalid
 */
const toDate = (date: Date): Date | "session" => (Number.isNaN(date.getTime()) ? "session" : date);

/** Cookie 类 */
export class Cookie {
  name: string;
  value: string;
  domain: string;
  /**
   * Whether this cookie is host-only
   *
   * Host-only cookies (received without a `Domain` attribute) are only sent to the exact host that
   * set them.
   */
  hostOnly: boolean;
  path: string;
  /**
   * Creation time as a millisecond timestamp
   *
   * RFC 6265 §5.4 orders cookies with the same path length by creation time. The timestamp is
   * persisted together with the cookie, so the order is stable across restarts.
   *
   * 创建时间（毫秒时间戳）。RFC 6265 §5.4 要求 path 长度相同时按创建时间排序，该时间会随 Cookie 一同持久化。
   */
  createdAt: number;
  expires: Date | "session" | "outdate" = "session";
  httpOnly: boolean;
  secure: boolean;
  sameSite: CookieType["sameSite"];

  constructor(cookie: CookieType) {
    this.name = cookie.name || "";
    this.value = cookie.value || "";
    this.domain = normalizeDomain(cookie.domain ?? "");
    this.hostOnly = Boolean(cookie.hostOnly);
    this.path = cookie.path ?? "/";
    this.createdAt = cookie.createdAt ?? Date.now();
    this.httpOnly = Boolean(cookie.httpOnly);
    this.secure = Boolean(cookie.secure);
    this.sameSite =
      typeof cookie.sameSite === "string"
        ? (cookie.sameSite.toLowerCase() as CookieType["sameSite"])
        : cookie.sameSite;

    if (!isValidCookieName(this.name) || !isValidCookieValue(this.value))
      throw new TypeError("Invalid cookie name or value");

    this.expires = Number.isInteger(cookie.maxAge)
      ? // oxlint-disable-next-line typescript/no-non-null-assertion
        cookie.maxAge! > 0
        ? // oxlint-disable-next-line typescript/no-non-null-assertion
          new Date(Date.now() + cookie.maxAge! * 1000)
        : "outdate"
      : cookie.expires
        ? toDate(new Date(cookie.expires))
        : "session";
  }

  /** @returns 是否已过期 */
  isExpired(): boolean {
    return (
      this.expires === "outdate" ||
      (this.expires instanceof Date &&
        // Fallback: an invalid date is treated as expired
        (Number.isNaN(this.expires.getTime()) || new Date() > this.expires))
    );
  }

  /** @returns 是否可持久化 */
  isPersistence(): boolean {
    return this.expires !== "session";
  }

  /**
   * @param domain - 域名
   * @returns 是否匹配
   */
  isDomainMatched(domain: string): boolean {
    // Host-only cookies (no `Domain` attribute) are only sent to the exact host that set them
    if (this.hostOnly) {
      return (
        this.domain.replace(/^\.+/u, "").toLowerCase() === domain.replace(/^\.+/u, "").toLowerCase()
      );
    }

    return getCookieScopeDomain(domain).includes(this.domain);
  }

  /**
   * @param path - 路径
   * @returns 是否匹配
   */
  isPathMatched(path: string): boolean {
    // RFC 6265 §5.1.4: cookie-path matches request-path if they are identical,
    // or cookie-path is a prefix of request-path followed by a "/" separator,
    // or cookie-path ends with "/" and is a prefix of request-path.
    return (
      this.path.replace(/\/$/u, "") === path ||
      (path.startsWith(this.path) && (this.path.endsWith("/") || path[this.path.length] === "/"))
    );
  }

  toString(): string {
    return `${this.name}=${this.value}`;
  }

  toJSON(): CookieType {
    const cookieType: CookieType = {
      name: this.name,
      value: this.value,
      domain: this.domain,
      createdAt: this.createdAt,
    };

    if (this.path !== "/") cookieType.path = this.path;
    if (this.hostOnly) cookieType.hostOnly = this.hostOnly;
    if (this.httpOnly) cookieType.httpOnly = this.httpOnly;
    if (this.secure) cookieType.secure = this.secure;
    if (typeof this.sameSite === "string") cookieType.sameSite = this.sameSite;
    if (this.expires instanceof Date) cookieType.expires = this.expires;

    return cookieType;
  }
}
