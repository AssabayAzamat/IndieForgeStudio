import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { WEB_FONTS, webFontCss } from './utils/webFonts';

// Editor previews use the same embedded fallback fonts as exported games, so they look alike on every OS.
const fontStyle = document.createElement('style');
fontStyle.id = 'if-web-fonts';
fontStyle.textContent = webFontCss(Object.keys(WEB_FONTS));
document.head.appendChild(fontStyle);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
