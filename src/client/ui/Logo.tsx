import s from "./Logo.module.css";

/**
 * Logo da Papeloteca (Figma → public/brand/logo.svg). Aparece só nas telas de entrada:
 * login e formulário do cliente. O painel usa título de página/navegação no topo.
 * O símbolo isolado (public/brand/logo-mark.svg) é a base dos ícones do PWA.
 * A altura é controlada pelo CSS de quem usa (variável --logo-h); a largura acompanha a proporção.
 */
export function Logo() {
  return <img className={s.logo} src="/brand/logo.svg" alt="Papeloteca" width={73} height={36} />;
}
