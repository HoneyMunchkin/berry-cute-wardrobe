import '@fontsource/figtree/latin-400.css';
import '@fontsource/figtree/latin-600.css';
import '@fontsource/figtree/latin-700.css';
import '@fontsource/grandstander/latin-700.css';
import './style.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { tidyKeyboard } from './lib/keyboard';

tidyKeyboard();
createRoot(document.getElementById('root')!).render(<App />);
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js').catch(() => {});
