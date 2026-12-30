/**
 * AutoTime — 동영상 재생·정지 시간 자동 기록 및 음성 대사 구간 분석 웹앱
 */
(function () {
  'use strict';

  // DOM Elements
  const video = document.getElementById('videoPlayer');
  const videoFileInput = document.getElementById('videoFileInput');
  const newProjectBtn = document.getElementById('newProjectBtn');
  const saveProjectBtn = document.getElementById('saveProjectBtn');
  const projectFileInput = document.getElementById('projectFileInput');
  const saveStatusBadge = document.getElementById('saveStatusBadge');
  const dropZone = document.getElementById('dropZone');
  const emptyOverlay = document.getElementById('emptyOverlay');
  const fileMeta = document.getElementById('fileMeta');

  const playPauseBtn = document.getElementById('playPauseBtn');
  const playPauseIcon = document.getElementById('playPauseIcon');
  const playPauseLabel = document.getElementById('playPauseLabel');
  const stepBackBtn = document.getElementById('stepBackBtn');
  const stepFwdBtn = document.getElementById('stepFwdBtn');
  const fineBackBtn = document.getElementById('fineBackBtn');
  const fineFwdBtn = document.getElementById('fineFwdBtn');
  const playbackRateSelect = document.getElementById('playbackRateSelect');
  const autoRecordToggle = document.getElementById('autoRecordToggle');

  const currentTimeDisplay = document.getElementById('currentTimeDisplay');
  const totalDurationDisplay = document.getElementById('totalDurationDisplay');
  const segmentPlayBadge = document.getElementById('segmentPlayBadge');
  const segmentPlayText = document.getElementById('segmentPlayText');

  // Waveform & Analysis Controls
  const waveformWrap = document.getElementById('waveformWrap');
  const waveformCanvas = document.getElementById('waveformCanvas');
  const waveformTooltip = document.getElementById('waveformTooltip');
  const analysisStatus = document.getElementById('analysisStatus');

  const zoomOutBtn = document.getElementById('zoomOutBtn');
  const zoomInBtn = document.getElementById('zoomInBtn');
  const zoomSlider = document.getElementById('zoomSlider');
  const zoomLabel = document.getElementById('zoomLabel');
  const zoomResetBtn = document.getElementById('zoomResetBtn');
  const followPlayheadToggle = document.getElementById('followPlayheadToggle');
  const waveformScrollRow = document.getElementById('waveformScrollRow');
  const waveformScrollSlider = document.getElementById('waveformScrollSlider');
  const viewRangeStart = document.getElementById('viewRangeStart');
  const viewRangeEnd = document.getElementById('viewRangeEnd');

  const thresholdSlider = document.getElementById('thresholdSlider');
  const thresholdVal = document.getElementById('thresholdVal');
  const minSpeechSlider = document.getElementById('minSpeechSlider');
  const minSpeechVal = document.getElementById('minSpeechVal');
  const minSilenceSlider = document.getElementById('minSilenceSlider');
  const minSilenceVal = document.getElementById('minSilenceVal');
  const reanalyzeBtn = document.getElementById('reanalyzeBtn');

  // Live Timer Card (Right Side)
  const liveTimerCard = document.getElementById('liveTimerCard');
  const liveStatusPill = document.getElementById('liveStatusPill');
  const liveHint = document.getElementById('liveHint');
  const liveDurationSec = document.getElementById('liveDurationSec');
  const liveDurationFormatted = document.getElementById('liveDurationFormatted');
  const liveStartTime = document.getElementById('liveStartTime');
  const liveEndTime = document.getElementById('liveEndTime');

  // Tabs & Lists
  const tabRecords = document.getElementById('tabRecords');
  const tabSpeech = document.getElementById('tabSpeech');
  const panelRecords = document.getElementById('panelRecords');
  const panelSpeech = document.getElementById('panelSpeech');

  const recordCountBadge = document.getElementById('recordCountBadge');
  const speechCountBadge = document.getElementById('speechCountBadge');
  const recordsSummary = document.getElementById('recordsSummary');
  const speechSummary = document.getElementById('speechSummary');
  const recordList = document.getElementById('recordList');
  const speechList = document.getElementById('speechList');

  const exportCsvBtn = document.getElementById('exportCsvBtn');
  const exportSrtBtn = document.getElementById('exportSrtBtn');
  const copyRecordsBtn = document.getElementById('copyRecordsBtn');
  const clearRecordsBtn = document.getElementById('clearRecordsBtn');
  const selectAllRecordsCheckbox = document.getElementById('selectAllRecordsCheckbox');
  const selectedRecordsCount = document.getElementById('selectedRecordsCount');
  const mergeRecordsBtn = document.getElementById('mergeRecordsBtn');
  const deleteSelectedRecordsBtn = document.getElementById('deleteSelectedRecordsBtn');
  const undoRecordsBtn = document.getElementById('undoRecordsBtn');

  const importAllSpeechBtn = document.getElementById('importAllSpeechBtn');
  const exportSpeechCsvBtn = document.getElementById('exportSpeechCsvBtn');
  const exportSpeechSrtBtn = document.getElementById('exportSpeechSrtBtn');
  const selectAllSpeechCheckbox = document.getElementById('selectAllSpeechCheckbox');
  const selectedSpeechCount = document.getElementById('selectedSpeechCount');
  const mergeSpeechBtn = document.getElementById('mergeSpeechBtn');
  const deleteSelectedSpeechBtn = document.getElementById('deleteSelectedSpeechBtn');
  const undoSpeechBtn = document.getElementById('undoSpeechBtn');

  const toastEl = document.getElementById('toast');

  // App State
  const analyzer = new window.AudioAnalyzer();
  let currentFile = null;
  let currentObjectUrl = null;
  let isVideoLoaded = false;

  // Play -> Stop tracking state
  let playStartTime = null; // 재생 시작 시점(초)
  let activeSegmentPlayback = null; // { type: 'record'|'speech', id, start, end }
  let records = []; // { id, start, end, duration, note }
  let selectedRecordIds = new Set();
  let editingRecordId = null;
  let recordsUndoStack = [];
  let speechSegments = []; // { id, start, end, duration }
  let selectedSpeechIds = new Set();
  let editingSpeechId = null;
  let speechUndoStack = [];
  let nextRecordId = 1;
  let rafId = null;
  let toastTimer = null;
  let autoSaveTimer = null;
  let loadedProjectBeforeVideo = false; // 동영상을 열기 전에 JSON 프로젝트를 먼저 불러온 경우 보존
  let importedProjectMeta = null; // { videoName }

  // Waveform Zoom & Pan State
  let waveformZoom = 1; // 1x ~ 20x
  let waveformViewStart = 0; // 현재 화면 왼쪽 끝 시간(초)
  let isDraggingWaveform = false;
  let dragStartX = 0;
  let dragStartViewStart = 0;
  let dragDidMove = false;

  /* =========================================================
   * Formatting Utilities
   * ========================================================= */
  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    const hours = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const secs = Math.floor(sec % 60);
    const ms = Math.round((sec - Math.floor(sec)) * 1000);

    const mm = String(mins).padStart(2, '0');
    const ss = String(secs).padStart(2, '0');
    const mmm = String(ms === 1000 ? 999 : ms).padStart(3, '0');

    if (hours > 0) {
      return `${String(hours).padStart(2, '0')}:${mm}:${ss}.${mmm}`;
    }
    return `${mm}:${ss}.${mmm}`;
  }

  function formatSrtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    const hours = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const secs = Math.floor(sec % 60);
    const ms = Math.min(999, Math.round((sec - Math.floor(sec)) * 1000));
    return (
      String(hours).padStart(2, '0') + ':' +
      String(mins).padStart(2, '0') + ':' +
      String(secs).padStart(2, '0') + ',' +
      String(ms).padStart(3, '0')
    );
  }

  function formatSec(sec) {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    return `${sec.toFixed(2)}초`;
  }

  /**
   * "HH:MM:SS.mmm", "MM:SS.mmm", "SS.mmm" 또는 숫자(초) 문자열을 초(number)로 변환
   */
  function parseTimeInput(raw) {
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
    const str = String(raw || '').trim().replace(',', '.').replace(/초$/, '');
    if (!str) return NaN;
    if (/^\d+(\.\d+)?$/.test(str)) {
      return parseFloat(str);
    }
    const parts = str.split(':');
    if (parts.length === 2) {
      const m = Number(parts[0]);
      const s = Number(parts[1]);
      if (Number.isFinite(m) && Number.isFinite(s) && m >= 0 && s >= 0) {
        return m * 60 + s;
      }
    } else if (parts.length === 3) {
      const h = Number(parts[0]);
      const m = Number(parts[1]);
      const s = Number(parts[2]);
      if (Number.isFinite(h) && Number.isFinite(m) && Number.isFinite(s) && h >= 0 && m >= 0 && s >= 0) {
        return h * 3600 + m * 60 + s;
      }
    }
    return NaN;
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.add('hidden');
    }, 2400);
  }

  /* =========================================================
   * Project Persistence (Auto-Save to localStorage + JSON Save/Load)
   * ========================================================= */
  const STORAGE_PREFIX = 'autotime_project_v1::';

  function getStorageKey(file) {
    if (!file) return null;
    return `${STORAGE_PREFIX}${file.name}::${file.size}`;
  }

  function buildProjectData() {
    return {
      app: 'AutoTime',
      version: 1,
      savedAt: new Date().toISOString(),
      videoName: currentFile ? currentFile.name : (importedProjectMeta ? importedProjectMeta.videoName : ''),
      videoSize: currentFile ? currentFile.size : 0,
      videoDuration: Number((video.duration || analyzer.duration || 0).toFixed(3)),
      analysisSettings: {
        thresholdDb: Number(thresholdSlider.value),
        minSpeechSec: Number(minSpeechSlider.value),
        minSilenceSec: Number(minSilenceSlider.value)
      },
      nextRecordId,
      records: records.map((r) => ({
        id: r.id,
        start: r.start,
        end: r.end,
        duration: r.duration,
        note: r.note || ''
      })),
      speechSegments: speechSegments.map((s) => ({
        id: s.id,
        start: s.start,
        end: s.end,
        duration: s.duration,
        label: s.label || ''
      }))
    };
  }

  function updateSaveProjectButtonState() {
    const canSave = Boolean(currentFile) || records.length > 0 || speechSegments.length > 0;
    saveProjectBtn.disabled = !canSave;
  }

  function showSaveBadge(text) {
    saveStatusBadge.textContent = text;
    saveStatusBadge.classList.remove('hidden');
  }

  function saveProjectToLocalStorage() {
    updateSaveProjectButtonState();
    const key = getStorageKey(currentFile);
    if (!key) return;
    try {
      const payload = buildProjectData();
      window.localStorage.setItem(key, JSON.stringify(payload));
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      showSaveBadge(`자동 저장됨 ${hh}:${mm}`);
    } catch (err) {
      console.warn('localStorage auto-save failed:', err);
    }
  }

  function scheduleAutoSave() {
    updateSaveProjectButtonState();
    clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(saveProjectToLocalStorage, 250);
  }

  function readProjectFromLocalStorage(file) {
    const key = getStorageKey(file);
    if (!key) return null;
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || (!Array.isArray(parsed.records) && !Array.isArray(parsed.speechSegments))) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  function applyProjectData(data) {
    if (!data || typeof data !== 'object') return false;

    const restoredRecords = Array.isArray(data.records)
      ? data.records
          .filter((r) => Number.isFinite(Number(r.start)) && Number.isFinite(Number(r.end)) && Number(r.end) > Number(r.start))
          .map((r, idx) => {
            const start = Number(Number(r.start).toFixed(3));
            const end = Number(Number(r.end).toFixed(3));
            return {
              id: Number.isFinite(Number(r.id)) ? Number(r.id) : idx + 1,
              start,
              end,
              duration: Number((end - start).toFixed(3)),
              note: String(r.note || '')
            };
          })
      : [];

    const restoredSpeech = Array.isArray(data.speechSegments)
      ? data.speechSegments
          .filter((s) => Number.isFinite(Number(s.start)) && Number.isFinite(Number(s.end)) && Number(s.end) > Number(s.start))
          .map((s, idx) => {
            const start = Number(Number(s.start).toFixed(3));
            const end = Number(Number(s.end).toFixed(3));
            return {
              id: idx + 1,
              start,
              end,
              duration: Number((end - start).toFixed(3)),
              label: String(s.label || '')
            };
          })
      : [];

    records = restoredRecords;
    speechSegments = restoredSpeech;
    normalizeSpeechSegments();

    const maxRecId = records.reduce((m, r) => Math.max(m, r.id), 0);
    nextRecordId = Math.max(maxRecId + 1, Number(data.nextRecordId) || 1);

    if (data.analysisSettings) {
      if (Number.isFinite(Number(data.analysisSettings.thresholdDb))) {
        thresholdSlider.value = Number(data.analysisSettings.thresholdDb);
      }
      if (Number.isFinite(Number(data.analysisSettings.minSpeechSec))) {
        minSpeechSlider.value = Number(data.analysisSettings.minSpeechSec);
      }
      if (Number.isFinite(Number(data.analysisSettings.minSilenceSec))) {
        minSilenceSlider.value = Number(data.analysisSettings.minSilenceSec);
      }
      updateSliderLabels();
    }

    selectedRecordIds.clear();
    editingRecordId = null;
    recordsUndoStack = [];
    selectedSpeechIds.clear();
    editingSpeechId = null;
    speechUndoStack = [];

    renderRecords();
    renderSpeechSegments();
    drawWaveform();
    updateSaveProjectButtonState();
    return true;
  }

  /* =========================================================
   * File Loading & Audio Analysis
   * ========================================================= */
  function handleFileSelected(file) {
    if (!file) return;

    // 다른 동영상으로 전환하기 전에 현재 작업 내용을 즉시 자동 저장
    if (currentFile && (records.length > 0 || speechSegments.length > 0)) {
      clearTimeout(autoSaveTimer);
      saveProjectToLocalStorage();
    }

    if (currentObjectUrl) {
      URL.revokeObjectURL(currentObjectUrl);
    }

    currentFile = file;
    currentObjectUrl = URL.createObjectURL(file);
    video.src = currentObjectUrl;
    video.load();

    playStartTime = null;
    activeSegmentPlayback = null;
    hideSegmentPlayBadge();
    resetWaveformZoom();

    emptyOverlay.classList.add('hidden');
    fileMeta.textContent = `${file.name} (${(file.size / (1024 * 1024)).toFixed(1)} MB)`;
    fileMeta.title = file.name;

    resetLiveTimer();

    // 1) 동영상을 열기 전에 사용자가 JSON 프로젝트를 먼저 불러왔다면 그 내용을 유지
    let preserveSpeechOnAnalyze = false;
    if (loadedProjectBeforeVideo) {
      loadedProjectBeforeVideo = false;
      preserveSpeechOnAnalyze = speechSegments.length > 0;
      renderRecords();
      renderSpeechSegments();
      saveProjectToLocalStorage();
      showToast('불러온 프로젝트와 동영상을 연결했습니다.');
    } else {
      // 2) 브라우저에 이 동영상의 이전 자동 저장 내역이 있는지 확인
      const saved = readProjectFromLocalStorage(file);
      if (saved && (saved.records.length > 0 || saved.speechSegments.length > 0)) {
        applyProjectData(saved);
        preserveSpeechOnAnalyze = saved.speechSegments.length > 0;
        showSaveBadge('이전 작업 복원됨');
        showToast(`이전 편집 내용(기록 ${records.length}개 · 대사 ${speechSegments.length}개)을 자동으로 불러왔습니다.`);
      } else {
        // 새 동영상 초기화
        records = [];
        selectedRecordIds.clear();
        editingRecordId = null;
        recordsUndoStack = [];
        speechSegments = [];
        selectedSpeechIds.clear();
        editingSpeechId = null;
        speechUndoStack = [];
        nextRecordId = 1;
        saveStatusBadge.classList.add('hidden');
        renderRecords();
        renderSpeechSegments();
      }
    }

    updateSaveProjectButtonState();

    // Start offline audio analysis in parallel (if saved speech exists, keep edited speech & only decode waveform)
    runAudioAnalysis(file, { preserveExistingSpeech: preserveSpeechOnAnalyze });
  }

  async function runAudioAnalysis(file, options) {
    if (!file) return;
    const preserveExistingSpeech = Boolean(options && options.preserveExistingSpeech);
    analysisStatus.textContent = preserveExistingSpeech
      ? '오디오 파형 불러오는 중 (저장된 대사 편집 유지)...'
      : '음성 트랙 분석 준비 중...';
    setAnalysisControlsEnabled(false);

    try {
      const result = await analyzer.analyzeFile(file, (msg) => {
        analysisStatus.textContent = msg;
      });

      setAnalysisControlsEnabled(true);

      if (preserveExistingSpeech) {
        analysisStatus.textContent = `저장된 대사 ${speechSegments.length}개 유지됨 (파형 로드 완료)`;
        drawWaveform();
      } else {
        // 추천 임계값 자동 설정
        thresholdSlider.value = result.suggestedThresholdDb;
        updateSliderLabels();

        recomputeSpeechSegments();
        analysisStatus.textContent = `음성 분석 완료 · 대사 ${speechSegments.length}개 검출됨`;
        showToast(`음성 분석 완료: 대사 구간 ${speechSegments.length}개를 찾았습니다.`);
      }
    } catch (err) {
      console.error('Audio analysis failed:', err);
      analysisStatus.textContent = '음성 자동 분석 불가 (오디오 트랙 없음 또는 미지원 코덱) — 수동 재생·정지 기록은 정상 작동합니다.';
      setAnalysisControlsEnabled(false);
      reanalyzeBtn.disabled = false;
      drawWaveform();
    }
  }

  function recomputeSpeechSegments() {
    if (!analyzer.frameDb) return;
    if (speechSegments.length > 0) {
      pushSpeechUndo();
    }
    const thresholdDb = Number(thresholdSlider.value);
    const minSpeechSec = Number(minSpeechSlider.value);
    const minSilenceSec = Number(minSilenceSlider.value);

    speechSegments = analyzer.detectSpeechSegments({
      thresholdDb,
      minSpeechSec,
      minSilenceSec
    });
    selectedSpeechIds.clear();
    editingSpeechId = null;

    analysisStatus.textContent = `음성 분석 완료 · 대사 ${speechSegments.length}개 검출됨`;
    renderSpeechSegments();
    drawWaveform();
    scheduleAutoSave();
  }

  function setAnalysisControlsEnabled(enabled) {
    thresholdSlider.disabled = !enabled;
    minSpeechSlider.disabled = !enabled;
    minSilenceSlider.disabled = !enabled;
    reanalyzeBtn.disabled = !enabled;
  }

  function setPlayerControlsEnabled(enabled) {
    playPauseBtn.disabled = !enabled;
    stepBackBtn.disabled = !enabled;
    stepFwdBtn.disabled = !enabled;
    fineBackBtn.disabled = !enabled;
    fineFwdBtn.disabled = !enabled;
    playbackRateSelect.disabled = !enabled;
    zoomOutBtn.disabled = !enabled;
    zoomInBtn.disabled = !enabled;
    zoomSlider.disabled = !enabled;
    zoomResetBtn.disabled = !enabled;
  }

  /* =========================================================
   * Video Playback & Play-Stop Automatic Time Recording
   * ========================================================= */
  video.addEventListener('loadedmetadata', () => {
    isVideoLoaded = true;
    setPlayerControlsEnabled(true);
    totalDurationDisplay.textContent = formatTime(video.duration);
    currentTimeDisplay.textContent = formatTime(0);
    updateZoomUI();
    drawWaveform();
  });

  video.addEventListener('play', () => {
    updatePlayButtonUI(true);

    // 구간 미리듣기(Segment Preview)가 아닌 일반 재생일 때 시작 시간 캡처
    if (!activeSegmentPlayback) {
      playStartTime = video.currentTime;
      updateLiveTimerPlaying(playStartTime, video.currentTime);
    }

    startAnimationLoop();
  });

  video.addEventListener('pause', () => {
    updatePlayButtonUI(false);
    stopAnimationLoop();

    // 구간 미리듣기 종료 처리
    if (activeSegmentPlayback) {
      activeSegmentPlayback = null;
      hideSegmentPlayBadge();
      renderRecords();
      renderSpeechSegments();
      drawWaveform();
      return;
    }

    // 일반 재생 → 정지: 시작~정지 시간 표시 및 자동 기록
    if (playStartTime !== null) {
      const endTime = video.currentTime;
      const startTime = playStartTime;
      const duration = endTime - startTime;
      playStartTime = null;

      if (duration >= 0.05) {
        updateLiveTimerRecorded(startTime, endTime, duration);
        if (autoRecordToggle.checked) {
          addRecord(startTime, endTime, '');
        }
      } else {
        // 0.05초 미만 이동(단순 시크 등)은 대기 상태로 유지
        resetLiveTimer();
      }
    }

    drawWaveform();
  });

  video.addEventListener('ended', () => {
    // ended 이벤트 직전에 pause 이벤트가 발생하므로 UI만 정리
    updatePlayButtonUI(false);
  });

  video.addEventListener('seeked', () => {
    currentTimeDisplay.textContent = formatTime(video.currentTime);
    // 재생 중에 사용자가 타임라인을 이동(seek)한 경우, 이동한 지점을 새 시작점으로 갱신
    if (!video.paused && !activeSegmentPlayback) {
      playStartTime = video.currentTime;
      updateLiveTimerPlaying(playStartTime, video.currentTime);
    }
    drawWaveform();
  });

  function startAnimationLoop() {
    stopAnimationLoop();
    const tick = () => {
      const now = video.currentTime;
      currentTimeDisplay.textContent = formatTime(now);

      // 구간 재생 중 목표 종료 시점 도달 시 자동 정지
      if (activeSegmentPlayback && now >= activeSegmentPlayback.end) {
        video.pause();
        video.currentTime = activeSegmentPlayback.end;
        return;
      }

      // 일반 재생 중이면 우측 라이브 타이머 실시간 업데이트
      if (!activeSegmentPlayback && playStartTime !== null) {
        updateLiveTimerPlaying(playStartTime, now);
      }

      // 확대 상태에서 재생 위치 자동 추적
      if (waveformZoom > 1 && followPlayheadToggle.checked && !isDraggingWaveform) {
        ensureTimeVisible(now, false);
      }

      drawWaveform();
      if (!video.paused) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
  }

  function stopAnimationLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function togglePlayPause() {
    if (!isVideoLoaded) return;
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }

  function seekBy(deltaSec) {
    if (!isVideoLoaded) return;
    const next = Math.max(0, Math.min(video.duration || 0, video.currentTime + deltaSec));
    video.currentTime = next;
    currentTimeDisplay.textContent = formatTime(next);
    if (waveformZoom > 1) ensureTimeVisible(next, false);
    drawWaveform();
  }

  function playSegment(type, id, start, end) {
    if (!isVideoLoaded) return;

    // 이미 같은 구간을 재생 중이면 정지
    if (activeSegmentPlayback && activeSegmentPlayback.type === type && activeSegmentPlayback.id === id && !video.paused) {
      video.pause();
      return;
    }

    // 기존 일반 재생이 진행 중이었다면 기록하지 않고 전환
    playStartTime = null;
    activeSegmentPlayback = { type, id, start, end };

    video.currentTime = start;
    if (waveformZoom > 1) {
      ensureTimeVisible((start + end) / 2, true);
    }
    showSegmentPlayBadge(
      `${type === 'speech' ? '대사' : '기록'} #${id} (${formatTime(start)} → ${formatTime(end)}, ${formatSec(end - start)})`
    );

    // 우측 라이브 타이머에도 해당 구간 정보 표시
    updateLiveTimerRecorded(start, end, end - start, type === 'speech' ? '음성 대사 구간 재생' : '기록 구간 재생');

    renderRecords();
    renderSpeechSegments();
    video.play().catch(() => {});
  }

  function updatePlayButtonUI(isPlaying) {
    if (isPlaying) {
      playPauseBtn.classList.add('playing');
      playPauseIcon.textContent = '⏸';
      playPauseLabel.textContent = '정지';
    } else {
      playPauseBtn.classList.remove('playing');
      playPauseIcon.textContent = '▶';
      playPauseLabel.textContent = '재생';
    }
  }

  function showSegmentPlayBadge(text) {
    segmentPlayText.textContent = text;
    segmentPlayBadge.classList.remove('hidden');
  }

  function hideSegmentPlayBadge() {
    segmentPlayBadge.classList.add('hidden');
  }

  /* =========================================================
   * Live Time Display Card (Right Side of Video)
   * ========================================================= */
  function resetLiveTimer() {
    liveTimerCard.dataset.state = 'idle';
    liveStatusPill.textContent = '대기 중';
    liveHint.textContent = '재생 후 정지하면 시간이 표시되고 기록됩니다';
    liveDurationSec.textContent = '0.00초';
    liveDurationFormatted.textContent = '00:00.000';
    liveStartTime.textContent = '--:--.---';
    liveEndTime.textContent = '--:--.---';
  }

  function updateLiveTimerPlaying(start, current) {
    const elapsed = Math.max(0, current - start);
    liveTimerCard.dataset.state = 'playing';
    liveStatusPill.textContent = '재생 중 (측정 중)';
    liveHint.textContent = '정지 버튼을 누르면 이 구간이 기록됩니다';
    liveDurationSec.textContent = formatSec(elapsed);
    liveDurationFormatted.textContent = formatTime(elapsed);
    liveStartTime.textContent = formatTime(start);
    liveEndTime.textContent = formatTime(current);
  }

  function updateLiveTimerRecorded(start, end, duration, customLabel) {
    liveTimerCard.dataset.state = 'recorded';
    liveStatusPill.textContent = customLabel || (autoRecordToggle.checked ? '정지 · 자동 기록됨' : '정지 · 측정 완료');
    liveHint.textContent = `${formatTime(start)} 부터 ${formatTime(end)} 까지`;
    liveDurationSec.textContent = formatSec(duration);
    liveDurationFormatted.textContent = formatTime(duration);
    liveStartTime.textContent = formatTime(start);
    liveEndTime.textContent = formatTime(end);
  }

  /* =========================================================
   * Records & Speech List Rendering
   * ========================================================= */
  function addRecord(start, end, note) {
    const duration = Math.max(0, end - start);
    const rec = {
      id: nextRecordId++,
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      duration: Number(duration.toFixed(3)),
      note: note || ''
    };
    records.unshift(rec); // 최신 기록이 맨 위에 표시
    renderRecords();
    drawWaveform();
    scheduleAutoSave();
    return rec;
  }

  /* =========================================================
   * Records Editing (Merge, Time Edit, Split, Delete, Undo)
   * ========================================================= */
  function pushRecordsUndo() {
    recordsUndoStack.push({
      records: records.map((r) => ({ ...r })),
      nextRecordId
    });
    if (recordsUndoStack.length > 30) {
      recordsUndoStack.shift();
    }
  }

  function updateRecordsEditToolbar() {
    const total = records.length;
    const selectedCount = selectedRecordIds.size;

    selectedRecordsCount.textContent = `선택 ${selectedCount}개`;
    selectAllRecordsCheckbox.disabled = total === 0;
    selectAllRecordsCheckbox.checked = total > 0 && selectedCount === total;
    selectAllRecordsCheckbox.indeterminate = selectedCount > 0 && selectedCount < total;

    mergeRecordsBtn.disabled = selectedCount < 2;
    mergeRecordsBtn.textContent = selectedCount >= 2 ? `선택 합치기 (${selectedCount})` : '선택 합치기';
    deleteSelectedRecordsBtn.disabled = selectedCount === 0;
    undoRecordsBtn.disabled = recordsUndoStack.length === 0;
  }

  function mergeSelectedRecords() {
    if (selectedRecordIds.size < 2) return;
    pushRecordsUndo();

    const selected = records.filter((r) => selectedRecordIds.has(r.id));
    const minStart = Math.min(...selected.map((r) => r.start));
    const maxEnd = Math.max(...selected.map((r) => r.end));
    const mergedNote = selected
      .slice()
      .sort((a, b) => a.start - b.start)
      .map((r) => (r.note || '').trim())
      .filter(Boolean)
      .join(' / ');

    const firstIdx = records.findIndex((r) => selectedRecordIds.has(r.id));
    const remaining = records.filter((r) => !selectedRecordIds.has(r.id));
    const mergedRec = {
      id: nextRecordId++,
      start: Number(minStart.toFixed(3)),
      end: Number(maxEnd.toFixed(3)),
      duration: Number((maxEnd - minStart).toFixed(3)),
      note: mergedNote
    };

    const insertAt = Math.max(0, Math.min(remaining.length, firstIdx));
    remaining.splice(insertAt, 0, mergedRec);
    records = remaining;

    selectedRecordIds.clear();
    selectedRecordIds.add(mergedRec.id);
    editingRecordId = null;
    renderRecords();
    drawWaveform();
    scheduleAutoSave();
    const mergedEl = recordList.querySelector(`[data-record-id="${mergedRec.id}"]`);
    if (mergedEl) mergedEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    showToast(`${selected.length}개 기록 구간을 #${mergedRec.id}로 합쳤습니다.`);
  }

  function deleteSelectedRecords() {
    if (selectedRecordIds.size === 0) return;
    pushRecordsUndo();
    const count = selectedRecordIds.size;
    records = records.filter((r) => !selectedRecordIds.has(r.id));
    selectedRecordIds.clear();
    editingRecordId = null;
    renderRecords();
    drawWaveform();
    scheduleAutoSave();
    showToast(`선택한 기록 ${count}개를 삭제했습니다.`);
  }

  function saveRecordTime(recId, newStart, newEnd) {
    const maxDur = video.duration || analyzer.duration || Infinity;
    if (!Number.isFinite(newStart) || !Number.isFinite(newEnd)) {
      showToast('올바른 시간 형식으로 입력해 주세요. (예: 00:12.500 또는 12.5)');
      return false;
    }
    const clampedStart = Math.max(0, Math.min(maxDur, newStart));
    const clampedEnd = Math.max(0, Math.min(maxDur, newEnd));
    if (clampedEnd <= clampedStart + 0.02) {
      showToast('정지 시간은 시작 시간보다 커야 합니다.');
      return false;
    }

    pushRecordsUndo();
    const target = records.find((r) => r.id === recId);
    if (!target) return false;

    target.start = Number(clampedStart.toFixed(3));
    target.end = Number(clampedEnd.toFixed(3));
    target.duration = Number((target.end - target.start).toFixed(3));

    editingRecordId = null;
    renderRecords();
    drawWaveform();
    scheduleAutoSave();
    showToast('기록 구간 시간을 수정했습니다.');
    return true;
  }

  function splitRecordAtPlayhead(recId) {
    const idx = records.findIndex((r) => r.id === recId);
    if (idx === -1) return;
    const target = records[idx];
    const cut = video.currentTime;
    if (cut <= target.start + 0.05 || cut >= target.end - 0.05) {
      showToast('현재 동영상 재생 위치를 이 기록 구간 안쪽으로 이동한 뒤 분할해 주세요.');
      return;
    }

    pushRecordsUndo();
    const origEnd = target.end;
    const cutFixed = Number(cut.toFixed(3));
    target.end = cutFixed;
    target.duration = Number((target.end - target.start).toFixed(3));

    const secondHalf = {
      id: nextRecordId++,
      start: cutFixed,
      end: origEnd,
      duration: Number((origEnd - cutFixed).toFixed(3)),
      note: ''
    };
    records.splice(idx, 0, secondHalf);
    editingRecordId = null;
    selectedRecordIds.clear();
    renderRecords();
    drawWaveform();
    scheduleAutoSave();
    showToast(`${formatTime(cutFixed)} 지점에서 기록을 2개로 분할했습니다.`);
  }

  function undoRecordsEdit() {
    if (recordsUndoStack.length === 0) return;
    const prev = recordsUndoStack.pop();
    records = prev.records;
    nextRecordId = prev.nextRecordId;
    selectedRecordIds.clear();
    editingRecordId = null;
    renderRecords();
    drawWaveform();
    scheduleAutoSave();
    showToast('직전 기록 편집을 되돌렸습니다.');
  }

  function renderRecords() {
    recordCountBadge.textContent = records.length;
    const totalSec = records.reduce((sum, r) => sum + r.duration, 0);
    recordsSummary.textContent = `총 ${records.length}개 기록 · 합계 ${formatSec(totalSec)}`;

    const hasItems = records.length > 0;
    exportCsvBtn.disabled = !hasItems;
    exportSrtBtn.disabled = !hasItems;
    copyRecordsBtn.disabled = !hasItems;
    clearRecordsBtn.disabled = !hasItems;
    updateRecordsEditToolbar();

    if (!hasItems) {
      recordList.innerHTML = `
        <div class="list-empty">
          아직 기록된 구간이 없습니다.<br />
          동영상을 <strong>재생 → 정지</strong>하면 시작·정지 시간과 재생 길이가 자동으로 기록됩니다.
        </div>`;
      return;
    }

    recordList.innerHTML = '';
    records.forEach((rec) => {
      const isPlayingThis = activeSegmentPlayback && activeSegmentPlayback.type === 'record' && activeSegmentPlayback.id === rec.id;
      const isSelected = selectedRecordIds.has(rec.id);
      const isEditing = editingRecordId === rec.id;

      const item = document.createElement('div');
      item.className = `segment-item record-item${isPlayingThis ? ' active-playing' : ''}${isSelected ? ' selected' : ''}`;
      item.dataset.recordId = String(rec.id);

      item.innerHTML = `
        <div class="segment-top">
          <input type="checkbox" class="seg-select-checkbox" ${isSelected ? 'checked' : ''} title="합치기/삭제할 기록 선택" />
          <span class="segment-index mono">#${rec.id}</span>
          <div class="segment-range mono">
            <span>${formatTime(rec.start)}</span>
            <span class="muted">→</span>
            <span>${formatTime(rec.end)}</span>
          </div>
          <span class="segment-duration-pill mono">${formatSec(rec.duration)}</span>
        </div>
        <div class="segment-bottom">
          <input type="text" class="segment-note" placeholder="대사 또는 메모 입력..." value="${escapeAttr(rec.note)}" />
          <button class="icon-btn play" title="이 구간만 재생">${isPlayingThis ? '⏸ 정지' : '▶ 재생'}</button>
          <button class="icon-btn edit" title="시작·정지 시간 수정">${isEditing ? '닫기' : '✎ 수정'}</button>
          <button class="icon-btn delete" title="삭제">삭제</button>
        </div>
      `;

      const checkbox = item.querySelector('.seg-select-checkbox');
      checkbox.addEventListener('change', (e) => {
        if (e.target.checked) {
          selectedRecordIds.add(rec.id);
        } else {
          selectedRecordIds.delete(rec.id);
        }
        item.classList.toggle('selected', e.target.checked);
        updateRecordsEditToolbar();
        drawWaveform();
      });

      const noteInput = item.querySelector('.segment-note');
      noteInput.addEventListener('input', (e) => {
        rec.note = e.target.value;
        scheduleAutoSave();
      });
      // 메모 입력 시 스페이스바가 비디오를 제어하지 않도록 전파 차단
      noteInput.addEventListener('keydown', (e) => e.stopPropagation());

      item.querySelector('.icon-btn.play').addEventListener('click', () => {
        playSegment('record', rec.id, rec.start, rec.end);
      });

      item.querySelector('.icon-btn.edit').addEventListener('click', () => {
        editingRecordId = isEditing ? null : rec.id;
        renderRecords();
      });

      item.querySelector('.icon-btn.delete').addEventListener('click', () => {
        pushRecordsUndo();
        records = records.filter((r) => r.id !== rec.id);
        selectedRecordIds.delete(rec.id);
        if (editingRecordId === rec.id) editingRecordId = null;
        renderRecords();
        drawWaveform();
        scheduleAutoSave();
      });

      if (isEditing) {
        const editor = document.createElement('div');
        editor.className = 'segment-editor';
        editor.innerHTML = `
          <div class="editor-row">
            <label>시작</label>
            <input type="text" class="time-input mono edit-start" value="${formatTime(rec.start)}" />
            <button type="button" class="nudge-btn" data-field="start" data-delta="-0.1">-0.1s</button>
            <button type="button" class="nudge-btn" data-field="start" data-delta="0.1">+0.1s</button>
            <button type="button" class="nudge-btn set-now" data-field="start" title="현재 동영상 재생 위치로 설정">현재 위치</button>
          </div>
          <div class="editor-row">
            <label>정지</label>
            <input type="text" class="time-input mono edit-end" value="${formatTime(rec.end)}" />
            <button type="button" class="nudge-btn" data-field="end" data-delta="-0.1">-0.1s</button>
            <button type="button" class="nudge-btn" data-field="end" data-delta="0.1">+0.1s</button>
            <button type="button" class="nudge-btn set-now" data-field="end" title="현재 동영상 재생 위치로 설정">현재 위치</button>
          </div>
          <div class="editor-footer">
            <span class="editor-preview mono">길이: ${formatSec(rec.duration)}</span>
            <div class="editor-footer-actions">
              <button type="button" class="mini-btn split-btn" title="현재 재생 위치에서 기록을 2개로 분할">현재 위치로 분할</button>
              <button type="button" class="mini-btn cancel-btn">취소</button>
              <button type="button" class="mini-btn accent save-btn">저장</button>
            </div>
          </div>
        `;

        const startInput = editor.querySelector('.edit-start');
        const endInput = editor.querySelector('.edit-end');
        const previewEl = editor.querySelector('.editor-preview');

        const updatePreview = () => {
          const s = parseTimeInput(startInput.value);
          const e = parseTimeInput(endInput.value);
          if (Number.isFinite(s) && Number.isFinite(e) && e > s) {
            previewEl.textContent = `길이: ${formatSec(e - s)}`;
            previewEl.style.color = '';
          } else {
            previewEl.textContent = '정지 시간이 시작보다 커야 합니다';
            previewEl.style.color = 'var(--accent-red)';
          }
        };

        [startInput, endInput].forEach((inp) => {
          inp.addEventListener('input', updatePreview);
          inp.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              saveRecordTime(rec.id, parseTimeInput(startInput.value), parseTimeInput(endInput.value));
            } else if (e.key === 'Escape') {
              editingRecordId = null;
              renderRecords();
            }
          });
        });

        editor.querySelectorAll('.nudge-btn[data-delta]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const targetInp = btn.dataset.field === 'start' ? startInput : endInput;
            const delta = Number(btn.dataset.delta);
            const cur = parseTimeInput(targetInp.value);
            if (!Number.isFinite(cur)) return;
            const maxDur = video.duration || analyzer.duration || Infinity;
            const next = Math.max(0, Math.min(maxDur, cur + delta));
            targetInp.value = formatTime(next);
            updatePreview();
          });
        });

        editor.querySelectorAll('.set-now').forEach((btn) => {
          btn.addEventListener('click', () => {
            const targetInp = btn.dataset.field === 'start' ? startInput : endInput;
            targetInp.value = formatTime(video.currentTime || 0);
            updatePreview();
          });
        });

        editor.querySelector('.split-btn').addEventListener('click', () => {
          splitRecordAtPlayhead(rec.id);
        });

        editor.querySelector('.cancel-btn').addEventListener('click', () => {
          editingRecordId = null;
          renderRecords();
        });

        editor.querySelector('.save-btn').addEventListener('click', () => {
          saveRecordTime(rec.id, parseTimeInput(startInput.value), parseTimeInput(endInput.value));
        });

        item.appendChild(editor);
      }

      recordList.appendChild(item);
    });
  }

  /* =========================================================
   * Speech Segment Editing (Merge, Time Edit, Split, Delete, Undo)
   * ========================================================= */
  function pushSpeechUndo() {
    speechUndoStack.push(speechSegments.map((s) => ({ ...s })));
    if (speechUndoStack.length > 30) {
      speechUndoStack.shift();
    }
  }

  function normalizeSpeechSegments() {
    speechSegments.sort((a, b) => a.start - b.start || a.end - b.end);
    speechSegments = speechSegments.map((s, idx) => {
      const start = Number(Math.max(0, s.start).toFixed(3));
      const end = Number(Math.max(start + 0.01, s.end).toFixed(3));
      return {
        id: idx + 1,
        start,
        end,
        duration: Number((end - start).toFixed(3)),
        label: String(s.label || ''),
        _mergedMarker: Boolean(s._mergedMarker)
      };
    });
  }

  function updateSpeechEditToolbar() {
    const total = speechSegments.length;
    const selectedCount = selectedSpeechIds.size;

    selectedSpeechCount.textContent = `선택 ${selectedCount}개`;
    selectAllSpeechCheckbox.disabled = total === 0;
    selectAllSpeechCheckbox.checked = total > 0 && selectedCount === total;
    selectAllSpeechCheckbox.indeterminate = selectedCount > 0 && selectedCount < total;

    mergeSpeechBtn.disabled = selectedCount < 2;
    mergeSpeechBtn.textContent = selectedCount >= 2 ? `선택 합치기 (${selectedCount})` : '선택 합치기';
    deleteSelectedSpeechBtn.disabled = selectedCount === 0;
    undoSpeechBtn.disabled = speechUndoStack.length === 0;
  }

  function mergeSelectedSpeechSegments() {
    if (selectedSpeechIds.size < 2) return;
    pushSpeechUndo();

    const selected = speechSegments
      .filter((s) => selectedSpeechIds.has(s.id))
      .sort((a, b) => a.start - b.start);
    const minStart = Math.min(...selected.map((s) => s.start));
    const maxEnd = Math.max(...selected.map((s) => s.end));
    const mergedLabel = selected
      .map((s) => (s.label || '').trim())
      .filter(Boolean)
      .join(' / ');

    // 선택된 구간들과 합쳐진 범위 안에 완전히 포함된 구간을 하나로 통합
    const remaining = speechSegments.filter((s) => {
      if (selectedSpeechIds.has(s.id)) return false;
      if (s.start >= minStart && s.end <= maxEnd) return false;
      return true;
    });

    remaining.push({
      id: 0,
      start: minStart,
      end: maxEnd,
      duration: maxEnd - minStart,
      label: mergedLabel,
      _mergedMarker: true
    });

    speechSegments = remaining;
    normalizeSpeechSegments();

    // 합쳐진 대사를 자동으로 선택 상태로 유지하고 화면에 표시
    const mergedSeg = speechSegments.find((s) => s._mergedMarker);
    speechSegments.forEach((s) => { delete s._mergedMarker; });

    selectedSpeechIds.clear();
    if (mergedSeg) {
      selectedSpeechIds.add(mergedSeg.id);
    }
    editingSpeechId = null;

    analysisStatus.textContent = `음성 분석 · 대사 ${speechSegments.length}개 (편집됨)`;
    renderSpeechSegments();
    drawWaveform();
    scheduleAutoSave();

    if (mergedSeg) {
      const mergedEl = speechList.querySelector(`[data-speech-id="${mergedSeg.id}"]`);
      if (mergedEl) mergedEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      const displayName = mergedSeg.label ? `'${mergedSeg.label}' (대사 ${mergedSeg.id})` : `대사 ${mergedSeg.id}`;
      showToast(`${selected.length}개 대사 구간을 ${displayName}(으)로 합쳤습니다.`);
    } else {
      showToast(`${selected.length}개 대사 구간을 1개로 합쳤습니다.`);
    }
  }

  function deleteSelectedSpeechSegments() {
    if (selectedSpeechIds.size === 0) return;
    pushSpeechUndo();
    const count = selectedSpeechIds.size;
    speechSegments = speechSegments.filter((s) => !selectedSpeechIds.has(s.id));
    normalizeSpeechSegments();
    selectedSpeechIds.clear();
    editingSpeechId = null;

    analysisStatus.textContent = `음성 분석 · 대사 ${speechSegments.length}개 (편집됨)`;
    renderSpeechSegments();
    drawWaveform();
    scheduleAutoSave();
    showToast(`선택한 대사 ${count}개를 삭제했습니다.`);
  }

  function deleteSingleSpeechSegment(segId) {
    pushSpeechUndo();
    speechSegments = speechSegments.filter((s) => s.id !== segId);
    normalizeSpeechSegments();
    selectedSpeechIds.delete(segId);
    if (editingSpeechId === segId) editingSpeechId = null;

    analysisStatus.textContent = `음성 분석 · 대사 ${speechSegments.length}개 (편집됨)`;
    renderSpeechSegments();
    drawWaveform();
    scheduleAutoSave();
  }

  function saveSpeechSegmentTime(segId, newStart, newEnd) {
    const maxDur = video.duration || analyzer.duration || Infinity;
    if (!Number.isFinite(newStart) || !Number.isFinite(newEnd)) {
      showToast('올바른 시간 형식으로 입력해 주세요. (예: 00:12.500 또는 12.5)');
      return false;
    }
    const clampedStart = Math.max(0, Math.min(maxDur, newStart));
    const clampedEnd = Math.max(0, Math.min(maxDur, newEnd));
    if (clampedEnd <= clampedStart + 0.02) {
      showToast('종료 시간은 시작 시간보다 커야 합니다.');
      return false;
    }

    pushSpeechUndo();
    const target = speechSegments.find((s) => s.id === segId);
    if (!target) return false;

    target.start = clampedStart;
    target.end = clampedEnd;
    normalizeSpeechSegments();
    selectedSpeechIds.clear();
    editingSpeechId = null;

    analysisStatus.textContent = `음성 분석 · 대사 ${speechSegments.length}개 (편집됨)`;
    renderSpeechSegments();
    drawWaveform();
    scheduleAutoSave();
    showToast('대사 구간 시간을 수정했습니다.');
    return true;
  }

  function splitSpeechSegmentAtPlayhead(segId) {
    const target = speechSegments.find((s) => s.id === segId);
    if (!target) return;
    const cut = video.currentTime;
    if (cut <= target.start + 0.05 || cut >= target.end - 0.05) {
      showToast('현재 동영상 재생 위치를 이 대사 구간 안쪽으로 이동한 뒤 분할해 주세요.');
      return;
    }

    pushSpeechUndo();
    const origEnd = target.end;
    target.end = cut;
    speechSegments.push({
      id: 0,
      start: cut,
      end: origEnd,
      duration: origEnd - cut,
      label: target.label ? `${target.label} (2)` : ''
    });
    normalizeSpeechSegments();
    selectedSpeechIds.clear();
    editingSpeechId = null;

    analysisStatus.textContent = `음성 분석 · 대사 ${speechSegments.length}개 (편집됨)`;
    renderSpeechSegments();
    drawWaveform();
    scheduleAutoSave();
    showToast(`${formatTime(cut)} 지점에서 대사를 2개로 분할했습니다.`);
  }

  function undoSpeechEdit() {
    if (speechUndoStack.length === 0) return;
    speechSegments = speechUndoStack.pop();
    selectedSpeechIds.clear();
    editingSpeechId = null;

    analysisStatus.textContent = `음성 분석 · 대사 ${speechSegments.length}개`;
    renderSpeechSegments();
    drawWaveform();
    scheduleAutoSave();
    showToast('직전 대사 편집을 되돌렸습니다.');
  }

  function renderSpeechSegments() {
    speechCountBadge.textContent = speechSegments.length;
    const totalSpeech = speechSegments.reduce((sum, s) => sum + s.duration, 0);
    speechSummary.textContent = `분석된 대사 ${speechSegments.length}개 · 총 발화 ${formatSec(totalSpeech)}`;

    const hasItems = speechSegments.length > 0;
    importAllSpeechBtn.disabled = !hasItems;
    exportSpeechCsvBtn.disabled = !hasItems;
    exportSpeechSrtBtn.disabled = !hasItems;
    updateSpeechEditToolbar();

    if (!hasItems) {
      speechList.innerHTML = `
        <div class="list-empty">
          ${analyzer.frameDb
            ? '현재 임계값에서 검출된 대사 구간이 없습니다.<br />아래 <strong>음성 감지 임계값</strong>을 낮춰보세요.'
            : '동영상을 불러오면 음성을 분석하여<br />대사가 언제부터 언제까지 몇 초 동안 나오는지 미리 표시합니다.'}
        </div>`;
      return;
    }

    speechList.innerHTML = '';
    speechSegments.forEach((seg) => {
      const isPlayingThis = activeSegmentPlayback && activeSegmentPlayback.type === 'speech' && activeSegmentPlayback.id === seg.id;
      const isSelected = selectedSpeechIds.has(seg.id);
      const isEditing = editingSpeechId === seg.id;

      const item = document.createElement('div');
      item.className = `segment-item speech-item${isPlayingThis ? ' active-playing' : ''}${isSelected ? ' selected' : ''}`;
      item.dataset.speechId = String(seg.id);

      item.innerHTML = `
        <div class="segment-top">
          <input type="checkbox" class="seg-select-checkbox" ${isSelected ? 'checked' : ''} title="합치기/삭제할 대사 선택" />
          <span class="segment-index mono">대사 ${seg.id}</span>
          <div class="segment-range mono">
            <span>${formatTime(seg.start)}</span>
            <span class="muted">→</span>
            <span>${formatTime(seg.end)}</span>
          </div>
          <span class="segment-duration-pill mono">${formatSec(seg.duration)}</span>
        </div>
        <div class="segment-bottom">
          <input type="text" class="segment-note speech-label-input" placeholder="대사 이름 입력 (기본: 대사 ${seg.id})" value="${escapeAttr(seg.label || '')}" />
          <button class="icon-btn play" title="이 대사 구간 재생">${isPlayingThis ? '⏸ 정지' : '▶ 재생'}</button>
          <button class="icon-btn edit" title="시작·종료 시간 수정">${isEditing ? '닫기' : '✎ 수정'}</button>
          <button class="icon-btn copy-to-rec" title="재생·정지 기록 목록에 추가">+ 기록</button>
          <button class="icon-btn delete" title="이 대사 구간 삭제">삭제</button>
        </div>
      `;

      // Checkbox selection
      const checkbox = item.querySelector('.seg-select-checkbox');
      checkbox.addEventListener('change', (e) => {
        if (e.target.checked) {
          selectedSpeechIds.add(seg.id);
        } else {
          selectedSpeechIds.delete(seg.id);
        }
        item.classList.toggle('selected', e.target.checked);
        updateSpeechEditToolbar();
        drawWaveform();
      });

      // Dialogue Name input
      const labelInput = item.querySelector('.speech-label-input');
      labelInput.addEventListener('input', (e) => {
        seg.label = e.target.value;
        scheduleAutoSave();
      });
      labelInput.addEventListener('keydown', (e) => e.stopPropagation());

      item.querySelector('.icon-btn.play').addEventListener('click', () => {
        playSegment('speech', seg.id, seg.start, seg.end);
      });

      item.querySelector('.icon-btn.edit').addEventListener('click', () => {
        editingSpeechId = isEditing ? null : seg.id;
        renderSpeechSegments();
      });

      item.querySelector('.icon-btn.copy-to-rec').addEventListener('click', () => {
        const label = (seg.label || '').trim() || `음성 분석 대사 #${seg.id}`;
        addRecord(seg.start, seg.end, label);
        showToast(`'${label}' 구간을 기록 목록에 추가했습니다.`);
      });

      item.querySelector('.icon-btn.delete').addEventListener('click', () => {
        deleteSingleSpeechSegment(seg.id);
      });

      // Inline Time Editor
      if (isEditing) {
        const editor = document.createElement('div');
        editor.className = 'segment-editor';
        editor.innerHTML = `
          <div class="editor-row">
            <label>시작</label>
            <input type="text" class="time-input mono edit-start" value="${formatTime(seg.start)}" />
            <button type="button" class="nudge-btn" data-field="start" data-delta="-0.1">-0.1s</button>
            <button type="button" class="nudge-btn" data-field="start" data-delta="0.1">+0.1s</button>
            <button type="button" class="nudge-btn set-now" data-field="start" title="현재 동영상 재생 위치로 설정">현재 위치</button>
          </div>
          <div class="editor-row">
            <label>종료</label>
            <input type="text" class="time-input mono edit-end" value="${formatTime(seg.end)}" />
            <button type="button" class="nudge-btn" data-field="end" data-delta="-0.1">-0.1s</button>
            <button type="button" class="nudge-btn" data-field="end" data-delta="0.1">+0.1s</button>
            <button type="button" class="nudge-btn set-now" data-field="end" title="현재 동영상 재생 위치로 설정">현재 위치</button>
          </div>
          <div class="editor-footer">
            <span class="editor-preview mono">길이: ${formatSec(seg.duration)}</span>
            <div class="editor-footer-actions">
              <button type="button" class="mini-btn split-btn" title="현재 재생 위치에서 대사를 2개로 분할">현재 위치로 분할</button>
              <button type="button" class="mini-btn cancel-btn">취소</button>
              <button type="button" class="mini-btn accent save-btn">저장</button>
            </div>
          </div>
        `;

        const startInput = editor.querySelector('.edit-start');
        const endInput = editor.querySelector('.edit-end');
        const previewEl = editor.querySelector('.editor-preview');

        const updatePreview = () => {
          const s = parseTimeInput(startInput.value);
          const e = parseTimeInput(endInput.value);
          if (Number.isFinite(s) && Number.isFinite(e) && e > s) {
            previewEl.textContent = `길이: ${formatSec(e - s)}`;
            previewEl.style.color = '';
          } else {
            previewEl.textContent = '종료 시간이 시작보다 커야 합니다';
            previewEl.style.color = 'var(--accent-red)';
          }
        };

        [startInput, endInput].forEach((inp) => {
          inp.addEventListener('input', updatePreview);
          inp.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              saveSpeechSegmentTime(seg.id, parseTimeInput(startInput.value), parseTimeInput(endInput.value));
            } else if (e.key === 'Escape') {
              editingSpeechId = null;
              renderSpeechSegments();
            }
          });
        });

        editor.querySelectorAll('.nudge-btn[data-delta]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const targetInp = btn.dataset.field === 'start' ? startInput : endInput;
            const delta = Number(btn.dataset.delta);
            const cur = parseTimeInput(targetInp.value);
            if (!Number.isFinite(cur)) return;
            const maxDur = video.duration || analyzer.duration || Infinity;
            const next = Math.max(0, Math.min(maxDur, cur + delta));
            targetInp.value = formatTime(next);
            updatePreview();
          });
        });

        editor.querySelectorAll('.set-now').forEach((btn) => {
          btn.addEventListener('click', () => {
            const targetInp = btn.dataset.field === 'start' ? startInput : endInput;
            targetInp.value = formatTime(video.currentTime || 0);
            updatePreview();
          });
        });

        editor.querySelector('.split-btn').addEventListener('click', () => {
          splitSpeechSegmentAtPlayhead(seg.id);
        });

        editor.querySelector('.cancel-btn').addEventListener('click', () => {
          editingSpeechId = null;
          renderSpeechSegments();
        });

        editor.querySelector('.save-btn').addEventListener('click', () => {
          saveSpeechSegmentTime(seg.id, parseTimeInput(startInput.value), parseTimeInput(endInput.value));
        });

        item.appendChild(editor);
      }

      speechList.appendChild(item);
    });
  }

  function escapeAttr(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  /* =========================================================
   * Waveform Zoom, Pan & Timeline Canvas Renderer
   * ========================================================= */
  function getMediaDuration() {
    return video.duration || analyzer.duration || 0;
  }

  function getVisibleRange() {
    const duration = getMediaDuration();
    if (duration <= 0) return { start: 0, end: 0, span: 0 };
    const span = duration / Math.max(1, waveformZoom);
    const maxStart = Math.max(0, duration - span);
    const start = Math.max(0, Math.min(maxStart, waveformViewStart));
    waveformViewStart = start;
    return { start, end: start + span, span };
  }

  function formatRulerTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    const mm = String(mins).padStart(2, '0');
    if (waveformZoom >= 6) {
      return `${mm}:${rem.toFixed(1).padStart(4, '0')}`;
    }
    return `${mm}:${String(Math.floor(rem)).padStart(2, '0')}`;
  }

  function updateZoomUI() {
    const duration = getMediaDuration();
    zoomSlider.value = String(waveformZoom);
    zoomLabel.textContent = `${waveformZoom.toFixed(1)}x`;
    waveformWrap.classList.toggle('zoomed', waveformZoom > 1 && duration > 0);

    if (waveformZoom > 1 && duration > 0) {
      const { start, end, span } = getVisibleRange();
      const maxStart = Math.max(0.001, duration - span);
      waveformScrollSlider.disabled = false;
      waveformScrollSlider.value = String(Math.round((start / maxStart) * 1000));
      viewRangeStart.textContent = formatRulerTime(start);
      viewRangeEnd.textContent = formatRulerTime(end);
    } else {
      waveformScrollSlider.disabled = true;
      waveformScrollSlider.value = '0';
      viewRangeStart.textContent = formatRulerTime(0);
      viewRangeEnd.textContent = formatRulerTime(duration);
    }
  }

  function resetWaveformZoom() {
    waveformZoom = 1;
    waveformViewStart = 0;
    updateZoomUI();
  }

  function setWaveformZoom(newZoom, anchorRatio) {
    const duration = getMediaDuration();
    const clampedZoom = Math.max(1, Math.min(20, Math.round(newZoom * 2) / 2));
    if (duration <= 0) {
      waveformZoom = clampedZoom;
      waveformViewStart = 0;
      updateZoomUI();
      return;
    }

    const prev = getVisibleRange();
    // anchorRatio가 지정되면 해당 마우스 위치(0..1)의 시간을 고정, 없으면 현재 재생 위치 기준
    let ratio = typeof anchorRatio === 'number' ? Math.max(0, Math.min(1, anchorRatio)) : null;
    let anchorTime;
    if (ratio !== null) {
      anchorTime = prev.start + ratio * prev.span;
    } else {
      anchorTime = Number.isFinite(video.currentTime) ? video.currentTime : prev.start + prev.span / 2;
      if (anchorTime >= prev.start && anchorTime <= prev.end && prev.span > 0) {
        ratio = (anchorTime - prev.start) / prev.span;
      } else {
        ratio = 0.5;
      }
    }

    waveformZoom = clampedZoom;
    const nextSpan = duration / waveformZoom;
    const maxStart = Math.max(0, duration - nextSpan);
    waveformViewStart = Math.max(0, Math.min(maxStart, anchorTime - ratio * nextSpan));

    updateZoomUI();
    drawWaveform();
  }

  function ensureTimeVisible(timeSec, forceCenter) {
    const duration = getMediaDuration();
    if (duration <= 0 || waveformZoom <= 1) return;
    const { start, end, span } = getVisibleRange();
    const maxStart = Math.max(0, duration - span);

    if (forceCenter) {
      waveformViewStart = Math.max(0, Math.min(maxStart, timeSec - span * 0.5));
      updateZoomUI();
      return;
    }

    if (timeSec < start + span * 0.05 || timeSec > end - span * 0.12) {
      waveformViewStart = Math.max(0, Math.min(maxStart, timeSec - span * 0.2));
      updateZoomUI();
    }
  }

  function drawWaveform() {
    const rect = waveformWrap.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const dpr = window.devicePixelRatio || 1;
    const width = Math.floor(rect.width);
    const height = Math.floor(rect.height);
    const rulerH = 18;
    const bodyTop = rulerH;
    const bodyH = Math.max(10, height - rulerH);

    if (waveformCanvas.width !== width * dpr || waveformCanvas.height !== height * dpr) {
      waveformCanvas.width = width * dpr;
      waveformCanvas.height = height * dpr;
    }

    const ctx = waveformCanvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background
    ctx.fillStyle = '#0b0f14';
    ctx.fillRect(0, 0, width, height);

    // Top Ruler Background
    ctx.fillStyle = '#111720';
    ctx.fillRect(0, 0, width, rulerH);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, rulerH + 0.5);
    ctx.lineTo(width, rulerH + 0.5);
    ctx.stroke();

    const duration = getMediaDuration();

    // Center line
    const midY = bodyTop + bodyH / 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();

    if (duration <= 0) return;

    const { start: viewStart, end: viewEnd, span: viewSpan } = getVisibleRange();
    const timeToX = (t) => ((t - viewStart) / viewSpan) * width;

    // 0. Time Ruler Ticks
    const pxPerSec = width / viewSpan;
    const tickCandidates = [0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
    const tickStep = tickCandidates.find((s) => s * pxPerSec >= 72) || 600;
    const firstTick = Math.ceil(viewStart / tickStep) * tickStep;

    ctx.fillStyle = '#7f8ea3';
    ctx.font = '10px "JetBrains Mono", Consolas, monospace';
    ctx.textBaseline = 'middle';
    for (let t = firstTick; t <= viewEnd + 1e-6; t += tickStep) {
      const x = Math.round(timeToX(t)) + 0.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.moveTo(x, rulerH - 5);
      ctx.lineTo(x, rulerH);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.03)';
      ctx.beginPath();
      ctx.moveTo(x, bodyTop);
      ctx.lineTo(x, height);
      ctx.stroke();

      if (x < width - 38) {
        ctx.fillText(formatRulerTime(t), x + 3, rulerH / 2);
      }
    }

    // 1. Speech segments overlay (Blue bands; brighter + top bar when selected)
    for (const seg of speechSegments) {
      if (seg.end < viewStart || seg.start > viewEnd) continue;
      const x1 = Math.max(0, timeToX(seg.start));
      const x2 = Math.min(width, timeToX(seg.end));
      const w = Math.max(2, x2 - x1);
      const isSelected = selectedSpeechIds.has(seg.id);
      ctx.fillStyle = isSelected ? 'rgba(56, 189, 248, 0.42)' : 'rgba(56, 189, 248, 0.22)';
      ctx.fillRect(x1, bodyTop, w, bodyH);
      if (isSelected) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(x1, bodyTop, w, 4);
      }
    }

    // 2. Recorded segments overlay (Green bottom bar + subtle tint; brighter when selected)
    for (const rec of records) {
      if (rec.end < viewStart || rec.start > viewEnd) continue;
      const x1 = Math.max(0, timeToX(rec.start));
      const x2 = Math.min(width, timeToX(rec.end));
      const w = Math.max(2, x2 - x1);
      const isSelected = selectedRecordIds.has(rec.id);
      ctx.fillStyle = isSelected ? 'rgba(52, 211, 153, 0.36)' : 'rgba(52, 211, 153, 0.16)';
      ctx.fillRect(x1, bodyTop, w, bodyH);
      ctx.fillStyle = '#34d399';
      ctx.fillRect(x1, height - (isSelected ? 7 : 5), w, isSelected ? 7 : 5);
    }

    // 3. Active live recording range (Amber tint while playing)
    if (!video.paused && playStartTime !== null && !activeSegmentPlayback) {
      const sT = Math.min(playStartTime, video.currentTime);
      const eT = Math.max(playStartTime, video.currentTime);
      if (eT >= viewStart && sT <= viewEnd) {
        const x1 = Math.max(0, timeToX(sT));
        const x2 = Math.min(width, timeToX(eT));
        ctx.fillStyle = 'rgba(251, 191, 36, 0.24)';
        ctx.fillRect(x1, bodyTop, Math.max(2, x2 - x1), bodyH);
      }
    }

    // 4. Audio waveform bars (visible slice only, pixel-accurate peak aggregation)
    const peaks = analyzer.waveformPeaks;
    if (peaks && peaks.length > 0) {
      const maxBarH = bodyH * 0.44;
      const totalBins = peaks.length;
      const startBinF = (viewStart / duration) * totalBins;
      const endBinF = (viewEnd / duration) * totalBins;
      const binsPerPixel = (endBinF - startBinF) / width;

      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
      if (binsPerPixel >= 1) {
        for (let px = 0; px < width; px += 2) {
          const b0 = Math.max(0, Math.floor(startBinF + px * binsPerPixel));
          const b1 = Math.min(totalBins - 1, Math.ceil(startBinF + (px + 2) * binsPerPixel));
          let peak = 0;
          for (let b = b0; b <= b1; b++) {
            if (peaks[b] > peak) peak = peaks[b];
          }
          const barH = Math.max(1, peak * maxBarH);
          ctx.fillRect(px, midY - barH, 1.5, barH * 2);
        }
      } else {
        const firstBin = Math.max(0, Math.floor(startBinF));
        const lastBin = Math.min(totalBins - 1, Math.ceil(endBinF));
        const binPxW = width / Math.max(1, endBinF - startBinF);
        for (let b = firstBin; b <= lastBin; b++) {
          const x = (b - startBinF) * binPxW;
          const barH = Math.max(1, peaks[b] * maxBarH);
          ctx.fillRect(x, midY - barH, Math.max(1.5, binPxW - 0.5), barH * 2);
        }
      }
    }

    // 5. Playhead cursor
    if (video.currentTime >= viewStart && video.currentTime <= viewEnd) {
      const playheadX = Math.max(0, Math.min(width, timeToX(video.currentTime)));
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(playheadX, 0);
      ctx.lineTo(playheadX, height);
      ctx.stroke();
    }
  }

  // Waveform Wheel Zoom (cursor-anchored) & Horizontal Pan
  waveformWrap.addEventListener('wheel', (e) => {
    const duration = getMediaDuration();
    if (duration <= 0) return;
    e.preventDefault();

    const rect = waveformWrap.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));

    // Shift + 휠 또는 트랙패드 좌우 스크롤: 좌우 이동
    if (e.shiftKey || (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 0)) {
      if (waveformZoom <= 1) return;
      const { span } = getVisibleRange();
      const delta = e.shiftKey ? e.deltaY : e.deltaX;
      const shiftSec = (delta / rect.width) * span * 0.8;
      const maxStart = Math.max(0, duration - span);
      waveformViewStart = Math.max(0, Math.min(maxStart, waveformViewStart + shiftSec));
      updateZoomUI();
      drawWaveform();
      return;
    }

    // 일반 세로 휠: 커서 위치 기준 확대/축소
    const factor = e.deltaY < 0 ? 1.25 : 0.8;
    const stepNext = e.deltaY < 0
      ? Math.max(waveformZoom + 0.5, waveformZoom * factor)
      : Math.min(waveformZoom - 0.5, waveformZoom * factor);
    setWaveformZoom(stepNext, ratio);
  }, { passive: false });

  // Waveform Drag to Pan (when zoomed) + Click to Seek
  waveformWrap.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !isVideoLoaded || getMediaDuration() <= 0) return;
    isDraggingWaveform = true;
    dragDidMove = false;
    dragStartX = e.clientX;
    dragStartViewStart = waveformViewStart;
    if (waveformZoom > 1) {
      waveformWrap.classList.add('dragging');
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (!isDraggingWaveform) return;
    const dx = e.clientX - dragStartX;
    if (Math.abs(dx) > 4) {
      dragDidMove = true;
    }
    if (waveformZoom > 1 && dragDidMove) {
      const duration = getMediaDuration();
      const rect = waveformWrap.getBoundingClientRect();
      const span = duration / waveformZoom;
      const maxStart = Math.max(0, duration - span);
      const dt = (-dx / rect.width) * span;
      waveformViewStart = Math.max(0, Math.min(maxStart, dragStartViewStart + dt));
      updateZoomUI();
      drawWaveform();
    }
  });

  window.addEventListener('mouseup', () => {
    if (!isDraggingWaveform) return;
    isDraggingWaveform = false;
    waveformWrap.classList.remove('dragging');
  });

  waveformWrap.addEventListener('click', (e) => {
    if (dragDidMove) {
      dragDidMove = false;
      return;
    }
    if (!isVideoLoaded || !video.duration) return;
    const rect = waveformWrap.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const { start, span } = getVisibleRange();
    video.currentTime = Math.max(0, Math.min(video.duration, start + ratio * span));
    currentTimeDisplay.textContent = formatTime(video.currentTime);
    drawWaveform();
  });

  waveformWrap.addEventListener('mousemove', (e) => {
    const duration = getMediaDuration();
    if (duration <= 0) return;
    const rect = waveformWrap.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const { start, span } = getVisibleRange();
    const t = start + (x / rect.width) * span;
    waveformTooltip.textContent = formatTime(t);
    waveformTooltip.style.left = `${Math.max(36, Math.min(rect.width - 36, x))}px`;
    waveformTooltip.classList.remove('hidden');
  });

  waveformWrap.addEventListener('mouseleave', () => {
    waveformTooltip.classList.add('hidden');
  });

  // Zoom Control Listeners
  zoomSlider.addEventListener('input', () => {
    setWaveformZoom(Number(zoomSlider.value));
  });

  zoomInBtn.addEventListener('click', () => {
    setWaveformZoom(waveformZoom < 2 ? waveformZoom + 0.5 : waveformZoom * 1.4);
  });

  zoomOutBtn.addEventListener('click', () => {
    setWaveformZoom(waveformZoom <= 2 ? waveformZoom - 0.5 : waveformZoom / 1.4);
  });

  zoomResetBtn.addEventListener('click', () => {
    resetWaveformZoom();
    drawWaveform();
  });

  waveformScrollSlider.addEventListener('input', () => {
    const duration = getMediaDuration();
    if (duration <= 0 || waveformZoom <= 1) return;
    const span = duration / waveformZoom;
    const maxStart = Math.max(0, duration - span);
    waveformViewStart = (Number(waveformScrollSlider.value) / 1000) * maxStart;
    updateZoomUI();
    drawWaveform();
  });

  window.addEventListener('resize', drawWaveform);

  /* =========================================================
   * Export & Clipboard Utilities
   * ========================================================= */
  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function getBaseFilename() {
    if (!currentFile) return 'autotime';
    return currentFile.name.replace(/\.[^.]+$/, '');
  }

  exportCsvBtn.addEventListener('click', () => {
    const ordered = [...records].reverse();
    const header = '번호,시작시간,정지시간,시작(초),정지(초),재생길이(초),메모\n';
    const rows = ordered.map((r, i) => {
      const noteEsc = `"${String(r.note || '').replace(/"/g, '""')}"`;
      return `${i + 1},${formatTime(r.start)},${formatTime(r.end)},${r.start.toFixed(3)},${r.end.toFixed(3)},${r.duration.toFixed(3)},${noteEsc}`;
    });
    // UTF-8 BOM for Excel Korean compatibility
    downloadFile(`${getBaseFilename()}_records.csv`, '\uFEFF' + header + rows.join('\n'), 'text/csv;charset=utf-8');
    showToast('CSV 파일을 다운로드했습니다.');
  });

  function exportAsSrt(list, suffix) {
    const srt = list.map((item, idx) => {
      const text = (item.label || item.note || '').trim() || `구간 ${idx + 1} (${formatSec(item.duration)})`;
      return `${idx + 1}\n${formatSrtTime(item.start)} --> ${formatSrtTime(item.end)}\n${text}\n`;
    }).join('\n');
    downloadFile(`${getBaseFilename()}_${suffix}.srt`, srt, 'text/plain;charset=utf-8');
    showToast('SRT 파일을 다운로드했습니다.');
  }

  exportSrtBtn.addEventListener('click', () => {
    exportAsSrt([...records].reverse(), 'records');
  });

  exportSpeechSrtBtn.addEventListener('click', () => {
    exportAsSrt(speechSegments, 'speech');
  });

  exportSpeechCsvBtn.addEventListener('click', () => {
    const header = '번호,대사이름,시작시간,종료시간,시작(초),종료(초),길이(초)\n';
    const rows = speechSegments.map((s, i) => {
      const nameEsc = `"${String(s.label || `대사 ${i + 1}`).replace(/"/g, '""')}"`;
      return `${i + 1},${nameEsc},${formatTime(s.start)},${formatTime(s.end)},${s.start.toFixed(3)},${s.end.toFixed(3)},${s.duration.toFixed(3)}`;
    });
    downloadFile(`${getBaseFilename()}_speech.csv`, '\uFEFF' + header + rows.join('\n'), 'text/csv;charset=utf-8');
    showToast('음성 대사 CSV 파일을 다운로드했습니다.');
  });

  function resetWorkspaceForNewProject() {
    if (currentFile || records.length > 0 || speechSegments.length > 0) {
      const ok = window.confirm('현재 화면을 비우고 새 작업을 시작할까요?\n(현재 동영상의 편집 내용은 브라우저에 자동 저장되어 있습니다.)');
      if (!ok) return;
      if (currentFile) {
        clearTimeout(autoSaveTimer);
        saveProjectToLocalStorage();
      }
    }

    video.pause();
    stopAnimationLoop();
    if (currentObjectUrl) {
      URL.revokeObjectURL(currentObjectUrl);
      currentObjectUrl = null;
    }
    video.removeAttribute('src');
    video.load();

    currentFile = null;
    isVideoLoaded = false;
    loadedProjectBeforeVideo = false;
    importedProjectMeta = null;

    analyzer.duration = 0;
    analyzer.frameDb = null;
    analyzer.waveformPeaks = null;

    records = [];
    selectedRecordIds.clear();
    editingRecordId = null;
    recordsUndoStack = [];
    speechSegments = [];
    selectedSpeechIds.clear();
    editingSpeechId = null;
    speechUndoStack = [];
    nextRecordId = 1;
    playStartTime = null;
    activeSegmentPlayback = null;

    hideSegmentPlayBadge();
    resetWaveformZoom();
    setPlayerControlsEnabled(false);
    setAnalysisControlsEnabled(false);
    updatePlayButtonUI(false);

    emptyOverlay.classList.remove('hidden');
    fileMeta.textContent = '불러온 파일 없음';
    fileMeta.title = '';
    currentTimeDisplay.textContent = '00:00.000';
    totalDurationDisplay.textContent = '00:00.000';
    analysisStatus.textContent = '파일을 불러오면 음성을 분석합니다.';
    saveStatusBadge.classList.add('hidden');

    resetLiveTimer();
    renderRecords();
    renderSpeechSegments();
    drawWaveform();
    updateSaveProjectButtonState();
    showToast('새 작업을 시작할 준비가 되었습니다.');
  }

  newProjectBtn.addEventListener('click', resetWorkspaceForNewProject);

  // Project Save / Load (.json)
  saveProjectBtn.addEventListener('click', () => {
    const data = buildProjectData();
    const json = JSON.stringify(data, null, 2);
    downloadFile(`${getBaseFilename()}_autotime.json`, json, 'application/json;charset=utf-8');
    saveProjectToLocalStorage();
    showToast('프로젝트 파일(.json)로 저장했습니다.');
  });

  projectFileInput.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!data || (!Array.isArray(data.records) && !Array.isArray(data.speechSegments))) {
        showToast('올바른 AutoTime 프로젝트(.json) 파일이 아닙니다.');
        return;
      }

      importedProjectMeta = { videoName: data.videoName || '' };
      applyProjectData(data);

      if (currentFile) {
        loadedProjectBeforeVideo = false;
        saveProjectToLocalStorage();
        analysisStatus.textContent = `프로젝트 불러옴 · 대사 ${speechSegments.length}개`;
        showToast(`프로젝트를 불러왔습니다. (기록 ${records.length}개 · 대사 ${speechSegments.length}개)`);
      } else {
        loadedProjectBeforeVideo = true;
        const hintName = data.videoName ? ` (${data.videoName})` : '';
        fileMeta.textContent = `프로젝트 로드됨${hintName} — 동영상을 열어 이어서 작업하세요`;
        analysisStatus.textContent = `프로젝트 불러옴 · 대사 ${speechSegments.length}개`;
        showToast(`프로젝트를 불러왔습니다. 해당 동영상${hintName}을 열면 바로 이어서 작업할 수 있습니다.`);
      }
    } catch (err) {
      console.error('Project import failed:', err);
      showToast('프로젝트 파일을 읽는 중 오류가 발생했습니다.');
    }
  });

  copyRecordsBtn.addEventListener('click', async () => {
    const ordered = [...records].reverse();
    const lines = ordered.map((r, i) =>
      `#${i + 1}\t${formatTime(r.start)} ~ ${formatTime(r.end)}\t${formatSec(r.duration)}${r.note ? '\t' + r.note : ''}`
    );
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      showToast('기록 목록을 클립보드에 복사했습니다.');
    } catch {
      showToast('클립보드 복사에 실패했습니다.');
    }
  });

  clearRecordsBtn.addEventListener('click', () => {
    if (records.length === 0) return;
    pushRecordsUndo();
    records = [];
    selectedRecordIds.clear();
    editingRecordId = null;
    nextRecordId = 1;
    renderRecords();
    drawWaveform();
    scheduleAutoSave();
    showToast('기록 목록을 비웠습니다.');
  });

  importAllSpeechBtn.addEventListener('click', () => {
    if (speechSegments.length === 0) return;
    // 시간 순서대로 기록 목록에 추가
    speechSegments.forEach((seg) => {
      const label = (seg.label || '').trim() || `음성 분석 대사 #${seg.id}`;
      addRecord(seg.start, seg.end, label);
    });
    switchTab('records');
    showToast(`분석된 대사 ${speechSegments.length}개를 기록 목록으로 복사했습니다.`);
  });

  /* =========================================================
   * Event Listeners & Keyboard Shortcuts
   * ========================================================= */
  videoFileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) handleFileSelected(file);
    e.target.value = '';
  });

  // Drag & Drop support
  ['dragenter', 'dragover'].forEach((evt) => {
    dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropZone.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach((evt) => {
    dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropZone.classList.remove('drag-over');
    });
  });

  dropZone.addEventListener('drop', (e) => {
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleFileSelected(file);
  });

  playPauseBtn.addEventListener('click', togglePlayPause);
  stepBackBtn.addEventListener('click', () => seekBy(-1));
  stepFwdBtn.addEventListener('click', () => seekBy(1));
  fineBackBtn.addEventListener('click', () => seekBy(-0.1));
  fineFwdBtn.addEventListener('click', () => seekBy(0.1));

  playbackRateSelect.addEventListener('change', () => {
    video.playbackRate = Number(playbackRateSelect.value);
  });

  // Sliders
  function updateSliderLabels() {
    thresholdVal.textContent = `${thresholdSlider.value} dB`;
    minSpeechVal.textContent = `${Number(minSpeechSlider.value).toFixed(2)}초`;
    minSilenceVal.textContent = `${Number(minSilenceSlider.value).toFixed(2)}초`;
  }

  [thresholdSlider, minSpeechSlider, minSilenceSlider].forEach((slider) => {
    slider.addEventListener('input', () => {
      updateSliderLabels();
      recomputeSpeechSegments();
    });
  });

  reanalyzeBtn.addEventListener('click', () => {
    if (currentFile) runAudioAnalysis(currentFile, { preserveExistingSpeech: false });
  });

  // Tabs
  function switchTab(tabName) {
    const isRecords = tabName === 'records';
    tabRecords.classList.toggle('active', isRecords);
    tabRecords.setAttribute('aria-selected', String(isRecords));
    panelRecords.classList.toggle('active', isRecords);

    tabSpeech.classList.toggle('active', !isRecords);
    tabSpeech.setAttribute('aria-selected', String(!isRecords));
    panelSpeech.classList.toggle('active', !isRecords);
  }

  tabRecords.addEventListener('click', () => switchTab('records'));
  tabSpeech.addEventListener('click', () => switchTab('speech'));

  // Records Edit Toolbar Listeners
  selectAllRecordsCheckbox.addEventListener('change', (e) => {
    if (e.target.checked) {
      records.forEach((r) => selectedRecordIds.add(r.id));
    } else {
      selectedRecordIds.clear();
    }
    renderRecords();
    drawWaveform();
  });

  mergeRecordsBtn.addEventListener('click', mergeSelectedRecords);
  deleteSelectedRecordsBtn.addEventListener('click', deleteSelectedRecords);
  undoRecordsBtn.addEventListener('click', undoRecordsEdit);

  // Speech Edit Toolbar Listeners
  selectAllSpeechCheckbox.addEventListener('change', (e) => {
    if (e.target.checked) {
      speechSegments.forEach((s) => selectedSpeechIds.add(s.id));
    } else {
      selectedSpeechIds.clear();
    }
    renderSpeechSegments();
    drawWaveform();
  });

  mergeSpeechBtn.addEventListener('click', mergeSelectedSpeechSegments);
  deleteSelectedSpeechBtn.addEventListener('click', deleteSelectedSpeechSegments);
  undoSpeechBtn.addEventListener('click', undoSpeechEdit);

  // Global Keyboard Shortcuts
  document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (!isVideoLoaded) return;

    if (e.code === 'Space') {
      e.preventDefault();
      togglePlayPause();
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      seekBy(e.shiftKey ? -0.1 : -1);
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      seekBy(e.shiftKey ? 0.1 : 1);
    }
  });

  // Initial render
  updateSliderLabels();
  drawWaveform();
})();
