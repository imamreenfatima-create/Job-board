import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AudioLines,
  ArrowUpRight,
  MessageSquareText,
  Mic,
  PhoneOff,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { callAiEndpoint, getAuthToken } from '../lib/api';
import { stripMarkdownHashtags } from '../lib/jdFormat';
import { MicTranscribeButton } from './MicTranscribeButton';

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

interface LiveTranscriptItem {
  id: string;
  speaker: 'you' | 'coach';
  text: string;
}

type AssistantMode = 'fast' | 'balanced' | 'deep';
type VoiceModeKind = 'realtime' | 'turn';
type VoiceStatus = 'idle' | 'connecting' | 'live' | 'processing' | 'speaking';

function float32ToPcm16Base64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(new Error('Audio read error.'));
    reader.readAsDataURL(blob);
  });
}

function describeMicError(err: any): string {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Microphone access was blocked. Allow microphone permission in your browser bar and try again.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone device was detected.';
  }
  return err?.message || 'Could not access microphone.';
}

interface AiAssistantWidgetProps {
  onOpenJobById?: (jobId: string) => void;
}

const JOB_LINK_TOKEN_RE =
  /\[([^\]]+)\]\((?:https?:\/\/[^\s)]+)?\/\?job=([A-Za-z0-9_-]+)\)|(?:https?:\/\/[^\s)]+)?\/\?job=([A-Za-z0-9_-]+)|\/jobs?\/([A-Za-z0-9_-]+)/g;

function renderAssistantMessage(
  rawText: string,
  onOpenJobById?: (jobId: string) => void
) {
  const clean = stripMarkdownHashtags(rawText);
  const nodes: Array<string | { label: string; jobId: string }> = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  JOB_LINK_TOKEN_RE.lastIndex = 0;

  while ((match = JOB_LINK_TOKEN_RE.exec(clean)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(clean.slice(lastIndex, match.index));
    }
    const jobId = match[2] || match[3] || match[4] || '';
    const customLabel = match[1]?.trim();
    nodes.push({
      label: customLabel || 'Open Job & Apply',
      jobId,
    });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < clean.length) {
    nodes.push(clean.slice(lastIndex));
  }

  return nodes.map((part, idx) => {
    if (typeof part === 'string') {
      return <span key={idx}>{part}</span>;
    }
    const href = `/?job=${encodeURIComponent(part.jobId)}`;
    if (onOpenJobById) {
      return (
        <button
          key={idx}
          type="button"
          onClick={() => onOpenJobById(part.jobId)}
          className="inline-flex items-center gap-1 mx-0.5 px-2 py-0.5 rounded-[5px] bg-[var(--hg-primary)]/10 text-[var(--hg-primary)] hover:bg-[var(--hg-primary)]/20 font-semibold underline underline-offset-2 cursor-pointer transition-colors"
        >
          <span>{part.label}</span>
          <ArrowUpRight className="w-3 h-3 shrink-0" />
        </button>
      );
    }
    return (
      <a
        key={idx}
        href={href}
        className="inline-flex items-center gap-1 mx-0.5 px-2 py-0.5 rounded-[5px] bg-[var(--hg-primary)]/10 text-[var(--hg-primary)] hover:bg-[var(--hg-primary)]/20 font-semibold underline underline-offset-2"
      >
        <span>{part.label}</span>
        <ArrowUpRight className="w-3 h-3 shrink-0" />
      </a>
    );
  });
}

