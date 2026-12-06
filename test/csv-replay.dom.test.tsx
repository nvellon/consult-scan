import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { WebSerialTransport } from "@/transport";
import { App } from "@/ui/App";

it("LOG-301..305: opens, plays, pauses, seeks and closes a recording offline", async () => {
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

  choose(
    "capture.csv",
    "time_s,rpm [rpm],reg_18 [raw],bits13 [bits],coolant [°C],speed [km/h],mafVoltage [V]\n" +
      "0,800,2,5,85,0,1.20\n0.120,900,3,5,85,0,1.20\n0.500,1000,,,85,10,3.50\n",
  );
  const replay = await screen.findByRole("region", { name: "CSV replay" });
  const view = within(replay);
  expect(view.getByText("capture.csv")).toBeVisible();
  expect(screen.getByText("800")).toBeVisible();
  expect(screen.getAllByRole("columnheader", { name: "Expected" }).length).toBeGreaterThan(0);
  expect(screen.getByRole("row", { name: /MAF sensor voltage/ })).toHaveTextContent("1–1.70");
  expect(screen.getByText("Register 0x18")).toBeVisible();
  expect(screen.getByTitle("Raw bytes from the ECU: 02")).toHaveTextContent("2");
  expect(screen.queryByText("02")).toBeNull();
  expect(screen.getByText("Disabled during CSV replay")).toBeVisible();
  expect(screen.getByText("Identified")).toBeVisible();
  expect(connect).toBeDisabled();
  expect(open).toBeDisabled();
  expect(screen.queryByRole("alert")).toBeNull();

  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
  try {
    fireEvent.click(view.getByRole("button", { name: "Play" }));
    act(() => vi.advanceTimersByTime(128));
    expect(screen.getByText("900")).toBeVisible();
    const warmIdle = screen.getByRole("row", { name: /MAF sensor voltage/ });
    expect(warmIdle).toHaveTextContent("1–1.70");
    expect(warmIdle.querySelector("svg rect")).toBeInTheDocument();
    expect(warmIdle.querySelector("svg path")).toBeInTheDocument();
    fireEvent.click(view.getByRole("button", { name: "Pause" }));
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByText("900")).toBeVisible();

    fireEvent.change(view.getByRole("slider"), { target: { value: "480" } });
    expect(view.getByRole("slider")).toHaveValue("480");
    fireEvent.click(view.getByRole("button", { name: "Play" }));
    act(() => vi.advanceTimersByTime(32));
    expect(screen.getByText("1000")).toBeVisible();
    const maf = screen.getByRole("row", { name: /MAF sensor voltage/ });
    expect(maf).not.toHaveTextContent("1–1.70");
    expect(maf.querySelector("svg rect")).toBeNull();
    expect(maf).toHaveClass("st-na");
    expect(screen.getAllByText("Switch byte missing from this sample").length).toBeGreaterThan(0);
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

it("LOG-305/306: uses legacy Pathfinder inputs and updates diagnosis on seek", async () => {
  render(<App demo={false} />);
  const file = new File([], "legacy-pathfinder.csv");
  Object.defineProperty(file, "text", {
    value: async () =>
      "time_s,rpm [rpm],coolant [°C],speed [km/h],battery [V],tps [V],reg_13 [raw]\n" +
      "0.000,0,28,0,10.50,0.62,133\n" +
      "1.000,0,28,0,10.50,0.62,133\n" +
      "2.000,0,28,0,10.50,0.62,133\n" +
      "3.000,0,28,0,10.50,0.62,133\n",
  });
  fireEvent.change(screen.getByLabelText("CSV recording"), { target: { files: [file] } });

  await screen.findByRole("region", { name: "CSV replay" });
  expect(screen.getByRole("row", { name: /Throttle.*0.62/ })).toHaveTextContent("0.35–0.65");
  expect(screen.getByRole("heading", { name: /Possible problems/ })).toBeVisible();
  expect(screen.queryByText(/outside reference/)).toBeNull();
  const timeline = screen.getByRole("slider");
  fireEvent.change(timeline, { target: { value: "3000" } });
  expect(screen.getByText(/voltage outside reference/i)).toBeVisible();
  fireEvent.change(timeline, { target: { value: "0" } });
  expect(screen.queryByText(/outside reference/)).toBeNull();
});
