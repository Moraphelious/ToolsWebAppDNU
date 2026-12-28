export const CATEGORIES = [
  {
    id: 'all',
    name: 'Tất cả công cụ',
    nameEn: 'All Tools',
    color: 'var(--cat-all)',
    bgLight: 'var(--cat-all-bg)',
    description: '65+ công cụ trực tuyến xử lý trực tiếp trên trình duyệt'
  },
  {
    id: 'speechsong',
    name: 'Giọng Nói → Bài Hát',
    nameEn: 'Speech to Song',
    color: 'hsl(18, 90%, 48%)',
    bgLight: 'hsla(18, 90%, 50%, 0.13)',
    badge: 'SONGIFY',
    description: 'Nhập hoặc thu âm một đoạn giọng nói bất kỳ, tự động biến giọng nói đó thành bài hát có lời khớp giai điệu & nhạc nền đa phong cách'
  },
  {
    id: 'shortlink',
    name: 'Shortlink & QR',
    nameEn: 'Shortlink Studio',
    color: 'var(--cat-shortlink)',
    bgLight: 'var(--cat-shortlink-bg)',
    badge: 'MỚI',
    description: 'Rút gọn liên kết, tạo mã QR nghệ thuật, UTM Builder & thống kê lượt click'
  },
  {
    id: 'video',
    name: 'Công cụ Video',
    nameEn: 'Video Tools',
    color: 'var(--cat-video)',
    bgLight: 'var(--cat-video-bg)',
    description: 'Chỉnh sửa, cắt ghép, quay màn hình, thay đổi tốc độ và chèn chữ vào video'
  },
  {
    id: 'audio',
    name: 'Công cụ Audio',
    nameEn: 'Audio Tools',
    color: 'var(--cat-audio)',
    bgLight: 'var(--cat-audio-bg)',
    description: 'Cắt nhạc, tăng âm lượng, đổi cao độ, Equalizer, đảo ngược âm thanh & ghi âm'
  },
  {
    id: 'pdf',
    name: 'Công cụ PDF',
    nameEn: 'PDF Tools',
    color: 'var(--cat-pdf)',
    bgLight: 'var(--cat-pdf-bg)',
    description: 'Tách, gộp, xoay trang, đánh số trang, đóng dấu bản quyền và chuyển đổi PDF'
  },
  {
    id: 'converter',
    name: 'Chuyển đổi File',
    nameEn: 'Converters',
    color: 'var(--cat-converter)',
    bgLight: 'var(--cat-converter-bg)',
    description: 'Chuyển đổi định dạng Hình ảnh, Âm thanh, Tài liệu, Giải nén & Đóng gói ZIP'
  },
  {
    id: 'files',
    name: 'Files & Chia sẻ',
    nameEn: 'Files',
    color: 'hsl(188, 86%, 39%)',
    bgLight: 'hsla(188, 86%, 44%, 0.13)',
    badge: 'P2P',
    description: 'FileDrop gửi file P2P giữa các thiết bị, soi chữ ký file (magic bytes) & checksum'
  },
  {
    id: 'images',
    name: 'Hình ảnh',
    nameEn: 'Images',
    color: 'hsl(330, 70%, 50%)',
    bgLight: 'hsla(330, 75%, 55%, 0.12)',
    description: 'Photo editor, đóng khung ảnh chụp màn hình và nén ảnh có so sánh trước/sau'
  },
  {
    id: 'data',
    name: 'Dữ liệu',
    nameEn: 'Data',
    color: 'hsl(173, 70%, 34%)',
    bgLight: 'hsla(173, 70%, 40%, 0.13)',
    description: 'CSV Studio thống kê/làm sạch/biểu đồ và JSON Studio format, xem dạng cây'
  },
  {
    id: 'developer',
    name: 'Developer',
    nameEn: 'Developer',
    color: 'hsl(222, 40%, 40%)',
    bgLight: 'hsla(222, 40%, 50%, 0.13)',
    description: 'Regex, Diff, JWT, Base64/URL/Hex, Hash SHA, UUID và Unix timestamp'
  },
  {
    id: 'text',
    name: 'Văn bản',
    nameEn: 'Text',
    color: 'hsl(24, 85%, 46%)',
    bgLight: 'hsla(24, 90%, 50%, 0.12)',
    description: 'Markdown editor, đếm từ, làm sạch dòng, đổi kiểu chữ và trích xuất email/URL'
  },
  {
    id: 'design',
    name: 'Thiết kế',
    nameEn: 'Design',
    color: 'hsl(199, 80%, 40%)',
    bgLight: 'hsla(199, 85%, 45%, 0.12)',
    description: 'Bộ chọn màu, phối màu, tương phản WCAG, CSS gradient & box-shadow'
  },
  {
    id: 'utilities',
    name: 'Tiện ích & Bảo mật',
    nameEn: 'Utilities',
    color: 'hsl(142, 60%, 34%)',
    bgLight: 'hsla(142, 60%, 40%, 0.12)',
    description: 'Tạo mật khẩu mạnh, đổi đơn vị và tạo hoá đơn PDF'
  }
];

