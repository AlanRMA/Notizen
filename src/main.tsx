import './bootstrap';

import React from 'react';
import ReactDOM from 'react-dom/client';

// CSS do tldraw no bundle principal — no WebView da build, o CSS do lazy chunk
// do DrawingLayer às vezes não aplica e o HUD fica “invisível”.
import 'tldraw/tldraw.css';

import {
  getPerformanceSamples,
  markPerformance,
  percentile,
} from './infrastructure/performanceProbe';
import { App } from './ui/App';
import { applyAppearanceSnapshot } from './ui/appearance';
import { useUiStore } from './ui/store/uiStore';
import './ui/styles/index.css';

markPerformance('bootstrap');
const initialAppearance = useUiStore.getState();
applyAppearanceSnapshot(initialAppearance.theme);
window.__NOTIZEN_PERFORMANCE__ = {
  samples: getPerformanceSamples,
  percentile,
};
const root = document.getElementById('root');

if (!root) {
  throw new Error('Elemento raiz da aplicação não encontrado.');
}

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
