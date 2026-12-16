import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/pretendard.css';
import 'katex/dist/katex.min.css';
import './styles/globals.css';
import { App } from './App';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('#root 엘리먼트를 찾을 수 없습니다.');
}

ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
