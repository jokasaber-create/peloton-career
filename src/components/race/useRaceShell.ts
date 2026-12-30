import { Dispatch, RefObject, SetStateAction, useEffect } from 'react';
import { bleTrainer } from '../../hardware/bleTrainer';
import { VirtualTrainerState } from '../../hardware/virtualTrainer';
import { AudioEngine } from '../../renderer/AudioEngine';
import { CoachSpeaker } from '../../renderer/CoachSpeaker';

interface RaceShell {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  virtualRef: RefObject<VirtualTrainerState>;
  audioRef: RefObject<AudioEngine | null>;
  speakerRef: RefObject<CoachSpeaker | null>;
  paused: boolean;
  loading: boolean;
  controlsDisabled: boolean;
  setPaused: Dispatch<SetStateAction<boolean>>;
  setBleLinkTick: Dispatch<SetStateAction<number>>;
}

/** What the browser and the device do around a ride: the link, the close button, the screen and the tab. */
export function useRaceShell({ canvasRef, virtualRef, audioRef, speakerRef, paused, loading, controlsDisabled, setPaused, setBleLinkTick }: RaceShell) {
  useEffect(() => {
    let lastLink = bleTrainer.link;
    return bleTrainer.subscribeLink(() => {
      if (bleTrainer.link !== lastLink) {
        lastLink = bleTrainer.link;
        setBleLinkTick((n) => n + 1);
      }
    });
  }, []);

  // A slip on the close button must not end the ride
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, []);

  // The picture can drop out for a moment, for example when the computer switches graphics: wait for it
  useEffect(() => {
    const canvas = canvasRef.current;
    const onLost = () => setPaused(true);
    canvas?.addEventListener('webglcontextlost', onLost);
    return () => canvas?.removeEventListener('webglcontextlost', onLost);
  }, []);

  // Keep the screen awake: hands are on the bars, not on the mouse
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    let alive = true;
    const hold = async () => {
      const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
      if (!wl || document.visibilityState !== 'visible') return;
      try {
        const next = await wl.request('screen');
        if (alive) lock = next;
        else void next.release();
      } catch {
        // Not allowed right now, for example on low battery
      }
    };
    void hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', hold);
      void lock?.release().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (paused || loading || controlsDisabled) {
      virtualRef.current.clearInputs();
    }
  }, [paused, loading, controlsDisabled]);

  useEffect(() => {
    if (paused) {
      audioRef.current?.fadeAmbient();
      speakerRef.current?.stop();
    }
  }, [paused]);

  // A hidden tab stands still, so the load, the wind and the voice must not go on without it; the next frame brings them back
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState !== 'hidden') return;
      bleTrainer.sendSimGrade(0, 100, { immediate: true });
      audioRef.current?.fadeAmbient();
      speakerRef.current?.stop();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);
}
