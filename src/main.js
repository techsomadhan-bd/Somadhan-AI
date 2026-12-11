import './styles/app.css';
import { AppShell } from './ui/app.js';

document.addEventListener('DOMContentLoaded', () => {
  const root = document.getElementById('app') || document.body;
  const app = new AppShell(root);
  app.init();
});
