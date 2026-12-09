import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Square } from 'lucide-react';
import { callAiEndpoint } from '../lib/api';
import { useToast } from '../context/ToastContext';

interface MicTranscribeButtonProps {
  onTranscript: (text: string) => void;
  contextHint?: string;
  disabled?: boolean;
  label?: string;
  autoStopOnSilence?: boolean;
  className?: string;
}

export function MicTranscribeButton({
  onTranscript,
  contextHint,
  disabled,
  label,
  autoStopOnSilence = true,
  className = '',
}: MicTranscribeButtonProps) {
  const { pushToast } = useToast();
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number>(0);

  const cleanupAudioMonitor = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cleanupAudioMonitor();
      try {
        recorderRef.current?.stop();
      } catch {
        // Ignore
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const stopRecording = () => {
    setRecording(false);
    cleanupAudioMonitor();
    try {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    } catch {
      // Ignore
    }
  };

  const startRecording = async () => {
    if (disabled || transcribing) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      pushToast({
        title: 'Mic unsupported in this browser',
        variant: 'warning',
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        cleanupAudioMonitor();
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        chunksRef.current = [];
        if (blob.size < 100) {
          pushToast({
            title: 'No audio captured — try speaking closer to your mic.',
            variant: 'warning',
          });
          return;
        }

        setTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const result = String(reader.result || '');
              resolve(result.includes(',') ? result.split(',')[1] : result);
            };
            reader.onerror = () => reject(new Error('Audio read error.'));
            reader.readAsDataURL(blob);
          });

          const res = await callAiEndpoint<{ transcript: string }>('/api/ai/transcribe', {
            audioBase64: base64,
            mimeType,
            contextHint,
          });
          if (res.transcript?.trim()) {
            onTranscript(res.transcript.trim());
          } else {
            pushToast({ title: 'No speech detected', variant: 'warning' });
          }
        } catch (err: any) {
          pushToast({
            title: err?.message || 'Transcription failed',
            variant: 'error',
          });
        } finally {
          setTranscribing(false);
        }
      };

      recorder.start();
      setRecording(true);

      // Automatic silence detection after speech
      if (autoStopOnSilence && typeof AudioContext !== 'undefined') {
        try {
          const ctx = new AudioContext();
          ctx.resume().catch(() => undefined);
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);

          let heardSpeech = false;
          let lastLoudAt = performance.now();

          const monitor = () => {
            if (!recorderRef.current || recorderRef.current.state !== 'recording') return;
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) {
              const norm = (data[i] - 128) / 128;
              sum += norm * norm;
            }
            const rms = Math.sqrt(sum / data.length);
            const now = performance.now();
            if (rms > 0.025) {
              heardSpeech = true;
              lastLoudAt = now;
            } else if (heardSpeech && now - lastLoudAt > 1800) {
              stopRecording();
              return;
            }
            rafRef.current = requestAnimationFrame(monitor);
          };
          rafRef.current = requestAnimationFrame(monitor);
        } catch {
          // Fallback to manual stop if AudioContext fails
        }
      }
    } catch (err: any) {
      const name = err?.name || '';
      const msg =
        name === 'NotAllowedError' || name === 'PermissionDeniedError'
          ? 'Microphone permission blocked — allow mic access in browser settings.'
          : name === 'NotFoundError' || name === 'DevicesNotFoundError'
          ? 'No microphone device found.'
          : 'Allow microphone access to dictate';
      pushToast({
        title: msg,
        variant: 'warning',
      });
    }
  };

  return (
    <button
      type="button"
      disabled={disabled || transcribing}
      onClick={recording ? stopRecording : startRecording}
      title={recording ? 'Listening (auto-stops on pause)' : 'Auto Voice Input'}
      aria-label={recording ? 'Stop recording' : 'Dictate with microphone'}
      className={`inline-flex items-center justify-center gap-1.5 rounded-[3px] border transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 ${
        recording
          ? 'border-[var(--hg-danger)] bg-[var(--hg-danger-soft)] text-[var(--hg-danger)]'
          : 'border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] hover:border-[var(--hg-accent)]'
      } ${label ? 'px-2.5 h-8 text-xs font-medium' : 'w-8 h-8'} ${className}`}
    >
      {transcribing ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--hg-accent)]" />
      ) : recording ? (
        <span className="inline-flex items-center gap-0.5 h-3.5">
          <span className="w-0.5 h-3 bg-current rounded-full mic-wave-bar" style={{ animationDelay: '0ms' }} />
          <span className="w-0.5 h-3.5 bg-current rounded-full mic-wave-bar" style={{ animationDelay: '160ms' }} />
          <span className="w-0.5 h-2.5 bg-current rounded-full mic-wave-bar" style={{ animationDelay: '320ms' }} />
          <Square className="w-2.5 h-2.5 fill-current ml-0.5" />
        </span>
      ) : (
        <Mic className="w-3.5 h-3.5" />
      )}
      {label && <span>{recording ? 'Listening...' : transcribing ? 'Parsing...' : label}</span>}
    </button>
  );
}
