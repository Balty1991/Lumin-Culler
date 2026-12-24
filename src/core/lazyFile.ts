/**
 * core/lazyFile.ts
 * Fișierul „leneș” al citirii galeriei: numele, mărimea și data adevărate, dar doar primii octeți în
 * memorie. Înainte, fiecare poză de 3–8 MB trecea întreagă prin pagină, deși din ea se foloseau
 * 128 KB (EXIF): un pachet de 64 însemna sute de MB. Restul se citește abia când chiar e cerut.
 *
 * Corpul adevărat al obiectului e GOL, intenționat: funcțiile browserului (createImageBitmap,
 * createObjectURL, IndexedDB) nu văd metodele de aici, iar cu primii 128 KB ar fi decodat o poză
 * tăiată fără să spună nimic. Goală, greșeala se vede pe loc. Cine le cheamă trece întâi prin `wholeFile`.
 */
export interface LazyFile extends File {
  /** Fișierul întreg, citit acum. Nu se ține minte: cine îl cere îl și eliberează. */
  readWhole(): Promise<File>;
}

export function isLazyFile(file: Blob): file is LazyFile {
  return typeof (file as Partial<LazyFile>).readWhole === 'function';
}

/** Fișierul cu toți octeții: același obiect, dacă e deja întreg. */
export function wholeFile(file: File): Promise<File> {
  return isLazyFile(file) ? file.readWhole() : Promise.resolve(file);
}

export function createLazyFile(head: Blob, size: number, name: string, options: FilePropertyBag, readWhole: () => Promise<File>): LazyFile {
  const base = new File([], name, options);
  const at = (n: number | undefined, fallback: number) => {
    const v = n ?? fallback;
    return v < 0 ? Math.max(0, size + v) : Math.min(v, size);
  };
  const slice = (start?: number, end?: number, type?: string): Blob => {
    const a = at(start, 0), b = Math.max(a, at(end, size));
    if (b <= head.size) return head.slice(a, b, type);
    const part = new Blob([], { type });
    const read = async () => (await readWhole()).slice(a, b, type);
    return Object.defineProperties(part, {
      size: { value: b - a },
      arrayBuffer: { value: async () => (await read()).arrayBuffer() },
      text: { value: async () => (await read()).text() }
    });
  };
  return Object.defineProperties(base, {
    size: { value: size },
    readWhole: { value: readWhole },
    slice: { value: slice },
    arrayBuffer: { value: async () => (await readWhole()).arrayBuffer() },
    text: { value: async () => (await readWhole()).text() }
  }) as LazyFile;
}
