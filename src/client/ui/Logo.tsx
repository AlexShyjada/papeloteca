import s from "./Logo.module.css";

/**
 * Identidade visual da Papeloteca (Figma → public/brand/).
 * - Logo: marca completa ("papelo / teca" com coração), usada no desktop, no login e no formulário.
 * - LogoMark: só o símbolo ("p" com coração), usado na barra superior do celular.
 * A altura é controlada pelo CSS de quem usa (variável --logo-h); a largura acompanha a proporção.
 */
export function LogoMark() {
  return <img className={s.mark} src="/brand/logo-mark.svg" alt="Papeloteca" width={18} height={32} />;
}

export function Logo() {
  return <img className={s.logo} src="/brand/logo.svg" alt="Papeloteca" width={73} height={36} />;
}
