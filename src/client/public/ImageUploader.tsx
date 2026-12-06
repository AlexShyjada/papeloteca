import { useEffect, useId, useRef, useState } from "react";
import { prepareImage, uploadImage } from "../lib/image";
import { Icon } from "../ui/Icon";
import s from "./PublicForm.module.css";

export interface UploadItem {
  key: string;
  file: File;
  preview: string;
  status: "uploading" | "done" | "error";
  progress: number;
  id?: string;
  error?: string;
}

interface Props {
  slug: string;
  maxFiles: number;
  maxBytes: number;
  types: string[];
  labelId: string;
  describedBy?: string;
  items: UploadItem[];
  onChange: (update: (items: UploadItem[]) => UploadItem[]) => void;
  onError: (message: string) => void;
}

export function ImageUploader({ slug, maxFiles, maxBytes, types, labelId, describedBy, items, onChange, onError }: Props) {
  const inputId = useId();
  const limitsId = `${inputId}-limits`;
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const previews = useRef(new Set<string>());

  useEffect(() => () => previews.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const patch = (key: string, p: Partial<UploadItem>) => onChange((list) => list.map((i) => (i.key === key ? { ...i, ...p } : i)));

  function add(files: FileList | File[]) {
    const room = maxFiles - items.length;
    const list = [...files];
    if (list.length > room) onError(`Você pode enviar no máximo ${maxFiles} imagens. ${list.length - Math.max(room, 0)} não foram adicionadas.`);
    for (const original of list.slice(0, Math.max(room, 0))) {
      if (!types.includes(original.type)) { onError(`“${original.name}” não é JPG, PNG, WebP ou GIF.`); continue; }
      const key = crypto.randomUUID();
      const preview = URL.createObjectURL(original);
      previews.current.add(preview);
      onChange((l) => [...l, { key, file: original, preview, status: "uploading", progress: 0 }]);
      (async () => {
        try {
          const file = await prepareImage(original);
          if (file.size > maxBytes) throw new Error("Maior que 10 MB");
          const { id } = await uploadImage(`/api/public/forms/${slug}/uploads`, file, (p) => patch(key, { progress: p }));
          patch(key, { status: "done", id });
        } catch (e) {
          patch(key, { status: "error", error: (e as Error).message });
        }
      })();
    }
  }

  function remove(item: UploadItem, index: number) {
    URL.revokeObjectURL(item.preview);
    previews.current.delete(item.preview);
    onChange((l) => l.filter((i) => i.key !== item.key));
    // foco vai para a próxima miniatura, ou para o seletor de arquivos
    requestAnimationFrame(() => {
      const buttons = document.querySelectorAll<HTMLButtonElement>(`[data-uploader="${inputId}"] button`);
      (buttons[index] ?? buttons[index - 1] ?? inputRef.current)?.focus();
    });
  }

  return (
    <div data-uploader={inputId}>
      {items.length < maxFiles && (
        <label
          className={[s.dropzone, over && s.over].filter(Boolean).join(" ")}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
        >
          <input
            ref={inputRef}
            type="file"
            accept={types.join(",")}
            multiple
            aria-labelledby={labelId}
            aria-describedby={[describedBy, limitsId].filter(Boolean).join(" ")}
            onChange={(e) => { if (e.target.files) add(e.target.files); e.target.value = ""; }}
          />
          <Icon name="upload" size={24} />
          <span><strong>Escolher imagens</strong><span className={s.dropHint}> ou arraste aqui</span></span>
          <span className="muted xsmall" id={limitsId}>Até {maxFiles} imagens · máx. 10 MB cada</span>
        </label>
      )}
      {items.length > 0 && (
        <ul className={s.thumbs} aria-label="Imagens enviadas">
          {items.map((it, i) => (
            <li key={it.key} className={s.thumb}>
              <img src={it.preview} alt={it.file.name} />
              {it.status === "uploading" && (
                <>
                  <div className={s.thumbStatus}><span className="sr-only">Enviando {it.file.name}</span>{Math.round(it.progress * 100)}%</div>
                  <div className={s.progress} style={{ width: `${Math.round(it.progress * 100)}%` }} />
                </>
              )}
              {it.status === "error" && <div className={`${s.thumbStatus} ${s.thumbError}`}>{it.error}</div>}
              <button type="button" className={s.remove} aria-label={`Remover ${it.file.name}`} onClick={() => remove(it, i)}>
                <Icon name="close" size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
