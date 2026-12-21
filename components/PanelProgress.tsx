import styles from "./PanelProgress.module.css";

export default function PanelProgress({ label }: { label: string }) {
  return (
    <div role="status" className={styles.line}>
      <span aria-hidden="true" className={styles.mark}>
        <i />
        <i />
        <i />
      </span>
      <span>{label}</span>
    </div>
  );
}
