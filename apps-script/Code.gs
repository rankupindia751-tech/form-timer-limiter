const GUMROAD_PRODUCT_ID = "YOUR_GUMROAD_PRODUCT_ID";
// Cloudflare Pages par deploy hone ke baad apna live URL yahan update karein
const WRAPPER_URL = "https://form-timer-limiter.pages.dev/";

function onOpen() {
  FormApp.getUi()
    .createMenu("Form Timer & Limiter")
    .addItem("Open Settings", "showSidebar")
    .addToUi();
}

function showSidebar() {
  const html = HtmlService.createHtmlOutputFromFile("Sidebar")
    .setTitle("Form Timer & Limiter");
  FormApp.getUi().showSidebar(html);
}

function generateTimedLink(durationMins, maxSwitches) {
  const form = FormApp.getActiveForm();
  const publishedUrl = form.getPublishedUrl();
  const embedUrl = publishedUrl.includes("?")
    ? publishedUrl + "&embedded=true"
    : publishedUrl + "?embedded=true";
  const title = form.getTitle() || "Timed Assessment";

  const finalLink =
    WRAPPER_URL +
    "?form=" + encodeURIComponent(embedUrl) +
    "&time=" + encodeURIComponent(durationMins || 30) +
    "&switches=" + encodeURIComponent(maxSwitches || 3) +
    "&title=" + encodeURIComponent(title);

  return { success: true, link: finalLink };
}

function checkProAccess() {
  const props = PropertiesService.getUserProperties();
  const key = props.getProperty("PRO_LICENSE");
  if (!key) return false;

  const lastChecked = Number(props.getProperty("LAST_CHECKED") || 0);
  const now = Date.now();
  if (now - lastChecked < 24 * 60 * 60 * 1000) {
    return props.getProperty("IS_PRO") === "true";
  }

  try {
    const res = UrlFetchApp.fetch("https://api.gumroad.com/v2/licenses/verify", {
      method: "post",
      payload: { product_id: GUMROAD_PRODUCT_ID, license_key: key, increment_uses_count: "false" },
      muteHttpExceptions: true
    });
    const data = JSON.parse(res.getContentText());
    const p = data.purchase || {};
    const isActive =
      data.success && !p.refunded && !p.chargebacked && !p.subscription_ended_at && !p.subscription_failed_at;

    props.setProperty("IS_PRO", isActive ? "true" : "false");
    props.setProperty("LAST_CHECKED", now.toString());
    return isActive;
  } catch (e) {
    return props.getProperty("IS_PRO") === "true";
  }
}

function verifyGumroadLicense(licenseKey) {
  if (!licenseKey || licenseKey.trim() === "") {
    return { valid: false, message: "Please enter a valid license key." };
  }
  try {
    const res = UrlFetchApp.fetch("https://api.gumroad.com/v2/licenses/verify", {
      method: "post",
      payload: { product_id: GUMROAD_PRODUCT_ID, license_key: licenseKey.trim(), increment_uses_count: "false" },
      muteHttpExceptions: true
    });
    const data = JSON.parse(res.getContentText());
    const p = data.purchase || {};
    if (data.success && !p.refunded && !p.chargebacked && !p.subscription_ended_at) {
      const props = PropertiesService.getUserProperties();
      props.setProperty("PRO_LICENSE", licenseKey.trim());
      props.setProperty("IS_PRO", "true");
      props.setProperty("LAST_CHECKED", Date.now().toString());
      return { valid: true, message: "Pro Activated!" };
    }
    return { valid: false, message: data.message || "Invalid, expired, or refunded key." };
  } catch (e) {
    return { valid: false, message: "Error: " + e.toString() };
  }
}

function getLicenseStatus() {
  return { isPro: checkProAccess() };
}

function saveLimiterSettings(maxResponses, closeDateStr) {
  const form = FormApp.getActiveForm();
  const isPro = checkProAccess();
  const limit = Number(maxResponses);

  if (!isPro && limit > 50) {
    return { success: false, message: "Free plan allows max 50 responses. Upgrade to Pro ($30/yr)." };
  }

  const props = PropertiesService.getDocumentProperties();
  props.setProperty("MAX_RESPONSES", limit ? limit.toString() : "");
  props.setProperty("CLOSE_DATE", closeDateStr || "");

  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === "checkFormLimits") ScriptApp.deleteTrigger(t);
  });

  ScriptApp.newTrigger("checkFormLimits").forForm(form).onFormSubmit().create();

  if (closeDateStr) {
    const d = new Date(closeDateStr);
    if (d > new Date()) {
      ScriptApp.newTrigger("closeFormNow").timeBased().at(d).create();
    }
  }
  return { success: true, message: "Limiter settings saved!" };
}

function checkFormLimits() {
  const form = FormApp.getActiveForm();
  const max = Number(PropertiesService.getDocumentProperties().getProperty("MAX_RESPONSES"));
  if (max > 0 && form.getResponses().length >= max) {
    form.setAcceptingResponses(false);
    form.setCustomClosedFormMessage("This form has reached its maximum response limit.");
  }
}

function closeFormNow() {
  const form = FormApp.getActiveForm();
  form.setAcceptingResponses(false);
  form.setCustomClosedFormMessage("Time is up! This form is now closed.");
}