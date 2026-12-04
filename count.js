/* The Tiramisu Lab — visit counter for our own Analytics page.
   One anonymous signal per page view: which page it is and, on the first page
   of a visit, where the visit came from and whether it's a phone, a tablet or
   a computer. The Worker adds the country and town Cloudflare reports for the
   connection and the hour, and keeps daily totals only. No cookie, no id,
   nothing stored on a visitor's device.

   Our own devices: opening any page with ?nocount=1 (the link is on the
   Analytics page) leaves a "tl_nocount" mark on that device, and from then on
   nothing from it is counted, here or in the order, gift card and events
   forms. ?nocount=0 takes the mark off. */
(function () {
  try {
    var API = "https://tiramisu-lab.thetiramisulab.workers.dev";
    var off = false;
    try {
      var q = new URLSearchParams(location.search).get("nocount");
      if (q === "1") localStorage.setItem("tl_nocount", "1");
      if (q === "0") localStorage.removeItem("tl_nocount");
      off = localStorage.getItem("tl_nocount") === "1";
      if (q === "1" || q === "0") {
        var note = document.createElement("div");
        note.style.cssText = "position:fixed;left:50%;bottom:1rem;transform:translateX(-50%);z-index:99;background:#2a1505;color:#fbf4ea;font:700 .85rem/1.3 system-ui,sans-serif;padding:.6rem .9rem;border-radius:999px;box-shadow:0 6px 18px rgba(42,21,5,.3);white-space:nowrap";
        note.innerHTML = off
          ? 'This device isn’t counted · <a href="?nocount=0" style="color:#e9c98a">Undo</a>'
          : 'This device is counted again';
        var show = function () { document.body.appendChild(note); };
        if (document.body) show(); else document.addEventListener("DOMContentLoaded", show);
      }
    } catch (e) {}
    if (off) return;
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
