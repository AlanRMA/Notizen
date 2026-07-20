/* eslint-disable react-refresh/only-export-components -- TipTap keeps node specs and their private React node view together. */
import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

import { fileAsDataUrl, sanitizeAudioSource, stringAttribute } from './notionBlockUtils';
import './notionBlocks.css';

export type AudioBlockAttributes = {
  src: string;
  mimeType?: string;
};

export type AudioUploadHandler = (file: File) => Promise<string>;

export type AudioBlockOptions = {
  uploadAudio: AudioUploadHandler | null;
  onUploadError: ((error: Error) => void) | null;
  HTMLAttributes: Record<string, unknown>;
};

declare module '@tiptap/core' {
  // TipTap's public command API is extended through interface declaration merging.
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions
  interface Commands<ReturnType> {
    audioBlock: {
      insertAudioBlock: (attributes?: Partial<AudioBlockAttributes>) => ReturnType;
    };
  }
}

export const AudioBlockNode = Node.create<AudioBlockOptions>({
  name: 'audioBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addOptions() {
    return {
      uploadAudio: null,
      onUploadError: null,
      HTMLAttributes: {},
    };
  },

  addAttributes() {
    return {
      src: {
        default: '',
        parseHTML: (element: HTMLElement) =>
          element.querySelector<HTMLAudioElement>('audio')?.getAttribute('src') ??
          element.dataset.src ??
          '',
        renderHTML: (attributes: Record<string, unknown>) => ({
          'data-src': stringAttribute(attributes.src),
        }),
      },
      mimeType: {
        default: '',
        parseHTML: (element: HTMLElement) => element.dataset.mimeType ?? '',
        renderHTML: (attributes: Record<string, unknown>) => ({
          'data-mime-type': stringAttribute(attributes.mimeType),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'figure[data-notizen-audio]' }];
  },

  renderHTML({ HTMLAttributes, node }) {
    const source = sanitizeAudioSource(stringAttribute(node.attrs.src)) ?? '';
    const mimeType = stringAttribute(node.attrs.mimeType);
    return [
      'figure',
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        'data-notizen-audio': '',
      }),
      [
        'audio',
        mergeAttributes(
          { controls: '', preload: 'metadata', 'aria-label': 'Áudio' },
          source ? { src: source } : {},
          mimeType ? { type: mimeType } : {},
        ),
        'Seu navegador não oferece suporte a áudio.',
      ],
    ];
  },

  addCommands() {
    return {
      insertAudioBlock:
        (attributes = {}) =>
        ({ commands }) => {
          const raw = attributes.src ?? '';
          const source = raw ? sanitizeAudioSource(raw) : '';
          if (raw && source === null) {
            return false;
          }
          return commands.insertContent({
            type: this.name,
            attrs: {
              src: source ?? '',
              mimeType: attributes.mimeType ?? '',
            },
          });
        },
    };
  },

  addNodeView() {
    const { uploadAudio, onUploadError } = this.options;
    return ReactNodeViewRenderer((props) => (
      <AudioBlockNodeView {...props} uploadAudio={uploadAudio} onUploadError={onUploadError} />
    ));
  },
});

type AudioBlockNodeViewProps = ReactNodeViewProps & {
  uploadAudio: AudioUploadHandler | null;
  onUploadError: ((error: Error) => void) | null;
};

