import React from 'react';
import ReactDOM from 'react-dom/client';
import DetachedWindow from './components/DetachedWindow';
import './App.css';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <DetachedWindow />
  </React.StrictMode>,
);
