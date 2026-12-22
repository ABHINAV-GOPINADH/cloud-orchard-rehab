import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { applyThemeCssVars } from './theme';
import App from './App';
import './index.css';

applyThemeCssVars();

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
