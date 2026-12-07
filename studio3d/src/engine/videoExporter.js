import * as THREE from 'three';
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import {
  evaluateCameraAtTime,
  getTimelineDurationSec,
  normalizeKeyframes,
} from './videoCameraSpline.js';

/**
 * Cinema-Grade Browser MP4 Exporter for Flower2U Studio 3D Keyframe Animations.
 * - Primary engine: Offline frame-accurate WebCodecs (VideoEncoder H.264 High Profile +
 *   AudioEncoder AAC + mp4-muxer) for razor-sharp 1080p @ 60fps with zero dropped frames.
 * - Fallback engine: High-profile MediaRecorder + Web Audio gain envelope muxing.
 */

export const WEBCODECS_AVC_CANDIDATES = [
  'avc1.64002A', // High Profile Level 4.2 (standard 1080p60)
  'avc1.640032', // High Profile Level 5.0 (1080p60 / 4K capable, CABAC + 8x8 DCT)
  'avc1.4D002A', // Main Profile Level 4.2 (1080p60)
  'avc1.640028', // High Profile Level 4.0 (1080p30)
  'avc1.42E02A', // Baseline Level 4.2
];

export const WEBCODECS_HW_MODES = [
  'prefer-software', // True H.264 Level 4.2 + sustained full bitrate on Windows Chromium 1080p60
  'no-preference',
  'prefer-hardware', // Clean fallback for Safari / iOS / Android hardware encoders
];

