# DNU 123Tools — Bộ Công Cụ Video, Audio, PDF, Chuyển Đổi & Shortlink

Ứng dụng web React + Vite đa năng lấy cảm hứng từ **123apps.com**, xử lý **100% Client-Side** trên trình duyệt và tích hợp thêm **Shortlink & QR Studio**.

- **Bản Live hiện tại (GitHub Pages)**: https://moraphelious.github.io/ToolsWebAppDNU/

## Triển khai miễn phí 1-Click lên bên thứ 3

Nhấn nút bên dưới để tự động deploy lên tài khoản của bạn trong ~30 giây (đã cấu hình sẵn `vercel.json` và `netlify.toml`):

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FMoraphelious%2FToolsWebAppDNU)
[![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/Moraphelious/ToolsWebAppDNU)

## Các nhóm công cụ chính
1. **Shortlink & QR Studio**: Rút gọn URL tùy chỉnh bí danh (`/#/s/:slug`), Link tự chứa không cần DB (`/#/r/:base64`), Tạo mã QR PNG, UTM Campaign Builder, Bulk Shortener & Thống kê lượt click.
2. **Video Tools**: Chỉnh sửa, cắt, xoay, lật, đổi tốc độ, chèn chữ, xóa logo, quay màn hình, quay webcam & Text-to-Speech.
3. **Audio Tools**: Cắt nhạc trên sóng âm trực quan, tăng âm lượng, đổi tốc độ, đổi cao độ (Pitch), Equalizer 5 dải tần, đảo ngược sóng âm, ghi âm & ghép nhạc (xuất WAV 16-bit).
4. **PDF Tools (`pdf-lib`)**: Gộp, tách, xoay trang, đánh số trang, đóng dấu bản quyền (Watermark), chuyển ảnh/văn bản sang PDF & kiểm tra Metadata.
5. **Converters (`JSZip` & Canvas)**: Chuyển đổi ảnh PNG/JPG/WEBP, chuyển đổi JSON ⇄ CSV/Markdown/HTML, giải nén và nén file `.ZIP`.

## Chạy cục bộ (Local Development)

```bash
npm install
npm run dev
```
