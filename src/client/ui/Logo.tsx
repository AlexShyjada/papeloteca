import s from "./Logo.module.css";

/** Logo provisório — substituir pela identidade visual da marca. */
export function LogoMark() {
  return (
    <svg className={s.mark} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="2" y="2" width="28" height="28" rx="8" fill="currentColor" />
      <path d="M10 9h8.5a5.5 5.5 0 0 1 0 11H14v4h-4V9Zm4 3.6v3.8h4.3a1.9 1.9 0 0 0 0-3.8H14Z" fill="#fff" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className={s.logo}>
      <LogoMark />
      <span>papeloteca</span>
    </span>
  );
}

export const logoClass = s.logo;
