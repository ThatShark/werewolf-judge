/**
 * PNG 復盤圖片下載與原生分享輔助工具（獨立於 Canvas 渲染模組，避免首屏靜態引入繪圖程式碼）。
 */
export function triggerPngDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function canNativeShareFile(blob: Blob, filename: string): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  try {
    const file = new File([blob], filename, { type: 'image/png' });
    return typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;
  } catch {
    return false;
  }
}

export async function shareSummaryPngNative(blob: Blob, filename: string): Promise<boolean> {
  if (!canNativeShareFile(blob, filename)) return false;
  try {
    const file = new File([blob], filename, { type: 'image/png' });
    await navigator.share({
      files: [file],
      title: filename.replace(/\.png$/i, ''),
    });
    return true;
  } catch (err) {
    // 使用者主動取消分享不視為錯誤
    if (err instanceof DOMException && err.name === 'AbortError') {
      return true;
    }
    return false;
  }
}
