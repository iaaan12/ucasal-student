import { z } from "zod";
import { describe, expect, it, vi } from "vitest";

import { createMoodleClient } from "@/lib/moodle/client";

const baseUrl = "https://campus.example.edu.ar";

describe("Moodle client", () => {
  it("logs in through token.php and returns only the Moodle token", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        token: "real-token",
        privatetoken: "unused-private-token",
      }),
    );
    const client = createMoodleClient({
      baseUrl,
      timeoutMs: 5_000,
      fetchImpl: fetchMock,
    });

    await expect(client.login("ian", "password")).resolves.toBe("real-token");

    const [url, init] = fetchMock.mock.calls[0];
    const body = new URLSearchParams(String(init?.body));
    expect(String(url)).toBe(`${baseUrl}/login/token.php`);
    expect(init?.method).toBe("POST");
    expect(body.get("service")).toBe("moodle_mobile_app");
    expect(body.get("username")).toBe("ian");
    expect(body.get("password")).toBe("password");
  });

  it("posts web-service calls without exposing the token in the URL", async () => {
    const schema = z.object({ userid: z.number() });
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ userid: 42 }));
    const client = createMoodleClient({
      baseUrl,
      timeoutMs: 5_000,
      fetchImpl: fetchMock,
    });

    await expect(
      client.call("secret-token", "core_webservice_get_site_info", {}, schema),
    ).resolves.toEqual({ userid: 42 });

    const [url, init] = fetchMock.mock.calls[0];
    const body = new URLSearchParams(String(init?.body));
    expect(String(url)).toBe(`${baseUrl}/webservice/rest/server.php`);
    expect(String(url)).not.toContain("secret-token");
    expect(body.get("wstoken")).toBe("secret-token");
    expect(body.get("wsfunction")).toBe("core_webservice_get_site_info");
    expect(body.get("moodlewsrestformat")).toBe("json");
    expect(init?.cache).toBe("no-store");
    expect(init?.redirect).toBe("manual");
  });

  it("serializes courseids and nested Moodle parameters using bracket notation", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ ok: true }));
    const client = createMoodleClient({
      baseUrl,
      timeoutMs: 5_000,
      fetchImpl: fetchMock,
    });

    await client.call(
      "token",
      "mod_resource_get_resources_by_courses",
      {
        courseids: [1844, 2001],
        events: { courseids: [1844], includenotifications: false },
      },
      z.object({ ok: z.boolean() }),
    );

    const body = new URLSearchParams(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.get("courseids[0]")).toBe("1844");
    expect(body.get("courseids[1]")).toBe("2001");
    expect(body.get("events[courseids][0]")).toBe("1844");
    expect(body.get("events[includenotifications]")).toBe("false");
    expect(body.get("courseids")).toBeNull();
  });

  it("classifies rejected credentials", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        error: "Invalid login, please try again",
        errorcode: "invalidlogin",
      }),
    );
    const client = createMoodleClient({
      baseUrl,
      timeoutMs: 5_000,
      fetchImpl: fetchMock,
    });

    await expect(client.login("ian", "wrong")).rejects.toMatchObject({
      code: "INVALID_CREDENTIALS",
    });
  });

  it("classifies invalid tokens from Moodle calls", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        exception: "webservice_access_exception",
        errorcode: "invalidtoken",
        message: "Invalid token",
      }),
    );
    const client = createMoodleClient({
      baseUrl,
      timeoutMs: 5_000,
      fetchImpl: fetchMock,
    });

    await expect(
      client.call("expired", "core_webservice_get_site_info", {}, z.object({})),
    ).rejects.toMatchObject({ code: "INVALID_TOKEN" });
  });

  it("classifies timeouts without converting them to invalid sessions", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new DOMException("aborted", "AbortError"));
    const client = createMoodleClient({
      baseUrl,
      timeoutMs: 5_000,
      fetchImpl: fetchMock,
    });

    await expect(client.login("ian", "password")).rejects.toMatchObject({
      code: "TIMEOUT",
    });
  });

  it("classifies HTTP failures", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("Unavailable", { status: 503 }));
    const client = createMoodleClient({
      baseUrl,
      timeoutMs: 5_000,
      fetchImpl: fetchMock,
    });

    await expect(client.login("ian", "password")).rejects.toMatchObject({
      code: "SERVER_ERROR",
      status: 503,
    });
  });

  it("classifies generic Moodle exceptions", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        exception: "moodle_exception",
        errorcode: "unknown",
        message: "Internal details",
      }),
    );
    const client = createMoodleClient({
      baseUrl,
      timeoutMs: 5_000,
      fetchImpl: fetchMock,
    });

    await expect(
      client.call("token", "core_webservice_get_site_info", {}, z.object({})),
    ).rejects.toMatchObject({ code: "MOODLE_EXCEPTION" });
  });

  it("classifies malformed JSON", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("not-json", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createMoodleClient({
      baseUrl,
      timeoutMs: 5_000,
      fetchImpl: fetchMock,
    });

    await expect(client.login("ian", "password")).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });

  it("rejects JSON that does not satisfy the endpoint schema", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ unexpected: true }));
    const client = createMoodleClient({
      baseUrl,
      timeoutMs: 5_000,
      fetchImpl: fetchMock,
    });

    await expect(client.login("ian", "password")).rejects.toMatchObject({
      code: "INVALID_RESPONSE",
    });
  });
});
