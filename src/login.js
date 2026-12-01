import './style.css';

const form = document.getElementById('form');
const err = document.getElementById('err');
const createdBox = document.getElementById('created');

// arriving from the signup page shows a confirmation line
const created = new URLSearchParams(location.search).get('created');
if (created) {
  createdBox.textContent = `account ${created} created, log in below`;
  createdBox.classList.remove('hidden');
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  err.classList.add('hidden');
  const username = document.getElementById('u').value.trim();
  const password = document.getElementById('p').value;
  const res = await fetch('/api/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    err.textContent = 'wrong username or password';
    err.classList.remove('hidden');
    return;
  }
  location.href = './register.html';
});
