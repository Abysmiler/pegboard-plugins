// The kit first: Pegboard sends its one connect message when the page has loaded, and the kit listens from the start.
import '@pegboard/kit';
import '@pegboard/kit/pegboard.css';
import '../../../shared/context.ts';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './styles.css';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
