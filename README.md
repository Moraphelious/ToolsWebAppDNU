# DNU Tools — Bộ Công Cụ Trực Tuyến 100% Client-Side (React 19 + Webpack 5)

Ứng dụng web **React 19 + Webpack 5 (Babel)** xử lý **100% trực tiếp trên trình duyệt** — tệp tin của bạn không bao giờ rời khỏi thiết bị. Kết hợp giao diện workspace lấy cảm hứng từ **Jellykit** (`Ctrl+K` Command Palette, Universal Dropzone nhận diện file tự động, Yêu thích `★`, Lịch sử gần đây), công cụ truyền file P2P **FileDrop (WebRTC)**, cùng trọn bộ công cụ **123apps**, **vMix 26 Web Switcher**, **Video Editor NLE** và **Shortlink + QR Studio**.

## Đường dẫn trực tuyến (GitHub Pages Live)
- **Trang chủ Workspace (68 công cụ / 12 danh mục)**: https://moraphelious.github.io/ToolsWebAppDNU/
- **FileDrop — Truyền file P2P trực tiếp qua WebRTC**: https://moraphelious.github.io/ToolsWebAppDNU/#/tool/filedrop-share
- **Bàn trộn hình vMix 26 Web Switcher**: https://moraphelious.github.io/ToolsWebAppDNU/#/tool/vmix-live-studio
- **Trang nhánh độc lập Cắt & Ghép Video (`#/editor`)**: https://moraphelious.github.io/ToolsWebAppDNU/#/editor

## Các nhóm công cụ nổi bật
- **Files & Chia sẻ**: FileDrop P2P (mã 6 ký tự, link mời, QR code, chat nhanh), Soi chữ ký nhị phân (Magic Bytes + Hex Dump + SHA-256).
- **Shortlink & QR**: Rút gọn URL, Portable Link tự chứa, tạo QR PNG/SVG, UTM Campaign Builder, rút gọn hàng loạt & thống kê click.
- **Video & vMix 26**: Bàn trộn hình vMix 26 (2 Blank Input mặc định, Fullscreen mở tab riêng độ phân giải màn hình thực, Quick Play, giữ khung dọc 9:16), Trình dựng phim đa lớp độc lập `#/editor`, Quay màn hình & Webcam, Text-to-Speech.
- **Audio DAW**: Sóng âm Stereo L/R Peak + RMS chuẩn dBFS, Zoom 1x–16x, Fade In/Out, Normalize `-0.5 dB`, 5-band Equalizer, xuất WAV PCM 16-bit.
- **Hình ảnh**: Photo Editor, Screenshot Studio đóng khung macOS/gradient, Nén ảnh WebP/JPG/PNG có thanh kéo so sánh trước/sau.
- **PDF**: Gộp, tách, xoay, đánh số trang, đóng dấu bản quyền, ảnh/văn bản sang PDF.
- **Dữ liệu (CSV & JSON)**: CSV Studio (lọc/sắp xếp, thống kê cột, xoá dòng trùng, biểu đồ, CSV⇄JSON) & JSON Studio (format, minify, cây dữ liệu).
- **Developer**: Regex Tester, Diff Checker, JWT Decoder, Base64/URL/HTML/Hex/Binary, Hash SHA-1/256/384/512, UUID v4 & NanoID, Unix Timestamp.
- **Văn bản & Thiết kế**: Markdown Live Editor, Đếm từ & Thời gian đọc, Làm sạch dòng & Đổi kiểu chữ, Trích xuất Email/URL/SĐT, Color Picker + WCAG Contrast, CSS Gradient & Box Shadow.
- **Tiện ích & Bảo mật**: Tạo mật khẩu mạnh kèm đo Entropy, Đổi đơn vị, Lập & xuất Hoá đơn PDF.

## Triển khai lên Vercel / Netlify
Dự án xuất gói build tĩnh tiêu chuẩn của React ra thư mục `build/` (đã cấu hình sẵn trong `vercel.json` và `netlify.toml`):
- **[Import repo `Moraphelious/ToolsWebAppDNU` vào Vercel](https://vercel.com/new/import?s=https%3A%2F%2Fgithub.com%2FMoraphelious%2FToolsWebAppDNU)**
- [![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/Moraphelious/ToolsWebAppDNU)

## Chạy cục bộ (Local Development)

```bash
npm install
npm start        # Chạy webpack-dev-server tại http://localhost:3000
npm run build    # Đóng gói production ra thư mục build/
```
