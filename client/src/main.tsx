import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/press-start-2p/cyrillic.css';
import '@fontsource/press-start-2p/latin.css';
import '@fontsource-variable/pixelify-sans/wght.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/frame.css';
import './styles/kit.css';
import './styles/layout.css';
import './styles/windows.css';
import './styles/office.css';
import './styles/screens.css';
import './styles/roadmap.css';
import App from './App';
import { FontLab } from './ui/FontLab';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <FontLab />
  </StrictMode>,
);
