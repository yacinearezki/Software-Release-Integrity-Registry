import { createApp } from './app.js';
import { serverPublicKeyHex } from './sth.js';

const port = Number(process.env.PORT || 3000);

try {
  console.log('server public key:', serverPublicKeyHex());
} catch (err) {
  console.log(err.message);
}

createApp().listen(port, () => {
  console.log(`registry listening on http://localhost:${port}`);
});
