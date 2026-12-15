import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/global.css';
import './styles/header.css';
import './styles/gauge.css';
import './styles/landing.css';
import './styles/login.css';
import './styles/app.css';
// Scrollbar theme — remove this import to revert to the browser's native scrollbars.
import './styles/scrollbars.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
