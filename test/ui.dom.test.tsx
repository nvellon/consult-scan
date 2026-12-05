import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FaultCodeReading } from "@/protocol";
import { SimulatorTransport, WebSerialTransport } from "@/transport";
import { App } from "@/ui/App";
import { FaultCodesPanel } from "@/ui/components";

const CODE: FaultCodeReading = { code: 12, name: "Mass air flow sensor circuit", startsSinceObserved: 0 };

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("LD-101: connect to the simulator from the UI", () => {
  it("connects, streams live values and disconnects", async () => {
    const user = userEvent.setup();
    render(<App />);
    const vehicle = screen.getByRole("combobox", { name: "Vehicle" });
    const connection = screen.getByRole("combobox", { name: "Connection" });
    expect(vehicle).toHaveValue("pathfinder");
    expect(screen.queryByRole("option", { name: "Simulator" })).toBeNull();
    await user.selectOptions(vehicle, "maxima");
    expect(connection).toHaveValue("simulator");
    await user.click(screen.getByRole("button", { name: "Connect" }));
    expect(vehicle).toBeDisabled();
    expect(await screen.findByText("Engine speed (POS)", undefined, { timeout: 8000 })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Disconnect" }));
    expect(await screen.findByRole("button", { name: "Connect" })).toBeInTheDocument();
    expect(vehicle).toBeEnabled();
    await user.selectOptions(vehicle, "pathfinder");
    expect(connection).toHaveValue("web-usb-ftdi");
  }, 15_000);
});

it("offers both scan tools and lets Pathfinder users select a discovered unit", async () => {
  const user = userEvent.setup();
  const transport = new SimulatorTransport({ frameIntervalMs: 2 });
  vi.spyOn(WebSerialTransport, "isSupported").mockReturnValue(true);
  vi.spyOn(WebSerialTransport, "request").mockResolvedValue(transport as unknown as WebSerialTransport);
  render(<App demo={false} />);
  await user.selectOptions(screen.getByRole("combobox", { name: "Connection" }), "web-serial");
  await user.click(screen.getByRole("button", { name: "Connect" }));
  const scanUnits = await screen.findByRole("button", { name: "Scan control units" }, { timeout: 8000 });
  expect(screen.getByRole("button", { name: /Deep scan 0x00/ })).toBeEnabled();
  await user.click(scanUnits);
  await user.click(await screen.findByRole("button", { name: "Transmission" }, { timeout: 15_000 }));
  expect(
    await screen.findByText(/\(Transmission\).*known registers probed/, undefined, { timeout: 8000 }),
  ).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Disconnect" }));
}, 30_000);

it("restores the selected vehicle on reload", async () => {
  const user = userEvent.setup();
  const { unmount } = render(<App />);
  await user.selectOptions(screen.getByRole("combobox", { name: "Vehicle" }), "maxima");
  unmount();

  render(<App />);
  expect(screen.getByRole("combobox", { name: "Vehicle" })).toHaveValue("maxima");
});

describe("FC-201: clearing fault codes needs confirmation", () => {
  const setup = () => {
    const onClear = vi.fn(async () => {});
    render(<FaultCodesPanel codes={[CODE]} disabled={false} onRead={async () => {}} onClear={onClear} />);
    return { onClear, user: userEvent.setup() };
  };

  it("does nothing when the user cancels", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const { onClear, user } = setup();
    await user.click(screen.getByRole("button", { name: "Clear…" }));
    expect(window.confirm).toHaveBeenCalledOnce();
    expect(onClear).not.toHaveBeenCalled();
  });

  it("clears after the user confirms", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { onClear, user } = setup();
    await user.click(screen.getByRole("button", { name: "Clear…" }));
    expect(onClear).toHaveBeenCalledOnce();
  });

  it("disables Clear when there are no codes", () => {
    render(<FaultCodesPanel codes={[]} disabled={false} onRead={async () => {}} onClear={async () => {}} />);
    expect(screen.getByRole("button", { name: "Clear…" })).toBeDisabled();
  });
});
