import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register service worker for 100% offline launch once cached
registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(<App />);
