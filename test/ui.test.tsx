import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { evaluateAll, VQ30DE_RULES } from "@/analysis";
import { ConsultError, PARAMS } from "@/protocol";
import { App } from "@/ui/App";
import { BitsPanel, FaultCodesPanel, LiveTable } from "@/ui/components";
import { describeError, describeProgress } from "@/ui/messages";

describe("LD-2xx: render smoke tests", () => {
  it("renders the app shell with the intro when disconnected", () => {
    const html = renderToStaticMarkup(<App demo />);
    expect(html).toContain("Consult Scan");
    expect(html).toContain("Getting started");
  });

  it("colours an out-of-range value and shows the reason (LD-202)", () => {
    const values = { rpm: 700, coolant: 85, timing: 5, mafLh: 1.3, bits13: 0b1000 };
    const html = renderToStaticMarkup(
      <>
        <LiveTable
          params={PARAMS}
          values={values}
          evaluations={evaluateAll(values, "warm-idle", VQ30DE_RULES)}
          condition="warm-idle"
          history={[]}
        />
        <BitsPanel params={PARAMS} values={values} />
      </>,
    );
    const timingRow = html.match(/<tr class="st-(\w+)"(?:(?!<\/tr>).)*Ignition timing/s);
    expect(timingRow?.[1]).toBe("bad");
    expect(html).toContain("15° BTDC at idle");
    expect(html).not.toContain("0x08");
    expect(html).not.toContain("Raw bytes from the ECU");
    expect(html).not.toContain(">69<");
    expect(html).not.toContain(">unverified<"); // LD-204 keeps verification status out of the readings table.
    expect(html).toContain("Power steering switch"); // XD-201 bit label (bit 3 set)
  });

  it("shows named and unidentified switch states without register bytes", () => {
    const inputs = PARAMS.filter((param) => param.id === "bits13");
    const html = renderToStaticMarkup(<BitsPanel params={inputs} values={{ bits13: 0x85 }} />);
    const [identified, unidentified] = html.split("<h3>Unidentified</h3>");
    expect(identified).toContain("<h3>Identified</h3>");
    expect(identified).not.toContain("0x85");
    expect(identified).toContain("Closed throttle");
    expect(identified).not.toContain('title="bit 7"');
    expect(unidentified).not.toContain("0x85");
    expect(unidentified).toContain("bit 7 · ON");
    expect(unidentified).not.toContain("Closed throttle");
  });

  it("shows fault codes with present/past wording (FC-102)", () => {
    const html = renderToStaticMarkup(
      <FaultCodesPanel
        codes={[{ code: 12, name: "Mass air flow sensor circuit", startsSinceObserved: 0 }]}
        disabled={false}
        onRead={async () => {}}
        onClear={async () => {}}
      />,
    );
    expect(html).toContain("Present now");
  });
});

describe("LD-402: progress events and errors become UI text", () => {
  it("describes progress, known errors and passes unknown errors through", () => {
    expect(describeProgress({ kind: "detect", unit: "at", i: 3, n: 15 })).toMatch(/Transmission.*3\/15/);
    expect(describeError(new ConsultError("x", "init-failed"))).toMatch(/ignition/i);
    expect(describeError(new Error("raw failure"))).toBe("raw failure");
    expect(describeError("Unexpected echo: sent 5a 00, expected a5 00, got cf")).toBe(
      "The ECU did not acknowledge the request. Reconnect and try again.",
    );
  });
});
