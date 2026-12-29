const webpush = require("web-push");

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-push-secret");
}

module.exports = async function handler(req, res) {
  setCors(res);

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const expectedSecret = (process.env.PUSH_SECRET || "eldercare-family-k7m9p4x2").trim();
  const providedSecret = String(req.headers["x-push-secret"] || "").trim();
  if (providedSecret !== expectedSecret) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }

  const vapidPublicKey = (process.env.VAPID_PUBLIC_KEY || "").trim();
  const vapidPrivateKey = (process.env.VAPID_PRIVATE_KEY || "").trim();
  const vapidSubject = (process.env.VAPID_SUBJECT || "mailto:eldercare@example.com").trim();

  if (!vapidPublicKey || !vapidPrivateKey) {
    return res.status(500).json({ ok: false, error: "VAPID keys not configured" });
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const subscriptions = Array.isArray(body.subscriptions) ? body.subscriptions : [];
  const expoMessages = Array.isArray(body.expoMessages) ? body.expoMessages : [];
  const payload = JSON.stringify({
    title: String(body.title || "오늘의 안부 · 우리가족"),
    body: String(body.body || "새 알림이 도착했어요."),
    url: String(body.url || "https://kylieyoo55.github.io/-elder-care-app/"),
    tag: String(body.tag || "eldercare"),
    urgent: Boolean(body.urgent),
    isCall: Boolean(body.isCall),
    targetMemberId: String(body.targetMemberId || ""),
    roomId: String(body.roomId || ""),
    isEmergency: Boolean(body.isEmergency || body.tag === "eldercare-sos"),
  });

  if (subscriptions.length === 0 && expoMessages.length === 0) {
    return res.status(200).json({ ok: true, sent: 0, expoSent: 0, failed: 0, expiredEndpoints: [] });
  }

  const expiredEndpoints = [];
  let sent = 0;
  let failed = 0;

  const results = await Promise.allSettled(
    subscriptions.map(async (sub) => {
      if (!sub || !sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) {
        throw new Error("Invalid subscription");
      }
      await webpush.sendNotification(sub, payload, {
        TTL: body.urgent ? 60 : 3600,
        urgency: body.urgent ? "high" : "normal",
      });
      return sub.endpoint;
    })
  );

  results.forEach((result, idx) => {
    if (result.status === "fulfilled") {
      sent += 1;
    } else {
      failed += 1;
      const err = result.reason;
      const statusCode = err && (err.statusCode || err.code);
      if (statusCode === 404 || statusCode === 410) {
        const endpoint = subscriptions[idx] && subscriptions[idx].endpoint;
        if (endpoint) expiredEndpoints.push(endpoint);
      }
    }
  });

  let expoSent = 0;
  if (expoMessages.length > 0) {
    try {
      const expoRes = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(expoMessages),
      });
      if (expoRes.ok) {
        const expoData = await expoRes.json();
        const list = Array.isArray(expoData?.data) ? expoData.data : [];
        expoSent = list.filter((x) => x && x.status === "ok").length;
      }
    } catch {
      // ignore expo push forward error
    }
  }

  return res.status(200).json({ ok: true, sent, expoSent, failed, expiredEndpoints });
};