export const TOOLS = [
  // ================= STANDALONE SPEECH TO SONG STUDIO =================
  {
    id: 'speech-to-song',
    name: 'Biến Giọng Nói Thành Bài Hát',
    nameEn: 'Speech to Song',
    category: 'speechsong',
    engine: 'speechsong',
    mode: 'songify',
    icon: 'Music',
    featured: true,
    badge: 'SONGIFY',
    desc: 'Thu âm trực tiếp hoặc tải file giọng nói bất kỳ để biến giọng nói đó thành bài hát có lời: tự tách âm tiết giữ rõ lời, bắt nốt Auto-Tune theo giai điệu & hòa âm 6 dòng nhạc (V-Pop, Ballad, Lo-Fi, EDM, Trap, Acoustic).'
  },

  // ================= SHORTLINK & QR TOOLS (NEW FEATURE) =================
  {
    id: 'shortlink-creator',
    name: 'Tạo Shortlink',
    nameEn: 'URL Shortener',
    category: 'shortlink',
    engine: 'shortlink',
    mode: 'shorten',
    icon: 'Link2',
    featured: true,
    badge: 'HOT',
    desc: 'Rút gọn URL dài thành link ngắn gọn với bí danh tùy chỉnh, hỗ trợ redirect tức thì và tạo link chia sẻ tự chứa dữ liệu.'
  },
  {
    id: 'qr-generator',
    name: 'Tạo Mã QR Link',
    nameEn: 'QR Code Generator',
    category: 'shortlink',
    engine: 'shortlink',
    mode: 'qr',
    icon: 'QrCode',
    featured: true,
    desc: 'Tạo mã QR độ phân giải cao cho bất kỳ URL hoặc Shortlink nào với màu sắc tùy chỉnh và tải về PNG/SVG.'
  },
  {
    id: 'utm-builder',
    name: 'Tạo Link Chiến Dịch UTM',
    nameEn: 'UTM Campaign Builder',
    category: 'shortlink',
    engine: 'shortlink',
    mode: 'utm',
    icon: 'Target',
    desc: 'Tự động gắn tham số utm_source, utm_medium, utm_campaign chuẩn Marketing và rút gọn thành shortlink ngay lập tức.'
  },
  {
    id: 'bulk-shortener',
    name: 'Rút Gọn Hàng Loạt',
    nameEn: 'Bulk URL Shortener',
    category: 'shortlink',
    engine: 'shortlink',
    mode: 'bulk',
    icon: 'Layers',
    desc: 'Dán danh sách hàng chục URL cùng lúc để tạo shortlink hàng loạt và xuất báo cáo ra file CSV/JSON.'
  },
  {
    id: 'shortlink-analytics',
    name: 'Quản Lý & Thống Kê Link',
    nameEn: 'Link Manager & Analytics',
    category: 'shortlink',
    engine: 'shortlink',
    mode: 'analytics',
    icon: 'BarChart3',
    desc: 'Theo dõi số lượt click, thời gian tạo, kiểm tra chuyển hướng trực tiếp và quản lý kho shortlink của bạn.'
  },

  // ================= VIDEO TOOLS (123apps Video Suite + vMix Live) =================
  {
    id: 'vmix-live-studio',
    name: 'vMix 26 Web Switcher',
    nameEn: 'vMix 26 Live Switcher',
    category: 'video',
    engine: 'vmix',
    mode: 'live',
    icon: 'Radio',
    featured: true,
    badge: 'vMix 26',
    desc: 'Bàn trộn hình chuẩn vMix 26: 2 Input trống màn hình đen mặc định, kéo thả ảnh/video tự điền slot & thêm mới, chuyển cảnh Cut/Fade/Wipe/T-Bar, 4 kênh Overlay và nút Fullscreen mở tab riêng toàn màn hình.'
  },
  {
    id: 'video-editor',
    name: 'Trình Chỉnh Sửa Video (Premiere NLE)',
    nameEn: 'Video Editor Studio',
    category: 'video',
    engine: 'video',
    mode: 'editor',
    icon: 'Film',
    featured: true,
    desc: 'Studio chỉnh sửa video đa năng: cắt, xoay, thêm chữ, bộ lọc màu và xuất video trực tiếp trên trình duyệt.'
  },
  {
    id: 'screen-recorder',
    name: 'Quay Màn Hình',
    nameEn: 'Screen Recorder',
    category: 'video',
    engine: 'recorder',
    mode: 'screen',
    icon: 'MonitorPlay',
    featured: true,
    desc: 'Quay video màn hình máy tính, cửa sổ ứng dụng hoặc tab trình duyệt kèm âm thanh hệ thống và micro.'
  },
  {
    id: 'video-recorder',
    name: 'Quay Video Webcam',
    nameEn: 'Video Recorder',
    category: 'video',
    engine: 'recorder',
    mode: 'webcam',
    icon: 'Camera',
    desc: 'Ghi hình trực tiếp từ Webcam máy tính chất lượng HD và tải xuống định dạng WebM/MP4 ngay lập tức.'
  },
  {
    id: 'text-to-speech',
    name: 'Chuyển Văn Bản Thành Giọng Nói',
    nameEn: 'Text to Speech',
    category: 'video',
    engine: 'tts',
    mode: 'tts',
    icon: 'MessageSquare',
    featured: true,
    desc: 'Đọc văn bản đa ngôn ngữ (có Tiếng Việt) với tùy chỉnh tốc độ, cao độ giọng đọc tự nhiên.'
  },
  {
    id: 'trim-video',
    name: 'Cắt Video',
    nameEn: 'Trim Video',
    category: 'video',
    engine: 'video',
    mode: 'trim',
    icon: 'Scissors',
    desc: 'Chọn điểm bắt đầu và kết thúc chính xác từng giây để cắt bỏ đoạn video thừa.'
  },
  {
    id: 'crop-video',
    name: 'Cắt Khung Hình Video',
    nameEn: 'Crop Video',
    category: 'video',
    engine: 'video',
    mode: 'crop',
    icon: 'Crop',
    desc: 'Cắt khung hình video theo tỷ lệ 16:9, 9:16 (TikTok/Reels), 1:1, 4:3 hoặc tùy chỉnh vùng chọn.'
  },
  {
    id: 'rotate-video',
    name: 'Xoay Video',
    nameEn: 'Rotate Video',
    category: 'video',
    engine: 'video',
    mode: 'rotate',
    icon: 'RotateCw',
    desc: 'Xoay video 90°, 180° hoặc 270° để sửa các video quay bị ngược chiều.'
  },
  {
    id: 'flip-video',
    name: 'Lật Video',
    nameEn: 'Flip Video',
    category: 'video',
    engine: 'video',
    mode: 'flip',
    icon: 'FlipHorizontal',
    desc: 'Phản chiếu video theo chiều ngang (Mirror) hoặc lật theo chiều dọc một cách nhanh chóng.'
  },
  {
    id: 'resize-video',
    name: 'Thay Đổi Kích Thước Video',
    nameEn: 'Resize Video',
    category: 'video',
    engine: 'video',
    mode: 'resize',
    icon: 'Maximize2',
    desc: 'Đổi độ phân giải video sang 1080p, 720p, 480p hoặc kích thước pixel tùy ý.'
  },
  {
    id: 'add-text-to-video',
    name: 'Chèn Chữ Vào Video',
    nameEn: 'Add Text to Video',
    category: 'video',
    engine: 'video',
    mode: 'text',
    icon: 'Type',
    desc: 'Thêm tiêu đề, phụ đề hoặc watermark chữ lên video với cỡ chữ và màu sắc tùy chọn.'
  },
  {
    id: 'add-image-to-video',
    name: 'Chèn Ảnh / Logo Vào Video',
    nameEn: 'Add Image to Video',
    category: 'video',
    engine: 'video',
    mode: 'overlay-image',
    icon: 'ImagePlus',
    desc: 'Đóng dấu logo hoặc ghép hình ảnh PNG/JPG đè lên góc video chuyên nghiệp.'
  },
  {
    id: 'remove-logo-video',
    name: 'Che / Xóa Logo Khỏi Video',
    nameEn: 'Remove Logo from Video',
    category: 'video',
    engine: 'video',
    mode: 'delogo',
    icon: 'Eraser',
    desc: 'Làm mờ vùng chứa logo hoặc watermark không mong muốn trên khung hình video.'
  },
  {
    id: 'change-video-speed',
    name: 'Thay Đổi Tốc Độ Video',
    nameEn: 'Change Video Speed',
    category: 'video',
    engine: 'video',
    mode: 'speed',
    icon: 'Gauge',
    desc: 'Tạo hiệu ứng Slow Motion (0.25x - 0.75x) hoặc Tua nhanh Time-lapse (1.25x - 4x).'
  },
  {
    id: 'change-video-volume',
    name: 'Thay Đổi Âm Lượng Video',
    nameEn: 'Change Video Volume',
    category: 'video',
    engine: 'video',
    mode: 'volume',
    icon: 'Volume2',
    desc: 'Tăng âm lượng video nhỏ tiếng lên đến 300% hoặc tắt tiếng (Mute) hoàn toàn.'
  },
  {
    id: 'loop-video',
    name: 'Lặp Lại Video',
    nameEn: 'Loop Video',
    category: 'video',
    engine: 'video',
    mode: 'loop',
    icon: 'Repeat',
    desc: 'Nhân bản đoạn video lặp đi lặp lại 2x, 3x, 5x lần liên tiếp để tạo clip dài hơn.'
  },
  {
    id: 'extract-video-frames',
    name: 'Trích Xuất Ảnh Từ Video',
    nameEn: 'Video Frame Extractor',
    category: 'video',
    engine: 'video',
    mode: 'snapshot',
    icon: 'Aperture',
    desc: 'Chụp và trích xuất bất kỳ khung hình sắc nét nào từ video ra file ảnh PNG chất lượng gốc.'
  },

  // ================= AUDIO TOOLS (123apps Audio Suite) =================
  {
    id: 'trim-audio',
    name: 'Cắt Nhạc / Audio',
    nameEn: 'Trim Audio',
    category: 'audio',
    engine: 'audio',
    mode: 'trim',
    icon: 'Scissors',
    featured: true,
    desc: 'Hiển thị sóng âm trực quan để cắt nhạc chuông, cắt đoạn ghi âm và xuất ra file WAV chuẩn.'
  },
  {
    id: 'change-audio-volume',
    name: 'Thay Đổi Âm Lượng',
    nameEn: 'Change Volume',
    category: 'audio',
    engine: 'audio',
    mode: 'volume',
    icon: 'Volume2',
    desc: 'Khuếch đại hoặc giảm âm lượng file nhạc/ghi âm từ 10% đến 300% với bộ xử lý Web Audio.'
  },
  {
    id: 'change-audio-speed',
    name: 'Thay Đổi Tốc Độ Nhạc',
    nameEn: 'Change Speed',
    category: 'audio',
    engine: 'audio',
    mode: 'speed',
    icon: 'FastForward',
    desc: 'Tăng hoặc giảm tốc độ phát file âm thanh phục vụ học ngoại ngữ, nghe podcast hoặc remix.'
  },
  {
    id: 'change-audio-pitch',
    name: 'Thay Đổi Cao Độ (Pitch)',
    nameEn: 'Change Pitch',
    category: 'audio',
    engine: 'audio',
    mode: 'pitch',
    icon: 'Sliders',
    desc: 'Nâng hoặc hạ tone nhạc (tính theo Semitone) cho beat karaoke hoặc biến đổi giọng nói.'
  },
  {
    id: 'audio-equalizer',
    name: 'Bộ Chỉnh Âm Equalizer',
    nameEn: 'Equalizer',
    category: 'audio',
    engine: 'audio',
    mode: 'eq',
    icon: 'Activity',
    desc: 'Tinh chỉnh 5 dải tần số âm thanh (Bass, Low-Mid, Mid, High-Mid, Treble) theo thời gian thực.'
  },
  {
    id: 'reverse-audio',
    name: 'Đảo Ngược Âm Thanh',
    nameEn: 'Reverse Audio',
    category: 'audio',
    engine: 'audio',
    mode: 'reverse',
    icon: 'Rewind',
    desc: 'Đảo ngược toàn bộ mẫu sóng âm thanh từ cuối lên đầu để tạo hiệu ứng âm thanh độc đáo.'
  },
  {
    id: 'voice-recorder',
    name: 'Ghi Âm Giọng Nói',
    nameEn: 'Voice Recorder',
    category: 'audio',
    engine: 'recorder',
    mode: 'voice',
    icon: 'Mic',
    featured: true,
    desc: 'Ghi âm trực tiếp từ Microphone với biểu đồ tần số sóng âm thời gian thực và tải file về máy.'
  },
  {
    id: 'audio-joiner',
    name: 'Ghép Nhiều File Nhạc',
    nameEn: 'Audio Joiner',
    category: 'audio',
    engine: 'audio',
    mode: 'join',
    icon: 'GitMerge',
    desc: 'Nối nhiều bài hát hoặc đoạn thu âm rời rạc thành một bản âm thanh liền mạch duy nhất.'
  },

  // ================= PDF TOOLS (123apps PDF Suite) =================
  {
    id: 'pdf-merge',
    name: 'Gộp File PDF',
    nameEn: 'Merge PDF',
    category: 'pdf',
    engine: 'pdf',
    mode: 'merge',
    icon: 'Files',
    featured: true,
    desc: 'Kết hợp nhiều tài liệu PDF khác nhau thành một file PDF duy nhất theo đúng thứ tự bạn sắp xếp.'
  },
  {
    id: 'pdf-split',
    name: 'Tách File PDF',
    nameEn: 'Split PDF',
    category: 'pdf',
    engine: 'pdf',
    mode: 'split',
    icon: 'FileOutput',
    featured: true,
    desc: 'Trích xuất các trang cụ thể (ví dụ: 1-3, 5) từ tài liệu PDF lớn ra thành file PDF mới.'
  },
  {
    id: 'pdf-rotate',
    name: 'Xoay Trang PDF',
    nameEn: 'Rotate PDF',
    category: 'pdf',
    engine: 'pdf',
    mode: 'rotate',
    icon: 'RotateCw',
    desc: 'Xoay tất cả các trang PDF bị ngược 90°, 180° hoặc 270° và lưu lại thành file PDF chuẩn.'
  },
  {
    id: 'pdf-page-numbers',
    name: 'Đánh Số Trang PDF',
    nameEn: 'Add Page Numbers',
    category: 'pdf',
    engine: 'pdf',
    mode: 'pagenumbers',
    icon: 'Hash',
    desc: 'Tự động chèn số trang (Trang 1 / N) vào cuối hoặc đầu mỗi trang của tài liệu PDF.'
  },
  {
    id: 'pdf-protect',
    name: 'Đóng Dấu Bản Quyền PDF',
    nameEn: 'Watermark & Protect PDF',
    category: 'pdf',
    engine: 'pdf',
    mode: 'watermark',
    icon: 'ShieldCheck',
    desc: 'Chèn chữ đóng dấu bảo mật chéo trang (Confidential / Bản quyền) lên toàn bộ các trang PDF.'
  },
  {
    id: 'pdf-compress',
    name: 'Tối Ưu & Làm Sạch PDF',
    nameEn: 'Compress & Optimize PDF',
    category: 'pdf',
    engine: 'pdf',
    mode: 'compress',
    icon: 'Minimize2',
    desc: 'Loại bỏ metadata thừa và tái cấu trúc luồng đối tượng giúp giảm dung lượng file PDF.'
  },
  {
    id: 'jpg-to-pdf',
    name: 'Chuyển Ảnh JPG/PNG Sang PDF',
    nameEn: 'Images to PDF',
    category: 'pdf',
    engine: 'pdf',
    mode: 'img2pdf',
    icon: 'FileImage',
    featured: true,
    desc: 'Biến một hoặc nhiều hình ảnh JPG, PNG thành cuốn tài liệu PDF sắc nét chỉ trong 1 cú click.'
  },
  {
    id: 'text-to-pdf',
    name: 'Tạo PDF Từ Văn Bản / Markdown',
    nameEn: 'Document / Text to PDF',
    category: 'pdf',
    engine: 'pdf',
    mode: 'txt2pdf',
    icon: 'FileText',
    desc: 'Soạn thảo văn bản hoặc tải file TXT/Markdown lên để xuất ra trang tài liệu PDF chuẩn A4.'
  },
  {
    id: 'pdf-to-html',
    name: 'Xem Thông Tin & Cấu Trúc PDF',
    nameEn: 'PDF Inspector & Metadata',
    category: 'pdf',
    engine: 'pdf',
    mode: 'inspect',
    icon: 'FileSearch',
    desc: 'Phân tích số trang, kích thước từng trang, tác giả, ngày tạo và chỉnh sửa Metadata của PDF.'
  },

  // ================= CONVERTERS (123apps Converters Suite) =================
  {
    id: 'image-converter',
    name: 'Chuyển Đổi Định Dạng Ảnh',
    nameEn: 'Image Converter',
    category: 'converter',
    engine: 'converter',
    mode: 'image',
    icon: 'Image',
    featured: true,
    desc: 'Chuyển đổi qua lại giữa PNG, JPG, WEBP với thanh trượt tùy chỉnh chất lượng nén và kích thước.'
  },
  {
    id: 'audio-converter',
    name: 'Chuyển Đổi Định Dạng Audio',
    nameEn: 'Audio Converter',
    category: 'converter',
    engine: 'converter',
    mode: 'audio-conv',
    icon: 'Music',
    desc: 'Giải mã các file âm thanh MP3, OGG, AAC, WEBM và xuất ra chuẩn WAV PCM chất lượng phòng thu.'
  },
  {
    id: 'document-converter',
    name: 'Chuyển Đổi Dữ Liệu & Tài Liệu',
    nameEn: 'Document & Data Converter',
    category: 'converter',
    engine: 'converter',
    mode: 'doc',
    icon: 'FileCode',
    desc: 'Chuyển đổi tức thì giữa JSON, CSV, Markdown, HTML và Plain Text dành cho dân văn phòng & lập trình.'
  },
  {
    id: 'archive-extractor',
    name: 'Giải Nén File ZIP Trực Tuyến',
    nameEn: 'Archive Extractor',
    category: 'converter',
    engine: 'archive',
    mode: 'extract',
    icon: 'FolderOpen',
    featured: true,
    desc: 'Mở file .ZIP ngay trên trình duyệt, xem danh sách dung lượng từng file bên trong và tải lẻ từng file.'
  },
  {
    id: 'archive-converter',
    name: 'Nén Nhiều File Thành ZIP',
    nameEn: 'Archive Creator (ZIP)',
    category: 'converter',
    engine: 'archive',
    mode: 'create',
    icon: 'Archive',
    desc: 'Chọn nhiều tệp tin bất kỳ từ máy tính để đóng gói và nén thành một file .ZIP duy nhất.'
  },

  // ================= FILES (FileDrop + Torrent Swarm P2P) =================
  { id: 'filedrop-share', name: 'FileDrop — Gửi file P2P', nameEn: 'FileDrop', category: 'files', engine: 'filedrop', mode: 'share', icon: 'Send', featured: true, badge: 'P2P', desc: 'Gửi & nhận file trực tiếp 1-1 qua WebRTC hoặc chuyển sang Torrent Swarm P2P cho file nhiều GB; kết nối bằng link/QR/mã 6 ký tự.' },
  { id: 'filedrop-torrent', name: 'Torrent Swarm P2P (File nặng)', nameEn: 'Torrent Swarm', category: 'files', engine: 'filedrop', mode: 'torrent', icon: 'Share2', featured: true, badge: 'TORRENT', desc: 'Truyền file nhiều GB theo chuẩn Torrent WebRTC: chia mảnh SHA-256, ghi thẳng đĩa OPFS, tải đa nguồn & tự Seed lại, hỗ trợ Pause/Resume.' },
  { id: 'file-inspector', name: 'Soi File & Magic Bytes', nameEn: 'File Inspector', category: 'files', engine: 'utility', mode: 'inspector', icon: 'FileSearch', desc: 'Nhận diện loại file thật từ chữ ký nhị phân, xem hex dump, entropy và checksum SHA-256.' },

  // ================= IMAGES =================
  { id: 'photo-editor', name: 'Photo Editor', nameEn: 'Photo Editor', category: 'images', engine: 'image', mode: 'photo', icon: 'Wand2', featured: true, desc: 'Bộ lọc màu, độ sáng/tương phản, xoay lật, cắt theo tỉ lệ, đổi kích thước và xuất PNG/JPG/WebP.' },
  { id: 'screenshot-studio', name: 'Screenshot Studio', nameEn: 'Screenshot Beautifier', category: 'images', engine: 'image', mode: 'screenshot', icon: 'AppWindow', desc: 'Đóng khung ảnh chụp màn hình với nền gradient, lề, bo góc, đổ bóng và thanh cửa sổ kiểu macOS.' },
  { id: 'image-compressor', name: 'Nén Ảnh', nameEn: 'Image Compressor', category: 'images', engine: 'image', mode: 'compress', icon: 'Minimize2', featured: true, desc: 'Nén ảnh WebP/JPG/PNG với thanh trượt chất lượng, giới hạn chiều rộng và so sánh trước/sau.' },

  // ================= DATA =================
  { id: 'csv-studio', name: 'CSV Studio', nameEn: 'CSV Studio', category: 'data', engine: 'data', mode: 'csv', icon: 'Table', featured: true, desc: 'Xem bảng, sắp xếp/lọc, thống kê cột, xoá dòng trùng/thiếu, vẽ biểu đồ và xuất CSV/JSON.' },
  { id: 'json-studio', name: 'JSON Studio', nameEn: 'JSON Studio', category: 'data', engine: 'data', mode: 'json', icon: 'Braces', desc: 'Kiểm tra, format, minify JSON, xem dạng cây thu gọn và chuyển JSON → CSV.' },

  // ================= DEVELOPER =================
  { id: 'regex-tester', name: 'Regex Tester', nameEn: 'Regex Tester', category: 'developer', engine: 'dev', mode: 'regex', icon: 'Regex', featured: true, desc: 'Kiểm tra biểu thức chính quy với tô sáng trực tiếp và bảng nhóm bắt (capture groups).' },
  { id: 'diff-checker', name: 'So sánh văn bản (Diff)', nameEn: 'Diff Checker', category: 'developer', engine: 'dev', mode: 'diff', icon: 'GitCompare', desc: 'So sánh hai đoạn văn bản/mã theo từng dòng, tô màu dòng thêm và xoá.' },
  { id: 'jwt-decoder', name: 'JWT Decoder', nameEn: 'JWT Decoder', category: 'developer', engine: 'dev', mode: 'jwt', icon: 'KeyRound', desc: 'Giải mã header & payload JWT, kiểm tra thời hạn exp — token không rời trình duyệt.' },
  { id: 'encoder-decoder', name: 'Mã hoá / Giải mã', nameEn: 'Base64 / URL / Hex', category: 'developer', engine: 'dev', mode: 'encode', icon: 'Binary', desc: 'Base64, URL, HTML entities, Hex và Binary hai chiều, hỗ trợ UTF-8 tiếng Việt.' },
  { id: 'hash-generator', name: 'Tạo Hash SHA', nameEn: 'Hash Generator', category: 'developer', engine: 'dev', mode: 'hash', icon: 'Fingerprint', desc: 'Tính SHA-1/256/384/512 cho văn bản hoặc file bằng Web Crypto API.' },
  { id: 'uuid-generator', name: 'UUID / NanoID', nameEn: 'UUID Generator', category: 'developer', engine: 'dev', mode: 'uuid', icon: 'Hash', desc: 'Sinh hàng loạt UUID v4 hoặc NanoID an toàn mật mã.' },
  { id: 'unix-timestamp', name: 'Unix Timestamp', nameEn: 'Timestamp Converter', category: 'developer', engine: 'dev', mode: 'timestamp', icon: 'Clock', desc: 'Đổi Unix timestamp ⇄ ngày giờ địa phương, UTC, ISO 8601 và thời gian tương đối.' },

  // ================= TEXT =================
  { id: 'markdown-editor', name: 'Markdown Editor', nameEn: 'Markdown Editor', category: 'text', engine: 'text', mode: 'markdown', icon: 'FileText', featured: true, desc: 'Soạn Markdown với xem trước song song, hỗ trợ bảng, checklist, code và xuất .md/.html.' },
  { id: 'word-counter', name: 'Đếm từ & Thời gian đọc', nameEn: 'Word Counter', category: 'text', engine: 'text', mode: 'analyzer', icon: 'LetterText', desc: 'Đếm từ, ký tự, câu, đoạn, ước tính thời gian đọc/nói và tần suất từ.' },
  { id: 'text-cleaner', name: 'Làm sạch & Đổi kiểu chữ', nameEn: 'Text Cleaner', category: 'text', engine: 'text', mode: 'cleaner', icon: 'Eraser', desc: 'Xoá dòng trùng/trống, sắp xếp, đánh số, HOA/thường, slug, camelCase, bỏ dấu tiếng Việt.' },
  { id: 'text-extractor', name: 'Trích xuất Email / URL', nameEn: 'Extractor', category: 'text', engine: 'text', mode: 'extractor', icon: 'ScanText', desc: 'Tự động lọc email, URL, số điện thoại, #hashtag, @mention và số từ văn bản.' },

  // ================= DESIGN =================
  { id: 'color-picker', name: 'Màu & Tương phản', nameEn: 'Color Picker', category: 'design', engine: 'design', mode: 'color', icon: 'Palette', featured: true, desc: 'HEX/RGB/HSL, dải sắc độ, phối màu hài hoà và kiểm tra tương phản WCAG AA/AAA.' },
  { id: 'css-gradient', name: 'CSS Gradient', nameEn: 'Gradient Generator', category: 'design', engine: 'design', mode: 'gradient', icon: 'Blend', desc: 'Tạo gradient linear/radial nhiều điểm màu và copy CSS.' },
  { id: 'box-shadow', name: 'Box Shadow', nameEn: 'Shadow Generator', category: 'design', engine: 'design', mode: 'shadow', icon: 'Square', desc: 'Tinh chỉnh box-shadow & border-radius trực quan và copy CSS.' },

  // ================= UTILITIES =================
  { id: 'password-generator', name: 'Tạo mật khẩu mạnh', nameEn: 'Password Generator', category: 'utilities', engine: 'utility', mode: 'password', icon: 'Lock', featured: true, desc: 'Mật khẩu ngẫu nhiên hoặc cụm từ dễ nhớ, đo entropy và thời gian bẻ khoá ước tính.' },
  { id: 'unit-converter', name: 'Đổi đơn vị', nameEn: 'Unit Converter', category: 'utilities', engine: 'utility', mode: 'units', icon: 'Ruler', desc: 'Độ dài, khối lượng, diện tích (sào, ha), thể tích, tốc độ, dữ liệu, thời gian, nhiệt độ.' },
  { id: 'invoice-generator', name: 'Tạo hoá đơn PDF', nameEn: 'Invoice Generator', category: 'utilities', engine: 'utility', mode: 'invoice', icon: 'Receipt', desc: 'Lập hoá đơn với thuế, giảm giá, tự lưu nháp và xuất PDF chuyên nghiệp.' }
];

export const DEFAULT_SHORTLINKS = [
  {
    id: 'sl-1',
    slug: 'dnu-portal',
    originalUrl: 'https://github.com/Moraphelious/ToolsWebAppDNU',
    title: 'Kho mã nguồn DNUTools trên GitHub',
    clicks: 42,
    createdAt: '2026-11-28T09:15:00Z',
    utm: { source: 'github', medium: 'repo', campaign: 'launch' }
  },
  {
    id: 'sl-2',
    slug: 'dnu-web',
    originalUrl: 'https://dainam.edu.vn/',
    title: 'Trang chủ Trường Đại học Đại Nam',
    clicks: 19,
    createdAt: '2026-11-29T14:30:00Z',
    utm: null
  }
];
