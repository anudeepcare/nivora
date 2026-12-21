/** URL shortcuts preselect a form only; they never create or enable a rule. */
export function initialAlertType(value: string | null): string {
  return [
    "day-down",
    "day-up",
    "company-news",
    "analyst-news",
    "insider-news",
    "pace-change",
    "atlas-change",
    "monthly-zone",
    "earnings-soon",
    "new-filing",
  ].includes(value ?? "")
    ? value!
    : "new-filing";
}
