import type { ParamDef, ParamValues } from "@/protocol/registers";
import { formatValue } from "@/protocol/registers";
import { createCx } from "@/ui/lib";
import { m } from "@/ui/messages";

import styles from "./BitsPanel.module.css";

const cx = createCx(styles);

/** LD-205, XD-201: bit registers as labelled lamps. */
export function BitsPanel({
  params,
  values,
  replay,
}: {
  params: readonly ParamDef[];
  values: ParamValues;
  replay?: boolean;
}) {
  const rows = params.filter((p) => p.kind === "bits");
  if (!rows.length) return null;

  const groups = [
    { title: m.bitsIdentified, identified: true },
    { title: m.bitsUnidentified, identified: false },
  ];

  return (
    <section className={cx("card")}>
      <h2>{m.bitsTitle}</h2>
      {groups.map(({ title, identified }) => {
        const registers = rows
          .map((param) => ({
            param,
            bits: Array.from({ length: 8 }, (_, i) => 7 - i).filter(
              (bit) => Boolean(param.bitLabels?.[bit]) === identified,
            ),
          }))
          .filter(({ bits }) => bits.length > 0);

        if (!registers.length) return null;

        return (
          <div key={title} className={cx("bits-group")}>
            <h3>{title}</h3>
            {registers.map(({ param, bits }) => {
              const value = values[param.id];
              return (
                <div key={param.id} className={cx("bits-block")}>
                  <div className={cx("bits-head")}>
                    <span>{param.label}</span>
                    <code>{formatValue(param, value)}</code>
                  </div>
                  {replay && value === undefined ? (
                    <p>Switch byte missing from this sample</p>
                  ) : (
                    <div className={cx("bits-grid")}>
                      {bits.map((bit) => {
                        const on = value !== undefined && ((value >> bit) & 1) === 1;
                        return (
                          <span
                            key={bit}
                            className={cx(`bit ${on ? "on" : ""} ${identified ? "" : "unlabelled"}`)}
                            title={m.bit(bit)}
                          >
                            <span className={cx("lamp")} />
                            {param.bitLabels?.[bit] || m.bit(bit)}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </section>
  );
}
