import { Capacitor } from '@capacitor/core';

/**
 * Save text as a file. Returns where it went, in words the person can act on.
 * Android writes to Documents; browsers download.
 */
export async function saveFile(
  name: string,
  body: string,
  mime = 'application/json;charset=utf-8',
): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const { Directory, Encoding, Filesystem } = await import('@capacitor/filesystem');
    await Filesystem.writeFile({
      path: name,
      data: body,
      directory: Directory.Documents,
      encoding: Encoding.UTF8,
    });
    return `Saved ${name} to your Documents folder`;
  }
  const url = URL.createObjectURL(new Blob([body], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking straight away cancels the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return `Downloaded ${name}`;
}
