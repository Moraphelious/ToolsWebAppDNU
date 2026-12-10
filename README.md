# DNUTools — Bộ Công Cụ Trực Tuyến Đại Học Đại Nam (PWA • React 19 + Webpack 5)

Ứng dụng web & **PWA cài đặt trên điện thoại** xây dựng bằng **React 19 + Webpack 5 (Babel)** xử lý **100% trực tiếp trên trình duyệt** — tệp tin của bạn không bao giờ rời khỏi thiết bị. Kết hợp giao diện workspace hiện đại (`Ctrl+K` Command Palette, Universal Dropzone nhận diện file tự động, Yêu thích `★`, Lịch sử gần đây), công cụ truyền file P2P **FileDrop + Torrent Swarm (OPFS + Raw WebRTC)**, **vMix 26 Web Switcher**, **Video Editor NLE** và **Shortlink + QR Studio**.

## Đường dẫn trực tuyến (GitHub Pages Live)
- **Trang chủ DNUTools Workspace (69 công cụ / 12 danh mục)**: https://moraphelious.github.io/ToolsWebAppDNU/
- **FileDrop — Gửi file P2P & Torrent Swarm đa GB**: https://moraphelious.github.io/ToolsWebAppDNU/#/tool/filedrop-torrent
- **Bàn trộn hình vMix 26 Web Switcher**: https://moraphelious.github.io/ToolsWebAppDNU/#/tool/vmix-live-studio
- **Trang nhánh độc lập Cắt & Ghép Video (`#/editor`)**: https://moraphelious.github.io/ToolsWebAppDNU/#/editor

## Cài đặt DNUTools thành App trên điện thoại (PWA)
- **Android (Chrome / Edge / Samsung Internet)**: Mở trang web và chạm nút **Cài App** trên thanh công cụ (hoặc Menu `⋮` → *Cài đặt ứng dụng*).
- **iPhone / iPad (Safari)**: Mở bằng Safari → chạm **Chia sẻ** (`Share`) → **Thêm vào Màn hình chính** (*Add to Home Screen*) để sử dụng toàn màn hình với biểu tượng Trường Đại học Đại Nam.

## Các nhóm công cụ nổi bật
- **Files & Chia sẻ**: FileDrop P2P 1-1 & Torrent Swarm đa nguồn (OPFS Sync Worker ghi đĩa không tràn RAM, SHA-256 từng mảnh, Multi-Lane WebRTC), Soi chữ ký nhị phân (Magic Bytes + Hex Dump + SHA-256).
- **Shortlink & QR**: Rút gọn URL, Portable Link tự chứa, tạo QR PNG/SVG, UTM Campaign Builder, rút gọn hàng loạt & thống kê click.
- **Video & vMix 26**: Bàn trộn hình vMix 26 (2 Blank Input mặc định, Fullscreen mở tab riêng độ phân giải màn hình thực, Quick Play, giữ khung dọc 9:16), Trình dựng phim đa lớp độc lập `#/editor`, Quay màn hình & Webcam, Text-to-Speech.
- **Audio DAW**: Sóng âm Stereo L/R Peak + RMS chuẩn dBFS, Zoom 1x–16x, Fade In/Out, Normalize `-0.5 dB`, 5-band Equalizer, xuất WAV PCM 16-bit.
- **Hình ảnh & PDF**: Photo Editor, Screenshot Studio, Nén ảnh so sánh trước/sau; Gộp, tách, xoay, đánh số trang, đóng dấu bản quyền PDF.
- **Dữ liệu, Developer, Văn bản & Thiết kế**: CSV Studio, JSON Studio, Regex Tester, Diff Checker, JWT Decoder, Hash SHA, Markdown Live Editor, Color Picker WCAG, CSS Gradient & Box Shadow, Tạo mật khẩu mạnh, Đổi đơn vị, Hoá đơn PDF.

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
