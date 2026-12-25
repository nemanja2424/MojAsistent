import styles from "./shell.module.css";

export function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <section className={styles.empty}>
      <h2>{title}</h2>
      <p>{text}</p>
    </section>
  );
}
