import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { WebSerialTransport } from "@/transport";
import { App } from "@/ui/App";

it("LOG-301..304: opens, plays, pauses, seeks and closes a recording offline", async () => {
  vi.spyOn(WebSerialTransport, "isSupported").mockReturnValue(true);
  const request = vi.spyOn(WebSerialTransport, "request");
  render(<App demo={false} />);
  const input = screen.getByLabelText("CSV recording");
  const open = screen.getByRole("button", { name: "Open CSV" });
  const connect = screen.getByRole("button", { name: "Connect" });
  const choose = (name: string, contents: string) => {
    const file = new File([], name);
    Object.defineProperty(file, "text", { value: async () => contents });
    fireEvent.change(input, { target: { files: [file] } });
  };

  const picker = vi.spyOn(input, "click");
  fireEvent.click(open);
  expect(picker).toHaveBeenCalledOnce();
  choose("invalid.csv", "invalid");
  expect(await screen.findByRole("alert")).toHaveTextContent("time_s");

  choose("capture.csv", "time_s,rpm [rpm],reg_18 [raw]\n0,800,2\n0.120,900,3\n0.500,1000,\n");
  const replay = await screen.findByRole("region", { name: "CSV replay" });
  const view = within(replay);
  expect(view.getByText("capture.csv")).toBeVisible();
  expect(view.getByText("800")).toBeVisible();
  expect(view.getByText("raw")).toBeVisible();
  expect(connect).toBeDisabled();
  expect(open).toBeDisabled();
  expect(screen.queryByRole("alert")).toBeNull();

  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
  try {
    fireEvent.click(view.getByRole("button", { name: "Play" }));
    act(() => vi.advanceTimersByTime(128));
    expect(view.getByText("900")).toBeVisible();
    fireEvent.click(view.getByRole("button", { name: "Pause" }));
    act(() => vi.advanceTimersByTime(1000));
    expect(view.getByText("900")).toBeVisible();

    fireEvent.change(view.getByRole("slider"), { target: { value: "480" } });
    expect(view.getByRole("slider")).toHaveValue("480");
    fireEvent.click(view.getByRole("button", { name: "Play" }));
    act(() => vi.advanceTimersByTime(32));
    expect(view.getByText("1000")).toBeVisible();
    expect(view.getByText("—")).toBeVisible();
    expect(view.getByRole("button", { name: "Play" })).toBeEnabled();

    fireEvent.click(view.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("region", { name: "CSV replay" })).toBeNull();
    expect(connect).toBeEnabled();
    expect(open).toBeEnabled();
    expect(request).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
    vi.restoreAllMocks();
  }
});
