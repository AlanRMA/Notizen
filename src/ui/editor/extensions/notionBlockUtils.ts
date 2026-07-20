export function stringAttribute(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

export function booleanAttribute(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function pageLinkHref(pageId: string): string {
  return `#page=${encodeURIComponent(pageId)}`;
}

const ALLOWED_AUDIO_PROTOCOLS = new Set(['http:', 'https:', 'blob:', 'file:', 'asset:']);

export function sanitizeAudioSource(source: string): string | null {
  const trimmed = source.trim();
  if (!trimmed) {
    return '';
  }

  if (/^data:audio\/[a-z0-9.+-]+(?:;[a-z0-9=.+-]+)*;base64,/iu.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed, window.location.href);
    return ALLOWED_AUDIO_PROTOCOLS.has(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

export function fileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
        return;
      }
      reject(new Error('Não foi possível ler o arquivo.'));
    });
    reader.addEventListener('error', () => {
      reject(reader.error ?? new Error('Não foi possível ler o arquivo.'));
    });
    reader.readAsDataURL(file);
  });
}
