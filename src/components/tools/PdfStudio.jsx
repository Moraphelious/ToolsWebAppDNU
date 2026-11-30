import { useState, useEffect } from 'react';
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';
import {
  Files, FileOutput, RotateCw, Hash, ShieldCheck, FileImage,
  FileText, Upload, Download, Sparkles, CheckCircle2, Trash2
} from 'lucide-react';

// Generate a 3-page sample PDF in memory so user can immediately test Split, Rotate, Page Numbers, Watermark, etc.
async function generateSamplePdfBytes(label = 'DNU 123Tools Document') {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  pdfDoc.setTitle('DNU 123Tools Sample PDF');
  pdfDoc.setAuthor('DNU Web Studio');

  for (let i = 1; i <= 3; i++) {
    const page = pdfDoc.addPage([595.28, 841.89]); // A4
    const { width, height } = page.getSize();

    // Header bar
    page.drawRectangle({
      x: 40,
      y: height - 90,
      width: width - 80,
      height: 45,
      color: rgb(0.06, 0.09, 0.16)
    });

    page.drawText(`${label} - SAMPLE PAGE ${i}`, {
      x: 56,
      y: height - 73,
      size: 14,
      font: boldFont,
      color: rgb(0.22, 0.74, 0.97)
    });

    page.drawText(
      `This is page ${i} of 3 generated inside your browser using pdf-lib.`,
      {
        x: 50,
        y: height - 140,
        size: 12,
        font,
        color: rgb(0.2, 0.25, 0.33)
      }
    );

    page.drawText(
      'You can test Split, Merge, Rotate, Add Page Numbers, or Watermark right now!',
      {
        x: 50,
        y: height - 165,
        size: 11,
        font,
        color: rgb(0.4, 0.45, 0.55)
      }
    );
  }

  return await pdfDoc.save();
}