function AudioBlockNodeView({
  node,
  updateAttributes,
  uploadAudio,
  onUploadError,
  selected,
}: AudioBlockNodeViewProps) {
  const source = stringAttribute(node.attrs.src);
  const playableSource = sanitizeAudioSource(source) ?? '';
  const uploadInputId = useId();
  const audioRef = useRef<HTMLAudioElement>(null);
  const [uploading, setUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [recording, setRecording] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  const stopStream = useCallback((): void => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => () => stopStream(), [stopStream]);

  const uploadFile = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const input = event.currentTarget;
    const file = input.files?.item(0);
    input.value = '';
    if (!file) {
      return;
    }
    if (!file.type.startsWith('audio/')) {
      setErrorMessage('Selecione um arquivo de áudio.');
      return;
    }

    setUploading(true);
    setErrorMessage('');
    try {
      const uploadedSource = uploadAudio ? await uploadAudio(file) : await fileAsDataUrl(file);
      const nextSource = sanitizeAudioSource(uploadedSource);
      if (nextSource === null || !nextSource) {
        throw new Error('O upload não retornou um endereço de áudio válido.');
      }
      updateAttributes({
        src: nextSource,
        mimeType: file.type,
      });
    } catch (error: unknown) {
      const uploadError =
        error instanceof Error ? error : new Error('Não foi possível adicionar o áudio.');
      setErrorMessage(uploadError.message);
      onUploadError?.(uploadError);
    } finally {
      setUploading(false);
    }
  };

  const startRecording = async (): Promise<void> => {
    setErrorMessage('');
    if (typeof MediaRecorder === 'undefined') {
      setErrorMessage('Gravação não é suportada neste ambiente.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickRecorderMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.addEventListener('dataavailable', (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      });
      recorder.addEventListener('stop', () => {
        void (async () => {
          try {
            const blobType =
              recorder.mimeType.length > 0 ? recorder.mimeType : (mimeType ?? 'audio/webm');
            const blob = new Blob(chunksRef.current, { type: blobType });
            const file = new File([blob], 'gravacao.webm', { type: blobType });
            const dataUrl = await fileAsDataUrl(file);
            const nextSource = sanitizeAudioSource(dataUrl);
            if (nextSource === null || nextSource === '') {
              throw new Error('Não foi possível salvar a gravação.');
            }
            updateAttributes({ src: nextSource, mimeType: blobType });
          } catch (error: unknown) {
            const recordError =
              error instanceof Error ? error : new Error('Falha ao finalizar a gravação.');
            setErrorMessage(recordError.message);
            onUploadError?.(recordError);
          } finally {
            stopStream();
            setRecording(false);
            mediaRecorderRef.current = null;
          }
        })();
      });
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch (error: unknown) {
      stopStream();
      const recordError =
        error instanceof Error ? error : new Error('Não foi possível acessar o microfone.');
      setErrorMessage(recordError.message);
      onUploadError?.(recordError);
      setRecording(false);
    }
  };

  const stopRecording = (): void => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      stopStream();
      setRecording(false);
    }
  };

  const togglePlayback = (): void => {
    const audio = audioRef.current;
    if (!audio || !playableSource) {
      return;
    }
    if (audio.paused) {
      void audio.play().catch(() => {
        setErrorMessage('Não foi possível reproduzir o áudio.');
      });
    } else {
      audio.pause();
    }
  };

  const seekFromPointer = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * audio.duration;
    setProgress(ratio);
  };

  return (
    <NodeViewWrapper
      as="figure"
      className={`notizen-audio-block${selected ? ' is-selected' : ''}${recording ? ' is-recording' : ''}`}
      data-notizen-audio=""
      contentEditable={false}
    >
      {playableSource ? (
        <div className="notizen-audio-bubble">
          <button
            type="button"
            className="notizen-audio-play"
            onClick={togglePlayback}
            aria-label={playing ? 'Pausar áudio' : 'Reproduzir áudio'}
          >
            {playing ? '❚❚' : '▶'}
          </button>
          <div
            className="notizen-audio-trail"
            role="slider"
            aria-label="Posição do áudio"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            tabIndex={0}
            onPointerDown={(event) => {
              event.preventDefault();
              const trail = event.currentTarget;
              seekFromPointer(event);
              const move = (pointerEvent: PointerEvent): void => {
                const rect = trail.getBoundingClientRect();
                const ratio = Math.min(
                  1,
                  Math.max(0, (pointerEvent.clientX - rect.left) / rect.width),
                );
                const audio = audioRef.current;
                if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
                  audio.currentTime = ratio * audio.duration;
                  setProgress(ratio);
                }
              };
              const finish = (): void => {
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', finish);
              };
              window.addEventListener('pointermove', move);
              window.addEventListener('pointerup', finish);
            }}
          >
            <span className="notizen-audio-trail-fill" style={{ width: `${String(progress * 100)}%` }} />
            <span className="notizen-audio-trail-wave" aria-hidden="true" />
          </div>
          <span className="notizen-audio-time">{formatTime(progress * (duration || 0))}</span>
          <audio
            key={playableSource}
            ref={audioRef}
            className="notizen-visually-hidden"
            preload="metadata"
            src={playableSource}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => {
              setPlaying(false);
              setProgress(0);
            }}
            onLoadedMetadata={(event) => {
              const next = event.currentTarget.duration;
              setPlaying(false);
              setProgress(0);
              setDuration(Number.isFinite(next) ? next : 0);
            }}
            onTimeUpdate={(event) => {
              const audio = event.currentTarget;
              if (Number.isFinite(audio.duration) && audio.duration > 0) {
                setProgress(audio.currentTime / audio.duration);
              }
            }}
          />
        </div>
      ) : (
        <div className="notizen-audio-empty">
          <span className="notizen-audio-symbol" aria-hidden="true">
            🎤
          </span>
          <div className="notizen-audio-actions">
            {recording ? (
              <button type="button" className="notizen-audio-action is-danger" onClick={stopRecording}>
                Parar gravação
              </button>
            ) : (
              <button
                type="button"
                className="notizen-audio-action"
                onClick={() => {
                  void startRecording();
                }}
                disabled={uploading}
              >
                Gravar
              </button>
            )}
            <label className={`notizen-audio-action${uploading ? ' is-disabled' : ''}`} htmlFor={uploadInputId}>
              {uploading ? 'Importando…' : 'Importar'}
            </label>
            <input
              id={uploadInputId}
              className="notizen-visually-hidden"
              type="file"
              accept="audio/*"
              disabled={uploading || recording}
              onChange={(event) => {
                void uploadFile(event);
              }}
            />
          </div>
        </div>
      )}
      {errorMessage ? (
        <p className="notizen-block-error" role="alert">
          {errorMessage}
        </p>
      ) : null}
    </NodeViewWrapper>
  );
}

function pickRecorderMimeType(): string | undefined {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '0:00';
  }
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins)}:${secs.toString().padStart(2, '0')}`;
}