export function AiAssistantWidget({ onOpenJobById }: AiAssistantWidgetProps) {
  const { user, assistantEnabled } = useAuth();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'chat' | 'voice'>('chat');
  const [mode, setMode] = useState<AssistantMode>('balanced');
  const [prompt, setPrompt] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>('idle');
  const [voiceModeKind, setVoiceModeKind] = useState<VoiceModeKind>('realtime');
  const [voiceError, setVoiceError] = useState('');
  const [liveTranscripts, setLiveTranscripts] = useState<LiveTranscriptItem[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const wsReadyRef = useRef<boolean>(false);
  const wsTimeoutRef = useRef<number | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const isVoiceActiveRef = useRef<boolean>(false);

  // Turn-based Auto Voice fallback refs
  const turnRecorderRef = useRef<MediaRecorder | null>(null);
  const turnChunksRef = useRef<Blob[]>([]);
  const turnSilenceRafRef = useRef<number>(0);
  const turnAudioCtxRef = useRef<AudioContext | null>(null);
  const turnsRef = useRef<ChatTurn[]>([]);
  turnsRef.current = turns;

  const cleanupTurnMonitor = () => {
    if (turnSilenceRafRef.current) {
      cancelAnimationFrame(turnSilenceRafRef.current);
      turnSilenceRafRef.current = 0;
    }
    if (turnAudioCtxRef.current) {
      turnAudioCtxRef.current.close().catch(() => undefined);
      turnAudioCtxRef.current = null;
    }
  };

  const stopRealtimeNodes = () => {
    if (wsTimeoutRef.current) {
      window.clearTimeout(wsTimeoutRef.current);
      wsTimeoutRef.current = null;
    }
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore
      }
    }
    activeSourcesRef.current = [];
    nextStartTimeRef.current = 0;

    try {
      processorRef.current?.disconnect();
    } catch {
      // Ignore
    }
    processorRef.current = null;

    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => undefined);
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => undefined);
      outputCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
  };

  const stopVoiceSession = () => {
    isVoiceActiveRef.current = false;
    wsReadyRef.current = false;
    setVoiceStatus('idle');

    cleanupTurnMonitor();
    stopRealtimeNodes();

    if (turnRecorderRef.current && turnRecorderRef.current.state !== 'inactive') {
      try {
        turnRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    turnRecorderRef.current = null;
    turnChunksRef.current = [];

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }

    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
  };

  useEffect(() => {
    return () => {
      stopVoiceSession();
    };
  }, []);

  useEffect(() => {
    if (!open && voiceStatus !== 'idle') {
      stopVoiceSession();
    }
  }, [open, voiceStatus]);

  // Auto-start Voice immediately when switching to Auto Voice tab
  useEffect(() => {
    if (open && tab === 'voice' && voiceStatus === 'idle' && !voiceError) {
      startVoiceSession();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab]);

  if (!user || !assistantEnabled) return null;

  const suggestions =
    user.role === 'candidate'
      ? ['Best job matches?', 'Boost profile score', 'Application status']
      : user.role === 'recruiter'
      ? ['Pipeline summary', 'Screening tips', 'Credits balance']
      : ['Platform health', 'Moderation queue'];

  const handleAsk = async (textOverride?: string) => {
    const q = (textOverride ?? prompt).trim();
    if (!q || loading) return;
    setError('');
    setPrompt('');
    const nextTurns: ChatTurn[] = [...turns, { role: 'user', text: q }];
    setTurns(nextTurns);
    setLoading(true);

    try {
      const res = await callAiEndpoint<{ reply: string; modelUsed?: string }>(
        '/api/ai/assistant',
        {
          prompt: q,
          history: turns,
          mode,
        }
      );
      setTurns((prev) => [...prev, { role: 'assistant', text: res.reply }]);
    } catch (err: any) {
      setError(err.message || 'Assistant unavailable.');
    } finally {
      setLoading(false);
    }
  };

  const appendLiveTranscript = (
    speaker: 'you' | 'coach',
    delta: string,
    mergeIntoPrevious = true
  ) => {
    const clean = delta.trim();
    if (!clean) return;
    setLiveTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (mergeIntoPrevious && last && last.speaker === speaker) {
        const updated = [...prev];
        updated[updated.length - 1] = {
          ...last,
          text: `${last.text} ${clean}`.replace(/\s+/g, ' ').trim(),
        };
        return updated;
      }
      return [...prev.slice(-20), { id: `${Date.now()}_${Math.random()}`, speaker, text: clean }];
    });
  };

  const clearPlaybackQueue = () => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore
      }
    }
    activeSourcesRef.current = [];
    nextStartTimeRef.current = 0;
  };

  const playOutputChunk = (base64Pcm: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    const float32 = base64Pcm16ToFloat32(base64Pcm);
    if (float32.length === 0) return;

    const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startTime = Math.max(now, nextStartTimeRef.current);
    nextStartTimeRef.current = startTime + audioBuffer.duration;

    activeSourcesRef.current.push(source);
    source.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
    };
    source.start(startTime);
  };

  const speakTurnReply = (text: string): Promise<void> => {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) {
        resolve();
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text.replace(/[*#_`]/g, '').slice(0, 600));
        utter.rate = 1.03;
        utter.onend = () => resolve();
        utter.onerror = () => resolve();
        window.speechSynthesis.speak(utter);
      } catch {
        resolve();
      }
    });
  };

  const beginTurnListening = (stream: MediaStream) => {
    if (!isVoiceActiveRef.current) return;
    if (typeof MediaRecorder === 'undefined') {
      setVoiceError('Audio recording is not supported in this browser.');
      stopVoiceSession();
      return;
    }

    setVoiceModeKind('turn');
    setVoiceStatus('live');
    turnChunksRef.current = [];

    const recorder = new MediaRecorder(stream);
    turnRecorderRef.current = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) turnChunksRef.current.push(e.data);
    };

    recorder.onstop = async () => {
      cleanupTurnMonitor();
      if (!isVoiceActiveRef.current) return;

      const mimeType = recorder.mimeType || 'audio/webm';
      const blob = new Blob(turnChunksRef.current, { type: mimeType });
      turnChunksRef.current = [];

      if (blob.size < 250) {
        if (isVoiceActiveRef.current) beginTurnListening(stream);
        return;
      }

      setVoiceStatus('processing');
      try {
        const audioBase64 = await blobToBase64(blob);
        const tr = await callAiEndpoint<{ transcript: string }>('/api/ai/transcribe', {
          audioBase64,
          mimeType,
          contextHint: 'User speaking to Hireginie Job Board career & hiring assistant.',
        });
        const spoken = tr.transcript?.trim() || '';
        if (!isVoiceActiveRef.current) return;

        if (!spoken || spoken.toUpperCase() === 'SILENT') {
          beginTurnListening(stream);
          return;
        }

        appendLiveTranscript('you', spoken, false);
        const res = await callAiEndpoint<{ reply: string }>('/api/ai/assistant', {
          prompt: spoken,
          history: turnsRef.current,
          mode: 'fast',
        });
        if (!isVoiceActiveRef.current) return;

        const replyText = res.reply?.trim() || 'I am ready for your next question.';
        appendLiveTranscript('coach', replyText, false);
        setTurns((prev) => [
          ...prev,
          { role: 'user', text: spoken },
          { role: 'assistant', text: replyText },
        ]);

        setVoiceStatus('speaking');
        await speakTurnReply(replyText);

        if (isVoiceActiveRef.current) {
          beginTurnListening(stream);
        }
      } catch (err: any) {
        if (!isVoiceActiveRef.current) return;
        setVoiceError(err?.message || 'Voice turn failed.');
        stopVoiceSession();
      }
    };

    recorder.start();

    // Automatic silence detector stops current turn ~1.6s after user pauses speaking
    if (typeof AudioContext !== 'undefined') {
      try {
        const ctx = new AudioContext();
        ctx.resume().catch(() => undefined);
        turnAudioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        src.connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);

        let heardSpeech = false;
        let lastLoudAt = performance.now();
        const startedAt = performance.now();

        const monitor = () => {
          if (
            !isVoiceActiveRef.current ||
            !turnRecorderRef.current ||
            turnRecorderRef.current.state !== 'recording'
          ) {
            return;
          }
          analyser.getByteTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) {
            const norm = (buf[i] - 128) / 128;
            sum += norm * norm;
          }
          const rms = Math.sqrt(sum / buf.length);
          const now = performance.now();
          if (rms > 0.025) {
            heardSpeech = true;
            lastLoudAt = now;
          } else if (
            (heardSpeech && now - lastLoudAt > 1600) ||
            now - startedAt > 20000
          ) {
            try {
              turnRecorderRef.current.stop();
            } catch {
              // Ignore
            }
            return;
          }
          turnSilenceRafRef.current = requestAnimationFrame(monitor);
        };
        turnSilenceRafRef.current = requestAnimationFrame(monitor);
      } catch {
        // User can also click "Send Turn" manually
      }
    }
  };

  const finishCurrentVoiceTurn = () => {
    if (turnRecorderRef.current && turnRecorderRef.current.state === 'recording') {
      try {
        turnRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
  };

  const startVoiceSession = async () => {
    if (voiceStatus !== 'idle') return;
    const token = getAuthToken();
    if (!token) {
      setVoiceError('Sign in required.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceError('Microphone is not supported in this browser.');
      return;
    }

    setVoiceError('');
    setLiveTranscripts([]);
    setVoiceStatus('connecting');
    setVoiceModeKind('realtime');
    wsReadyRef.current = false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      isVoiceActiveRef.current = true;

      const switchToTurnFallback = () => {
        if (!isVoiceActiveRef.current || wsReadyRef.current) return;
        stopRealtimeNodes();
        beginTurnListening(stream);
      };

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtx.resume().catch(() => undefined);
      outputCtx.resume().catch(() => undefined);
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = 0;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${protocol}//${window.location.host}/ws/live?token=${encodeURIComponent(token)}`
      );
      wsRef.current = ws;

      wsTimeoutRef.current = window.setTimeout(() => {
        if (!wsReadyRef.current && isVoiceActiveRef.current) {
          switchToTurnFallback();
        }
      }, 3500);

      ws.onopen = () => {
        if (!isVoiceActiveRef.current) return;
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (e) => {
          if (
            !isVoiceActiveRef.current ||
            !wsReadyRef.current ||
            wsRef.current?.readyState !== WebSocket.OPEN
          ) {
            return;
          }
          const base64 = float32ToPcm16Base64(e.inputBuffer.getChannelData(0));
          wsRef.current.send(JSON.stringify({ type: 'audio', data: base64 }));
        };

        source.connect(processor);
        processor.connect(inputCtx.destination);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ready') {
            wsReadyRef.current = true;
            if (wsTimeoutRef.current) {
              window.clearTimeout(wsTimeoutRef.current);
              wsTimeoutRef.current = null;
            }
            setVoiceStatus('live');
          } else if (msg.type === 'audio' && msg.data) {
            playOutputChunk(msg.data);
          } else if (msg.type === 'interrupted') {
            clearPlaybackQueue();
          } else if (msg.type === 'input_transcript' && msg.text) {
            appendLiveTranscript('you', msg.text);
          } else if (msg.type === 'output_transcript' && msg.text) {
            appendLiveTranscript('coach', msg.text);
          } else if (msg.type === 'error') {
            if (!wsReadyRef.current) {
              switchToTurnFallback();
            } else {
              setVoiceError(msg.error || 'Voice error.');
              stopVoiceSession();
            }
          } else if (msg.type === 'closed') {
            if (!wsReadyRef.current) {
              switchToTurnFallback();
            } else {
              stopVoiceSession();
            }
          }
        } catch {
          // Ignore
        }
      };

      ws.onerror = () => {
        if (!wsReadyRef.current && isVoiceActiveRef.current) {
          switchToTurnFallback();
        } else {
          setVoiceError('Connection closed.');
          stopVoiceSession();
        }
      };

      ws.onclose = () => {
        if (!wsReadyRef.current && isVoiceActiveRef.current) {
          switchToTurnFallback();
        } else if (isVoiceActiveRef.current && voiceModeKind === 'realtime') {
          stopVoiceSession();
        }
      };
    } catch (err: any) {
      setVoiceError(describeMicError(err));
      stopVoiceSession();
    }
  };

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40 max-w-[calc(100vw-2rem)]">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            className="mb-3 w-[calc(100vw-2rem)] sm:w-[390px] rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] shadow-float overflow-hidden flex flex-col max-h-[min(510px,calc(100vh-7rem))]"
          >
            <div className="px-4 py-2.5 fancy-gradient-btn flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-[7px] bg-white/60 dark:bg-black/15 flex items-center justify-center shrink-0">
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
                <div className="leading-tight">
                  <p className="font-serif-display text-sm font-semibold">Hireginie</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close assistant"
                className="p-1 opacity-85 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-3 py-2 border-b border-[var(--hg-border)] bg-[var(--hg-surface)] flex items-center justify-between gap-2">
              <div className="inline-flex p-0.5 rounded-[4px] bg-[var(--hg-muted)]">
                <button
                  type="button"
                  onClick={() => setTab('chat')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-[3px] cursor-pointer whitespace-nowrap ${
                    tab === 'chat'
                      ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)] shadow-xs'
                      : 'text-[var(--hg-muted-fg)]'
                  }`}
                >
                  <MessageSquareText className="w-3.5 h-3.5" />
                  Chat
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVoiceError('');
                    setTab('voice');
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-[3px] cursor-pointer whitespace-nowrap ${
                    tab === 'voice'
                      ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)] shadow-xs'
                      : 'text-[var(--hg-muted-fg)]'
                  }`}
                >
                  <AudioLines className="w-3.5 h-3.5" />
                  Auto Voice
                </button>
              </div>

              {tab === 'chat' && (
                <select
                  aria-label="Assistant mode"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as AssistantMode)}
                  className="text-[11px] font-medium px-2 py-1 rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)]"
                >
                  <option value="fast">Fast</option>
                  <option value="balanced">Balanced</option>
                  <option value="deep">Deep</option>
                </select>
              )}
            </div>

            {tab === 'chat' ? (
              <>
                <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-[var(--hg-bg)] min-h-[220px]">
                  {turns.length === 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {suggestions.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => handleAsk(s)}
                          className="text-left px-3 py-1.5 text-xs rounded-[4px] border border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-accent)] transition-colors cursor-pointer"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}

                  {turns.map((t, i) => (
                    <div
                      key={i}
                      className={`flex ${t.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] px-3 py-2 rounded-[8px] text-xs leading-relaxed whitespace-pre-wrap ${
                          t.role === 'user'
                            ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)]'
                            : 'bg-[var(--hg-surface)] border border-[var(--hg-border)] text-[var(--hg-fg)]'
                        }`}
                      >
                        {t.role === 'assistant'
                          ? renderAssistantMessage(t.text, onOpenJobById)
                          : t.text}
                      </div>
                    </div>
                  ))}

                  {loading && (
                    <p className="text-xs text-[var(--hg-accent)] inline-flex items-center gap-1.5 font-medium">
                      <Sparkles className="w-3.5 h-3.5 animate-spin" />
                      Thinking...
                    </p>
                  )}
                  {error && (
                    <p className="text-xs text-[var(--hg-danger)] bg-[var(--hg-danger-soft)] px-2.5 py-2 rounded-[3px]">
                      {error}
                    </p>
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAsk();
                  }}
                  className="p-2.5 border-t border-[var(--hg-border)] flex items-center gap-1.5 bg-[var(--hg-surface)]"
                >
                  <MicTranscribeButton
                    disabled={loading}
                    contextHint="Transcribe a quick hiring question."
                    onTranscript={(text) => handleAsk(text)}
                  />
                  <input
                    type="text"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="Ask or tap mic..."
                    className="flex-1 px-3 py-1.5 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)]"
                  />
                  <button
                    type="submit"
                    disabled={!prompt.trim() || loading}
                    className="inline-flex items-center justify-center w-8 h-8 rounded-[3px] fancy-gradient-btn disabled:opacity-50 cursor-pointer"
                    aria-label="Send"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </>
            ) : (
              <div className="flex-1 flex flex-col justify-between p-4 bg-[var(--hg-bg)] min-h-[260px] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tabular text-[11px] font-semibold text-[var(--hg-accent)]">
                    {voiceStatus === 'live'
                      ? 'Listening... (Auto-Stop on Pause)'
                      : voiceStatus === 'processing'
                      ? 'Transcribing & Thinking...'
                      : voiceStatus === 'speaking'
                      ? 'Speaking Reply...'
                      : voiceStatus === 'connecting'
                      ? 'Connecting Mic...'
                      : 'Voice Ready'}
                  </span>
                  {voiceStatus === 'live' && (
                    <div className="flex items-center gap-0.5 h-4 text-[var(--hg-accent)]">
                      {[0, 120, 240, 360].map((d) => (
                        <span
                          key={d}
                          className="w-1 h-4 bg-current rounded-full mic-wave-bar"
                          style={{ animationDelay: `${d}ms` }}
                        />
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-3 space-y-2 max-h-[190px]">
                  {liveTranscripts.length === 0 ? (
                    <p className="text-xs text-[var(--hg-muted-fg)] text-center py-8">
                      {voiceStatus === 'live'
                        ? 'Speak naturally — pauses send automatically.'
                        : voiceStatus === 'processing'
                        ? 'Processing your spoken question...'
                        : voiceStatus === 'connecting'
                        ? 'Starting microphone...'
                        : 'Tap Start Voice.'}
                    </p>
                  ) : (
                    liveTranscripts.map((item) => (
                      <div key={item.id} className="text-xs leading-relaxed">
                        <span
                          className={`font-semibold uppercase text-[10px] mr-1.5 ${
                            item.speaker === 'you'
                              ? 'text-[var(--hg-accent)]'
                              : 'text-[var(--hg-fg)]'
                          }`}
                        >
                          {item.speaker === 'you' ? 'You:' : 'AI:'}
                        </span>
                        <span className="text-[var(--hg-fg)]">
                          {item.speaker === 'coach'
                            ? renderAssistantMessage(item.text, onOpenJobById)
                            : item.text}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                {voiceError && (
                  <p className="text-xs text-[var(--hg-danger)] bg-[var(--hg-danger-soft)] px-2.5 py-2 rounded-[3px]">
                    {voiceError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2">
                  {voiceStatus === 'live' && voiceModeKind === 'turn' && (
                    <button
                      type="button"
                      onClick={finishCurrentVoiceTurn}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[4px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-xs font-semibold cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5 text-[var(--hg-primary)]" />
                      Send Turn
                    </button>
                  )}
                  {voiceStatus === 'idle' ? (
                    <button
                      type="button"
                      onClick={startVoiceSession}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[4px] fancy-gradient-btn text-xs font-semibold cursor-pointer"
                    >
                      <Mic className="w-3.5 h-3.5" />
                      Start Voice
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopVoiceSession}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[4px] bg-[var(--hg-danger)] text-white text-xs font-semibold cursor-pointer"
                    >
                      <PhoneOff className="w-3.5 h-3.5" />
                      End Voice
                    </button>
                  )}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="group inline-flex items-center gap-2.5 px-4 py-2.5 rounded-[12px] fancy-gradient-btn shadow-float cursor-pointer whitespace-nowrap"
      >
        <span className="relative flex h-8 w-8 items-center justify-center rounded-[8px] bg-white/75 dark:bg-black/15 shrink-0">
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-[8px] bg-[var(--hg-primary)]/25 animate-ping [animation-duration:2.6s]"
          />
          <Mic className="relative w-4 h-4" />
        </span>
        <span className="inline-flex items-center gap-1.5 text-xs font-bold">
          <Sparkles className="w-3.5 h-3.5" />
          Hireginie
        </span>
      </button>
    </div>
  );
}