export const VIDEO_FORMAT_CANDIDATES = [
  { mimeType: 'video/mp4;codecs=avc1.64002A,mp4a.40.2', extension: 'mp4', isMp4: true },
  { mimeType: 'video/mp4;codecs=avc1.640032,mp4a.40.2', extension: 'mp4', isMp4: true },
  { mimeType: 'video/mp4;codecs=avc1.4D002A,mp4a.40.2', extension: 'mp4', isMp4: true },
  { mimeType: 'video/mp4;codecs=avc1.640028,mp4a.40.2', extension: 'mp4', isMp4: true },
  { mimeType: 'video/mp4;codecs=avc1.42E02A,mp4a.40.2', extension: 'mp4', isMp4: true },
  { mimeType: 'video/mp4;codecs=avc1,mp4a', extension: 'mp4', isMp4: true },
  { mimeType: 'video/mp4', extension: 'mp4', isMp4: true },
  { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm', isMp4: false },
  { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm', isMp4: false },
  { mimeType: 'video/webm', extension: 'webm', isMp4: false },
];

const RESOLUTION_TABLE = {
  '1080p': {
    '16:9': [1920, 1080],
    '9:16': [1080, 1920],
    '1:1': [1080, 1080],
    '4:3': [1440, 1080],
  },
  '720p': {
    '16:9': [1280, 720],
    '9:16': [720, 1280],
    '1:1': [720, 720],
    '4:3': [960, 720],
  },
};

const HIDDEN_GUIDE_NAMES = new Set([
  'studio-dimension-guides',
  'studio-rotate-pivot',
  'studio-group-pivot',
]);

export function resolveTargetVideoBitrate(resolution = '1080p', fps = 60) {
  const highFps = Number(fps) >= 50;
  if (resolution === '1080p') {
    return highFps ? 20_000_000 : 14_000_000;
  }
  return highFps ? 12_000_000 : 8_000_000;
}

function createAbortError() {
  if (typeof DOMException !== 'undefined') {
    return new DOMException('Aborted', 'AbortError');
  }
  const err = new Error('Aborted');
  err.name = 'AbortError';
  return err;
}

function getAudioContextCtor() {
  if (typeof window === 'undefined') return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

function getOfflineAudioContextCtor() {
  if (typeof window === 'undefined') return null;
  return window.OfflineAudioContext || window.webkitOfflineAudioContext || null;
}

function yieldControl(ms = 0) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveEvenVideoDimensions(gl, aspectId = '16:9', resolution = '1080p') {
  const resTable = RESOLUTION_TABLE[resolution] || RESOLUTION_TABLE['1080p'];
  let [width, height] = resTable[aspectId] || resTable['16:9'];

  try {
    const ctx = gl?.getContext?.();
    if (ctx) {
      const maxRb = ctx.getParameter(ctx.MAX_RENDERBUFFER_SIZE);
      if (Number.isFinite(maxRb) && maxRb > 0) {
        const longest = Math.max(width, height);
        if (longest > maxRb) {
          const ratio = maxRb / longest;
          width = Math.max(64, Math.floor((width * ratio) / 2) * 2);
          height = Math.max(64, Math.floor((height * ratio) / 2) * 2);
        }
      }
    }
  } catch {
    // Keep preset dimensions cleanly
  }

  // H.264 encoders strictly require even pixel dimensions
  width = Math.max(64, width - (width % 2));
  height = Math.max(64, height - (height % 2));
  return { width, height };
}

/**
 * Probes browser support in WebCodecs-MP4-first, then MediaRecorder-MP4-first priority order.
 */
export function detectSupportedVideoFormat() {
  if (typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined') {
    return {
      mimeType: 'video/mp4;codecs=avc1.64002A,mp4a.40.2',
      extension: 'mp4',
      isMp4: true,
      engine: 'webcodecs',
    };
  }

  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', extension: 'webm', isMp4: false, engine: 'mediarecorder' };
  }

  for (let i = 0; i < VIDEO_FORMAT_CANDIDATES.length; i += 1) {
    const candidate = VIDEO_FORMAT_CANDIDATES[i];
    try {
      if (
        typeof MediaRecorder.isTypeSupported === 'function' &&
        MediaRecorder.isTypeSupported(candidate.mimeType)
      ) {
        return { ...candidate, engine: 'mediarecorder' };
      }
    } catch {
      // Try next candidate
    }
  }

  return { mimeType: '', extension: 'webm', isMp4: false, engine: 'mediarecorder' };
}

/**
 * Decodes a user-selected audio File (MP3/WAV/M4A/AAC) into an AudioBuffer + preview objectUrl.
 */
export async function decodeAudioFile(file) {
  if (!file) {
    throw new Error('decodeAudioFile requires a valid audio File');
  }
  const AudioCtx = getAudioContextCtor();
  if (!AudioCtx) {
    throw new Error('เบราว์เซอร์นี้ไม่รองรับการถอดรหัสเสียง Web Audio');
  }

  const arrayBuffer = await file.arrayBuffer();
  const tempCtx = new AudioCtx();
  try {
    const audioBuffer = await tempCtx.decodeAudioData(arrayBuffer.slice(0));
    const objectUrl = URL.createObjectURL(file);
    return {
      audioBuffer,
      durationSec: audioBuffer.duration,
      fileName: file.name || 'background-music',
      objectUrl,
    };
  } finally {
    try {
      await tempCtx.close();
    } catch {
      // Ignore close errors
    }
  }
}

async function collectWebCodecsVideoConfigs(width, height, fps, bitrate) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return [];
  }

  const configs = [];
  const seen = new Set();

  for (const codec of WEBCODECS_AVC_CANDIDATES) {
    for (const hardwareAcceleration of WEBCODECS_HW_MODES) {
      let resolved = null;

      const fullConfig = {
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
        hardwareAcceleration,
        bitrateMode: 'variable',
        latencyMode: 'quality',
        avc: { format: 'avc' },
      };
      try {
        const res = await VideoEncoder.isConfigSupported(fullConfig);
        if (res?.supported) {
          resolved = res.config || fullConfig;
        }
      } catch {
        // Retry without optional VBR/latency flags
      }

      if (!resolved) {
        const basicConfig = {
          codec,
          width,
          height,
          bitrate,
          framerate: fps,
          hardwareAcceleration,
          avc: { format: 'avc' },
        };
        try {
          const res = await VideoEncoder.isConfigSupported(basicConfig);
          if (res?.supported) {
            resolved = res.config || basicConfig;
          }
        } catch {
          // Try next candidate
        }
      }

      if (resolved) {
        const key = `${resolved.codec}|${resolved.hardwareAcceleration || hardwareAcceleration}`;
        if (!seen.has(key)) {
          seen.add(key);
          configs.push(resolved);
        }
      }
    }
  }

  return configs;
}

