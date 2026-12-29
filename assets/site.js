(() => {
  "use strict";
  document.querySelectorAll("[data-year]").forEach(el => { el.textContent = String(new Date().getFullYear()); });
  const config = window.CHU_CONFIG || {};
  const page = document.body.dataset.page;
  if (page === "home") configureLeadForm();
  if (page === "apply") configureApplicationForm();

  function configureLeadForm() {
    document.querySelectorAll("form[data-lead-form]").forEach(form => {
      const input = form.querySelector('input[name="email"]');
      const phone = form.querySelector('input[name="phone"]');
      const button = form.querySelector('button[type="submit"]');
      const status = form.parentElement.querySelector(".form-status");
      if (!input || !phone || !button || !status) return;
      phone.addEventListener("input", () => phone.setCustomValidity(""));
      form.addEventListener("submit", async e => {
        e.preventDefault();
        input.value = input.value.trim();
        validatePhone(phone);
        if (!form.reportValidity()) return;
        const email = input.value;
        const phoneNumber = phone.value;
        if (!(await submit(form, "lead", button, status))) return;
        try {
          sessionStorage.setItem("chu_application_email", email);
          sessionStorage.setItem("chu_application_phone", phoneNumber);
        } catch (_) {}
        window.location.assign("apply.html");
      });
    });
  }
  function configureApplicationForm() {
    const form = document.getElementById("applicationForm");
    const input = document.getElementById("applicationEmail");
    const phone = document.getElementById("applicationPhone");
    phone.addEventListener("input", () => phone.setCustomValidity(""));
    const button = document.getElementById("applicationSubmit");
    const status = document.getElementById("applicationStatus");
    try {
      input.value = sessionStorage.getItem("chu_application_email") || "";
      phone.value = sessionStorage.getItem("chu_application_phone") || "";
    } catch (_) {}
    form.addEventListener("submit", async e => {
      e.preventDefault();
      input.value = input.value.trim();
      validatePhone(phone);
      if (!form.reportValidity()) return;
      if (!(await submit(form, "application", button, status))) return;
      try {
        sessionStorage.removeItem("chu_application_email");
        sessionStorage.removeItem("chu_application_phone");
      } catch (_) {}
      window.location.assign("thank-you.html");
    });
  }
  function validatePhone(input) {
    input.value = input.value.trim();
    const digits = input.value.replace(/\D/g, "");
    const valid = input.value === "" || (/^[+0-9() .-]+$/.test(input.value) && digits.length >= 10 && digits.length <= 15);
    input.setCustomValidity(valid ? "" : "Enter a valid cell phone number (10–15 digits).");
  }
  async function submit(form, type, button, status) {
    const endpoint = String(config.backendUrl || "").trim();
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec(?:\?.*)?$/.test(endpoint)) {
      showStatus(status, "Applications are not open yet. Email notifications are still being connected.", "error");
      return false;
    }
    const nonce = makeNonce();
    const initial = button.innerHTML;
    button.disabled = true;
    button.textContent = type === "lead" ? "Continuing…" : "Submitting application…";
    showStatus(status, "Submitting…");
    const kind = document.createElement("input");
    kind.type = "hidden"; kind.name = "submission_type"; kind.value = type;
    const token = document.createElement("input");
    token.type = "hidden"; token.name = "response_id"; token.value = nonce;
    form.append(kind, token);
    const result = await new Promise(resolve => {
      let done = false, pollTimer, timer, activeScript;
      const previous = window.chuBackendStatus;
      function finish(outcome) {
        if (done) return;
        done = true;
        clearTimeout(timer); clearTimeout(pollTimer);
        window.removeEventListener("message", onMessage);
        if (activeScript) activeScript.remove();
        if (previous === undefined) delete window.chuBackendStatus;
        else window.chuBackendStatus = previous;
        resolve(outcome);
      }
      function onMessage(event) {
        const allowed = event.origin === "https://script.google.com" ||
          /^https:\/\/(?:[a-z0-9-]+\.)?googleusercontent\.com$/.test(event.origin);
        if (!allowed) return;
        const data = event.data;
        if (!data || data.type !== "chu-form-result" || data.response_id !== nonce) return;
        finish({ ok: data.ok === true, message: String(data.message || "") });
      }
      window.chuBackendStatus = data => {
        if (!data || data.response_id !== nonce || data.pending) return;
        finish({ ok: data.ok === true, message: String(data.message || "") });
      };
      function poll() {
        if (done) return;
        const url = new URL(endpoint);
        url.searchParams.set("mode", "status");
        url.searchParams.set("response_id", nonce);
        url.searchParams.set("_", String(Date.now()));
        const tag = document.createElement("script");
        tag.src = url.toString(); tag.async = true;
        const next = () => {
          tag.remove();
          if (activeScript === tag) activeScript = null;
          if (!done) pollTimer = setTimeout(poll, 2700);
        };
        tag.onload = next; tag.onerror = next;
        activeScript = tag; document.head.appendChild(tag);
      }
      window.addEventListener("message", onMessage);
      timer = setTimeout(() => finish({ok:false, message:"We couldn't confirm your submission. Please try again, or email us directly."}), 30000);
      try {
        form.action = endpoint; form.method = "POST"; form.target = "chuSubmissionFrame";
        form.enctype = "application/x-www-form-urlencoded";
        HTMLFormElement.prototype.submit.call(form);
        pollTimer = setTimeout(poll, 1600);
      } catch (_) {
        finish({ok:false, message:"We couldn't send your submission. Please try again."});
      }
    });
    kind.remove(); token.remove(); button.disabled = false; button.innerHTML = initial;
    if (!result.ok) {
      showStatus(status, result.message || "We couldn't process your request. Please try again.", "error");
      return false;
    }
    showStatus(status, "Received.", "success");
    return true;
  }
  function showStatus(el, message, kind = "") {
    el.textContent = message; el.dataset.kind = kind;
  }
  function makeNonce() {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID().replace(/-/g, "");
    const b = new Uint8Array(16);
    window.crypto.getRandomValues(b);
    return Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
  }
})();