export function PdfStudio({ tool, onNotify }) {
  const mode = tool?.mode || 'merge';
  const [pdfFiles, setPdfFiles] = useState([]); // Array of { name, bytes, pageCount }
  const [imageFiles, setImageFiles] = useState([]); // For JPG/PNG to PDF
  const [splitRange, setSplitRange] = useState('1-2');
  const [rotateDeg, setRotateDeg] = useState(90);
  const [watermarkText, setWatermarkText] = useState('CONFIDENTIAL • DNU TOOLS');
  const [textDocContent, setTextDocContent] = useState(
    'DNU 123TOOLS - BAO CAO TAI LIEU PDF\n\n1. Gioi thieu:\nCong cu tao file PDF truc tiep tu van ban thuan tuy ngay tren trinh duyet ma khong can cai dat phan mem.\n\n2. Tinh nang:\n- Ho tro dinh dang trang chuan A4.\n- Xuong dong tu dong va nhung font Helvetica tieu chuan.\n- Bao mat 100% du lieu tai may khach (Client-side).'
  );
  const [outputUrl, setOutputUrl] = useState('');
  const [outputName, setOutputName] = useState('dnu-processed.pdf');
  const [inspectMeta, setInspectMeta] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Load a sample PDF automatically so user can test immediately without hunting for a file
  useEffect(() => {
    let mounted = true;
    (async () => {
      const sampleA = await generateSamplePdfBytes('Tai Lieu Mau A');
      const sampleB = await generateSamplePdfBytes('Tai Lieu Mau B');
      if (!mounted) return;
      setPdfFiles([
        { name: 'tai-lieu-mau-A.pdf', bytes: sampleA, pageCount: 3 },
        { name: 'tai-lieu-mau-B.pdf', bytes: sampleB, pageCount: 3 }
      ]);
      setInspectMeta({
        title: 'DNU 123Tools Sample PDF',
        author: 'DNU Web Studio',
        pages: 3,
        pageSize: '595 x 842 pts (A4)'
      });
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const handleUploadPdfs = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const loaded = [];
    for (const f of files) {
      try {
        const buf = await f.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const doc = await PDFDocument.load(bytes);
        loaded.push({
          name: f.name,
          bytes,
          pageCount: doc.getPageCount()
        });

        setInspectMeta({
          title: doc.getTitle() || f.name,
          author: doc.getAuthor() || 'Không rõ',
          pages: doc.getPageCount(),
          pageSize: 'A4 / Standard PDF'
        });
      } catch {
        onNotify?.(`File "${f.name}" không phải là PDF hợp lệ hoặc bị khóa mật khẩu.`);
      }
    }

    if (loaded.length > 0) {
      setPdfFiles(loaded);
      setOutputUrl('');
      onNotify?.(`Đã nạp ${loaded.length} tài liệu PDF!`);
    }
  };

  const handleUploadImages = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setImageFiles(files);
    onNotify?.(`Đã chọn ${files.length} hình ảnh để chuyển sang PDF!`);
  };

  const triggerDownload = (bytes, filename) => {
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    setOutputUrl(url);
    setOutputName(filename);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
  };

  const handleProcessPdf = async () => {
    setIsProcessing(true);
    try {
      if (mode === 'txt2pdf') {
        const pdfDoc = await PDFDocument.create();
        const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
        const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
        const page = pdfDoc.addPage([595.28, 841.89]);
        const { height } = page.getSize();

        page.drawText('DNU 123TOOLS — GENERATED PDF DOCUMENT', {
          x: 50,
          y: height - 60,
          size: 14,
          font: bold,
          color: rgb(0.05, 0.35, 0.65)
        });

        // Strip accents for standard Helvetica safety or keep ASCII
        const safeText = textDocContent
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/đ/g, 'd')
          .replace(/Đ/g, 'D');

        const lines = safeText.split('\n');
        let y = height - 100;
        for (const line of lines) {
          if (y < 60) break;
          page.drawText(line.slice(0, 85), {
            x: 50,
            y,
            size: 11,
            font,
            color: rgb(0.15, 0.2, 0.28)
          });
          y -= 18;
        }

        const saved = await pdfDoc.save();
        triggerDownload(saved, 'dnu-document-from-text.pdf');
        onNotify?.('Đã tạo và tải xuống file PDF từ văn bản!');
        setIsProcessing(false);
        return;
      }

      if (mode === 'img2pdf') {
        const pdfDoc = await PDFDocument.create();
        if (imageFiles.length === 0) {
          // Create a synthetic colored canvas image if user hasn't uploaded images yet
          const canvas = document.createElement('canvas');
          canvas.width = 600;
          canvas.height = 400;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#0284c7';
          ctx.fillRect(0, 0, 600, 400);
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 28px sans-serif';
          ctx.fillText('DNU 123Tools — Image to PDF Demo', 60, 200);
          const dataUrl = canvas.toDataURL('image/png');
          const img = await pdfDoc.embedPng(dataUrl);
          const page = pdfDoc.addPage([600, 400]);
          page.drawImage(img, { x: 0, y: 0, width: 600, height: 400 });
        } else {
          for (const f of imageFiles) {
            const buf = await f.arrayBuffer();
            const isPng = f.type.includes('png');
            const embedded = isPng ? await pdfDoc.embedPng(buf) : await pdfDoc.embedJpg(buf);
            const page = pdfDoc.addPage([embedded.width, embedded.height]);
            page.drawImage(embedded, {
              x: 0,
              y: 0,
              width: embedded.width,
              height: embedded.height
            });
          }
        }
        const saved = await pdfDoc.save();
        triggerDownload(saved, 'dnu-images-to-pdf.pdf');
        onNotify?.('Đã chuyển đổi hình ảnh sang file PDF thành công!');
        setIsProcessing(false);
        return;
      }

      if (pdfFiles.length === 0) {
        onNotify?.('Vui lòng tải lên ít nhất 1 file PDF!');
        setIsProcessing(false);
        return;
      }

      if (mode === 'merge') {
        const mergedPdf = await PDFDocument.create();
        for (const item of pdfFiles) {
          const srcDoc = await PDFDocument.load(item.bytes);
          const copiedPages = await mergedPdf.copyPages(srcDoc, srcDoc.getPageIndices());
          copiedPages.forEach((p) => mergedPdf.addPage(p));
        }
        const saved = await mergedPdf.save();
        triggerDownload(saved, 'dnu-merged-document.pdf');
        onNotify?.(`Đã gộp ${pdfFiles.length} file PDF thành 1 file duy nhất!`);
      } else if (mode === 'split') {
        const srcDoc = await PDFDocument.load(pdfFiles[0].bytes);
        const total = srcDoc.getPageCount();
        const outDoc = await PDFDocument.create();

        // Parse range like "1-2, 3"
        const indices = new Set();
        splitRange.split(',').forEach((part) => {
          const trimmed = part.trim();
          if (trimmed.includes('-')) {
            const [s, e] = trimmed.split('-').map((n) => parseInt(n, 10));
            if (!isNaN(s) && !isNaN(e)) {
              for (let p = s; p <= e; p++) {
                if (p >= 1 && p <= total) indices.add(p - 1);
              }
            }
          } else {
            const p = parseInt(trimmed, 10);
            if (!isNaN(p) && p >= 1 && p <= total) indices.add(p - 1);
          }
        });

        const finalIndices = indices.size > 0 ? Array.from(indices) : [0];
        const copied = await outDoc.copyPages(srcDoc, finalIndices);
        copied.forEach((p) => outDoc.addPage(p));
        const saved = await outDoc.save();
        triggerDownload(saved, `dnu-split-pages-${splitRange}.pdf`);
        onNotify?.(`Đã tách ${finalIndices.length} trang PDF thành công!`);
      } else if (mode === 'rotate') {
        const srcDoc = await PDFDocument.load(pdfFiles[0].bytes);
        srcDoc.getPages().forEach((page) => {
          const cur = page.getRotation().angle;
          page.setRotation(degrees((cur + rotateDeg) % 360));
        });
        const saved = await srcDoc.save();
        triggerDownload(saved, `dnu-rotated-${rotateDeg}deg.pdf`);
        onNotify?.(`Đã xoay tất cả các trang PDF thêm ${rotateDeg}°!`);
      } else if (mode === 'pagenumbers') {
        const srcDoc = await PDFDocument.load(pdfFiles[0].bytes);
        const font = await srcDoc.embedFont(StandardFonts.HelveticaBold);
        const pages = srcDoc.getPages();
        pages.forEach((page, idx) => {
          const { width } = page.getSize();
          page.drawText(`Page ${idx + 1} / ${pages.length}`, {
            x: width / 2 - 30,
            y: 24,
            size: 10,
            font,
            color: rgb(0.25, 0.3, 0.4)
          });
        });
        const saved = await srcDoc.save();
        triggerDownload(saved, 'dnu-numbered-pages.pdf');
        onNotify?.('Đã đánh số trang cho toàn bộ tài liệu PDF!');
      } else if (mode === 'watermark') {
        const srcDoc = await PDFDocument.load(pdfFiles[0].bytes);
        const font = await srcDoc.embedFont(StandardFonts.HelveticaBold);
        const safeWatermark = watermarkText
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^\x20-\x7E]/g, ' ');
        srcDoc.getPages().forEach((page) => {
          const { width, height } = page.getSize();
          page.drawText(safeWatermark, {
            x: width * 0.18,
            y: height * 0.45,
            size: 28,
            font,
            color: rgb(0.85, 0.2, 0.25),
            rotate: degrees(35),
            opacity: 0.28
          });
        });
        const saved = await srcDoc.save();
        triggerDownload(saved, 'dnu-watermarked-protected.pdf');
        onNotify?.('Đã đóng dấu bản quyền lên tất cả các trang PDF!');
      } else {
        // Compress / Clean / Inspect
        const srcDoc = await PDFDocument.load(pdfFiles[0].bytes);
        srcDoc.setProducer('DNU 123Tools PDF Optimizer');
        const saved = await srcDoc.save({ useObjectStreams: true });
        triggerDownload(saved, 'dnu-optimized.pdf');
        onNotify?.('Đã tối ưu hóa luồng đối tượng PDF và xuất file!');
      }
    } catch (err) {
      console.error(err);
      onNotify?.('Đã xảy ra lỗi khi xử lý PDF. Vui lòng kiểm tra lại file đầu vào.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="tool-workspace">
      <div className="studio-panel">
        <div className="panel-header-flex">
          <div>
            <h3>Bộ Xử Lý Tài Liệu PDF Trực Tuyến ({tool?.name})</h3>
            <p>
              Sử dụng thư viện <code>pdf-lib</code> xử lý thật 100% trên trình duyệt — Đã nạp sẵn 2 file PDF mẫu để bạn thử ngay!
            </p>
          </div>
          {mode !== 'img2pdf' && mode !== 'txt2pdf' && (
            <label className="btn-secondary btn-sm cursor-pointer">
              <Upload size={15} />
              <span>Tải File PDF Từ Máy Lên</span>
              <input
                type="file"
                accept="application/pdf"
                multiple={mode === 'merge'}
                hidden
                onChange={handleUploadPdfs}
              />
            </label>
          )}
        </div>

        {/* File Queue List */}
        {mode !== 'img2pdf' && mode !== 'txt2pdf' && (
          <div className="pdf-queue-list">
            {pdfFiles.map((file, idx) => (
              <div key={idx} className="pdf-file-card">
                <div className="pdf-file-info">
                  <Files size={18} className="text-sky" />
                  <div>
                    <strong>{file.name}</strong>
                    <span>
                      {file.pageCount} trang • {(file.bytes.length / 1024).toFixed(1)} KB
                    </span>
                  </div>
                </div>
                {pdfFiles.length > 1 && (
                  <button
                    type="button"
                    className="btn-icon-subtle danger"
                    onClick={() => setPdfFiles(pdfFiles.filter((_, i) => i !== idx))}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Mode-specific Controls */}
        {mode === 'split' && (
          <div className="form-group mt-3">
            <label>Nhập khoảng trang muốn trích xuất (VD: 1-2 hoặc 1,3)</label>
            <input
              type="text"
              value={splitRange}
              onChange={(e) => setSplitRange(e.target.value)}
              placeholder="1-2"
            />
          </div>
        )}

        {mode === 'rotate' && (
          <div className="form-group mt-3">
            <label>Chọn góc xoay cho toàn bộ trang PDF</label>
            <div className="btn-group-row">
              {[90, 180, 270].map((deg) => (
                <button
                  key={deg}
                  type="button"
                  className={`btn-secondary ${rotateDeg === deg ? 'active-toggle' : ''}`}
                  onClick={() => setRotateDeg(deg)}
                >
                  <RotateCw size={15} />
                  <span>Xoay +{deg}°</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {mode === 'watermark' && (
          <div className="form-group mt-3">
            <label>Nội dung chữ đóng dấu bản quyền (Watermark ASCII)</label>
            <input
              type="text"
              value={watermarkText}
              onChange={(e) => setWatermarkText(e.target.value)}
              placeholder="CONFIDENTIAL - DO NOT COPY"
            />
          </div>
        )}

        {mode === 'img2pdf' && (
          <div className="form-group mt-3">
            <label>Chọn một hoặc nhiều ảnh PNG / JPG để đóng thành sách PDF</label>
            <input type="file" accept="image/png,image/jpeg" multiple onChange={handleUploadImages} />
            <p className="muted-caption mt-2">
              {imageFiles.length > 0
                ? `Đã chọn ${imageFiles.length} ảnh sẵn sàng chuyển đổi.`
                : 'Nếu chưa chọn ảnh, nhấn nút bên dưới sẽ tạo ngay 1 trang PDF minh họa từ Canvas.'}
            </p>
          </div>
        )}

        {mode === 'txt2pdf' && (
          <div className="form-group mt-3">
            <label>Soạn thảo nội dung văn bản cần xuất ra PDF chuẩn A4</label>
            <textarea
              rows={7}
              value={textDocContent}
              onChange={(e) => setTextDocContent(e.target.value)}
            />
          </div>
        )}

        {inspectMeta && mode === 'inspect' && (
          <div className="inspect-meta-grid mt-3">
            <div className="meta-box">
              <span>Tiêu đề tài liệu</span>
              <strong>{inspectMeta.title}</strong>
            </div>
            <div className="meta-box">
              <span>Tác giả</span>
              <strong>{inspectMeta.author}</strong>
            </div>
            <div className="meta-box">
              <span>Tổng số trang</span>
              <strong>{inspectMeta.pages} trang</strong>
            </div>
            <div className="meta-box">
              <span>Khổ giấy</span>
              <strong>{inspectMeta.pageSize}</strong>
            </div>
          </div>
        )}

        <div className="form-actions mt-3">
          <button
            type="button"
            className="btn-primary"
            onClick={handleProcessPdf}
            disabled={isProcessing}
          >
            <Download size={17} />
            <span>
              {isProcessing ? 'Đang xử lý PDF...' : `Thực Hiện "${tool?.name}" & Tải File PDF`}
            </span>
          </button>

          {outputUrl && (
            <a href={outputUrl} download={outputName} className="btn-secondary">
              <CheckCircle2 size={16} />
              <span>Tải Lại ({outputName})</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
