/* global document, window, HTMLTextAreaElement */

const form = document.querySelector('form');
const composer = form.querySelector('textarea, [contenteditable]');
const send = form.querySelector('button[type="submit"]');
const submissions = [];
let composing = false;

Object.defineProperty(window, 'lovconfFixture', {
  value: Object.freeze({ submissions: () => [...submissions] }),
});

composer.addEventListener('compositionstart', () => { composing = true; });
composer.addEventListener('compositionend', () => { composing = false; });

// The fixture supplies the app's Enter shortcut after any interception in capture.
composer.addEventListener('keydown', (event) => {
  if (
    event.key !== 'Enter' || event.defaultPrevented || event.shiftKey ||
    event.altKey || event.ctrlKey || event.metaKey ||
    composing || event.isComposing || event.keyCode === 229
  ) return;
  event.preventDefault();
  form.requestSubmit(send);
});

// Record the single browser-generated submit only if the capture path allowed it.
form.addEventListener('submit', (event) => {
  if (event.defaultPrevented) return;
  event.preventDefault();
  submissions.push(composer instanceof HTMLTextAreaElement ? composer.value : composer.innerText);
});
