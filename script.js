// ==============================================================
// LESSON 6: JavaScript makes the page DO things.
// This file handles three small jobs.
// ==============================================================

// 1) Mobile menu: show/hide the links when the ☰ button is tapped
const toggle = document.querySelector('.nav-toggle');
const links = document.querySelector('.nav-links');

toggle.addEventListener('click', () => {
  const isOpen = links.classList.toggle('open');
  toggle.setAttribute('aria-expanded', isOpen);
});

// Close the menu after tapping a link
links.querySelectorAll('a').forEach(link =>
  link.addEventListener('click', () => links.classList.remove('open'))
);

// 2) Put the current year in the footer automatically
document.getElementById('year').textContent = new Date().getFullYear();

// 3) Contact form -> WhatsApp message
// Collects the answers, writes them into a message, and opens WhatsApp
// (app on phones, WhatsApp Web on computers) ready to send to your number.
const WHATSAPP_NUMBER = '60108055081'; // country code + number, digits only

const form = document.querySelector('.contact-form');
const status = document.querySelector('.form-status');

form.addEventListener('submit', (event) => {
  event.preventDefault(); // stop the normal page reload

  const data = new FormData(form);
  const lines = [
    'Hi Deuk Gastronomy, I have an enquiry.',
    '',
    'Name: ' + data.get('name'),
    'Phone: ' + data.get('phone'),
    data.get('email') ? 'Email: ' + data.get('email') : null,
    'Need: ' + data.get('service'),
    '',
    data.get('message'),
  ].filter(line => line !== null);

  const url = 'https://wa.me/' + WHATSAPP_NUMBER + '?text=' + encodeURIComponent(lines.join('\n'));
  window.open(url, '_blank', 'noopener');
  status.textContent = 'Opening WhatsApp… just tap Send. If nothing opened, message +60 10-805 5081.';
});
