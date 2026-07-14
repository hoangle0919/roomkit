import { beforeEach, describe, expect, it, vi } from "vitest";
import { consoleErrorMonitor } from "@/lib/error-monitor/console";
import { log } from "@/lib/log";

describe("consoleErrorMonitor", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("logs an Error's message and stack with context", () => {
    const spy = vi.spyOn(log, "error").mockImplementation(() => {});
    consoleErrorMonitor.captureException(new Error("boom"), {
      route: "test",
    });
    expect(spy).toHaveBeenCalledTimes(1);
    const [message, context] = spy.mock.calls[0]!;
    expect(message).toBe("error_monitor.captured");
    expect(context).toMatchObject({ message: "boom", route: "test" });
    expect(context?.stack).toBeTruthy();
  });

  it("stringifies non-Error values", () => {
    const spy = vi.spyOn(log, "error").mockImplementation(() => {});
    consoleErrorMonitor.captureException("plain string failure");
    const [, context] = spy.mock.calls[0]!;
    expect(context).toMatchObject({ message: "plain string failure" });
  });
});
