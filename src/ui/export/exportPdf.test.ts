import { describe, expect, it } from 'vitest';

import { clampScale, normalizePdfTitle, printableAudioLabel } from './exportPdf';

describe('normalizePdfTitle', () => {
  it('remove controles e normaliza espaços', () => {
    expect(normalizePdfTitle('  Projeto\n\t Q3  ')).toBe('Projeto Q3');
  });

  it('usa um título seguro quando o nome está vazio', () => {
    expect(normalizePdfTitle('\u0000  ')).toBe('Untitled');
    expect(normalizePdfTitle('\u0000  ', 'Sem título')).toBe('Sem título');
  });
});

describe('clampScale', () => {
  it('limita escala entre 50% e 100%', () => {
    expect(clampScale(0.2)).toBe(0.5);
    expect(clampScale(1.5)).toBe(1);
    expect(clampScale(0.75)).toBe(0.75);
  });
});

describe('printableAudioLabel', () => {
  it('prefere o rótulo explícito do bloco', () => {
    expect(printableAudioLabel('https://cdn.example.com/demo.mp3', 'Reunião semanal')).toBe(
      'Reunião semanal',
    );
  });

  it('deriva um nome legível da URL', () => {
    expect(printableAudioLabel('https://cdn.example.com/audio/nota%20de%20voz.m4a')).toBe(
      'nota de voz.m4a',
    );
  });

  it('descreve fontes incorporadas sem expor dados', () => {
    expect(printableAudioLabel('data:audio/ogg;base64,AAAA')).toBe('Attached audio');
  });
});