async function probeWebCodecsAudioConfig(sampleRate = 48000, numberOfChannels = 2) {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return null;
  }
  const config = {
    codec: 'mp4a.40.2',
    sampleRate,
    numberOfChannels,
    bitrate: 192_000,
  };
  try {
    const res = await AudioEncoder.isConfigSupported(config);
    if (res?.supported) {
      return res.config || config;
    }
  } catch {
    // Unsupported
  }
  return null;
}

async function renderOfflineAudioBuffer(audioBuffer, totalSec, audioOptions = {}, sampleRate = 48000) {
  const OfflineCtx = getOfflineAudioContextCtor();
  if (!OfflineCtx) return null;

  const totalSamples = Math.max(1, Math.ceil(totalSec * sampleRate));
  const offlineCtx = new OfflineCtx(2, totalSamples, sampleRate);
  const gainNode = offlineCtx.createGain();

  const volume = THREE.MathUtils.clamp(
    audioOptions.volume == null ? 0.85 : Number(audioOptions.volume),
    0,
    1
  );
  const fadeInSec = Math.max(
    0,
    audioOptions.fadeInSec == null ? 0.8 : Number(audioOptions.fadeInSec)
  );
  const fadeOutSec = Math.max(
    0,
    audioOptions.fadeOutSec == null ? 1.2 : Number(audioOptions.fadeOutSec)
  );
  const startOffsetSec = Math.max(
    0,
    audioOptions.startOffsetSec == null ? 0 : Number(audioOptions.startOffsetSec)
  );

  const effFadeIn = Math.min(fadeInSec, totalSec * 0.45);
  const effFadeOut = Math.min(fadeOutSec, totalSec * 0.45);

  if (effFadeIn > 0.01) {
    gainNode.gain.setValueAtTime(0.0001, 0);
    gainNode.gain.linearRampToValueAtTime(volume, effFadeIn);
  } else {
    gainNode.gain.setValueAtTime(volume, 0);
  }

  if (effFadeOut > 0.01) {
    const fadeOutStart = Math.max(effFadeIn, totalSec - effFadeOut);
    gainNode.gain.setValueAtTime(volume, fadeOutStart);
    gainNode.gain.linearRampToValueAtTime(0.0001, totalSec);
  }

  const source = offlineCtx.createBufferSource();
  source.buffer = audioBuffer;
  source.loop = true;
  source.connect(gainNode);
  gainNode.connect(offlineCtx.destination);

  const safeOffset = audioBuffer.duration > 0 ? startOffsetSec % audioBuffer.duration : 0;
  source.start(0, safeOffset);

  return offlineCtx.startRendering();
}

