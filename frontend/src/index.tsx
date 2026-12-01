import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/commissioner/wght.css';
import '@fontsource-variable/inter/wght.css';
import './styles/app.css';
import App from './App';
import { watchSystemTheme } from './lib/theme';

watchSystemTheme();

const root = ReactDOM.createRoot(document.getElementById('root')!);
root.render(
    <React.StrictMode>
        <App />
    </React.StrictMode>
);
