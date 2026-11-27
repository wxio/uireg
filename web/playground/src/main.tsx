import { render } from 'solid-js/web';
import { App } from './App';

const root = document.getElementById('app');
if (root === null) throw new Error('the page has no #app element');
render(() => <App />, root);