async function exportWithWebCodecs({
  gl,
  scene,
  camera,
  controls,
  norm,
  totalSec,
  width,
  height,
  safeFps,
  resolution,
  prevFar,
  audioBuffer,
  audioOptions,
  onProgress,
  signal,
}) {
  const bitrate = resolveTargetVideoBitrate(resolution, safeFps);
  const videoConfigs = await collectWebCodecsVideoConfigs(width, height, safeFps, bitrate);
  if (videoConfigs.length === 0) return null;

  const targetSampleRate = 48000;
  let audioConfig = null;
  if (audioBuffer) {
    audioConfig = await probeWebCodecsAudioConfig(targetSampleRate, 2);
    if (!audioConfig || !getOfflineAudioContextCtor()) {
      // Do not silently drop user's music; fall back to upgraded MediaRecorder path
      return null;
    }
  }

  if (typeof document === 'undefined') return null;

  const compCanvas = document.createElement('canvas');
  compCanvas.width = width;
  compCanvas.height = height;
  const compCtx = compCanvas.getContext('2d', { alpha: false });
  if (!compCtx) {
    compCanvas.width = 0;
    compCanvas.height = 0;
    return null;
  }

  try {
    // Pre-encode synchronized stereo AAC audio offline so chunks can be interleaved with video
    const encodedAudioChunks = [];
    if (audioConfig && audioBuffer) {
      const rendered = await renderOfflineAudioBuffer(
        audioBuffer,
        totalSec,
        audioOptions,
        targetSampleRate
      );
      if (signal?.aborted) {
        throw createAbortError();
      }
      if (rendered) {
        let audioError = null;
        const defaultDurUs = Math.round((1024 / targetSampleRate) * 1_000_000);
        const audioEncoder = new AudioEncoder({
          output: (chunk, meta) => {
            if (audioError) return;
            try {
              const data = new Uint8Array(chunk.byteLength);
              chunk.copyTo(data);
              encodedAudioChunks.push({
                data,
                type: chunk.type,
                timestamp: chunk.timestamp,
                duration:
                  Number.isFinite(chunk.duration) && chunk.duration >= 0
                    ? chunk.duration
                    : defaultDurUs,
                meta: meta?.decoderConfig ? meta : undefined,
              });
            } catch (err) {
              audioError =
                err instanceof Error ? err : new Error(String(err || 'AudioEncoder output error'));
            }
          },
          error: (err) => {
            if (!audioError) {
              audioError =
                err instanceof Error ? err : new Error(String(err || 'AudioEncoder error'));
            }
          },
        });

        try {
          audioEncoder.configure(audioConfig);

          const ch0 = rendered.getChannelData(0);
          const ch1 = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : ch0;
          const totalSamples = rendered.length;
          const chunkFrames = 1024;

          for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
            if (signal?.aborted) {
              throw createAbortError();
            }
            if (audioError) {
              throw audioError;
            }
            const frames = Math.min(chunkFrames, totalSamples - offset);
            const planar = new Float32Array(frames * 2);
            planar.set(ch0.subarray(offset, offset + frames), 0);
            planar.set(ch1.subarray(offset, offset + frames), frames);

            const audioData = new AudioData({
              format: 'f32-planar',
              sampleRate: targetSampleRate,
              numberOfFrames: frames,
              numberOfChannels: 2,
              timestamp: Math.round((offset / targetSampleRate) * 1_000_000),
              data: planar,
            });
            try {
              audioEncoder.encode(audioData);
            } finally {
              audioData.close();
            }

            while (audioEncoder.encodeQueueSize > 12) {
              if (signal?.aborted) {
                throw createAbortError();
              }
              if (audioError) {
                throw audioError;
              }
              await yieldControl(4);
            }
          }

          if (signal?.aborted) {
            throw createAbortError();
          }
          if (audioError) {
            throw audioError;
          }

          await audioEncoder.flush();
          if (signal?.aborted) {
            throw createAbortError();
          }
          if (audioError) {
            throw audioError;
          }
        } finally {
          try {
            if (audioEncoder.state !== 'closed') {
              audioEncoder.close();
            }
          } catch {
            // Ignore close error
          }
        }
      }
    }

    const totalFrames = Math.max(2, Math.round(totalSec * safeFps));
    const frameDurationUs = Math.round(1_000_000 / safeFps);
    const targetVec = new THREE.Vector3();
    let lastError = null;

    for (const videoConfig of videoConfigs) {
      if (signal?.aborted) {
        throw createAbortError();
      }

      const target = new ArrayBufferTarget();
      const muxerOptions = {
        target,
        video: {
          codec: 'avc',
          width,
          height,
          frameRate: safeFps,
        },
        fastStart: 'in-memory',
        firstTimestampBehavior: 'offset',
      };
      if (encodedAudioChunks.length > 0) {
        muxerOptions.audio = {
          codec: 'aac',
          numberOfChannels: 2,
          sampleRate: targetSampleRate,
        };
      }

      const muxer = new Muxer(muxerOptions);
      let encoderError = null;
      let audioIdx = 0;

      const videoEncoder = new VideoEncoder({
        output: (chunk, meta) => {
          if (encoderError) return;
          try {
            muxer.addVideoChunk(chunk, meta);
            while (
              audioIdx < encodedAudioChunks.length &&
              encodedAudioChunks[audioIdx].timestamp <= chunk.timestamp
            ) {
              const a = encodedAudioChunks[audioIdx];
              muxer.addAudioChunkRaw(a.data, a.type, a.timestamp, a.duration, a.meta);
              audioIdx += 1;
            }
          } catch (err) {
            encoderError =
              err instanceof Error ? err : new Error(String(err || 'Muxer output error'));
          }
        },
        error: (err) => {
          if (!encoderError) {
            encoderError =
              err instanceof Error ? err : new Error(String(err || 'VideoEncoder error'));
          }
        },
      });

      try {
        videoEncoder.configure(videoConfig);

        gl.setPixelRatio(1);
        gl.setSize(width, height, false);
        camera.aspect = width / height;

        let lastReportedPct = -1;

        for (let i = 0; i < totalFrames; i += 1) {
          if (signal?.aborted) {
            throw createAbortError();
          }
          if (encoderError) {
            throw encoderError;
          }

          const tSec = Math.min(totalSec, i / safeFps);
          const timestampUs = Math.round((i * 1_000_000) / safeFps);

          // Re-assert exact native output dimensions synchronously before each render
          if (gl.domElement.width !== width || gl.domElement.height !== height) {
            gl.setPixelRatio(1);
            gl.setSize(width, height, false);
          }

          const pose = evaluateCameraAtTime(norm, tSec);
          camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
          camera.fov = pose.fov;
          camera.aspect = width / height;
          camera.up.set(0, 1, 0);
          targetVec.set(pose.target[0], pose.target[1], pose.target[2]);
          if (controls?.target) {
            controls.target.copy(targetVec);
          }
          camera.lookAt(targetVec);
          const camDist = camera.position.distanceTo(targetVec);
          camera.far = Math.max(prevFar, camDist * 4 + 25);
          camera.updateProjectionMatrix();
          camera.updateMatrixWorld(true);

          gl.render(scene, camera);
          compCtx.drawImage(gl.domElement, 0, 0, width, height);

          const videoFrame = new VideoFrame(compCanvas, {
            timestamp: timestampUs,
            duration: frameDurationUs,
          });
          try {
            videoEncoder.encode(videoFrame, { keyFrame: i % safeFps === 0 });
          } finally {
            videoFrame.close();
          }

          const pct = Math.min(99, Math.round(((i + 1) / totalFrames) * 99));
          if (i === 0 || i === totalFrames - 1 || pct !== lastReportedPct || i % 6 === 5) {
            lastReportedPct = pct;
            onProgress?.({
              pct,
              elapsedSec: tSec,
              totalSec,
              frameIndex: i + 1,
              totalFrames,
              fps: safeFps,
              resolution,
            });
          }

          // Drain encoder queue cleanly & keep UI responsive for progress/cancel
          while (videoEncoder.encodeQueueSize > 4) {
            if (signal?.aborted) {
              throw createAbortError();
            }
            if (encoderError) {
              throw encoderError;
            }
            await yieldControl(4);
          }
          if (i % 4 === 3) {
            await yieldControl(0);
          }
        }

        if (signal?.aborted) {
          throw createAbortError();
        }
        if (encoderError) {
          throw encoderError;
        }

        await videoEncoder.flush();
        if (signal?.aborted) {
          throw createAbortError();
        }
        if (encoderError) {
          throw encoderError;
        }

        while (audioIdx < encodedAudioChunks.length) {
          const a = encodedAudioChunks[audioIdx];
          muxer.addAudioChunkRaw(a.data, a.type, a.timestamp, a.duration, a.meta);
          audioIdx += 1;
        }

        muxer.finalize();
        onProgress?.({
          pct: 100,
          elapsedSec: totalSec,
          totalSec,
          frameIndex: totalFrames,
          totalFrames,
          fps: safeFps,
          resolution,
        });

        const blob = new Blob([target.buffer], { type: 'video/mp4' });
        const url = URL.createObjectURL(blob);

        return {
          blob,
          url,
          extension: 'mp4',
          mimeType: 'video/mp4',
          durationSec: totalSec,
          width,
          height,
          fps: safeFps,
          engine: 'webcodecs',
        };
      } catch (err) {
        if (err?.name === 'AbortError') {
          throw err;
        }
        lastError = err;
      } finally {
        try {
          if (videoEncoder.state !== 'closed') {
            videoEncoder.close();
          }
        } catch {
          // Ignore close error
        }
      }
    }

    if (lastError) {
      throw lastError;
    }
    return null;
  } finally {
    compCanvas.width = 0;
    compCanvas.height = 0;
  }
}

