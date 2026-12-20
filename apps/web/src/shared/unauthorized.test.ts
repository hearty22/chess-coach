import { describe, expect, it, vi } from "vitest";

import { notifyUnauthorized, onUnauthorized } from "./unauthorized";

describe("unauthorized", () => {
  it("tells every listener that the session ended", () => {
    const first = vi.fn();
    const second = vi.fn();
    const offFirst = onUnauthorized(first);
    const offSecond = onUnauthorized(second);

    notifyUnauthorized();

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    offFirst();
    offSecond();
  });

  it("stops calling a listener after it unsubscribes", () => {
    const listener = vi.fn();
    const off = onUnauthorized(listener);
    off();

    notifyUnauthorized();

    expect(listener).not.toHaveBeenCalled();
  });
});
