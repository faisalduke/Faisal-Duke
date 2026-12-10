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

// 3) Send the contact form without leaving the page
const form = document.querySelector('.contact-form');
const status = document.querySelector('.form-status');

form.addEventListener('submit', async (event) => {
  event.preventDefault(); // stop the normal page reload

  if (form.action.includes('YOUR_FORM_ID')) {
    status.textContent = 'Form not connected yet. See README step 3 (Formspree).';
    return;
  }

  status.textContent = 'Sending…';
  try {
    const response = await fetch(form.action, {
      method: 'POST',
      body: new FormData(form),
      headers: { Accept: 'application/json' },
    });
    if (response.ok) {
      form.reset();
      status.textContent = 'Thank you! I\'ll be in touch within one working day.';
    } else {
      status.textContent = 'Something went wrong. Please email me directly.';
    }
  } catch {
    status.textContent = 'Network error. Please email me directly.';
  }
});
