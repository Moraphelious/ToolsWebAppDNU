import { useState, useRef, useEffect } from 'react';
import JSZip from 'jszip';
import {
  Image, FileCode, Archive, FolderOpen, Upload, Download,
  RefreshCw, ArrowRightLeft, FileCheck, Plus
} from 'lucide-react';

export function ConverterStudio({ tool, onNotify }) {
  const mode = tool?.mode || 'image'; // 'image' | 'audio-conv' | 'doc'
  const canvasRef = useRef(null);

  // Image Converter state
  const [imgSrc, setImgSrc] = useState('');
  const [imgName, setImgName] = useState('dnu-sample-illustration.png');
  const [targetFormat, setTargetFormat] = useState('image/webp');
  const [quality, setQuality] = useState(0.9);
  const [convertedImgUrl, setConvertedImgUrl] = useState('');
  const [convertedSizeKb, setConvertedSizeKb] = useState(0);

  // Document/Data Converter state
  const [docInput, setDocInput] = useState(
    JSON.stringify(
      [
        { id: 1, tool: 'Shortlink Creator', category: 'Shortlink', status: 'Active' },
        { id: 2, tool: 'Video Editor', category: 'Video', status: 'Active' },
        { id: 3, tool: 'PDF Merger', category: 'PDF', status: 'Active' }
      ],
      null,
      2
    )
  );
  const [docOutType, setDocOutType] = useState('csv');
  const [docOutput, setDocOutput] = useState('');

  // Generate a default crisp sample artwork on Canvas so user can convert PNG/JPG/WEBP right away
  useEffect(() => {
    if (mode !== 'image') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    if (!imgSrc) {
      const w = 640;
      const h = 360;
      canvas.width = w;
      canvas.height = h;
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#0f172a');
      g.addColorStop(0.5, '#0369a1');
      g.addColorStop(1, '#0d9488');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.arc(520, 90, 110, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 30px "Be Vietnam Pro", sans-serif';
      ctx.fillText('DNU 123Tools Image Converter', 42, 165);
      ctx.fillStyle = '#bae6fd';
      ctx.font = '18px "JetBrains Mono", monospace';
      ctx.fillText('PNG ⇄ JPG ⇄ WEBP • Real-time Canvas Engine', 42, 210);

      exportCanvasImage(canvas, targetFormat, quality);
    } else {
      const imageObj = new window.Image();
      imageObj.onload = () => {
        canvas.width = imageObj.width;
        canvas.height = imageObj.height;
        ctx.drawImage(imageObj, 0, 0);
        exportCanvasImage(canvas, targetFormat, quality);
      };
      imageObj.src = imgSrc;
    }
  }, [mode, imgSrc, targetFormat, quality]);

  const exportCanvasImage = (canvas, fmt, q) => {
    const dataUrl = canvas.toDataURL(fmt, q);
    setConvertedImgUrl(dataUrl);
    const approxBytes = Math.round((dataUrl.length * 3) / 4);
    setConvertedSizeKb((approxBytes / 1024).toFixed(1));
  };

  const handleUploadImage = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setImgName(f.name);
    setImgSrc(URL.createObjectURL(f));
    onNotify?.(`Đã nạp ảnh "${f.name}" để chuyển đổi!`);
  };

  // Document conversion handler
  useEffect(() => {
    if (mode !== 'doc') return;
    try {
      const parsed = JSON.parse(docInput);
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      if (docOutType === 'csv') {
        const keys = Object.keys(arr[0] || {});
        const header = keys.join(',');
        const rows = arr.map((row) => keys.map((k) => `"${row[k] ?? ''}"`).join(',')).join('\n');
        setDocOutput(`${header}\n${rows}`);
      } else if (docOutType === 'md') {
        const keys = Object.keys(arr[0] || {});
        const header = `| ${keys.join(' | ')} |`;
        const sep = `| ${keys.map(() => '---').join(' | ')} |`;
        const rows = arr.map((row) => `| ${keys.map((k) => row[k] ?? '').join(' | ')} |`).join('\n');
        setDocOutput(`${header}\n${sep}\n${rows}`);
      } else if (docOutType === 'html') {
        const keys = Object.keys(arr[0] || {});
        const ths = keys.map((k) => `      <th>${k}</th>`).join('\n');
        const trs = arr
          .map(
            (row) =>
              `    <tr>\n${keys.map((k) => `      <td>${row[k] ?? ''}</td>`).join('\n')}\n    </tr>`
          )
          .join('\n');
        setDocOutput(`<table>\n  <thead>\n    <tr>\n${ths}\n    </tr>\n  </thead>\n  <tbody>\n${trs}\n  </tbody>\n</table>`);
      }
    } catch {
      setDocOutput('// Dữ liệu đầu vào chưa đúng chuẩn JSON. Vui lòng kiểm tra dấu ngoặc.');
    }
  }, [mode, docInput, docOutType]);

  const extMap = {
    'image/webp': 'webp',
    'image/jpeg': 'jpg',
    'image/png': 'png'
  };

  if (mode === 'doc') {
    return (
      <div className="tool-workspace">
        <div className="studio-panel">
          <div className="panel-header">
            <h3>Chuyển Đổi Dữ Liệu & Tài Liệu (JSON ⇄ CSV / Markdown / HTML Table)</h3>
            <p>Chuyển đổi cấu trúc dữ liệu tức thì và tải về file tương ứng</p>
          </div>

          <div className="shortlink-grid">
            <div className="form-group">
              <label>Dữ liệu nguồn (JSON Array)</label>
              <textarea
                rows={10}
                className="mono-textarea"
                value={docInput}
                onChange={(e) => setDocInput(e.target.value)}
              />
            </div>

            <div className="form-group">
              <div className="slider-header">
                <label>Định dạng đích:</label>
                <div className="btn-group-row">
                  {['csv', 'md', 'html'].map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`btn-secondary btn-sm ${docOutType === t ? 'active-toggle' : ''}`}
                      onClick={() => setDocOutType(t)}
                    >
                      {t.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
              <textarea rows={10} className="mono-textarea" value={docOutput} readOnly />
            </div>
          </div>

          <div className="form-actions mt-3">
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                const blob = new Blob([docOutput], { type: 'text/plain;charset=utf-8' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `dnu-converted.${docOutType}`;
                a.click();
                onNotify?.(`Đã xuất file .${docOutType.toUpperCase()} thành công!`);
              }}
            >
              <Download size={16} />
              <span>Tải File .{docOutType.toUpperCase()} Về Máy</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="tool-workspace">
      <div className="studio-panel">
        <div className="panel-header-flex">
          <div>
            <h3>Chuyển Đổi Định Dạng Hình Ảnh (PNG / JPG / WEBP)</h3>
            <p>
              Đang xử lý: <strong>{imgName}</strong> • Dung lượng sau chuyển đổi:{' '}
              <strong>{convertedSizeKb} KB</strong>
            </p>
          </div>
          <label className="btn-secondary btn-sm cursor-pointer">
            <Upload size={15} />
            <span>Chọn Ảnh Từ Máy Tính</span>
            <input type="file" accept="image/*" hidden onChange={handleUploadImage} />
          </label>
        </div>

        <div className="shortlink-grid">
          <div className="converter-preview-box">
            <canvas ref={canvasRef} className="converter-canvas" />
          </div>

          <div>
            <div className="form-group">
              <label>Chọn định dạng ảnh đầu ra (Target Format)</label>
              <select
                value={targetFormat}
                onChange={(e) => setTargetFormat(e.target.value)}
              >
                <option value="image/webp">WEBP (Tối ưu cho Web, dung lượng nhẹ nhất)</option>
                <option value="image/png">PNG (Giữ nguyên độ nét Lossless & nền trong suốt)</option>
                <option value="image/jpeg">JPG / JPEG (Tương thích mọi thiết bị)</option>
              </select>
            </div>

            {targetFormat !== 'image/png' && (
              <div className="form-group">
                <div className="slider-header">
                  <label>Chất lượng nén ảnh (Quality)</label>
                  <span className="mono-badge">{Math.round(quality * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="1"
                  step="0.05"
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                />
              </div>
            )}

            <div className="form-actions mt-3">
              {convertedImgUrl && (
                <a
                  href={convertedImgUrl}
                  download={`dnu-converted.${extMap[targetFormat]}`}
                  className="btn-primary full-width"
                  onClick={() =>
                    onNotify?.(`Đã tải ảnh định dạng .${extMap[targetFormat].toUpperCase()}!`)
                  }
                >
                  <Download size={16} />
                  <span>
                    Tải Ảnh .{extMap[targetFormat].toUpperCase()} ({convertedSizeKb} KB)
                  </span>
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ArchiveStudio({ tool, onNotify }) {
  const [activeMode, setActiveMode] = useState(tool?.mode || 'extract'); // 'extract' | 'create'
  const [extractedEntries, setExtractedEntries] = useState([]);
  const [zipFileName, setZipFileName] = useState('dnu-starter-bundle.zip');
  const [filesToZip, setFilesToZip] = useState([
    { name: 'README-DNU.txt', content: 'Chao mung ban den voi DNU 123Tools Archive Studio!' },
    { name: 'config.json', content: JSON.stringify({ app: 'DNU 123Tools', version: '2.0.0' }, null, 2) }
  ]);
  const [newFileName, setNewFileName] = useState('');
  const [newFileContent, setNewFileContent] = useState('');

  // Populate a real sample ZIP on mount so user can test extraction immediately
  useEffect(() => {
    let mounted = true;
    (async () => {
      const zip = new JSZip();
      zip.file('welcome-dnu-123tools.txt', 'File van ban mau ben trong goi ZIP.');
      zip.file('shortlinks-sample.json', JSON.stringify({ slug: 'dnu-2026', clicks: 99 }, null, 2));
      const blob = await zip.generateAsync({ type: 'blob' });
      const loaded = await JSZip.loadAsync(blob);
      const list = [];
      loaded.forEach((relPath, entry) => {
        if (!entry.dir) {
          list.push({ name: relPath, entry });
        }
      });
      if (mounted) setExtractedEntries(list);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const handleUploadZipToExtract = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const loaded = await JSZip.loadAsync(file);
      const list = [];
      loaded.forEach((relPath, entry) => {
        if (!entry.dir) list.push({ name: relPath, entry });
      });
      setZipFileName(file.name);
      setExtractedEntries(list);
      onNotify?.(`Đã giải nén "${file.name}" (${list.length} tệp tin bên trong)!`);
    } catch {
      onNotify?.('Tệp tải lên không phải là file .ZIP hợp lệ.');
    }
  };

  const handleDownloadSingleExtracted = async (item) => {
    const blob = await item.entry.async('blob');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = item.name.split('/').pop();
    a.click();
    onNotify?.(`Đã tải tệp "${item.name}"!`);
  };

  const handleUploadFilesForCreateZip = async (e) => {
    const list = Array.from(e.target.files || []);
    if (list.length === 0) return;
    const added = [];
    for (const f of list) {
      const buf = await f.arrayBuffer();
      added.push({ name: f.name, content: buf, isBinary: true });
    }
    setFilesToZip([...filesToZip, ...added]);
    onNotify?.(`Đã thêm ${added.length} tệp vào danh sách chờ nén ZIP!`);
  };

  const handleAddTextFileToZip = () => {
    if (!newFileName.trim()) return;
    setFilesToZip([
      ...filesToZip,
      { name: newFileName.trim(), content: newFileContent || 'Empty file' }
    ]);
    setNewFileName('');
    setNewFileContent('');
  };

  const handleBuildAndDownloadZip = async () => {
    const zip = new JSZip();
    filesToZip.forEach((f) => {
      zip.file(f.name, f.content);
    });
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dnu-archive-${Date.now()}.zip`;
    a.click();
    onNotify?.('Đã đóng gói và tải xuống file .ZIP thành công!');
  };

  return (
    <div className="tool-workspace">
      <div className="studio-tabs">
        <button
          type="button"
          className={`studio-tab ${activeMode === 'extract' ? 'active' : ''}`}
          onClick={() => setActiveMode('extract')}
        >
          <FolderOpen size={16} />
          <span>Giải Nén File ZIP (Archive Extractor)</span>
        </button>
        <button
          type="button"
          className={`studio-tab ${activeMode === 'create' ? 'active' : ''}`}
          onClick={() => setActiveMode('create')}
        >
          <Archive size={16} />
          <span>Nén Nhiều File Thành ZIP (ZIP Creator)</span>
        </button>
      </div>

      {activeMode === 'extract' ? (
        <div className="studio-panel">
          <div className="panel-header-flex">
            <div>
              <h3>Giải Nén File .ZIP Trực Tuyến</h3>
              <p>
                Đang mở gói: <strong>{zipFileName}</strong> ({extractedEntries.length} tệp bên trong)
              </p>
            </div>
            <label className="btn-primary btn-sm cursor-pointer">
              <Upload size={15} />
              <span>Chọn File .ZIP Để Giải Nén</span>
              <input type="file" accept=".zip,application/zip" hidden onChange={handleUploadZipToExtract} />
            </label>
          </div>

          <div className="pdf-queue-list">
            {extractedEntries.map((item, idx) => (
              <div key={idx} className="pdf-file-card">
                <div className="pdf-file-info">
                  <FileCheck size={18} className="text-sky" />
                  <div>
                    <strong>{item.name}</strong>
                    <span>Sẵn sàng trích xuất độc lập</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => handleDownloadSingleExtracted(item)}
                >
                  <Download size={14} />
                  <span>Tải Lẻ File Này</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="studio-panel">
          <div className="panel-header-flex">
            <div>
              <h3>Đóng Gói & Nén Nhiều File Thành .ZIP</h3>
              <p>Chọn tệp từ máy tính hoặc tạo nhanh file văn bản để đóng gói thành 1 file ZIP</p>
            </div>
            <label className="btn-secondary btn-sm cursor-pointer">
              <Upload size={15} />
              <span>Thêm File Từ Máy Tính</span>
              <input type="file" multiple hidden onChange={handleUploadFilesForCreateZip} />
            </label>
          </div>

          <div className="pdf-queue-list mb-3">
            {filesToZip.map((f, idx) => (
              <div key={idx} className="pdf-file-card">
                <div className="pdf-file-info">
                  <Archive size={17} className="text-sky" />
                  <strong>{f.name}</strong>
                </div>
              </div>
            ))}
          </div>

          <div className="form-row-2">
            <div className="form-group">
              <label>Hoặc tạo thêm file text mới trong gói ZIP (Tên file)</label>
              <input
                type="text"
                placeholder="note.txt"
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label>Nội dung file text</label>
              <div className="slug-prefix-box">
                <input
                  type="text"
                  placeholder="Nội dung bên trong..."
                  value={newFileContent}
                  onChange={(e) => setNewFileContent(e.target.value)}
                />
                <button type="button" className="btn-secondary btn-sm" onClick={handleAddTextFileToZip}>
                  <Plus size={14} /> Thêm
                </button>
              </div>
            </div>
          </div>

          <div className="form-actions mt-3">
            <button type="button" className="btn-primary" onClick={handleBuildAndDownloadZip}>
              <Download size={16} />
              <span>Nén Tất Cả ({filesToZip.length} file) & Tải Về .ZIP</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
