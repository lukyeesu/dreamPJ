import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Film,
  Play,
  Pause,
  SkipBack,
  Plus,
  Music,
  Volume2,
  Trash2,
  RefreshCw,
  Download,
  Share2,
  X,
  Frame,
  Grid3x3,
  Sparkles,
  Loader2,
  Upload,
  Cloud,
  HardDrive,
} from 'lucide-react';
import { useSceneStore } from '../../store/useSceneStore.js';
import VenueScenePickerButton from './VenueScenePickerButton.jsx';
import {
  buildCinematicPresets,
  evaluateCameraAtTime,
  getTimelineDurationSec,
  normalizeKeyframes,
} from '../../engine/videoCameraSpline.js';
import {
  decodeAudioFile,
  detectSupportedVideoFormat,
  exportKeyframeVideo,
} from '../../engine/videoExporter.js';
import {
  fetchDriveAudioFile,
  listDriveMusicLibrary,
  uploadAudioToDriveLibrary,
} from '../../services/mediaCacheService.js';
import { resolveStudioCloudConfig } from '../../services/studioCloudConfig.js';

const ASPECT_OPTIONS = [
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
];

const CINEMATIC_PRESETS = [
  { id: 'cinematic_showcase', label: 'ซีนเปิดตัวครบชุด' },
  { id: 'turntable_360', label: 'หมุน 360°' },
  { id: 'detail_tour', label: 'ซูมเจาะทีละชิ้น' },
];

const EASING_OPTIONS = [
  { id: 'smooth', label: 'นุ่มนวล' },
  { id: 'easeInOut', label: 'สโลว์เข้า-ออก' },
  { id: 'linear', label: 'คงที่' },
];

