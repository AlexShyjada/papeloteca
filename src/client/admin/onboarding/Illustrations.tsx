import s from "./Onboarding.module.css";

/* Mini-telas do próprio produto, desenhadas em HTML/CSS (decorativas: aria-hidden).
   Mostram o que a pessoa vai usar, em vez de ilustrações genéricas. */

export function WelcomeArt() {
  return (
    <div className={s.art} aria-hidden="true">
      <div className={`${s.paper} ${s.paperBack}`} />
      <div className={`${s.paper} ${s.paperMid}`}>
        <span className={s.lineShort} />
        <span className={s.line} />
        <span className={s.line} />
      </div>
      <div className={`${s.paper} ${s.paperFront}`}>
        <span className={s.tape} />
        <span className={s.eyebrowMock}>Briefing</span>
        <strong className={s.mockTitle}>Identidade visual</strong>
        <span className={s.mockMeta}>Maria Souza · 2 imagens</span>
        <span className={s.stamp}>
          <svg viewBox="0 0 24 24" width="18" height="18"><path d="M20 6 9 17l-5-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
          Entregue
        </span>
      </div>
    </div>
  );
}

export function FormArt() {
  return (
    <div className={s.art} aria-hidden="true">
      <div className={`${s.paper} ${s.formCard}`}>
        <span className={s.stepBadge}>3</span>
        <strong className={s.mockQuestion}>Quais entregáveis você precisa?</strong>
        <span className={`${s.option} ${s.optionOn}`}><b>A</b>Identidade visual</span>
        <span className={`${s.option} ${s.optionOn}`}><b>B</b>Etiquetas</span>
        <span className={s.dateField}>
          <small>Data de entrega <em>obrigatória</em></small>
          <span className={s.dateValue}><i className={s.calIcon} />14 de março</span>
        </span>
        <div className={s.thumbs}>
          <span /><span /><span className={s.thumbAdd}>+</span>
        </div>
      </div>
      <div className={s.linkPill}>
        <span className={s.qr} />
        <span>
          <strong>Enviar formulário</strong>
          <small>link ou QR code</small>
        </span>
      </div>
    </div>
  );
}

export function BoardArt() {
  return (
    <div className={s.art} aria-hidden="true">
      <div className={s.miniBoard}>
        {[
          { name: "Novo", c: "var(--ob-blue)", cards: 2 },
          { name: "Produção", c: "var(--ob-orange)", cards: 1 },
          { name: "Concluído", c: "var(--ob-green)", cards: 1 },
        ].map((col) => (
          <div key={col.name} className={s.miniCol}>
            <span className={s.miniColHead}><i style={{ background: col.c }} />{col.name}</span>
            {Array.from({ length: col.cards }, (_, i) => (
              <span key={i} className={s.miniCard}><span className={s.line} /><span className={s.lineShort} /></span>
            ))}
          </div>
        ))}
        <span className={`${s.miniCard} ${s.dragging}`}><span className={s.line} /><span className={s.lineShort} /></span>
      </div>
    </div>
  );
}

export function PeopleArt() {
  const rows = [
    { i: "MS", name: "Maria Souza", tag: "Frequente", tone: s.tagOk },
    { i: "JL", name: "João Lima", tag: "Esfriando", tone: s.tagWarn },
    { i: "AC", name: "Ana Costa", tag: "Sumida", tone: s.tagOff },
  ];
  return (
    <div className={s.art} aria-hidden="true">
      <div className={`${s.paper} ${s.peopleCard}`}>
        {rows.map((r) => (
          <span key={r.i} className={s.personRow}>
            <span className={s.avatar}>{r.i}</span>
            <span className={s.personName}>{r.name}</span>
            <span className={`${s.tag} ${r.tone}`}>{r.tag}</span>
          </span>
        ))}
      </div>
      <div className={s.inviteChip}>
        <span className={s.avatars}><span>A</span><span>B</span><span>+</span></span>
        Convidar equipe
      </div>
    </div>
  );
}
