import { describe, expect, it, vi } from "vitest";

import { Headers, parseCookieHeader } from "../src/headers.js";

describe(Headers, () => {
  describe("constructor()", () => {
    it("can be created without any arguments", () => {
      const headers = new Headers();

      expect(Object.fromEntries(headers.entries())).toStrictEqual({});
    });

    it("can be created given a Headers instance", () => {
      const headers = new Headers(new Headers({ Accept: "*/*" }));

      expect(Object.fromEntries(headers.entries())).toStrictEqual({ accept: "*/*" });
    });

    it("can be created given a polyfilled Headers instance", () => {
      const firstHeaders = new Headers({ Accept: "*/*" });
      const headers = new Headers(firstHeaders);

      expect(Object.fromEntries(headers.entries())).toStrictEqual({ accept: "*/*" });
    });

    it('can be created given a ["name", "a"] list', () => {
      const headers = new Headers([["accept", "*/*"]]);

      expect(headers.get("accept")).toBe("*/*");
    });

    it('can be created given a ["name", ["a", "b"]] list', () => {
      const headers = new Headers([
        // @ts-expect-error
        ["accept", ["application/json", "image/png"]],
      ]);

      expect(headers.get("accept")).toBe("application/json, image/png");
    });

    it('can be created given a ["name", "a, b"] list', () => {
      const headers = new Headers([["accept", "application/json, image/png"]]);

      expect(headers.get("accept")).toBe("application/json, image/png");
    });

    it("can be created given an headers object", () => {
      const headers = new Headers({ accept: "*/*" });

      expect(headers.get("accept")).toBe("*/*");
    });

    it("duplicates values for the same header names with different casing", () => {
      const headers = new Headers({
        "accept-encoding": "gzip, deflate, br",
        "Accept-Encoding": "gzip, deflate, br",
      });

      expect(headers.get("accept-encoding")).toBe("gzip, deflate, br, gzip, deflate, br");
    });
  });

  describe("[Symbol.iterator]", () => {
    it("returns the iterator with the [name, value] pairs", () => {
      const headers = new Headers({
        accept: "*/*",
        "accept-language": "en-US",
        "content-type": "application/json",
      });

      const entries: [string, string][] = [];

      for (const entry of headers) entries.push(entry);

      expect(entries).toStrictEqual([
        ["accept", "*/*"],
        ["accept-language", "en-US"],
        ["content-type", "application/json"],
      ]);
    });

    it("returns an empty iterator when there is no headers", () => {
      const headers = new Headers();
      const entries: [string, string][] = [];

      for (const entry of headers) entries.push(entry);

      expect(entries).toStrictEqual([]);
    });
  });

  describe(".keys()", () => {
    it("returns the iterator with the header keys", () => {
      const headers = new Headers({
        accept: "*/*",
        "accept-language": "en-US",
        "content-type": "application/json",
      });
      const keys: string[] = [];

      for (const name of headers.keys()) keys.push(name);

      expect(keys).toStrictEqual(["accept", "accept-language", "content-type"]);
    });

    it("returns an empty iterator when there is no headers", () => {
      const headers = new Headers();
      const keys: string[] = [];

      for (const name of headers.keys()) keys.push(name);

      expect(keys).toStrictEqual([]);
    });

    it("sorts returned keys alphabetically", () => {
      const headers = new Headers();

      headers.set("X-B", "1");
      headers.set("X-A", "2");
      headers.set("X-C", "3");

      expect([...headers.keys()]).toStrictEqual(["x-a", "x-b", "x-c"]);
    });

    it("does not combine set-cookie headers", () => {
      const headers = new Headers();

      headers.append("Set-Cookie", "a=1");
      headers.append("Set-Cookie", "b=2");

      expect([...headers.keys()]).toStrictEqual(["set-cookie", "set-cookie"]);
    });
  });

  describe(".values()", () => {
    it("returns the iterator with the header values", () => {
      const headers = new Headers({
        accept: "*/*",
        "accept-language": "en-US",
        "content-type": "application/json",
      });
      const values: string[] = [];

      for (const value of headers.values()) values.push(value);

      expect(values).toStrictEqual(["*/*", "en-US", "application/json"]);
    });

    it("returns an empty iterator when there is no headers", () => {
      const headers = new Headers();
      const values: string[] = [];

      for (const value of headers.values()) values.push(value);

      expect(values).toStrictEqual([]);
    });

    it("sorts returned values alphabetically", () => {
      const headers = new Headers();

      headers.set("X-B", "1");
      headers.set("X-A", "2");
      headers.set("X-C", "3");

      expect([...headers.values()]).toStrictEqual(["2", "1", "3"]);
    });

    it("does not combine set-cookie headers", () => {
      const headers = new Headers();

      headers.append("Set-Cookie", "a=1");
      headers.append("Set-Cookie", "b=2");

      expect([...headers.values()]).toStrictEqual(["a=1", "b=2"]);
    });
  });

  describe(".entries()", () => {
    it("returns the iterator with the [name, value] pairs", () => {
      const headers = new Headers({
        accept: "*/*",
        "accept-language": "en-US",
        "content-type": "application/json",
      });
      const entries: [string, string][] = [];

      for (const entry of headers.entries()) entries.push(entry);

      expect(entries).toStrictEqual([
        ["accept", "*/*"],
        ["accept-language", "en-US"],
        ["content-type", "application/json"],
      ]);
    });

    it("returns an empty iterator when there is no headers", () => {
      const headers = new Headers();
      const entries: [string, string][] = [];

      for (const entry of headers.entries()) entries.push(entry);

      expect(entries).toStrictEqual([]);
    });

    it("sorts alphabetically", () => {
      const headers = new Headers();

      headers.set("X-B", "1");
      headers.set("X-A", "2");
      headers.set("X-C", "3");

      expect([...headers.entries()]).toStrictEqual([
        ["x-a", "2"],
        ["x-b", "1"],
        ["x-c", "3"],
      ]);
    });

    it("does not combine set-cookie headers", () => {
      const headers = new Headers();

      headers.append("Set-Cookie", "a=1");
      headers.append("Set-Cookie", "b=2");

      expect([...headers.entries()]).toStrictEqual([
        ["set-cookie", "a=1"],
        ["set-cookie", "b=2"],
      ]);
    });
  });

  describe(".has()", () => {
    it("throws a TypeError given an invalid header name", () => {
      const headers = new Headers();

      expect(() =>
        headers.has(
          // @ts-expect-error
          123,
        ),
      ).toThrow(new TypeError('Invalid header name "123"'));
    });

    it("returns true given an existing header name", () => {
      const headers = new Headers({ accept: "*/*" });

      expect(headers.has("accept")).toBe(true);
      expect(headers.has("AcCePt")).toBe(true);
    });

    it("returns false given a non-existing header name", () => {
      const headers = new Headers({ accept: "*/*" });

      expect(headers.has("content-type")).toBe(false);
      expect(headers.has("CoNtEnT-TyPe")).toBe(false);
    });
  });

  describe(".get()", () => {
    it("throws a TypeError given an invalid header name", () => {
      const headers = new Headers();

      expect(() =>
        headers.get(
          // @ts-expect-error
          123,
        ),
      ).toThrow(new TypeError('Invalid header name "123"'));
    });

    it("returns the value of the existing header name", () => {
      const headers = new Headers({ "Content-Type": "text/plain" });

      expect(headers.get("Content-Type")).toBe("text/plain");
      expect(headers.get("content-type")).toBe("text/plain");
      expect(headers.get("CoNtEnT-TyPe")).toBe("text/plain");
    });

    it("returns null given a non-existing header name", () => {
      const headers = new Headers({ "Content-Type": "text/plain" });

      expect(headers.get("accept")).toBeNull();
      expect(headers.get("Accept")).toBeNull();
      expect(headers.get("AcCePt")).toBeNull();
    });

    it("return an empty string for an empty header value", () => {
      const headers = new Headers({ "Content-Type": "" });

      expect(headers.get("Content-Type")).toBe("");
    });
  });

  describe(".set()", () => {
    it("throws for an invalid header name", () => {
      const headers = new Headers();

      expect(() =>
        headers.set(
          // @ts-expect-error
          123,
          "value",
        ),
      ).toThrow(new TypeError("Invalid character in header field name"));
      expect(Object.fromEntries(headers.entries())).toStrictEqual({});
    });

    it("throws for an invalid header value", () => {
      const headers = new Headers();

      expect(() =>
        headers.set(
          "foo",
          // @ts-expect-error
          123,
        ),
      ).toThrow(new TypeError("Invalid character in header field value"));
      expect(Object.fromEntries(headers.entries())).toStrictEqual({});
    });

    it("normalizes leading and trailing whitespace in the header value", () => {
      const headers = new Headers();

      headers.set("foo", "  value  ");

      expect(headers.get("foo")).toBe("value");
      expect(Object.fromEntries(headers.entries())).toStrictEqual({ foo: "value" });
    });

    it("sets a new header", () => {
      const headers = new Headers({ accept: "*/*" });

      headers.set("content-type", "application/json");

      expect(headers.get("accept")).toBe("*/*");
      expect(headers.get("content-type")).toBe("application/json");
    });

    it("overrides an existing header with the same name", () => {
      const headers = new Headers({ accept: "*/*" });

      headers.set("accept", "image/png");

      expect(headers.get("accept")).toBe("image/png");

      headers.set("AcCePt", "text/plain");

      expect(headers.get("accept")).toBe("text/plain");
    });
  });

  describe(".append()", () => {
    it("appends a new header", () => {
      const headers = new Headers({ accept: "*/*" });

      headers.append("content-type", "application/json");

      expect(headers.get("accept")).toBe("*/*");
      expect(headers.get("content-type")).toBe("application/json");
    });

    it("joins the values with the existing header", () => {
      const headers = new Headers({ accept: "*/*" });

      headers.append("accept", "image/png");

      expect(headers.get("accept")).toBe("*/*, image/png");
    });

    it("duplicates values with the existing header", () => {
      const headers = new Headers({ accept: "*/*" });

      headers.append("Accept", "*/*");

      expect(headers.get("accept")).toBe("*/*, */*");
    });

    it("normalizes leading and trailing whitespace in the appended value", () => {
      const headers = new Headers({ accept: "*/*" });

      headers.append("accept", "  image/png  ");

      expect(headers.get("accept")).toBe("*/*, image/png");
    });
  });

  describe(".delete()", () => {
    it("throws for an invalid header name", () => {
      const headers = new Headers({ accept: "*/*" });

      expect(() =>
        headers.delete(
          // @ts-expect-error
          123,
        ),
      ).toThrow(new TypeError("Invalid character in header field name"));
      expect(Object.fromEntries(headers.entries())).toStrictEqual({
        accept: "*/*",
      });
    });

    it("deletes the existing header", () => {
      const headers = new Headers({ accept: "*/*" });

      headers.delete("accept");

      expect(headers.has("accept")).toBe(false);
      expect(headers.has("AcCePt")).toBe(false);
      expect(headers.get("accept")).toBeNull();
      expect(headers.get("AcCePt")).toBeNull();
    });

    it("does nothing given a non-existing header", () => {
      const headers = new Headers({ accept: "*/*" });

      headers.delete("content-type");

      expect(headers.get("accept")).toBe("*/*");
      expect(headers.get("AcCePt")).toBe("*/*");
    });
  });

  describe(".forEach()", () => {
    it("traverses each header once", () => {
      const headers = new Headers({ accept: "*/*", "user-agent": "agent" });
      const headerSet = new Set();

      headers.forEach((value, name) => {
        expect(value).toBe(headers.get(name));
        expect(headerSet.has(name)).toBe(false);

        headerSet.add(name);
      });

      // `Headers.forEach` returns normalized lowercase names.
      expect(headerSet).toStrictEqual(new Set(["accept", "user-agent"]));
    });

    it('traverses each header once with a custom "this" argument', () => {
      const headers = new Headers({ accept: "*/*", "User-Agent": "agent" });
      const headerSet = new Set();

      headers.forEach((value, name) => {
        expect(value).toBe(headers.get(name));
        expect(headerSet.has(name)).toBe(false);

        headerSet.add(name);
      });

      expect(headerSet).toStrictEqual(new Set(["accept", "user-agent"]));
    });
  });

  describe(".getSetCookie()", () => {
    it("returns an empty array given no Set-Cookie headers", () => {
      const headers = new Headers();

      expect(headers.getSetCookie()).toStrictEqual([]);
    });

    it("returns empty string if Set-Cookie header was set to empty string", () => {
      const headers = new Headers({ "Set-Cookie": "" });

      expect(headers.getSetCookie()).toStrictEqual([""]);
    });

    it("returns a list of a single existing Set-Cookie header", () => {
      const headers = new Headers({
        "Set-Cookie": "name=cookie; Expires=Wed, 21 Oct 2015 07:28:00 GMT",
      });

      expect(headers.getSetCookie()).toStrictEqual([
        "name=cookie; Expires=Wed, 21 Oct 2015 07:28:00 GMT",
      ]);
    });

    it("returns a list of all existing Set-Cookie headers", () => {
      const headers = new Headers();

      headers.append("Set-Cookie", "name=cookie; Expires=Wed, 21 Oct 2015 07:28:00 GMT");
      headers.append("Set-Cookie", "name=session; Expires=Wed, 21 Oct 2015 07:28:00 GMT");

      expect(headers.getSetCookie()).toStrictEqual([
        "name=cookie; Expires=Wed, 21 Oct 2015 07:28:00 GMT",
        "name=session; Expires=Wed, 21 Oct 2015 07:28:00 GMT",
      ]);
    });
  });

  describe("invalid header normalization", () => {
    it("throws for a name with an invalid character", () => {
      const headers = new Headers();

      expect(() => headers.append('na"me', "value")).toThrow(
        new TypeError("Invalid character in header field name"),
      );
    });

    it("throws for a value containing a NUL byte", () => {
      const headers = new Headers();

      expect(() => headers.append("foo", "bar\u0000baz")).toThrow(
        new TypeError("Invalid character in header field value"),
      );
      expect(headers.has("foo")).toBe(false);
    });

    it("throws for a name with a space", () => {
      const headers = new Headers();

      expect(() => headers.append("foo bar", "value")).toThrow(
        new TypeError("Invalid character in header field name"),
      );
      expect(Object.fromEntries(headers.entries())).toStrictEqual({});
    });

    it("joins array values from an object init", () => {
      const headers = new Headers({
        accept: ["application/json", "image/png"],
      } as never);

      expect(headers.get("accept")).toBe("application/json, image/png");
    });
  });

  describe(".toObject()", () => {
    it("returns a copy instead of the internal object", () => {
      const headers = new Headers({ accept: "*/*" });
      const object = headers.toObject();

      object.accept = "text/plain";

      expect(headers.get("accept")).toBe("*/*");
      expect(object.accept).toBe("text/plain");
    });
  });
});

describe(parseCookieHeader, () => {
  it("drops cookies when the response host is empty", () => {
    expect(parseCookieHeader("a=1; Domain=example.com", "")).toStrictEqual([]);
  });

  it("drops cookies whose Domain attribute normalizes to an empty value", () => {
    expect(parseCookieHeader("a=1; Domain=.", "example.com")).toStrictEqual([]);
  });

  it("keeps percent-encoded values raw instead of decoding them", () => {
    // Decoding turns `%3B` into `;`, which `isValidCookieValue()` rejects — the whole cookie
    // used to be dropped.
    const [cookie] = parseCookieHeader("token=a%3Bb; Path=/", "example.com");

    expect(cookie.name).toBe("token");
    expect(cookie.value).toBe("a%3Bb");
  });

  it("keeps a raw percent sign without logging a decode error", () => {
    const errorSpy = vi.spyOn(console, "error").mockReturnValue(undefined);

    try {
      const [cookie] = parseCookieHeader("rate=50%; Path=/", "example.com");

      expect(cookie.value).toBe("50%");
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
