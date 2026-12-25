/*
AYANSH WEBSITE FORM -> GOOGLE SHEETS
1. Replace PASTE_PUBLIC_INTAKE_WEB_APP_URL with the deployed Intake Web App URL ending in /exec.
2. Add this script AFTER the current website form script (before </body>).
3. This listener saves both forms and leaves your existing WhatsApp submission behaviour in place.
*/
const AOC_LEADS_WEBHOOK_URL = "https://bfgeicjxvgstiuvsvqlo.supabase.co/functions/v1/aoc-lead-webhook";
const AOC_INTAKE_URL = "https://script.google.com/macros/s/AKfycbwdVLoLbw0gv4jgnSVtPAIWGbLFLdcqvFecTxuFgitXIioMNdWrZO04s21Seg5sKk-Y/exec";

(function () {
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
      name: get("name", leadType === "Student Assessment" ? "studentName" : "contactName"),
      phone: get("phone", leadType === "Student Assessment" ? "studentPhone" : "contactPhone"),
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
      source: "Website",
      campaign: new URLSearchParams(location.search).get("utm_campaign") || "",
      website: "" // honeypot; leave empty
    };
    if (!payload.name || !payload.phone) return;
    // no-cors is used because Apps Script web apps do not provide browser CORS headers.
    // The existing form handler still opens WhatsApp as before.
    fetch(AOC_INTAKE_URL, {
      method: "POST",
      mode: "no-cors",
      headers: {"Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"},
      body: new URLSearchParams(payload)
    }).catch(err => console.error("Ayansh lead save failed:", err));
    // Same website lead into the ONE Management dashboard (Supabase leads table).
    // keepalive: form handler opens WhatsApp straight after submit; without
    // it the browser can cancel this fetch. sheet_saved:true = Sheet copy
    // above already saved, webhook must not mirror a duplicate Sheet row.
    const externalId = "website-" + (window.crypto && crypto.randomUUID
      ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(16).slice(2));
    fetch(AOC_LEADS_WEBHOOK_URL, {
      method: "POST",
      keepalive: true,
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({
        name: payload.name, phone: payload.phone, email: payload.email,
        source: "Website", external_id: externalId,
        interest: [leadType, payload.destination, payload.level, payload.intake].filter(Boolean).join(" - "),
        notes: payload.message || "", sheet_saved: true
      })
    }).then(r => { if (!r.ok) console.error("Ayansh dashboard lead save failed:", r.status); })
      .catch(err => console.error("Ayansh dashboard lead save failed:", err));
  }

  const assessment = document.getElementById("assessmentForm");
  if (assessment) assessment.addEventListener("submit", function () {
    sendLead(this, "Student Assessment");
  }, true);

  const masters = document.getElementById("mastersHeroForm");
  if (masters) masters.addEventListener("submit", function (e) {
    e.preventDefault();
    const fd = new FormData(this);
    if (fd.get("companyWebsite")) return; // honeypot
    sendLead(this, "Masters Landing Hero");
    const s = document.getElementById("mastersHeroStatus");
    if (s) { s.textContent = "Thank you! Your details are saved. Our team will contact you on WhatsApp."; s.className = "hero-form-status success"; }
    const btn = this.querySelector("button[type=submit]");
    if (btn) { btn.disabled = true; btn.textContent = "Saved ✓"; }
    this.reset();
  });

  // Masters page fallback checks this flag; without it every submit showed
  // "Sorry, the form could not load" even though the script had loaded.
  window.__ayanshLeadIntegrationReady = true;

  const contact = document.getElementById("contactForm");
  if (contact) contact.addEventListener("submit", function () {
    sendLead(this, "Contact Enquiry");
  }, true);
})();
