document.addEventListener('DOMContentLoaded', function () {
  var header = document.querySelector('.site-header');
  var toggle = document.querySelector('.nav-toggle');
  if (toggle) {
    toggle.addEventListener('click', function () {
      header.classList.toggle('nav-open');
    });
  }

  var methodBtns = document.querySelectorAll('.method-btn');
  var phoneGroup = document.getElementById('phone-field-group');
  var emailGroup = document.getElementById('email-field-group');
  var hint = document.getElementById('contact-method-hint');

  var currentMethod = 'phone';

  function selectMethod(method) {
    currentMethod = method;
    var phoneInput = document.getElementById('phone');
    var emailInput = document.getElementById('email');
    if (phoneInput) phoneInput.required = method === 'phone';
    if (emailInput) emailInput.required = method === 'email';
    methodBtns.forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.method === method);
    });
    if (method === 'phone') {
      phoneGroup.style.display = 'block';
      emailGroup.style.display = 'none';
      hint.textContent = "Please provide your phone number and we'll reach out.";
    } else {
      phoneGroup.style.display = 'none';
      emailGroup.style.display = 'block';
      hint.textContent = "Please provide your email and we'll reach out.";
    }
  }

  methodBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      selectMethod(btn.dataset.method);
    });
  });

  // Appwrite function that saves the message and emails it to
  // info@goodlifeappraisal.com (contact-function/ in this repo).
  var CONTACT_URL = 'https://goodlife-contact-form.sfo.appwrite.run/';
  var GENERIC_ERROR = "Sorry, your message didn't send. Please try again in a few minutes.";

  var form = document.getElementById('contact-form');
  var status = document.getElementById('form-status');

  function showStatus(text, isError) {
    status.textContent = text;
    status.classList.add('visible');
    status.classList.toggle('error', Boolean(isError));
  }

  if (form) {
    selectMethod('phone');
    var submitBtn = form.querySelector('button[type="submit"]');
    var sending = false;

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (sending) return;
      sending = true;
      submitBtn.disabled = true;
      status.classList.remove('visible', 'error');

      var payload = {
        name: form.elements.name.value,
        method: currentMethod,
        phone: currentMethod === 'phone' ? form.elements.phone.value : '',
        email: currentMethod === 'email' ? form.elements.email.value : '',
        message: form.elements.message.value,
        website: form.elements.website ? form.elements.website.value : ''
      };

      fetch(CONTACT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (body) {
            if (!res.ok || !body.ok) throw { userMessage: body.error };
          });
        })
        .then(function () {
          showStatus("Thanks for reaching out — we'll respond within 24 hours.", false);
          form.reset();
          selectMethod('phone');
        })
        .catch(function (err) {
          // Keep what the visitor typed so they can try again.
          var text = (err && err.userMessage) || GENERIC_ERROR;
          showStatus(text, true);
        })
        .then(function () {
          sending = false;
          submitBtn.disabled = false;
        });
    });
  }
});
