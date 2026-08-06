import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createElement } from "react";
import { renderHook, act, render, screen } from "@testing-library/react";
import { useToast } from "./useToast";
import { ToastContext, ToastProvider } from "@/context/ToastContext";
import { useContext } from "react";

const wrapper = ({ children }: { children: React.ReactNode }) =>
  createElement(ToastProvider, null, children);

beforeEach(() => {
  vi.restoreAllMocks();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
});

describe("hooks/useToast", () => {
  it("throws when used outside of a ToastProvider", () => {
    // suppress the expected React error boundary logging noise
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useToast())).toThrow(
      "useToast must be used within ToastProvider"
    );
    spy.mockRestore();
  });

  it("exposes success/error/warning/info helpers", () => {
    const { result } = renderHook(() => useToast(), { wrapper });
    expect(typeof result.current.success).toBe("function");
    expect(typeof result.current.error).toBe("function");
    expect(typeof result.current.warning).toBe("function");
    expect(typeof result.current.info).toBe("function");
  });

  it("success() pushes a toast with type 'success' via the context", () => {
    // Render both the hook and a peek at the raw context to inspect toasts.
    let ctx: React.ContextType<typeof ToastContext>;
    const { result } = renderHook(
      () => {
        ctx = useContext(ToastContext);
        return useToast();
      },
      { wrapper }
    );

    act(() => {
      result.current.success("Saved!");
    });

    expect(ctx!.toasts).toHaveLength(1);
    expect(ctx!.toasts[0]).toMatchObject({ message: "Saved!", type: "success" });
  });

  it("each helper forwards the correct type", () => {
    let ctx: React.ContextType<typeof ToastContext>;
    const { result } = renderHook(
      () => {
        ctx = useContext(ToastContext);
        return useToast();
      },
      { wrapper }
    );

    act(() => result.current.error("e"));
    act(() => result.current.warning("w"));
    act(() => result.current.info("i"));

    expect(ctx!.toasts.map((t) => t.type)).toEqual(["error", "warning", "info"]);
  });

  it("auto-removes a toast after its duration elapses", () => {
    let ctx: React.ContextType<typeof ToastContext>;
    const { result } = renderHook(
      () => {
        ctx = useContext(ToastContext);
        return useToast();
      },
      { wrapper }
    );

    act(() => {
      result.current.info("bye", 1000);
    });
    expect(ctx!.toasts).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(ctx!.toasts).toHaveLength(0);
  });

  it("renders provider children", () => {
    render(
      createElement(ToastProvider, null, createElement("span", null, "child"))
    );
    expect(screen.getByText("child")).toBeTruthy();
  });
});
