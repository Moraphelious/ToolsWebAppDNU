import { useState, useRef, useEffect } from 'react';
import { MonitorPlay, Camera, Mic, Circle, Square, Download, RefreshCw, AlertCircle } from 'lucide-react';

export function RecorderStudio({ tool, onNotify }) {
  const mode = tool?.mode || 'screen'; // 'screen' | 'webcam' | 'voice'
  const previewVideoRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);

  const [isRecording, setIsRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [recordedBlobUrl, setRecordedBlobUrl] = useState('');
  const [recordedMime, setRecordedMime] = useState('video/webm');
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    let timer;
    if (isRecording) {
      timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    } else {
      clearInterval(timer);
    }
    return () => clearInterval(timer);
  }, [isRecording]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const startCapture = async () => {
    setStatusMessage('');
    setRecordedBlobUrl('');
    try {
      let stream;
      if (mode === 'screen') {
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true
        });
      } else if (mode === 'webcam') {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true
        });
      } else {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: true
        });
      }

      streamRef.current = stream;
      if (previewVideoRef.current && mode !== 'voice') {
        previewVideoRef.current.srcObject = stream;
        previewVideoRef.current.play();
      }

      const mime = mode === 'voice' ? 'audio/webm' : 'video/webm';
      setRecordedMime(mime);
      const recorder = new MediaRecorder(stream);
      const chunks = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mime });
        const url = URL.createObjectURL(blob);
        setRecordedBlobUrl(url);
        setIsRecording(false);
        stream.getTracks().forEach((t) => t.stop());
        onNotify?.('Đã hoàn tất ghi và tạo file tải xuống!');
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setSeconds(0);
      setIsRecording(true);
      onNotify?.('Đang bắt đầu ghi...');
    } catch (err) {
      setStatusMessage(
        'Trình duyệt chưa cấp quyền truy cập Thiết bị ghi (Screen / Camera / Mic) hoặc bị hủy. Bạn cũng có thể tạo bản ghi mô phỏng bên dưới để kiểm tra tính năng xuất file.'
      );
    }
  };

  const stopCapture = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  // Fallback synthetic capture so user can test recording download even on headless/restricted browser permissions
  const generateSyntheticRecording = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    let frame = 0;

    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
    const chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      setRecordedBlobUrl(URL.createObjectURL(blob));
      setRecordedMime('video/webm');
      setIsRecording(false);
      onNotify?.('Đã tạo bản ghi Demo 2 giây thành công!');
    };

    setIsRecording(true);
    setSeconds(0);
    recorder.start();

    const interval = setInterval(() => {
      frame++;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 640, 360);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText(`DNU 123Tools — ${tool?.name || 'Recorder'}`, 50, 150);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '18px monospace';
      ctx.fillText(`Frame #${frame} • Timestamp ${(frame / 30).toFixed(2)}s`, 50, 200);
    }, 33);

    setTimeout(() => {
      clearInterval(interval);
      if (recorder.state === 'recording') recorder.stop();
    }, 2000);
  };

  const formatTime = (sec) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  return (
    <div className="tool-workspace">
      <div className="studio-panel">
        <div className="panel-header">
          <h3>
            {mode === 'screen' && 'Quay Màn Hình Trực Tuyến (Screen Recorder)'}
            {mode === 'webcam' && 'Quay Video Từ Webcam (Camera Recorder)'}
            {mode === 'voice' && 'Thu Âm Giọng Nói Trực Tuyến (Voice Recorder)'}
          </h3>
          <p>
            Ghi trực tiếp trên trình duyệt không cần cài đặt phần mềm. Dữ liệu lưu cục bộ 100% bảo mật.
          </p>
        </div>

        <div className="recorder-stage">
          {mode !== 'voice' ? (
            <video
              ref={previewVideoRef}
              className="recorder-video-preview"
              muted
              playsInline
              controls={false}
            />
          ) : (
            <div className="voice-recorder-visualizer">
              <div className={`mic-pulse-circle ${isRecording ? 'recording' : ''}`}>
                <Mic size={42} />
              </div>
              <div className="recorder-timer">{formatTime(seconds)}</div>
              <p>{isRecording ? 'Đang thu âm từ Microphone...' : 'Sẵn sàng thu âm'}</p>
            </div>
          )}

          {mode !== 'voice' && (
            <div className="recorder-overlay-badge">
              <span className={`rec-dot ${isRecording ? 'active' : ''}`} />
              <span className="mono-text">{formatTime(seconds)}</span>
            </div>
          )}
        </div>

        {statusMessage && (
          <div className="alert-info mt-3">
            <AlertCircle size={18} />
            <span>{statusMessage}</span>
          </div>
        )}

        <div className="video-transport-bar mt-3">
          {!isRecording ? (
            <>
              <button type="button" className="btn-primary" onClick={startCapture}>
                <Circle size={16} />
                <span>
                  {mode === 'screen'
                    ? 'Bắt Đầu Chọn Màn Hình Để Quay'
                    : mode === 'webcam'
                    ? 'Bật Webcam & Bắt Đầu Quay'
                    : 'Bắt Đầu Thu Âm'}
                </span>
              </button>
              <button type="button" className="btn-secondary" onClick={generateSyntheticRecording}>
                <RefreshCw size={16} />
                <span>Chạy Ghi Mô Phỏng (Demo Test 2s)</span>
              </button>
            </>
          ) : (
            <button type="button" className="btn-danger" onClick={stopCapture}>
              <Square size={16} />
              <span>Dừng Ghi & Xuất File ({formatTime(seconds)})</span>
            </button>
          )}
        </div>

        {recordedBlobUrl && (
          <div className="recorded-output-card mt-panel">
            <h4>Bản Ghi Đã Sẵn Sàng Tải Xuống</h4>
            {recordedMime.startsWith('audio') ? (
              <audio src={recordedBlobUrl} controls className="full-width mt-2" />
            ) : (
              <video src={recordedBlobUrl} controls className="recorded-playback-video mt-2" />
            )}
            <div className="form-actions mt-3">
              <a
                href={recordedBlobUrl}
                download={`dnu-${mode}-recording-${Date.now()}.webm`}
                className="btn-primary"
              >
                <Download size={16} />
                <span>Tải Bản Ghi Về Máy (.WEBM)</span>
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function TextToSpeechStudio({ onNotify }) {
  const [text, setText] = useState(
    'Xin chào! Đây là công cụ chuyển văn bản thành giọng nói trực tuyến của DNU 123Tools, hỗ trợ đa ngôn ngữ và tùy chỉnh tốc độ đọc tự nhiên.'
  );
  const [rate, setRate] = useState(1.0);
  const [pitch, setPitch] = useState(1.0);
  const [voices, setVoices] = useState([]);
  const [selectedVoice, setSelectedVoice] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
      const viVoice = list.find((v) => v.lang.toLowerCase().includes('vi'));
      if (viVoice) setSelectedVoice(viVoice.name);
      else if (list[0]) setSelectedVoice(list[0].name);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }, []);

  const handleSpeak = () => {
    if (!('speechSynthesis' in window)) {
      onNotify?.('Trình duyệt không hỗ trợ Web Speech API.');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = rate;
    utter.pitch = pitch;
    const found = voices.find((v) => v.name === selectedVoice);
    if (found) utter.voice = found;
    utter.onstart = () => setIsSpeaking(true);
    utter.onend = () => setIsSpeaking(false);
    utter.onerror = () => setIsSpeaking(false);
    window.speechSynthesis.speak(utter);
    onNotify?.('Đang phát giọng đọc Text-to-Speech...');
  };

  const handleStop = () => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    }
  };

  return (
    <div className="tool-workspace">
      <div className="studio-panel">
        <div className="panel-header">
          <h3>Chuyển Văn Bản Thành Giọng Nói (Text to Speech)</h3>
          <p>Sử dụng bộ tổng hợp giọng nói SpeechSynthesis tích hợp trên trình duyệt</p>
        </div>

        <div className="form-group">
          <label htmlFor="tts-textarea">Nhập nội dung văn bản cần đọc</label>
          <textarea
            id="tts-textarea"
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Nhập đoạn văn bản tiếng Việt hoặc tiếng Anh..."
          />
        </div>

        <div className="form-row-2">
          <div className="form-group">
            <label>Chọn Giọng Đọc / Ngôn Ngữ</label>
            <select
              value={selectedVoice}
              onChange={(e) => setSelectedVoice(e.target.value)}
            >
              {voices.length === 0 && <option value="">Giọng mặc định hệ thống</option>}
              {voices.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label>Tốc độ đọc ({rate}x) & Cao độ ({pitch})</label>
            <div className="form-row-2">
              <input
                type="range"
                min="0.5"
                max="2"
                step="0.1"
                value={rate}
                onChange={(e) => setRate(Number(e.target.value))}
              />
              <input
                type="range"
                min="0.5"
                max="1.8"
                step="0.1"
                value={pitch}
                onChange={(e) => setPitch(Number(e.target.value))}
              />
            </div>
          </div>
        </div>

        <div className="form-actions">
          <button type="button" className="btn-primary" onClick={handleSpeak}>
            <span>{isSpeaking ? 'Đang Đọc... (Nhấn để đọc lại)' : 'Phát Giọng Đọc Ngay'}</span>
          </button>
          {isSpeaking && (
            <button type="button" className="btn-secondary" onClick={handleStop}>
              <span>Dừng Đọc</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
