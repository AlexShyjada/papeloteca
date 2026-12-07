import { useCallback, useState } from "react";

/**
 * Controle de exibição do onboarding (apresentação antes do login).
 * Aparece uma vez por aparelho; pode ser revisto pelo link "Ver apresentação"
 * na tela de login ou abrindo /?apresentacao.
 * Para mostrar de novo a todos depois de mudar o conteúdo, troque a versão da chave.
 */
const KEY = "papeloteca:onboarding:v1";

export function hasSeenOnboarding(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return true; // sem localStorage (modo privado restrito): não insiste no onboarding
  }
}

export function markOnboardingSeen() {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    /* ignora */
  }
}

function forcedByUrl() {
  return new URLSearchParams(window.location.search).has("apresentacao");
}

/** Uso na tela de login: `const onboarding = useOnboardingGate(); if (onboarding.show) return <Onboarding onDone={onboarding.finish} />;` */
export function useOnboardingGate() {
  const [show, setShow] = useState(() => forcedByUrl() || !hasSeenOnboarding());
  const finish = useCallback(() => {
    markOnboardingSeen();
    if (forcedByUrl()) {
      const url = new URL(window.location.href);
      url.searchParams.delete("apresentacao");
      window.history.replaceState(window.history.state, "", url);
    }
    setShow(false);
  }, []);
  const replay = useCallback(() => setShow(true), []);
  return { show, finish, replay };
}
