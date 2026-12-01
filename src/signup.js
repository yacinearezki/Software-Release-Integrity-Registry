import './style.css';
import { api } from './api.js';

const form = document.getElementById('form');
const err = document.getElementById('err');

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  err.classList.add('hidden');

  const username = document.getElementById('u').value.trim();
  const password = document.getElementById('p').value;
  const confirm = document.getElementById('c').value;

  if (password !== confirm) {
    err.textContent = 'the two passwords do not match';
    err.classList.remove('hidden');
    return;
  }

  try {
    await api.signup(username, password);
    location.href = `./login.html?created=${encodeURIComponent(username)}`;
  } catch (ex) {
    err.textContent = ex.message;
    err.classList.remove('hidden');
  }
});
