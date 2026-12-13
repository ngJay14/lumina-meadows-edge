import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { useGLTF } from '@react-three/drei';
import App from './App';
import './index.css';

// Serve Draco WASM decoders locally from public/draco/ (zero external CDN requests)
useGLTF.setDecoderPath('/draco/');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
