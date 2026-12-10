export const fileToBase64 = async (file: File): Promise<string> => {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCodePoint(byte);
  }
  return btoa(binary);
};

const download = (name: string, blob: Blob) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
};

export const downloadBase64 = (name: string, mime: string, data: string) =>
  download(
    name,
    new Blob([Uint8Array.from(atob(data), (c) => c.codePointAt(0) ?? 0)], {
      type: mime,
    })
  );

export const downloadText = (name: string, mime: string, text: string) =>
  download(name, new Blob([text], { type: mime }));
