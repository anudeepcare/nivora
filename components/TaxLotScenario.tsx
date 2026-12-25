"use client";
import { useRef, useState } from "react";
import { Calculator, X } from "lucide-react";
import { amount, dateLabel } from "@/lib/format";
import { taxLotScenario } from "@/lib/tax-lot-scenario";
import { Help } from "./Ui";
import styles from "./TaxLotScenario.module.css";

const empty = {
  quantity: "",
  basis: "",
  price: "",
  fees: "0",
  acquired: "",
  sale: "",
};
function number(value: string) {
  return value.trim() === "" ? NaN : Number(value);
}
export default function TaxLotScenario() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [fields, setFields] = useState(empty);
  const result = taxLotScenario({
    quantity: number(fields.quantity),
    adjustedBasisPerShare: number(fields.basis),
    salePricePerShare: number(fields.price),
    saleFees: number(fields.fees),
    acquired: fields.acquired,
    sale: fields.sale,
  });
  const fieldsComplete = Object.values(fields).every((item) => item !== "");
  function update(field: keyof typeof empty, value: string) {
    setFields((previous) => ({ ...previous, [field]: value }));
  }
  return (
    <>
      <button
        type="button"
        className="btn"
        onClick={() => dialog.current?.showModal()}
      >
        <Calculator size={17} aria-hidden="true" /> Tax scenarios
      </button>
      <dialog
        ref={dialog}
        className={`dialog approved-workspace-dialog ${styles.dialog}`}
        aria-labelledby="tax-scenario-title"
        onClose={() => setFields(empty)}
      >
        <div className="dialog-head">
          <div>
            <h2 id="tax-scenario-title">Tax lot scenario</h2>
            <p className={styles.note}>US taxable stock · hypothetical sale</p>
          </div>
          <button
            className="icon-button"
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label="Close tax scenario"
          >
            <X size={20} />
          </button>
        </div>
        <div className={styles.form}>
          {(
            [
              ["quantity", "Shares", "number"],
              ["basis", "Adjusted basis / share · USD", "number"],
              ["price", "Proposed price / share · USD", "number"],
              ["fees", "Sale fees · USD", "number"],
              ["acquired", "Purchase trade date", "date"],
              ["sale", "Proposed sale trade date", "date"],
            ] as const
          ).map(([field, label, type]) => (
            <label key={field}>
              {label}
              <input
                type={type}
                min={type === "number" ? "0" : undefined}
                step={type === "number" ? "any" : undefined}
                inputMode={type === "number" ? "decimal" : undefined}
                value={fields[field]}
                onChange={(e) => update(field, e.target.value)}
              />
            </label>
          ))}
        </div>
        {!result ? (
          <p role="status" className={styles.note}>
            {fieldsComplete
              ? "Check the values: shares must be positive, fees cannot exceed proceeds, and sale cannot precede purchase."
              : "Enter the broker-reported adjusted basis and your assumed sale details."}
          </p>
        ) : (
          <div aria-live="polite" className={styles.result}>
            <div className={styles.hero}>
              <span>Estimated gain / loss</span>
              <strong>{amount(result.gain)}</strong>
              <span>
                {result.term === "long-term" ? "Long-term" : "Short-term"} ·
                before taxes
              </span>
            </div>
            <dl className={styles.figures}>
              <div>
                <dt>Gross proceeds</dt>
                <dd>{amount(result.gross)}</dd>
              </div>
              <div>
                <dt>Net proceeds</dt>
                <dd>{amount(result.proceeds)}</dd>
              </div>
              <div>
                <dt>Adjusted basis</dt>
                <dd>{amount(result.basis)}</dd>
              </div>
              <div>
                <dt>Long-term from</dt>
                <dd>{dateLabel(result.longTermFrom)}</dd>
              </div>
            </dl>
            {result.washReview && (
              <div className={styles.alert}>
                <strong>Wash-sale review window</strong>
                <p>
                  {dateLabel(result.washReview.first)} –{" "}
                  {dateLabel(result.washReview.last)}
                </p>
                <p>
                  Check purchases of substantially identical securities across
                  accounts, including spouse and retirement accounts. This
                  window does not establish whether the loss is deductible.
                </p>
              </div>
            )}
          </div>
        )}
        <div className={styles.footer}>
          <Help label="Tax scenario assumptions">
            <p>
              For ordinary purchased shares in a US taxable account only. Use
              adjusted basis from your broker. Holdings averages are not tax
              lots. Does not model tax rates, carryovers, wash-sale matching,
              capital gain netting, gifts, short sales, options or inherited
              assets. No tax filing or trade is created.
            </p>
            <p>Inputs stay in this open dialog and are cleared on close.</p>
          </Help>
          <a
            href="https://www.irs.gov/publications/p550"
            target="_blank"
            rel="noopener noreferrer"
          >
            IRS Pub. 550
          </a>
          <a
            href="https://www.irs.gov/taxtopics/tc409"
            target="_blank"
            rel="noopener noreferrer"
          >
            IRS Topic 409
          </a>
          <button
            className="btn"
            type="button"
            onClick={() => setFields(empty)}
          >
            Clear
          </button>
        </div>
      </dialog>
    </>
  );
}
