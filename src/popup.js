// AI Studio Git Sync — Side Panel Entry Point (index.html -> src/popup.js)
import {createElement} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(createElement(App));
}
