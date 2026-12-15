import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/pixelify-sans/wght.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/frame.css';
import './styles/kit.css';
import './styles/layout.css';
import './styles/windows.css';
import './styles/office.css';
import './styles/office-controls.css';
import './styles/screens.css';
import './styles/roadmap.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
