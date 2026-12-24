import type { ComponentProps } from "react";
import { Link } from "react-router";
import styles from "./button.module.css";

type Look = "solid" | "soft" | "ghost" | "danger";

const classes = (look: Look, square?: boolean, className = "") =>
  [styles.button, styles[look], square ? styles.square : "", className].join(" ");

export function Button({
  look = "soft",
  square,
  busy,
  className,
  children,
  disabled,
  ...rest
}: ComponentProps<"button"> & { look?: Look; square?: boolean; busy?: boolean }) {
  return (
    <button
      type="button"
      className={classes(look, square, className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {children}
    </button>
  );
}

export function ButtonLink({
  look = "soft",
  square,
  className,
  ...rest
}: ComponentProps<typeof Link> & { look?: Look; square?: boolean }) {
  return <Link className={classes(look, square, className)} {...rest} />;
}
