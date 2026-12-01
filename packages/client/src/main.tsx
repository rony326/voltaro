import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { AskHost } from './AskHost';
import './styles.css';

createRoot(document.getElementById('root')!).render(<StrictMode><App /><AskHost /></StrictMode>);
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js');
