/**
 * AudioAnalyzer — Web Audio API 기반 동영상 음성 추출 및 대사(발화) 구간 분석 모듈
 *
 * 1) 동영상 파일의 오디오 트랙을 decodeAudioData로 디코딩
 * 2) OfflineAudioContext + 대역 통과 필터(250Hz ~ 3500Hz)로 사람 목소리 주파수 대역 강조
 * 3) 프레임별 RMS(dB) 에너지 프로파일과 파형 피크(waveform peaks) 생성
 * 4) 임계값(dB), 최소 대사 길이, 최소 무음 간격을 기준으로 대사 구간(start, end, duration) 검출
 */
(function (global) {
  'use strict';

  const FRAME_MS = 20; // 20ms 프레임 단위로 에너지 측정
  const MIN_WAVEFORM_BINS = 1600; // 기본 파형 해상도
  const MAX_WAVEFORM_BINS = 24000; // 확대 시 선명한 최대 파형 해상도
  const BINS_PER_SEC = 60; // 초당 60개 피크 (최대 20x 확대에서도 선명)
  const PAD_SEC = 0.06; // 대사 앞뒤 자음 잘림 방지 여백 (60ms)

  class AudioAnalyzer {
    constructor() {
      this.duration = 0;
      this.frameDuration = FRAME_MS / 1000;
      this.frameDb = null; // Float32Array: 각 프레임의 dB 값
      this.waveformPeaks = null; // Float32Array: 시각화용 0..1 피크 배열
      this.noiseFloorDb = -60;
    }

    /**
     * 동영상/오디오 File을 디코딩하고 음성 에너지 프로파일을 생성합니다.
     * @param {File} file
     * @param {(progressText: string) => void} onProgress
     */
    async analyzeFile(file, onProgress) {
      const report = typeof onProgress === 'function' ? onProgress : () => {};

      report('오디오 데이터 읽는 중...');
      const arrayBuffer = await file.arrayBuffer();

      report('오디오 트랙 디코딩 중...');
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) {
        throw new Error('이 브라우저는 Web Audio API를 지원하지 않습니다.');
      }

      const audioCtx = new AudioCtx();
      let decodedBuffer;
      try {
        decodedBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
      } finally {
        await audioCtx.close().catch(() => {});
      }

      this.duration = decodedBuffer.duration;
      const sampleRate = decodedBuffer.sampleRate;
      const length = decodedBuffer.length;

      // 1. 원본 모노 믹스다운으로 고해상도 파형 피크 추출 (확대 시 선명하게 표시)
      report('음성 파형 생성 중...');
      const rawMono = this._mixToMono(decodedBuffer);
      const binCount = Math.max(
        MIN_WAVEFORM_BINS,
        Math.min(MAX_WAVEFORM_BINS, Math.round(this.duration * BINS_PER_SEC))
      );
      this.waveformPeaks = this._extractPeaks(rawMono, binCount);

      // 2. 사람 목소리 대역(250Hz ~ 3500Hz) 대역 통과 필터 적용
      report('사람 목소리 대역 필터링 중...');
      let voiceMono = rawMono;
      try {
        const offlineCtx = new OfflineAudioContext(1, length, sampleRate);
        const monoBuf = offlineCtx.createBuffer(1, length, sampleRate);
        monoBuf.copyToChannel(rawMono, 0);

        const source = offlineCtx.createBufferSource();
        source.buffer = monoBuf;

        const highpass = offlineCtx.createBiquadFilter();
        highpass.type = 'highpass';
        highpass.frequency.value = 250;

        const lowpass = offlineCtx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.value = 3500;

        source.connect(highpass);
        highpass.connect(lowpass);
        lowpass.connect(offlineCtx.destination);
        source.start(0);

        const filtered = await offlineCtx.startRendering();
        voiceMono = filtered.getChannelData(0);
      } catch (err) {
        // OfflineAudioContext 실패 시 원본 모노 신호 사용
        console.warn('Voice band-pass filter fallback:', err);
      }

      // 3. 20ms 프레임 단위 RMS 에너지(dB) 계산
      report('대사 구간 에너지 계산 중...');
      const samplesPerFrame = Math.max(1, Math.floor((sampleRate * FRAME_MS) / 1000));
      const frameCount = Math.ceil(voiceMono.length / samplesPerFrame);
      const frameDb = new Float32Array(frameCount);

      for (let f = 0; f < frameCount; f++) {
        const startIdx = f * samplesPerFrame;
        const endIdx = Math.min(voiceMono.length, startIdx + samplesPerFrame);
        let sumSq = 0;
        for (let i = startIdx; i < endIdx; i++) {
          const s = voiceMono[i];
          sumSq += s * s;
        }
        const rms = Math.sqrt(sumSq / Math.max(1, endIdx - startIdx));
        frameDb[f] = rms > 1e-6 ? 20 * Math.log10(rms) : -100;
      }

      this.frameDb = frameDb;
      this.frameDuration = samplesPerFrame / sampleRate;
      this.noiseFloorDb = this._estimateNoiseFloor(frameDb);

      return {
        duration: this.duration,
        waveformPeaks: this.waveformPeaks,
        noiseFloorDb: this.noiseFloorDb,
        suggestedThresholdDb: this.getSuggestedThresholdDb()
      };
    }

    /**
     * 추정된 배경 소음(noise floor)을 기반으로 적절한 초기 임계값(dB) 추천
     */
    getSuggestedThresholdDb() {
      // 배경 잡음이 아주 조용하면(-70dB 이하) 기본 -35dB, 잡음이 있으면 +10dB 여유
      const suggested = Math.round(Math.max(-45, Math.min(-18, this.noiseFloorDb + 12)));
      return suggested;
    }

    /**
     * 캐시된 프레임 에너지(frameDb)를 사용하여 즉시 대사 구간 목록을 계산합니다.
     * @param {{ thresholdDb: number, minSpeechSec: number, minSilenceSec: number }} options
     * @returns {Array<{ id: number, start: number, end: number, duration: number }>}
     */
    detectSpeechSegments(options) {
      if (!this.frameDb || this.frameDb.length === 0) return [];

      const thresholdDb = options.thresholdDb ?? -32;
      const minSpeechSec = options.minSpeechSec ?? 0.25;
      const minSilenceSec = options.minSilenceSec ?? 0.35;

      const frameDur = this.frameDuration;
      const frameCount = this.frameDb.length;
      const minSilenceFrames = Math.max(1, Math.round(minSilenceSec / frameDur));

      // 1단계: 임계값 초과 프레임을 활성(voice)으로 마킹
      const isVoice = new Uint8Array(frameCount);
      for (let i = 0; i < frameCount; i++) {
        if (this.frameDb[i] >= thresholdDb) {
          isVoice[i] = 1;
        }
      }

      // 2단계: 짧은 무음(minSilenceFrames 미만)은 하나의 대사로 병합 (Closing)
      let i = 0;
      while (i < frameCount) {
        if (isVoice[i] === 0) {
          const gapStart = i;
          while (i < frameCount && isVoice[i] === 0) i++;
          const gapEnd = i;
          const gapLen = gapEnd - gapStart;
          if (gapStart > 0 && gapEnd < frameCount && gapLen < minSilenceFrames) {
            for (let k = gapStart; k < gapEnd; k++) {
              isVoice[k] = 1;
            }
          }
        } else {
          i++;
        }
      }

      // 3단계: 연속된 활성 구간을 시간(초) 단위로 추출 + 최소 길이 필터 + 앞뒤 여백 적용
      const rawSegments = [];
      let segStart = -1;
      for (let f = 0; f <= frameCount; f++) {
        const active = f < frameCount ? isVoice[f] === 1 : false;
        if (active && segStart === -1) {
          segStart = f;
        } else if (!active && segStart !== -1) {
          const startSec = segStart * frameDur;
          const endSec = Math.min(this.duration, f * frameDur);
          if (endSec - startSec >= minSpeechSec) {
            rawSegments.push({
              start: Math.max(0, startSec - PAD_SEC),
              end: Math.min(this.duration, endSec + PAD_SEC)
            });
          }
          segStart = -1;
        }
      }

      // 4단계: 여백 추가로 인해 겹치게 된 인접 구간 병합
      const merged = [];
      for (const seg of rawSegments) {
        if (merged.length > 0 && seg.start <= merged[merged.length - 1].end) {
          merged[merged.length - 1].end = Math.max(merged[merged.length - 1].end, seg.end);
        } else {
          merged.push({ ...seg });
        }
      }

      return merged.map((seg, idx) => ({
        id: idx + 1,
        start: Number(seg.start.toFixed(3)),
        end: Number(seg.end.toFixed(3)),
        duration: Number((seg.end - seg.start).toFixed(3))
      }));
    }

    _mixToMono(audioBuffer) {
      const channels = audioBuffer.numberOfChannels;
      const length = audioBuffer.length;
      if (channels === 1) {
        return new Float32Array(audioBuffer.getChannelData(0));
      }
      const mono = new Float32Array(length);
      for (let c = 0; c < channels; c++) {
        const data = audioBuffer.getChannelData(c);
        for (let i = 0; i < length; i++) {
          mono[i] += data[i] / channels;
        }
      }
      return mono;
    }

    _extractPeaks(mono, binCount) {
      const peaks = new Float32Array(binCount);
      const step = Math.max(1, Math.floor(mono.length / binCount));
      let maxPeak = 0.001;
      for (let b = 0; b < binCount; b++) {
        const start = b * step;
        const end = Math.min(mono.length, start + step);
        let peak = 0;
        for (let i = start; i < end; i++) {
          const v = Math.abs(mono[i]);
          if (v > peak) peak = v;
        }
        peaks[b] = peak;
        if (peak > maxPeak) maxPeak = peak;
      }
      // 정규화
      for (let b = 0; b < binCount; b++) {
        peaks[b] = peaks[b] / maxPeak;
      }
      return peaks;
    }

    _estimateNoiseFloor(frameDb) {
      // 유효한 프레임(-95dB 이상) 중 하위 20% 값을 배경 잡음으로 추정
      const sampleStep = Math.max(1, Math.floor(frameDb.length / 2000));
      const samples = [];
      for (let i = 0; i < frameDb.length; i += sampleStep) {
        if (frameDb[i] > -95) samples.push(frameDb[i]);
      }
      if (samples.length === 0) return -60;
      samples.sort((a, b) => a - b);
      const idx = Math.floor(samples.length * 0.2);
      return samples[idx];
    }
  }

  global.AudioAnalyzer = AudioAnalyzer;
})(window);
