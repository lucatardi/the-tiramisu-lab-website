/* The Tiramisu Lab — visit counter for our own Analytics page.
   One anonymous signal per page view: which page it is and, on the first page
   of a visit, where the visit came from and whether it's a phone, a tablet or
   a computer. The Worker adds the country and town Cloudflare reports for the
   connection and the hour, and keeps daily totals only. No cookie, no id,
   nothing stored on the device. */
(function () {
  try {
    var API = "https://tiramisu-lab.thetiramisulab.workers.dev";
    var bare = function (h) { return h.replace(/^www\./, ""); };
    var seg = location.pathname.replace(/\.html$/, "").replace(/^\/+|\/+$/g, "").split("/")[0] || "home";
    if (seg === "index") seg = "home";
    if (seg === "free-tiramisu-xmas") seg = "free-tiramisu";
    var o = { s: "v", p: seg };

    /* Came from another page of ours (or back from the payment page)? Then
       it's the same visit. A label's QR code lands on /i/<flavour>, which
       forwards here: that one is a new visit. */
    var ref = null, inside = false, label = false;
    try { if (document.referrer) ref = new URL(document.referrer); } catch (e) {}
    if (ref) {
      var host = bare(ref.host);
      label = host === bare(location.host) && ref.pathname.indexOf("/i/") === 0;
      inside = (host === bare(location.host) && !label) || /(^|\.)stripe\.com$/.test(host);
    }
    if (!inside) {
      var ua = navigator.userAgent || "";
      o.d = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
        ? "tablet"
        : /Mobi|iPhone|iPod|Android/.test(ua) ? "phone" : "computer";
      var named = function (v) {
        return /instagram|^ig$/.test(v) ? "instagram" : /tiktok/.test(v) ? "tiktok" : /facebook|^fb$|messenger/.test(v) ? "facebook" : /google/.test(v) ? "google" : "";
      };
      var utm = "";
      try { utm = (new URLSearchParams(location.search).get("utm_source") || "").toLowerCase(); } catch (e) {}
      o.src = label ? "label"
        : utm ? named(utm) || "other"
        : /Instagram/i.test(ua) ? "instagram"
        : /TikTok|musical_ly|Bytedance/i.test(ua) ? "tiktok"
        : /FBAN|FBAV|FB_IAB/.test(ua) ? "facebook"
        : !ref ? "direct"
        : named(bare(ref.host)) || "other";
    }
    var body = JSON.stringify(o);
    if (navigator.sendBeacon && navigator.sendBeacon(API + "/j", body)) return;
    fetch(API + "/j", { method: "POST", body: body, keepalive: true, mode: "no-cors" }).catch(function () {});
  } catch (e) {
    /* counting must never get in the way of the page */
  }
})();
