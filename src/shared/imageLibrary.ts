/**
 * Banco de imagens dos formulários (fotos geradas no Magnific, em public/brand/library/).
 * Capa: aparece na abertura do formulário. Final: aparece na tela "Briefing enviado".
 * Para incluir uma imagem: salve o .webp em public/brand/library/ e adicione aqui.
 */
export const COVER_IMAGES = [
  { id: "materiais", label: "Materiais de papelaria" },
  { id: "scrapbook", label: "Scrapbook e flores de papel" },
  { id: "cartolinas", label: "Arco-íris de cartolinas" },
  { id: "carimbos", label: "Carimbos e tintas" },
  { id: "bullet-journal", label: "Bullet journal" },
  { id: "festa", label: "Papelaria de festa" },
  { id: "paleta", label: "Paleta de cores" },
] as const;

export const END_IMAGES = [
  { id: "envelope", label: "Envelope lacrado" },
  { id: "presente", label: "Caixinha de presente" },
  { id: "cartao", label: "Cartão com coração" },
  { id: "confete", label: "Moldura de confete" },
] as const;

export type CoverImage = (typeof COVER_IMAGES)[number]["id"];
export type EndImage = (typeof END_IMAGES)[number]["id"];

export const COVER_IDS = COVER_IMAGES.map((i) => i.id) as [CoverImage, ...CoverImage[]];
export const END_IDS = END_IMAGES.map((i) => i.id) as [EndImage, ...EndImage[]];
export const DEFAULT_COVER: CoverImage = "materiais";
export const DEFAULT_END: EndImage = "envelope";

export const coverSrc = (id: string) => `/brand/library/cover-${COVER_IDS.includes(id as CoverImage) ? id : DEFAULT_COVER}.webp`;
export const endSrc = (id: string) => `/brand/library/end-${END_IDS.includes(id as EndImage) ? id : DEFAULT_END}.webp`;
