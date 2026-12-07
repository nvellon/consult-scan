import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";

import { decodeIgnitionCalibration, IGNITION_ROM_LENGTH, PATHFINDER_ROM_ID } from "@/protocol/rom";
import { ConsultSession } from "@/protocol/session";
import { RomPanel } from "@/ui/components";

import { syntheticIgnitionCalibration } from "./helpers/ignitionCalibration";
import { ReplayTransport } from "./helpers/replayTransport";

afterEach(() => {
  vi.restoreAllMocks();
});

it("ROM-112: shows progressive advance and combines identical stored maps", async () => {
  const bytes = syntheticIgnitionCalibration();
  const calibration = decodeIgnitionCalibration(bytes);
  const session = new ConsultSession(new ReplayTransport([]), {}, undefined, true);
  session.partNumber = PATHFINDER_ROM_ID;
  let publish!: Parameters<ConsultSession["readIgnitionMaps"]>[1];
  let finish!: () => void;
  vi.spyOn(session, "readIgnitionMaps").mockImplementation((_controller, onProgress) => {
    publish = onProgress;
    return new Promise((resolve) => {
      finish = () => resolve(calibration);
    });
  });
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const user = userEvent.setup();
  render(<RomPanel session={session} disabled={false} />);

  await user.click(screen.getByRole("button", { name: "Read ignition maps" }));
  act(() => publish(32, decodeIgnitionCalibration(bytes, 0)));
  const table = await screen.findByRole("table", { name: /base ignition advance/i });
  const rpmRow = within(table).getByRole("rowheader", { name: "2000" }).closest("tr")!;
  expect(within(table).getByRole("columnheader", { name: "40" })).toBeInTheDocument();
  expect(within(rpmRow).getAllByRole("cell")[8]).toHaveTextContent("—");
  act(() => publish(112, decodeIgnitionCalibration(bytes, 80)));
  expect(within(rpmRow).getAllByRole("cell")[8]).toHaveTextContent(/^37°$/);
  expect(within(rpmRow).getAllByRole("cell")[8]).toBeVisible();
  await act(async () => {
    publish(IGNITION_ROM_LENGTH, calibration);
    finish();
  });
  expect(screen.getByText("Both stored ignition tables match.")).toBeVisible();
  expect(screen.queryByRole("combobox", { name: "Table shown" })).toBeNull();
  expect(within(rpmRow).getAllByRole("cell")[8]).toHaveTextContent(/^37°$/);
});
