import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './downloader.css';
import StandaloneDownloaderApp from './StandaloneDownloaderApp.jsx';

createRoot(document.getElementById('downloader-root')).render(
  <StrictMode>
    <StandaloneDownloaderApp />
  </StrictMode>
);