async function exportWithMediaRecorder({
  gl,
  scene,
  camera,
  controls,
  norm,
  totalSec,
  width,
  height,
  safeFps,
  resolution,
  prevFar,
  audioBuffer,
  audioOptions,
  onProgress,
  signal,
}) {
  if (typeof MediaRecorder === 'undefined' || typeof document === 'undefined') {
    throw new Error('เบราว์เซอร์นี้ไม่รองรับการบันทึกวิดีโอ');
  }

  let format = { mimeType: '', extension: 'webm', isMp4: false };
  for (let i = 0; i < VIDEO_FORMAT_CANDIDATES.length; i += 1) {
    const candidate = VIDEO_FORMAT_CANDIDATES[i];
    try {
      if (
        typeof MediaRecorder.isTypeSupported === 'function' &&
        MediaRecorder.isTypeSupported(candidate.mimeType)
      ) {
        format = { ...candidate };
        break;
      }
    } catch {
      // Try next candidate
    }
  }

  const compCanvas = document.createElement('canvas');
  compCanvas.width = width;
  compCanvas.height = height;
  const compCtx = compCanvas.getContext('2d', { alpha: false });
  if (!compCtx) {
    compCanvas.width = 0;
    compCanvas.height = 0;
    throw new Error('ไม่สามารถสร้างแคนวาสสำหรับบันทึกวิดีโอได้');
  }

  let videoStream = null;
  let audioCtx = null;
  let audioDest = null;
  let audioSource = null;
  let combinedStream = null;
  let recorder = null;
  let rafId = null;
  let abortListener = null;

  const targetVec = new THREE.Vector3();

  const renderFrameAt = (elapsedSec) => {
    if (gl.domElement.width !== width || gl.domElement.height !== height) {
      gl.setPixelRatio(1);
      gl.setSize(width, height, false);
    }
    const pose = evaluateCameraAtTime(norm, elapsedSec);
    camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
    camera.fov = pose.fov;
    camera.aspect = width / height;
    camera.up.set(0, 1, 0);
    targetVec.set(pose.target[0], pose.target[1], pose.target[2]);
    if (controls?.target) {
      controls.target.copy(targetVec);
    }
    camera.lookAt(targetVec);
    const camDist = camera.position.distanceTo(targetVec);
    camera.far = Math.max(prevFar, camDist * 4 + 25);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    gl.render(scene, camera);
    compCtx.drawImage(gl.domElement, 0, 0, width, height);
  };

  try {
    gl.setPixelRatio(1);
    gl.setSize(width, height, false);
    camera.aspect = width / height;

    renderFrameAt(0);

    videoStream = compCanvas.captureStream(safeFps);
    const tracks = [...videoStream.getVideoTracks()];

    let safeAudioOffset = 0;
    if (audioBuffer) {
      const AudioCtx = getAudioContextCtor();
      if (AudioCtx) {
        audioCtx = new AudioCtx();
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume();
        }
        audioDest = audioCtx.createMediaStreamDestination();
        const gainNode = audioCtx.createGain();

        const volume = THREE.MathUtils.clamp(
          audioOptions.volume == null ? 0.85 : Number(audioOptions.volume),
          0,
          1
        );
        const fadeInSec = Math.max(
          0,
          audioOptions.fadeInSec == null ? 0.8 : Number(audioOptions.fadeInSec)
        );
        const fadeOutSec = Math.max(
          0,
          audioOptions.fadeOutSec == null ? 1.2 : Number(audioOptions.fadeOutSec)
        );
        const startOffsetSec = Math.max(
          0,
          audioOptions.startOffsetSec == null ? 0 : Number(audioOptions.startOffsetSec)
        );

        const effFadeIn = Math.min(fadeInSec, totalSec * 0.45);
        const effFadeOut = Math.min(fadeOutSec, totalSec * 0.45);
        const now = audioCtx.currentTime;

        if (effFadeIn > 0.01) {
          gainNode.gain.setValueAtTime(0.0001, now);
          gainNode.gain.linearRampToValueAtTime(volume, now + effFadeIn);
        } else {
          gainNode.gain.setValueAtTime(volume, now);
        }

        if (effFadeOut > 0.01) {
          const fadeOutStart = now + Math.max(effFadeIn, totalSec - effFadeOut);
          gainNode.gain.setValueAtTime(volume, fadeOutStart);
          gainNode.gain.linearRampToValueAtTime(0.0001, now + totalSec);
        }

        audioSource = audioCtx.createBufferSource();
        audioSource.buffer = audioBuffer;
        audioSource.loop = true;
        audioSource.connect(gainNode);
        gainNode.connect(audioDest);

        safeAudioOffset =
          audioBuffer.duration > 0 ? startOffsetSec % audioBuffer.duration : 0;

        tracks.push(...audioDest.stream.getAudioTracks());
      }
    }

    combinedStream = new MediaStream(tracks);

    const recorderOptions = {
      videoBitsPerSecond: resolveTargetVideoBitrate(resolution, safeFps),
    };
    if (audioBuffer) {
      recorderOptions.audioBitsPerSecond = 192_000;
    }
    if (format.mimeType) {
      recorderOptions.mimeType = format.mimeType;
    }

    recorder = new MediaRecorder(combinedStream, recorderOptions);
    const chunks = [];
    recorder.ondataavailable = (event) => {
      if (event?.data && event.data.size > 0) {
        chunks.push(event.data);
      }
    };

    const stopPromise = new Promise((resolve, reject) => {
      recorder.onstop = () => resolve();
      recorder.onerror = (event) => {
        reject(event?.error || new Error('เกิดข้อผิดพลาดระหว่างบันทึกวิดีโอ'));
      };
    });

    recorder.start(250);
    if (audioSource) {
      audioSource.start(0, safeAudioOffset);
    }

    await new Promise((resolve, reject) => {
      const startPerfMs = performance.now();
      let settled = false;

      const finishAbort = () => {
        if (settled) return;
        settled = true;
        if (rafId != null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        try {
          if (recorder && recorder.state !== 'inactive') {
            recorder.stop();
          }
        } catch {
          // Ignore stop race during abort
        }
        reject(createAbortError());
      };

      if (signal) {
        if (signal.aborted) {
          finishAbort();
          return;
        }
        abortListener = finishAbort;
        signal.addEventListener('abort', abortListener, { once: true });
      }

      const tick = (nowMs) => {
        if (settled) return;
        if (signal?.aborted) {
          finishAbort();
          return;
        }

        const elapsedSec = Math.min(totalSec, Math.max(0, (nowMs - startPerfMs) / 1000));
        try {
          renderFrameAt(elapsedSec);
        } catch (err) {
          settled = true;
          reject(err);
          return;
        }

        const pct = Math.min(100, Math.round((elapsedSec / Math.max(0.01, totalSec)) * 100));
        onProgress?.({ pct, elapsedSec, totalSec, fps: safeFps, resolution });

        if (elapsedSec >= totalSec) {
          settled = true;
          resolve();
          return;
        }

        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
    });

    if (audioSource) {
      try {
        audioSource.stop();
      } catch {
        // Already stopped
      }
    }

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    await stopPromise;

    const resolvedMime = format.mimeType || recorder.mimeType || 'video/webm';
    const blob = new Blob(chunks, { type: resolvedMime });
    const url = URL.createObjectURL(blob);

    return {
      blob,
      url,
      extension: format.extension,
      mimeType: blob.type || resolvedMime,
      durationSec: totalSec,
      width,
      height,
      fps: safeFps,
      engine: 'mediarecorder',
    };
  } finally {
    if (rafId != null) {
      cancelAnimationFrame(rafId);
    }
    if (signal && abortListener) {
      signal.removeEventListener('abort', abortListener);
    }
    if (audioSource) {
      try {
        audioSource.stop();
        audioSource.disconnect();
      } catch {
        // Ignore cleanup errors
      }
    }
    for (const stream of [videoStream, audioDest?.stream, combinedStream]) {
      if (!stream) continue;
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
    }
    if (audioCtx) {
      try {
        await audioCtx.close();
      } catch {
        // Ignore close errors
      }
    }
    compCanvas.width = 0;
    compCanvas.height = 0;
  }
}

/**
 * Records a synchronized 3D keyframe camera animation (with optional background audio & fades)
 * to crisp high-bitrate MP4 (offline WebCodecs 60fps preferred, MediaRecorder fallback),
 * always restoring WebGL renderer, camera, controls, and studio guides.
 */
export async function exportKeyframeVideo({
  gl,
  scene,
  camera,
  controls = null,
  setFrameloop = null,
  keyframes = [],
  aspectId = '16:9',
  resolution = '1080p',
  fps = 60,
  audioBuffer = null,
  audioOptions = {},
  onProgress,
  signal,
} = {}) {
  if (!gl || !scene || !camera) {
    throw new Error('exportKeyframeVideo requires gl, scene, and camera');
  }

  const norm = normalizeKeyframes(keyframes);
  if (norm.length < 2) {
    throw new Error('ต้องมีอย่างน้อย 2 คีย์เฟรมสำหรับการบันทึกวิดีโอ');
  }

  if (signal?.aborted) {
    throw createAbortError();
  }

  const safeFps = THREE.MathUtils.clamp(Math.round(Number(fps) || 60), 15, 60);
  const totalSec = getTimelineDurationSec(norm);
  const { width, height } = resolveEvenVideoDimensions(gl, aspectId, resolution);

  // Snapshot original renderer, camera, controls, and studio guide visibility
  const prevSize = new THREE.Vector2();
  gl.getSize(prevSize);
  const prevPixelRatio = gl.getPixelRatio();
  const prevAspect = camera.aspect;
  const prevFov = camera.fov;
  const prevPos = camera.position.clone();
  const prevQuat = camera.quaternion.clone();
  const prevUp = camera.up.clone();
  const prevNear = camera.near;
  const prevFar = camera.far;
  const prevControlTarget = controls?.target ? controls.target.clone() : null;
  const prevControlEnabled =
    controls && typeof controls.enabled === 'boolean' ? controls.enabled : null;
  const prevControlDamping =
    controls && typeof controls.enableDamping === 'boolean' ? controls.enableDamping : null;

  const hiddenHelpers = [];
  scene.traverse((obj) => {
    if (obj && HIDDEN_GUIDE_NAMES.has(obj.name)) {
      hiddenHelpers.push({ obj, visible: obj.visible });
      obj.visible = false;
    }
  });

  if (typeof setFrameloop === 'function') {
    setFrameloop('never');
  }
  if (gl.shadowMap) gl.shadowMap.needsUpdate = true;
  if (controls && typeof controls.enabled === 'boolean') {
    controls.enabled = false;
  }
  if (controls && typeof controls.enableDamping === 'boolean') {
    controls.enableDamping = false;
  }

  const commonParams = {
    gl,
    scene,
    camera,
    controls,
    norm,
    totalSec,
    width,
    height,
    safeFps,
    resolution,
    prevFar,
    audioBuffer,
    audioOptions,
    onProgress,
    signal,
  };

  try {
    // Primary: Offline frame-accurate WebCodecs MP4 (zero dropped frames, High Profile 24 Mbps)
    if (typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined') {
      try {
        const wcResult = await exportWithWebCodecs(commonParams);
        if (wcResult) {
          return wcResult;
        }
      } catch (err) {
        if (err?.name === 'AbortError') {
          throw err;
        }
        // Gracefully fall back to upgraded High-Profile MediaRecorder if hardware/WebCodecs fails
      }
    }

    return await exportWithMediaRecorder(commonParams);
  } finally {
    for (const entry of hiddenHelpers) {
      entry.obj.visible = entry.visible;
    }

    camera.position.copy(prevPos);
    camera.quaternion.copy(prevQuat);
    camera.up.copy(prevUp);
    camera.aspect = prevAspect;
    camera.fov = prevFov;
    camera.near = prevNear;
    camera.far = prevFar;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    if (controls) {
      if (prevControlTarget && controls.target) {
        controls.target.copy(prevControlTarget);
      }
      if (prevControlDamping !== null) {
        controls.enableDamping = prevControlDamping;
      }
      if (prevControlEnabled !== null) {
        controls.enabled = prevControlEnabled;
      }
      if (typeof controls.update === 'function') {
        controls.update();
      }
    }

    gl.setPixelRatio(prevPixelRatio);
    gl.setSize(prevSize.x, prevSize.y, false);
    try {
      if (gl.shadowMap) gl.shadowMap.needsUpdate = true;
      gl.render(scene, camera);
    } catch {
      // Avoid masking original error if WebGL context was lost
    }
    if (typeof setFrameloop === 'function') {
      setFrameloop('demand');
    }
  }
}
