import React from 'react';
import ReactDOM from 'react-dom/client';
import { Provider } from 'react-redux';
import { store } from './store/index';
import '@fontsource-variable/commissioner/wght.css';
import '@fontsource-variable/inter/wght.css';
import './styles/app.css';
import App from './App';
import { watchSystemTheme } from './lib/theme';

watchSystemTheme();

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
    <React.StrictMode>
        <Provider store={store}>
            <App />
        </Provider>
    </React.StrictMode>
);
