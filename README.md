# DNU 123Tools — Bộ Công Cụ Video, Audio, PDF, Chuyển Đổi, vMix 26 & Shortlink

Ứng dụng web React 19 + Vite đa năng xử lý **100% Client-Side** trên trình duyệt.

## Đường dẫn các phân hệ trực tuyến (GitHub Pages Live)
- **Trang chủ Cổng công cụ (44+ Tools + Shortlink & QR Studio)**: https://moraphelious.github.io/ToolsWebAppDNU/
- **Bàn trộn hình vMix 26 Web Switcher**: https://moraphelious.github.io/ToolsWebAppDNU/#/tool/vmix-live-studio
- **Trang nhánh độc lập Cắt & Ghép Video (`#/editor`)**: https://moraphelious.github.io/ToolsWebAppDNU/#/editor
- **Ứng dụng độc lập Tải Video & Tách Riêng Audio (`/downloader.html`)**: https://moraphelious.github.io/ToolsWebAppDNU/downloader.html

## Triển khai & Đồng bộ tự động lên Vercel / Netlify

> **Lưu ý quan trọng trên Vercel**: Để mỗi lần `git push` lên `Moraphelious/ToolsWebAppDNU` tự động cập nhật ngay lên Vercel, hãy dùng **Import Existing Repository** (liên kết trực tiếp repo này thay vì tạo bản Clone tách rời):

- **[Import trực tiếp repo `Moraphelious/ToolsWebAppDNU` vào Vercel](https://vercel.com/new/import?s=https%3A%2F%2Fgithub.com%2FMoraphelious%2FToolsWebAppDNU)**
- [![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/Moraphelious/ToolsWebAppDNU)

Sau khi kết nối trên Vercel, bạn có thể truy cập:
- Trang chính: `https://<ten-mien-cua-ban>.vercel.app/`
- Trình cắt ghép video độc lập: `https://<ten-mien-cua-ban>.vercel.app/#/editor`
- Trang độc lập Tải Video & Tách Audio: `https://<ten-mien-cua-ban>.vercel.app/downloader` (hoặc `/downloader.html`)

## Chạy cục bộ (Local Development)

```bash
npm install
npm run dev
```
