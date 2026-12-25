import type { InputHTMLAttributes } from "react";

import { cx } from "./cx";

interface TextFieldProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "type"
> {
  label: string;
  value: string;
  onChange(value: string): void;
  type?: "text" | "password";
}

export function TextField({
  label,
  value,
  onChange,
  type = "text",
  maxLength = 80,
  className,
  ...rest
}: TextFieldProps) {
  return (
    <input
      className={cx("txt", className)}
      type={type}
      aria-label={label}
      maxLength={maxLength}
      // A password manager would otherwise fill in the person's own password for this website.
      autoComplete={type === "password" ? "new-password" : "off"}
      spellCheck={false}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      {...rest}
    />
  );
}
