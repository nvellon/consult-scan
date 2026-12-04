import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FaultCodeReading } from "@/protocol";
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
