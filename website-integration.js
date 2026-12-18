/*
AYANSH WEBSITE FORM -> GOOGLE SHEETS
1. Replace PASTE_PUBLIC_INTAKE_WEB_APP_URL with the deployed Intake Web App URL ending in /exec.
2. Add this script AFTER the current website form script (before </body>).
3. This listener saves the assessment and contact forms and leaves the existing WhatsApp submission behaviour in place.
4. The master's landing page hero form (mastersHeroForm) saves to the same lead sheet/dashboard backend and shows an in-page confirmation; WhatsApp is an optional link, not a forced redirect.
*/
const AOC_INTAKE_URL = "https://script.google.com/macros/s/AKfycbwdVLoLbw0gv4jgnSVtPAIWGbLFLdcqvFecTxuFgitXIioMNdWrZO04s21Seg5sKk-Y/exec";

(function () {
  function normalisePhone(phone) {
    const trimmed = String(phone || "").trim();
    const compact = trimmed.replace(/[\s()-]/g, "");
    if (/^[6-9]\d{9}$/.test(compact)) return "+91" + compact;
    if (/^91[6-9]\d{9}$/.test(compact)) return "+" + compact;
    return trimmed;
  }

  function sendLead(form, leadType) {
    const fd = new FormData(form);
    const get = (name, fallbackId) => {
      const v = fd.get(name);
      if (v !== null) return String(v);
      const el = fallbackId ? document.getElementById(fallbackId) : null;
      return el ? el.value : "";
    };
    const payload = {
      leadType,
      name: get("name", leadType === "Student Assessment" ? "studentName" : "contactName").trim(),
      phone: normalisePhone(get("phone", leadType === "Student Assessment" ? "studentPhone" : "contactPhone")),
      email: get("email", leadType === "Student Assessment" ? "studentEmail" : "contactEmail"),
      nationality: get("nationality", "nationality"),
      destination: get("destination", "destination"),
      level: get("level", "level"),
      intake: get("intake", "intake"),
      qualification: get("qualification", "qualification"),
      graduation: get("graduation", "graduation"),
      english: get("english", "english"),
      budget: get("budget", "budget"),
      message: get("message", leadType === "Student Assessment" ? "message" : "contactMessage"),
      consent: get("consent"),
      formId: form.id || "",
      source: form.dataset.source || "Website",
      campaign: new URLSearchParams(location.search).get("utm_campaign") || "",
      website: "" // honeypot; leave empty
    };
    if (!payload.name || !payload.phone) return Promise.resolve(false);
    return fetch(AOC_INTAKE_URL, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body: new URLSearchParams(payload),
      keepalive: true
    }).then(function () {
      return true;
    }).catch(function () {
      return false;
    });
  }

  const assessmentForm = document.getElementById("assessmentForm");
  if (assessmentForm) {
    assessmentForm.addEventListener("submit", function () {
      sendLead(assessmentForm, "Student Assessment");
    }, true);
  }

  const contactForm = document.getElementById("contactForm");
  if (contactForm) {
    contactForm.addEventListener("submit", function () {
      sendLead(contactForm, "Contact Enquiry");
    }, true);
  }

  const mastersHeroForm = document.getElementById("mastersHeroForm");
  if (mastersHeroForm) {
    mastersHeroForm.addEventListener("submit", function (event) {
      event.preventDefault();
      const status = document.getElementById("mastersHeroStatus");
      const button = mastersHeroForm.querySelector("[type='submit']");
      const honeypot = mastersHeroForm.querySelector("[name='companyWebsite']");
      if (honeypot && honeypot.value) return;
      if (button) {
        button.disabled = true;
        button.textContent = "Sending...";
      }
      if (status) {
        status.textContent = "Saving your details...";
        status.className = "hero-form-status";
      }
      sendLead(mastersHeroForm, mastersHeroForm.dataset.leadType || "Masters Landing Hero").then(function (saved) {
        if (saved) {
          mastersHeroForm.reset();
          if (button) button.textContent = "Request sent";
          if (status) {
            status.textContent = "Thank you. Your details have been saved and our team will contact you on WhatsApp.";
            status.className = "hero-form-status success";
          }
          window.dataLayer = window.dataLayer || [];
          window.dataLayer.push({ event: "generate_lead", lead_type: "Masters Landing Hero", form_id: "mastersHeroForm" });
        } else {
          if (button) {
            button.disabled = false;
            button.textContent = "Request a callback";
          }
          if (status) {
            status.textContent = "Sorry, we could not save your details. Please try again or use the optional WhatsApp link below.";
            status.className = "hero-form-status error";
          }
        }
      });
    });
  }

  window.__ayanshLeadIntegrationReady = true;
})();
