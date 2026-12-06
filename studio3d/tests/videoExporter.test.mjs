import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  VIDEO_FORMAT_CANDIDATES,
  WEBCODECS_AVC_CANDIDATES,
  WEBCODECS_HW_MODES,
  resolveTargetVideoBitrate,
} from '../src/engine/videoExporter.js';

describe('videoExporter (High-Profile 60fps MP4 Encoding Config)', () => {
  it('prioritizes H.264 High Profile Level 4.2 / 5.0 ahead of Baseline in both WebCodecs and MediaRecorder candidates', () => {
    assert.equal(WEBCODECS_AVC_CANDIDATES[0], 'avc1.64002A');
    assert.equal(WEBCODECS_AVC_CANDIDATES[1], 'avc1.640032');
    assert.ok(!WEBCODECS_AVC_CANDIDATES.includes('avc1.42E01E'));

    assert.ok(VIDEO_FORMAT_CANDIDATES[0].mimeType.includes('avc1.64002A'));
    assert.ok(VIDEO_FORMAT_CANDIDATES[1].mimeType.includes('avc1.640032'));
    assert.equal(VIDEO_FORMAT_CANDIDATES[0].extension, 'mp4');
  });

  it('allocates high cinema bitrates for 1080p/720p at 60fps and 30fps', () => {
    assert.equal(resolveTargetVideoBitrate('1080p', 60), 20_000_000);
    assert.equal(resolveTargetVideoBitrate('1080p', 30), 14_000_000);
    assert.equal(resolveTargetVideoBitrate('720p', 60), 12_000_000);
    assert.equal(resolveTargetVideoBitrate('720p', 30), 8_000_000);
  });

  it('prefers software H.264 WebCodecs encoding first with no-preference and hardware fallbacks', () => {
    assert.equal(WEBCODECS_HW_MODES[0], 'prefer-software');
    assert.deepEqual(WEBCODECS_HW_MODES, ['prefer-software', 'no-preference', 'prefer-hardware']);
  });
});