function formatTimecode(sec) {
  const safe = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenths}`;
}

function formatDurationMinSec(sec) {
  const safe = Math.max(0, Math.round(Number(sec) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatShortSec(sec) {
  const num = Number((Number(sec) || 0).toFixed(1));
  return `${num}s`;
}

function formatAudioSize(bytes) {
  const num = Number(bytes) || 0;
  if (num <= 0) return '';
  if (num < 1024 * 1024) {
    return `${Math.max(1, Math.round(num / 1024))} KB`;
  }
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

function toSafeAudioMessage(err, fallback) {
  const raw = typeof err === 'string' ? err : err?.message || '';
  const hasTechnical =
    /(supabase|postgres|pgrst|sql|indexeddb|zero-egress|rpc|\.sql)/i.test(raw);
  const hasThai = /[\u0E00-\u0E7F]/.test(raw);
  if (hasThai && !hasTechnical) return raw.trim();
  return fallback;
}

function isTypingElement(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target.isContentEditable);
}

function computePreviewAudioGain(t, totalSec, baseVolume, fadeEnabled) {
  const vol = Math.max(0, Math.min(1, baseVolume));
  if (!fadeEnabled || totalSec <= 0.1) return vol;
  const fadeIn = Math.min(0.8, totalSec * 0.45);
  const fadeOut = Math.min(1.2, totalSec * 0.45);
  let mult = 1;
  if (fadeIn > 0.01 && t < fadeIn) {
    mult = Math.min(mult, t / fadeIn);
  }
  if (fadeOut > 0.01 && t > totalSec - fadeOut) {
    mult = Math.min(mult, Math.max(0, (totalSec - t) / fadeOut));
  }
  return Math.max(0, Math.min(1, vol * mult));
}

export default function VideoStudioOverlay({
  open,
  onClose,
  exportBridgeRef,
  onNotify,
}) {
  const meta = useSceneStore((s) => s.meta);
  const objects = useSceneStore((s) => s.objects);
  const environment = useSceneStore((s) => s.environment);
  const setEnvironment = useSceneStore((s) => s.setEnvironment);

  const storageKey = `flower2u_studio3d_video_${meta?.sceneCode || '0001'}`;
  const videoFormat = useMemo(() => detectSupportedVideoFormat(), []);

  const [aspectId, setAspectId] = useState('16:9');
  const [resolution, setResolution] = useState('1080p');
  const [fps, setFps] = useState(60);
  const [showSafeFrame, setShowSafeFrame] = useState(true);
  const [activePreset, setActivePreset] = useState('cinematic_showcase');

  const [keyframes, setKeyframes] = useState([]);
  const [selectedKfId, setSelectedKfId] = useState(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Music state
  const [musicOpen, setMusicOpen] = useState(false);
  const [musicSourceTab, setMusicSourceTab] = useState('local'); // 'local' | 'drive'
  const [musicLoading, setMusicLoading] = useState(false);
  const [music, setMusic] = useState(null); // { audioBuffer, durationSec, fileName, objectUrl }
  const [musicStartOffset, setMusicStartOffset] = useState(0);
  const [musicVolume, setMusicVolume] = useState(85);
  const [musicFade, setMusicFade] = useState(true);
  const [driveTracks, setDriveTracks] = useState([]);
  const [driveTracksLoading, setDriveTracksLoading] = useState(false);
  const [driveTracksLoaded, setDriveTracksLoaded] = useState(false);
  const [driveTracksError, setDriveTracksError] = useState('');
  const [driveUploading, setDriveUploading] = useState(false);
  const [loadingDriveTrackId, setLoadingDriveTrackId] = useState(null);

  // Export & preview modal state
  const [exportProgress, setExportProgress] = useState(null); // { pct, elapsedSec, totalSec }
  const [exportResult, setExportResult] = useState(null); // { blob, url, extension, mimeType, durationSec }

  // Safe-frame responsive container measurement
  const safeAreaRef = useRef(null);
  const [safeBox, setSafeBox] = useState({ width: 0, height: 0 });

  // Refs for real-time playback loop & cleanup
  const rafRef = useRef(null);
  const audioElRef = useRef(null);
  const audioFileInputRef = useRef(null);
  const driveAudioUploadInputRef = useRef(null);
  const exportAbortRef = useRef(null);
  const hydratedKeyRef = useRef(null);

  const keyframesRef = useRef(keyframes);
  keyframesRef.current = keyframes;
  const currentTimeRef = useRef(currentTime);
  currentTimeRef.current = currentTime;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const musicRef = useRef(music);
  musicRef.current = music;
  const musicOptsRef = useRef({
    startOffset: musicStartOffset,
    volume: musicVolume,
    fade: musicFade,
  });
  musicOptsRef.current = {
    startOffset: musicStartOffset,
    volume: musicVolume,
    fade: musicFade,
  };
  const exportResultRef = useRef(exportResult);
  exportResultRef.current = exportResult;

  const isExportModalOpen = Boolean(exportResult);
  const isExporting = Boolean(exportProgress);

  // Pause background 3D loop while full-screen Result Modal plays the exported 60fps video preview
  useEffect(() => {
    if (!open || !isExportModalOpen || isExporting) return undefined;
    exportBridgeRef?.current?.setFrameloop?.('never');
    return () => {
      if (!exportAbortRef.current) {
        exportBridgeRef?.current?.setFrameloop?.('demand');
        exportBridgeRef?.current?.invalidate?.();
      }
    };
  }, [open, isExportModalOpen, isExporting, exportBridgeRef]);

  // Draft text inputs for selected keyframe so typing numbers feels smooth
  const [draftLabel, setDraftLabel] = useState('');
  const [draftTimeSec, setDraftTimeSec] = useState('');
  const [draftHoldSec, setDraftHoldSec] = useState('');

  const aspectRatio = useMemo(() => {
    const found = ASPECT_OPTIONS.find((item) => item.id === aspectId);
    return found ? found.ratio : 16 / 9;
  }, [aspectId]);

  const normalizedKeyframes = useMemo(() => normalizeKeyframes(keyframes), [keyframes]);
  const totalDuration = useMemo(
    () => (normalizedKeyframes.length > 0 ? getTimelineDurationSec(normalizedKeyframes) : 0),
    [normalizedKeyframes]
  );

  const selectedKf = useMemo(
    () => normalizedKeyframes.find((kf) => kf.id === selectedKfId) || null,
    [normalizedKeyframes, selectedKfId]
  );

  useEffect(() => {
    if (!selectedKf) return;
    setDraftLabel(selectedKf.label || '');
  }, [selectedKf?.id]);

  useEffect(() => {
    if (!selectedKf) return;
    setDraftTimeSec(String(selectedKf.timeSec));
    setDraftHoldSec(String(selectedKf.holdSec || 0));
  }, [selectedKf?.id, selectedKf?.timeSec, selectedKf?.holdSec]);

  const stopPlayback = useCallback(
    (unlockControls = true) => {
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (audioElRef.current) {
        try {
          audioElRef.current.pause();
        } catch {
          // Ignore pause errors
        }
      }
      isPlayingRef.current = false;
      setIsPlaying(false);
      if (unlockControls) {
        exportBridgeRef?.current?.setVideoControlLock?.(false);
      }
    },
    [exportBridgeRef]
  );

  const applyCameraAtTime = useCallback(
    (frames, timeSec) => {
      const bridge = exportBridgeRef?.current;
      if (!bridge || !frames || frames.length === 0) return;
      const pose = evaluateCameraAtTime(frames, timeSec);
      bridge.setCameraPose?.(pose);
    },
    [exportBridgeRef]
  );

  const buildPresetFrames = useCallback(
    (presetId, targetAspect = aspectRatio) => {
      const bridge = exportBridgeRef?.current;
      const boundsM = typeof bridge?.getBoundsM === 'function' ? bridge.getBoundsM() : null;
      const presets = buildCinematicPresets(boundsM, objects, targetAspect, 42);
      return presets[presetId] || presets.cinematic_showcase;
    },
    [exportBridgeRef, objects, aspectRatio]
  );

  // Hydrate saved keyframes or auto-populate with cinematic_showcase on open
  useEffect(() => {
    if (!open) {
      stopPlayback(true);
      if (exportAbortRef.current) {
        exportAbortRef.current.abort();
        exportAbortRef.current = null;
      }
      setExportProgress(null);
      return;
    }

    if (hydratedKeyRef.current === storageKey) {
      return;
    }

    let loaded = [];
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        loaded = normalizeKeyframes(parsed);
      }
    } catch {
      loaded = [];
    }

    hydratedKeyRef.current = storageKey;

    if (loaded.length > 0) {
      setKeyframes(loaded);
      setActivePreset(null);
      setSelectedKfId(null);
      setCurrentTime(0);
      currentTimeRef.current = 0;
      applyCameraAtTime(loaded, 0);
    } else {
      const initialFrames = buildPresetFrames('cinematic_showcase', aspectRatio);
      setKeyframes(initialFrames);
      setActivePreset('cinematic_showcase');
      setSelectedKfId(null);
      setCurrentTime(0);
      currentTimeRef.current = 0;
      applyCameraAtTime(initialFrames, 0);
    }
  }, [open, storageKey, aspectRatio, buildPresetFrames, applyCameraAtTime, stopPlayback]);

  // Persist keyframes to localStorage per sceneCode
  useEffect(() => {
    if (!open || hydratedKeyRef.current !== storageKey) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(normalizedKeyframes));
    } catch {
      // Ignore storage quota errors
    }
  }, [open, storageKey, normalizedKeyframes]);

  // Observe safe-frame viewport area for exact aspect matte sizing
  useEffect(() => {
    if (!open || !safeAreaRef.current) return undefined;
    const el = safeAreaRef.current;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const padX = rect.width < 640 ? 16 : 36;
      const padY = rect.height < 420 ? 12 : 24;
      const availW = Math.max(80, rect.width - padX);
      const availH = Math.max(80, rect.height - padY);
      let w = availW;
      let h = w / aspectRatio;
      if (h > availH) {
        h = availH;
        w = h * aspectRatio;
      }
      setSafeBox({ width: Math.round(w), height: Math.round(h) });
    };

    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [open, aspectRatio, selectedKfId, musicOpen]);

  // Cleanup object URLs and OrbitControls lock strictly on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
      }
      if (exportAbortRef.current) {
        exportAbortRef.current.abort();
      }
      if (audioElRef.current) {
        try {
          audioElRef.current.pause();
        } catch {
          // Ignore
        }
      }
      exportBridgeRef?.current?.setVideoControlLock?.(false);
      if (musicRef.current?.objectUrl) {
        try {
          URL.revokeObjectURL(musicRef.current.objectUrl);
        } catch {
          // Ignore
        }
      }
      if (exportResultRef.current?.url) {
        try {
          URL.revokeObjectURL(exportResultRef.current.url);
        } catch {
          // Ignore
        }
      }
    };
  }, [exportBridgeRef]);

  // Start real-time synchronized 3D camera + audio preview playback
  const startPlayback = useCallback(() => {
    const frames = normalizeKeyframes(keyframesRef.current);
    if (frames.length === 0) {
      onNotify?.('กรุณาเพิ่มคีย์เฟรมมุมกล้องก่อนกดเล่น', 'warning');
      return;
    }

    const duration = getTimelineDurationSec(frames);
    const startSec = currentTimeRef.current >= duration - 0.05 ? 0 : currentTimeRef.current;

    stopPlayback(false);
    setSelectedKfId(null);
    exportBridgeRef?.current?.setVideoControlLock?.(true);

    isPlayingRef.current = true;
    setIsPlaying(true);

    // Sync audio element if background music is loaded
    const currentMusic = musicRef.current;
    const audioEl = audioElRef.current;
    if (currentMusic?.objectUrl && audioEl) {
      try {
        const { startOffset, volume, fade } = musicOptsRef.current;
        const dur = Math.max(0.01, currentMusic.durationSec || audioEl.duration || 1);
        audioEl.currentTime = (Math.max(0, startOffset) + startSec) % dur;
        audioEl.volume = computePreviewAudioGain(startSec, duration, volume / 100, fade);
        const playPromise = audioEl.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {});
        }
      } catch {
        // Ignore browser autoplay restrictions
      }
    }

    const startPerf = performance.now();

    const step = (nowMs) => {
      if (!isPlayingRef.current) return;
      const elapsed = Math.max(0, (nowMs - startPerf) / 1000);
      const t = Math.min(duration, startSec + elapsed);

      currentTimeRef.current = t;
      setCurrentTime(t);

      const pose = evaluateCameraAtTime(frames, t);
      exportBridgeRef?.current?.setCameraPose?.(pose);

      if (musicRef.current?.objectUrl && audioElRef.current) {
        const { volume, fade } = musicOptsRef.current;
        audioElRef.current.volume = computePreviewAudioGain(t, duration, volume / 100, fade);
      }

      if (t >= duration) {
        stopPlayback(true);
        return;
      }

      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  }, [exportBridgeRef, onNotify, stopPlayback]);

  const togglePlayPause = useCallback(() => {
    if (isPlayingRef.current) {
      stopPlayback(true);
    } else {
      startPlayback();
    }
  }, [startPlayback, stopPlayback]);

  // Spacebar toggles Play/Pause while Video Studio is active
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (exportProgress || exportResult) return;
      if (isTypingElement(event.target)) return;
      if (event.code === 'Space') {
        event.preventDefault();
        togglePlayPause();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, exportProgress, exportResult, togglePlayPause]);

  const handleRewind = () => {
    stopPlayback(true);
    currentTimeRef.current = 0;
    setCurrentTime(0);
    applyCameraAtTime(normalizedKeyframes, 0);
  };

  const handleScrub = (nextSec) => {
    if (isPlayingRef.current) {
      stopPlayback(true);
    }
    const clamped = Math.max(0, Math.min(totalDuration || 0, Number(nextSec) || 0));
    currentTimeRef.current = clamped;
    setCurrentTime(clamped);
    applyCameraAtTime(normalizedKeyframes, clamped);
  };

  const handleApplyPreset = (presetId) => {
    stopPlayback(true);
    const frames = buildPresetFrames(presetId, aspectRatio);
    setKeyframes(frames);
    setActivePreset(presetId);
    setSelectedKfId(null);
    currentTimeRef.current = 0;
    setCurrentTime(0);
    applyCameraAtTime(frames, 0);
    const presetMeta = CINEMATIC_PRESETS.find((p) => p.id === presetId);
    onNotify?.(`โหลดเส้นทางกล้อง "${presetMeta?.label || ''}" แล้ว`, 'success');
  };

  const handleCaptureKeyframe = () => {
    stopPlayback(true);
    const bridge = exportBridgeRef?.current;
    const pose = typeof bridge?.getCurrentCameraPose === 'function' ? bridge.getCurrentCameraPose() : null;
    if (!pose) {
      onNotify?.('ยังไม่พร้อมอ่านมุมกล้อง 3 มิติ กรุณาลองอีกครั้ง', 'warning');
      return;
    }

    const last = normalizedKeyframes[normalizedKeyframes.length - 1];
    const nextTime = last ? Number((last.timeSec + 3.5).toFixed(1)) : 0;
    const newId = `kf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newKf = {
      id: newId,
      label: `มุมกล้อง ${normalizedKeyframes.length + 1}`,
      timeSec: nextTime,
      holdSec: 0.4,
      easing: 'smooth',
      position: pose.position,
      target: pose.target,
      fov: pose.fov || 42,
    };

    const updated = normalizeKeyframes([...normalizedKeyframes, newKf]);
    setKeyframes(updated);
    setActivePreset(null);
    setSelectedKfId(newId);
    currentTimeRef.current = nextTime;
    setCurrentTime(nextTime);
    onNotify?.(`เพิ่มคีย์เฟรมที่ ${formatShortSec(nextTime)} แล้ว`, 'success');
  };

  const handleSelectKeyframe = (kf) => {
    stopPlayback(true);
    setSelectedKfId(kf.id);
    currentTimeRef.current = kf.timeSec;
    setCurrentTime(kf.timeSec);
    exportBridgeRef?.current?.setCameraPose?.({
      position: kf.position,
      target: kf.target,
      fov: kf.fov,
    });
  };

  const updateSelectedKeyframe = (patch) => {
    if (!selectedKfId) return;
    const nextList = normalizeKeyframes(
      normalizedKeyframes.map((kf) => (kf.id === selectedKfId ? { ...kf, ...patch } : kf))
    );
    setKeyframes(nextList);
    setActivePreset(null);
  };

  const handleCommitDraftTime = () => {
    if (!selectedKf) return;
    const parsed = Number(draftTimeSec);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setDraftTimeSec(String(selectedKf.timeSec));
      return;
    }
    const clamped = Number(Math.max(0, Math.min(600, parsed)).toFixed(2));
    updateSelectedKeyframe({ timeSec: clamped });
    currentTimeRef.current = clamped;
    setCurrentTime(clamped);
  };

  const handleCommitDraftHold = () => {
    if (!selectedKf) return;
    const parsed = Number(draftHoldSec);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setDraftHoldSec(String(selectedKf.holdSec || 0));
      return;
    }
    const clamped = Number(Math.max(0, Math.min(15, parsed)).toFixed(2));
    updateSelectedKeyframe({ holdSec: clamped });
  };

  const handleRecaptureSelectedPose = () => {
    if (!selectedKf) return;
    stopPlayback(true);
    const pose = exportBridgeRef?.current?.getCurrentCameraPose?.();
    if (!pose) return;
    updateSelectedKeyframe({
      position: pose.position,
      target: pose.target,
      fov: pose.fov || 42,
    });
    onNotify?.(`อัปเดตมุมกล้องใน "${selectedKf.label}" แล้ว`, 'success');
  };

  const handleDeleteSelectedKeyframe = () => {
    if (!selectedKf) return;
    stopPlayback(true);
    const idx = normalizedKeyframes.findIndex((kf) => kf.id === selectedKf.id);
    const remaining = normalizedKeyframes.filter((kf) => kf.id !== selectedKf.id);
    setKeyframes(remaining);
    setActivePreset(null);
    if (remaining.length > 0) {
      const nextSelected = remaining[Math.min(idx, remaining.length - 1)];
      setSelectedKfId(nextSelected.id);
      currentTimeRef.current = nextSelected.timeSec;
      setCurrentTime(nextSelected.timeSec);
      exportBridgeRef?.current?.setCameraPose?.(nextSelected);
    } else {
      setSelectedKfId(null);
      currentTimeRef.current = 0;
      setCurrentTime(0);
    }
    onNotify?.('ลบคีย์เฟรมเรียบร้อยแล้ว', 'info');
  };

  const applyDecodedMusic = useCallback((decoded) => {
    if (musicRef.current?.objectUrl) {
      try {
        URL.revokeObjectURL(musicRef.current.objectUrl);
      } catch {
        // Ignore
      }
    }
    setMusic(decoded);
    setMusicStartOffset(0);
    setMusicOpen(true);
  }, []);

  const loadDriveMusicLibrary = useCallback(async () => {
    setDriveTracksLoading(true);
    setDriveTracksError('');
    try {
      const config = await resolveStudioCloudConfig();
      const tracks = await listDriveMusicLibrary({
        mediaScriptUrl: config.mediaScriptUrl,
        folderId: config.musicFolderId,
      });
      setDriveTracks(Array.isArray(tracks) ? tracks : []);
      setDriveTracksLoaded(true);
    } catch (err) {
      setDriveTracksError(
        toSafeAudioMessage(err, 'ไม่สามารถโหลดคลังเพลงร้านได้ กรุณาลองใหม่อีกครั้ง')
      );
    } finally {
      setDriveTracksLoading(false);
    }
  }, []);

  const handleSwitchMusicTab = (tab) => {
    setMusicSourceTab(tab);
    if (tab === 'drive' && !driveTracksLoaded && !driveTracksLoading) {
      loadDriveMusicLibrary();
    }
  };

  const handleUseDriveTrack = async (track) => {
    if (!track?.fileId || loadingDriveTrackId) return;
    setLoadingDriveTrackId(track.fileId);
    setMusicLoading(true);
    try {
      const config = await resolveStudioCloudConfig();
      const file = await fetchDriveAudioFile(track.fileId, {
        mediaScriptUrl: config.mediaScriptUrl,
        folderId: config.musicFolderId,
      });
      const decoded = await decodeAudioFile(file);
      applyDecodedMusic({
        ...decoded,
        fileName: track.fileName || decoded.fileName,
      });
      onNotify?.(`โหลดเพลง "${track.fileName || decoded.fileName}" เรียบร้อยแล้ว`, 'success');
    } catch (err) {
      onNotify?.(
        toSafeAudioMessage(err, 'ไม่สามารถโหลดเพลงนี้ได้ กรุณาลองใหม่อีกครั้ง'),
        'error'
      );
    } finally {
      setLoadingDriveTrackId(null);
      setMusicLoading(false);
    }
  };

  const handleUploadAudioToDrive = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || driveUploading) return;

    setDriveUploading(true);
    setMusicLoading(true);
    try {
      const config = await resolveStudioCloudConfig();
      const uploaded = await uploadAudioToDriveLibrary(file, {
        mediaScriptUrl: config.mediaScriptUrl,
        uploadScriptUrl: config.uploadScriptUrl,
        folderId: config.musicFolderId,
      });
      const decoded = await decodeAudioFile(file);
      applyDecodedMusic({
        ...decoded,
        fileName: uploaded?.fileName || decoded.fileName,
      });
      onNotify?.(
        `อัปโหลด "${uploaded?.fileName || decoded.fileName}" เข้าคลังร้านและเลือกใช้งานแล้ว`,
        'success'
      );
      loadDriveMusicLibrary();
    } catch (err) {
      onNotify?.(
        toSafeAudioMessage(err, 'ไม่สามารถอัปโหลดไฟล์เพลงเข้าคลังร้านได้ กรุณาลองใหม่'),
        'error'
      );
    } finally {
      setDriveUploading(false);
      setMusicLoading(false);
    }
  };

  const handlePickAudioFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setMusicLoading(true);
    try {
      const decoded = await decodeAudioFile(file);
      applyDecodedMusic(decoded);
      onNotify?.(`โหลดเพลง "${decoded.fileName}" เรียบร้อยแล้ว`, 'success');
    } catch {
      onNotify?.('ไม่สามารถอ่านไฟล์เสียงนี้ได้ กรุณาเลือกไฟล์ MP3, M4A หรือ WAV', 'error');
    } finally {
      setMusicLoading(false);
    }
  };

  const handleRemoveMusic = () => {
    if (audioElRef.current) {
      try {
        audioElRef.current.pause();
      } catch {
        // Ignore
      }
    }
    if (music?.objectUrl) {
      try {
        URL.revokeObjectURL(music.objectUrl);
      } catch {
        // Ignore
      }
    }
    setMusic(null);
    setMusicStartOffset(0);
    onNotify?.('นำเพลงประกอบออกแล้ว', 'info');
  };

  const handleStartExport = async () => {
    if (normalizedKeyframes.length < 2) {
      onNotify?.('กรุณามีคีย์เฟรมอย่างน้อย 2 มุมก่อนส่งออกวิดีโอ', 'warning');
      return;
    }

    const bridge = exportBridgeRef?.current;
    if (!bridge?.gl || !bridge?.scene || !bridge?.camera) {
      onNotify?.('หน้าจอ 3 มิติยังไม่พร้อมส่งออก กรุณารอสักครู่แล้วลองใหม่', 'error');
      return;
    }

    stopPlayback(true);
    setSelectedKfId(null);

    if (exportResultRef.current?.url) {
      try {
        URL.revokeObjectURL(exportResultRef.current.url);
      } catch {
        // Ignore
      }
      setExportResult(null);
    }

    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExportProgress({ pct: 0, elapsedSec: 0, totalSec: totalDuration });

    try {
      const result = await exportKeyframeVideo({
        gl: bridge.gl,
        scene: bridge.scene,
        camera: bridge.camera,
        controls: bridge.controls,
        setFrameloop: bridge.setFrameloop,
        keyframes: normalizedKeyframes,
        aspectId,
        resolution,
        fps,
        audioBuffer: music?.audioBuffer || null,
        audioOptions: {
          volume: musicVolume / 100,
          startOffsetSec: musicStartOffset,
          fadeInSec: musicFade ? 0.8 : 0,
          fadeOutSec: musicFade ? 1.2 : 0,
        },
        onProgress: (progress) => {
          setExportProgress(progress);
        },
        signal: controller.signal,
      });

      setExportProgress(null);
      setExportResult(result);
      onNotify?.('เรนเดอร์วิดีโอเสร็จเรียบร้อยแล้ว', 'success');
    } catch (err) {
      setExportProgress(null);
      if (err?.name === 'AbortError') {
        onNotify?.('ยกเลิกการส่งออกวิดีโอแล้ว', 'info');
      } else {
        onNotify?.(err?.message || 'ไม่สามารถส่งออกวิดีโอได้ กรุณาลองอีกครั้ง', 'error');
      }
    } finally {
      if (exportAbortRef.current === controller) {
        exportAbortRef.current = null;
      }
    }
  };

  const handleCloseResultModal = () => {
    if (exportResult?.url) {
      try {
        URL.revokeObjectURL(exportResult.url);
      } catch {
        // Ignore
      }
    }
    setExportResult(null);
  };

  const getDownloadFileName = () => {
    const code = (meta?.sceneCode || '0001').replace(/[^\w-]/g, '');
    const ext = exportResult?.extension || videoFormat.extension || 'mp4';
    return `flower2u-studio3d-${code}-${aspectId.replace(':', 'x')}.${ext}`;
  };

  const handleDownloadVideo = () => {
    if (!exportResult?.url) return;
    const link = document.createElement('a');
    link.href = exportResult.url;
    link.download = getDownloadFileName();
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onNotify?.('เริ่มดาวน์โหลดวิดีโอแล้ว', 'success');
  };

  const handleShareVideo = async () => {
    if (!exportResult?.blob) return;
    const fileName = getDownloadFileName();
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const file = new File([exportResult.blob], fileName, {
          type: exportResult.mimeType || 'video/mp4',
        });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: meta?.title || 'Flower2U Studio 3D',
            text: `วิดีโอพรีวิวแบบ 3 มิติ #${meta?.sceneCode || '0001'}`,
            files: [file],
          });
          return;
        }
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
    handleDownloadVideo();
  };

  const handleCloseStudio = () => {
    stopPlayback(true);
    if (exportAbortRef.current) {
      exportAbortRef.current.abort();
      exportAbortRef.current = null;
    }
    setExportProgress(null);
    onClose?.();
  };

  if (!open) return null;

  const progressPct =
    totalDuration > 0 ? Math.min(100, Math.max(0, (currentTime / totalDuration) * 100)) : 0;
  const formatExtLabel = `.${(videoFormat.extension || 'mp4').toUpperCase()}`;

  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex flex-col justify-between">
      {/* Hidden audio element for synchronized live preview playback */}
      <audio ref={audioElRef} src={music?.objectUrl || undefined} loop preload="auto" />
      <input
        ref={audioFileInputRef}
        type="file"
        accept="audio/*"
        onChange={handlePickAudioFile}
        className="hidden"
      />
      <input
        ref={driveAudioUploadInputRef}
        type="file"
        accept="audio/*"
        onChange={handleUploadAudioToDrive}
        className="hidden"
      />

      {/* TOP CINEMA BAR */}
      <header className="pointer-events-auto border-b border-white/10 bg-[#16131e]/92 px-2.5 py-2 shadow-xl backdrop-blur-xl lg:px-4">
        <div className="flex flex-wrap items-center justify-between gap-2 lg:flex-nowrap">
          {/* Left: Back + Title */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleCloseStudio}
              className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/12 bg-white/5 px-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">กลับจัดฉาก</span>
              <span className="sm:hidden">กลับ</span>
            </button>
            <div className="flex items-center gap-1.5 text-xs font-bold text-white sm:text-sm">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-pink-500/20 text-pink-300">
                <Film className="h-3.5 w-3.5" />
              </span>
              <span className="whitespace-nowrap sm:hidden">วิดีโอ 3D</span>
              <span className="hidden whitespace-nowrap sm:inline">สตูดิโอวิดีโอ 3D</span>
            </div>
          </div>

          {/* Right: Resolution + FPS + Export CTA (placed before center on <lg so row 1 stays tidy) */}
          <div className="flex shrink-0 items-center gap-1.5 lg:order-3">
            <div className="hidden items-center rounded-xl border border-white/10 bg-white/[0.04] p-0.5 sm:flex">
              {['720p', '1080p'].map((res) => (
                <button
                  key={res}
                  type="button"
                  onClick={() => setResolution(res)}
                  className={`h-8 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                    resolution === res
                      ? 'bg-violet-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  {res}
                </button>
              ))}
            </div>

            <div className="hidden items-center rounded-xl border border-white/10 bg-white/[0.04] p-0.5 sm:flex">
              {[30, 60].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setFps(rate)}
                  title={`เฟรมเรต ${rate} FPS`}
                  className={`h-8 rounded-lg px-2 text-[11px] font-semibold tabular-nums transition-colors ${
                    fps === rate
                      ? 'bg-violet-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  {rate}fps
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleStartExport}
              disabled={Boolean(exportProgress)}
              className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-pink-600 px-3 text-xs font-semibold text-white shadow-lg shadow-pink-950/40 transition-colors hover:bg-pink-500 disabled:opacity-50 lg:px-3.5"
            >
              <Film className="h-3.5 w-3.5 shrink-0" />
              <span>ส่งออกวิดีโอ</span>
              <span className="hidden rounded-md bg-black/25 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-pink-100 sm:inline">
                {formatExtLabel}
              </span>
            </button>
          </div>

          {/* Center: Aspect Pills + Safe Frame Toggle + 1-Click Cinematic Presets */}
          <div className="flex w-full min-w-0 items-center gap-1.5 overflow-x-auto no-scrollbar lg:order-2 lg:w-auto lg:flex-1 lg:justify-center">
            {/* Mobile-only Resolution & FPS Pills (< sm) */}
            <div className="flex shrink-0 items-center gap-1.5 sm:hidden">
              <div className="flex items-center rounded-xl border border-white/10 bg-white/[0.04] p-0.5">
                {['720p', '1080p'].map((res) => (
                  <button
                    key={res}
                    type="button"
                    onClick={() => setResolution(res)}
                    className={`h-8 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                      resolution === res
                        ? 'bg-violet-600 text-white shadow-sm'
                        : 'text-slate-300 hover:bg-white/8 hover:text-white'
                    }`}
                  >
                    {res}
                  </button>
                ))}
              </div>

              <div className="flex items-center rounded-xl border border-white/10 bg-white/[0.04] p-0.5">
                {[30, 60].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setFps(rate)}
                    title={`เฟรมเรต ${rate} FPS`}
                    className={`h-8 rounded-lg px-2 text-[11px] font-semibold tabular-nums transition-colors ${
                      fps === rate
                        ? 'bg-violet-600 text-white shadow-sm'
                        : 'text-slate-300 hover:bg-white/8 hover:text-white'
                    }`}
                  >
                    {rate}fps
                  </button>
                ))}
              </div>
            </div>

            {/* Aspect Ratio Selector */}
            <div className="flex shrink-0 items-center rounded-xl border border-white/10 bg-white/[0.04] p-0.5">
              {ASPECT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAspectId(opt.id)}
                  className={`h-8 shrink-0 whitespace-nowrap rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                    aspectId === opt.id
                      ? 'bg-violet-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Safe-Frame Matte Toggle */}
            <button
              type="button"
              onClick={() => setShowSafeFrame((v) => !v)}
              title="แสดง/ซ่อนกรอบกล้อง"
              className={`flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border px-2.5 text-[11px] font-semibold transition-colors ${
                showSafeFrame
                  ? 'border-violet-400/35 bg-violet-500/18 text-violet-200'
                  : 'border-white/10 bg-white/[0.04] text-slate-400 hover:bg-white/10 hover:text-slate-200'
              }`}
            >
              <Frame className="h-3.5 w-3.5 shrink-0" />
              <span>กรอบกล้อง</span>
            </button>

            {/* Floor Grid Toggle */}
            <button
              type="button"
              onClick={() => setEnvironment({ showGrid: !environment?.showGrid })}
              title="แสดง/ซ่อนเส้นตารางพื้น"
              className={`flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border px-2.5 text-[11px] font-semibold transition-colors ${
                environment?.showGrid
                  ? 'border-violet-400/35 bg-violet-500/18 text-violet-200'
                  : 'border-white/10 bg-white/[0.04] text-slate-400 hover:bg-white/10 hover:text-slate-200'
              }`}
            >
              <Grid3x3 className="h-3.5 w-3.5 shrink-0" />
              <span>ตาราง</span>
            </button>

            {/* Venue Scene Picker */}
            <VenueScenePickerButton variant="cinema" onNotify={onNotify} />

            {/* 1-Click Cinematic Presets */}
            <div className="flex shrink-0 items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-0.5">
              {CINEMATIC_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyPreset(preset.id)}
                  className={`flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${
                    activePreset === preset.id
                      ? 'bg-pink-500/25 text-pink-200 ring-1 ring-pink-400/35'
                      : 'text-slate-300 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <Sparkles className="h-3 w-3 shrink-0 text-pink-300" />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      {/* CENTER TRANSPARENT VIEWPORT + BLENDER CAMERA SAFE-FRAME MATTE */}
      <div
        ref={safeAreaRef}
        className="pointer-events-none relative flex min-h-0 flex-1 items-center justify-center overflow-hidden"
      >
        {showSafeFrame && safeBox.width > 0 && safeBox.height > 0 ? (
          <div
            style={{ width: safeBox.width, height: safeBox.height }}
            className="relative rounded-sm border border-dashed border-white/30 shadow-[0_0_0_9999px_rgba(9,8,14,0.34)] transition-[width,height] duration-150"
          >
            {/* Corner Crop Marks */}
            <span className="absolute -left-px -top-px h-4 w-4 border-l-2 border-t-2 border-violet-300/90" />
            <span className="absolute -right-px -top-px h-4 w-4 border-r-2 border-t-2 border-violet-300/90" />
            <span className="absolute -bottom-px -left-px h-4 w-4 border-b-2 border-l-2 border-violet-300/90" />
            <span className="absolute -bottom-px -right-px h-4 w-4 border-b-2 border-r-2 border-violet-300/90" />

            {/* Subtle Frame Badge */}
            <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-full border border-white/15 bg-black/55 px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-slate-200 backdrop-blur-md">
              <span className={`h-1.5 w-1.5 rounded-full ${isPlaying ? 'animate-pulse bg-rose-400' : 'bg-violet-400'}`} />
              <span>
                กรอบกล้อง {aspectId} • {resolution}
              </span>
            </div>
          </div>
        ) : null}
      </div>

      {/* BOTTOM DOCKED BLENDER TIMELINE & MUSIC MIXER */}
      <section className="pointer-events-auto border-t border-white/10 bg-[#16131e]/94 px-2.5 pt-2 pb-safe shadow-2xl backdrop-blur-xl sm:px-4">
        {/* Row 1: Transport & Capture Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleRewind}
              title="กลับไปจุดเริ่มต้น (00:00)"
              aria-label="กลับไปจุดเริ่มต้น"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
            >
              <SkipBack className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={togglePlayPause}
              title={isPlaying ? 'หยุดชั่วคราว (Space)' : 'เล่นพรีวิว (Space)'}
              aria-label={isPlaying ? 'หยุดชั่วคราว' : 'เล่นพรีวิว'}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 text-xs font-semibold text-white shadow-md shadow-violet-950/50 transition-colors hover:bg-violet-500"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              <span>{isPlaying ? 'หยุด' : 'เล่น'}</span>
            </button>

            <div className="rounded-xl border border-white/10 bg-black/30 px-2.5 py-1.5 font-mono text-xs font-semibold tabular-nums text-slate-100">
              <span>{formatTimecode(currentTime)}</span>
              <span className="mx-1 text-slate-500">/</span>
              <span className="text-slate-400">{formatTimecode(totalDuration)}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCaptureKeyframe}
              className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span>เพิ่มคีย์เฟรมมุมนี้</span>
            </button>

            <button
              type="button"
              onClick={() => setMusicOpen((v) => !v)}
              className={`flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
                musicOpen || music
                  ? 'border-pink-400/35 bg-pink-500/18 text-pink-200 hover:bg-pink-500/25'
                  : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
              }`}
            >
              <Music className="h-3.5 w-3.5 shrink-0 text-pink-300" />
              <span className="hidden sm:inline">เพลงประกอบ</span>
              {music ? (
                <span className="max-w-[90px] truncate rounded-md bg-black/30 px-1.5 py-0.5 text-[10px] font-medium text-pink-100">
                  {music.fileName}
                </span>
              ) : null}
            </button>
          </div>
        </div>

        {/* Row 2: Interactive Keyframe Scrubber Track + Keyframe Chips */}
        <div className="mt-2.5">
          <div className="relative flex h-7 items-center">
            {/* Base Track Rail */}
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-violet-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Playhead Indicator */}
            <span
              style={{ left: `${progressPct}%` }}
              className="pointer-events-none absolute top-1/2 z-10 h-4 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]"
            />

            {/* Keyframe Diamonds along the track */}
            {totalDuration > 0
              ? normalizedKeyframes.map((kf) => {
                  const leftPct = Math.min(100, Math.max(0, (kf.timeSec / totalDuration) * 100));
                  const active = kf.id === selectedKfId;
                  return (
                    <button
                      key={kf.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectKeyframe(kf);
                      }}
                      title={`${kf.label} (${formatShortSec(kf.timeSec)})`}
                      style={{ left: `${leftPct}%` }}
                      className={`absolute top-1/2 z-20 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border transition-transform hover:scale-125 ${
                        active
                          ? 'scale-125 border-white bg-pink-400 shadow-[0_0_8px_rgba(244,114,182,0.85)]'
                          : 'border-violet-200 bg-violet-500'
                      }`}
                    />
                  );
                })
              : null}

            {/* Interactive Range Scrubber Overlay */}
            <input
              type="range"
              min={0}
              max={Math.max(0.5, totalDuration)}
              step={0.05}
              value={Math.min(Math.max(0.5, totalDuration), currentTime)}
              onChange={(e) => handleScrub(e.target.value)}
              aria-label="เลื่อนเวลาวิดีโอ"
              className="studio-range absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
            />
          </div>

          {/* Scrollable Compact Keyframe Chips */}
          <div className="mt-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {normalizedKeyframes.length === 0 ? (
              <p className="text-[11px] text-slate-400">
                หมุนกล้องไปยังมุมที่ต้องการ แล้วกด &ldquo;+ เพิ่มคีย์เฟรมมุมนี้&rdquo; หรือเลือกพรีเซ็ตด้านบน
              </p>
            ) : (
              normalizedKeyframes.map((kf, idx) => {
                const active = kf.id === selectedKfId;
                return (
                  <button
                    key={kf.id}
                    type="button"
                    onClick={() => handleSelectKeyframe(kf)}
                    className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? 'border-pink-400/50 bg-pink-500/20 text-white'
                        : 'border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/20 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span className="font-bold text-violet-300">#{idx + 1}</span>
                    <span className="max-w-[130px] truncate">{kf.label}</span>
                    <span className="rounded bg-black/30 px-1 py-0.2 font-mono text-[10px] tabular-nums text-slate-300">
                      {formatShortSec(kf.timeSec)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Row 3: Compact Keyframe Inspector Strip (when a keyframe is selected) */}
        {selectedKf ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-violet-400/25 bg-[#201b2c]/95 px-2.5 py-2 text-xs">
            <input
              type="text"
              value={draftLabel}
              onChange={(e) => {
                setDraftLabel(e.target.value);
                if (e.target.value.trim()) {
                  updateSelectedKeyframe({ label: e.target.value });
                }
              }}
              onBlur={() => {
                const trimmed = draftLabel.trim();
                if (trimmed) {
                  updateSelectedKeyframe({ label: trimmed });
                  setDraftLabel(trimmed);
                } else {
                  setDraftLabel(selectedKf.label || '');
                }
              }}
              aria-label="ชื่อคีย์เฟรม"
              placeholder="ชื่อมุมกล้อง"
              className="h-8 min-w-[120px] flex-1 rounded-lg border border-white/12 bg-black/30 px-2 text-xs text-white outline-none focus:border-violet-400 sm:max-w-[190px]"
            />

            <label className="flex items-center gap-1 text-[11px] text-slate-300">
              <span>เวลา (วิ)</span>
              <input
                type="number"
                step="0.5"
                min="0"
                max="600"
                value={draftTimeSec}
                onChange={(e) => setDraftTimeSec(e.target.value)}
                onBlur={handleCommitDraftTime}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCommitDraftTime();
                }}
                className="h-8 w-16 rounded-lg border border-white/12 bg-black/30 px-2 font-mono text-xs tabular-nums text-white outline-none focus:border-violet-400"
              />
            </label>

            <label className="flex items-center gap-1 text-[11px] text-slate-300">
              <span>หยุดพัก (วิ)</span>
              <input
                type="number"
                step="0.1"
                min="0"
                max="15"
                value={draftHoldSec}
                onChange={(e) => setDraftHoldSec(e.target.value)}
                onBlur={handleCommitDraftHold}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCommitDraftHold();
                }}
                className="h-8 w-14 rounded-lg border border-white/12 bg-black/30 px-2 font-mono text-xs tabular-nums text-white outline-none focus:border-violet-400"
              />
            </label>

            <div className="flex items-center rounded-lg border border-white/10 bg-black/25 p-0.5">
              {EASING_OPTIONS.map((ease) => (
                <button
                  key={ease.id}
                  type="button"
                  onClick={() => updateSelectedKeyframe({ easing: ease.id })}
                  className={`h-7 rounded-md px-2 text-[11px] font-medium transition-colors ${
                    selectedKf.easing === ease.id
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-300 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  {ease.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleRecaptureSelectedPose}
              className="flex h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-sky-400/30 bg-sky-500/15 px-2.5 text-[11px] font-semibold text-sky-200 transition-colors hover:bg-sky-500/25"
            >
              <RefreshCw className="h-3.5 w-3.5 shrink-0" />
              <span>อัปเดตด้วยมุมกล้องตอนนี้</span>
            </button>

            <button
              type="button"
              onClick={handleDeleteSelectedKeyframe}
              className="flex h-8 items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/15 px-2.5 text-[11px] font-semibold text-rose-200 transition-colors hover:bg-rose-500/25"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              <span>ลบ</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedKfId(null)}
              aria-label="ปิดแถบแก้ไขคีย์เฟรม"
              className="ml-auto flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        {/* Collapsible Music Strip */}
        {musicOpen ? (
          <div className="mt-2 space-y-2 rounded-xl border border-pink-400/20 bg-[#201928]/95 px-3 py-2 text-xs">
            {/* Top Row: Source Switcher + Primary Action */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 font-semibold text-pink-200">
                <Music className="h-3.5 w-3.5 text-pink-300" />
                <span>เพลงประกอบวิดีโอ</span>
              </span>

              <div className="flex items-center rounded-lg border border-white/10 bg-black/30 p-0.5">
                <button
                  type="button"
                  onClick={() => handleSwitchMusicTab('local')}
                  className={`flex h-7 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11px] font-semibold transition-colors ${
                    musicSourceTab === 'local'
                      ? 'bg-pink-500/25 text-pink-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <HardDrive className="h-3 w-3" />
                  <span>ไฟล์จากเครื่อง</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchMusicTab('drive')}
                  className={`flex h-7 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11px] font-semibold transition-colors ${
                    musicSourceTab === 'drive'
                      ? 'bg-pink-500/25 text-pink-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Cloud className="h-3 w-3" />
                  <span>คลังเพลงร้าน (Google Drive)</span>
                </button>
              </div>

              {musicSourceTab === 'local' ? (
                <button
                  type="button"
                  onClick={() => audioFileInputRef.current?.click()}
                  disabled={musicLoading}
                  className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/15 bg-white/8 px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-white/15 disabled:opacity-50"
                >
                  {musicLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  <span>เลือกไฟล์เพลง (MP3 / M4A / WAV)</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => driveAudioUploadInputRef.current?.click()}
                    disabled={driveUploading || musicLoading}
                    className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-pink-400/35 bg-pink-500/20 px-2.5 text-[11px] font-semibold text-pink-100 transition-colors hover:bg-pink-500/30 disabled:opacity-50"
                  >
                    {driveUploading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    <span>{driveUploading ? 'กำลังอัปโหลด...' : 'อัปโหลดเข้าคลังร้าน'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={loadDriveMusicLibrary}
                    disabled={driveTracksLoading}
                    title="รีเฟรชรายการเพลงร้าน"
                    aria-label="รีเฟรชรายการเพลงร้าน"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 transition-colors hover:bg-white/12 hover:text-white disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${driveTracksLoading ? 'animate-spin' : ''}`}
                    />
                  </button>
                </div>
              )}

              {music ? (
                <>
                  <div className="flex items-center gap-1.5 rounded-lg bg-black/30 px-2 py-1 text-[11px] text-slate-200">
                    <span className="max-w-[160px] truncate font-medium">{music.fileName}</span>
                    <span className="font-mono text-slate-400">
                      ({formatDurationMinSec(music.durationSec)})
                    </span>
                  </div>

                  <label className="flex items-center gap-1 text-[11px] text-slate-300">
                    <span>เริ่มเพลงที่ (วิ)</span>
                    <input
                      type="number"
                      min="0"
                      max={Math.max(0, Math.floor(music.durationSec || 0))}
                      step="1"
                      value={musicStartOffset}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        setMusicStartOffset(val);
                      }}
                      className="h-8 w-16 rounded-lg border border-white/12 bg-black/30 px-2 font-mono text-xs tabular-nums text-white outline-none focus:border-pink-400"
                    />
                  </label>

                  <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
                    <Volume2 className="h-3.5 w-3.5 text-slate-400" />
                    <span>ระดับเสียง {musicVolume}%</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={musicVolume}
                      onChange={(e) => setMusicVolume(Number(e.target.value))}
                      className="studio-range w-20"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => setMusicFade((v) => !v)}
                    className={`h-8 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                      musicFade
                        ? 'border-violet-400/40 bg-violet-500/20 text-violet-200'
                        : 'border-white/10 bg-white/5 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Fade เข้า-ออก
                  </button>

                  <button
                    type="button"
                    onClick={handleRemoveMusic}
                    className="flex h-8 items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/15 px-2.5 text-[11px] font-semibold text-rose-200 transition-colors hover:bg-rose-500/25"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>ลบเพลง</span>
                  </button>
                </>
              ) : musicSourceTab === 'local' ? (
                <span className="text-[11px] text-slate-400">
                  รองรับไฟล์เสียงจากเครื่องเพื่อรวมลงในวิดีโออัตโนมัติ
                </span>
              ) : null}
            </div>

            {/* Shop Music Library List (Google Drive) */}
            {musicSourceTab === 'drive' ? (
              <div className="max-h-36 overflow-y-auto rounded-lg border border-white/8 bg-black/25 p-1.5 studio-scroll">
                {driveTracksLoading ? (
                  <div className="flex items-center justify-center gap-2 py-3 text-[11px] text-slate-300">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-pink-300" />
                    <span>กำลังโหลดรายการเพลงจากคลังร้าน...</span>
                  </div>
                ) : driveTracksError ? (
                  <div className="flex items-center justify-between gap-2 px-2 py-2 text-[11px] text-amber-200">
                    <span>{driveTracksError}</span>
                    <button
                      type="button"
                      onClick={loadDriveMusicLibrary}
                      className="shrink-0 rounded-md border border-amber-400/30 bg-amber-500/15 px-2 py-1 text-[10px] font-semibold text-amber-100 hover:bg-amber-500/25"
                    >
                      ลองใหม่
                    </button>
                  </div>
                ) : driveTracks.length === 0 ? (
                  <div className="py-3 text-center text-[11px] text-slate-400">
                    ยังไม่มีเพลงในคลังร้าน กด &ldquo;อัปโหลดเข้าคลังร้าน&rdquo; เพื่อเพิ่มเพลงแรกได้เลย
                  </div>
                ) : (
                  <div className="space-y-1">
                    {driveTracks.map((track) => {
                      const isTrackLoading = loadingDriveTrackId === track.fileId;
                      const sizeLabel = formatAudioSize(track.byteSize);
                      return (
                        <div
                          key={track.fileId}
                          className="flex items-center justify-between gap-2 rounded-lg border border-white/6 bg-white/[0.03] px-2.5 py-1.5 transition-colors hover:bg-white/[0.06]"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <Music className="h-3.5 w-3.5 shrink-0 text-pink-300/80" />
                            <span className="truncate text-[11px] font-medium text-slate-100">
                              {track.fileName}
                            </span>
                            {sizeLabel ? (
                              <span className="shrink-0 font-mono text-[10px] text-slate-400">
                                {sizeLabel}
                              </span>
                            ) : null}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleUseDriveTrack(track)}
                            disabled={Boolean(loadingDriveTrackId) || musicLoading}
                            className="flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-pink-400/30 bg-pink-500/18 px-2.5 text-[11px] font-semibold text-pink-100 transition-colors hover:bg-pink-500/30 disabled:opacity-50"
                          >
                            {isTrackLoading ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : null}
                            <span>{isTrackLoading ? 'กำลังโหลด...' : 'ใช้เพลงนี้'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* EXPORT RENDERING PROGRESS OVERLAY */}
      {exportProgress ? (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#1b1726]/98 p-5 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/20 text-violet-300">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-white">
                  กำลังเรนเดอร์วิดีโอ {exportProgress.pct}%...
                </h3>
                <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-400">
                  {resolution} • {fps}fps • {formatTimecode(exportProgress.elapsedSec)} / {formatTimecode(exportProgress.totalSec)}
                  {exportProgress.totalFrames
                    ? ` (เฟรม ${exportProgress.frameIndex}/${exportProgress.totalFrames})`
                    : ''}
                </p>
              </div>
            </div>

            <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-pink-500 transition-[width] duration-150"
                style={{ width: `${Math.min(100, Math.max(0, exportProgress.pct || 0))}%` }}
              />
            </div>

            <p className="mt-3 text-xs text-slate-400">
              กรุณาเปิดหน้าจอนี้ไว้จนกว่าการสร้างวิดีโอจะเสร็จสมบูรณ์
            </p>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => exportAbortRef.current?.abort()}
                className="rounded-xl border border-white/15 bg-white/8 px-4 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/15"
              >
                ยกเลิก
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* FINISHED VIDEO PREVIEW & SHARE MODAL */}
      {exportResult ? (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="flex w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#1b1726]/98 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2">
                <Film className="h-4 w-4 text-pink-300" />
                <h3 className="text-sm font-bold text-white">วิดีโอพร้อมส่งให้ลูกค้าแล้ว</h3>
                <span className="rounded-md bg-violet-500/20 px-2 py-0.5 text-[11px] font-semibold text-violet-200">
                  {aspectId} • {resolution} • {exportResult.fps || fps}fps • .{(exportResult.extension || 'mp4').toUpperCase()}
                  {exportResult.blob?.size
                    ? ` • ${(exportResult.blob.size / (1024 * 1024)).toFixed(1)} MB`
                    : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={handleCloseResultModal}
                aria-label="ปิดหน้าต่างวิดีโอ"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="bg-black/60 p-3 sm:p-4">
              <video
                src={exportResult.url}
                controls
                playsInline
                className="max-h-[55dvh] w-full rounded-xl bg-black object-contain"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 px-4 py-3">
              <button
                type="button"
                onClick={handleDownloadVideo}
                className="flex h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-4 text-xs font-semibold text-white transition-colors hover:bg-white/15"
              >
                <Download className="h-4 w-4" />
                <span>ดาวน์โหลดวิดีโอ</span>
              </button>

              <button
                type="button"
                onClick={handleShareVideo}
                className="flex h-10 items-center gap-1.5 rounded-xl bg-violet-600 px-4 text-xs font-semibold text-white shadow-lg shadow-violet-950/50 transition-colors hover:bg-violet-500"
              >
                <Share2 className="h-4 w-4" />
                <span>แชร์ส่ง LINE / แอปอื่น</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
