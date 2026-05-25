// Netlify Serverless Function — GeniusPay
// Les clés sont dans les variables d'environnement Netlify (jamais dans le code)

const GENIUS_BASE = "https://pay.genius.ci/api/v1/merchant";
const GENIUS_PK   = process.env.GENIUS_PK;
const GENIUS_SK   = process.env.GENIUS_SK;

const corsHeaders = {
  "Access-Control-Allow-Origin":  "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json",
};

const reply = (statusCode, body) => ({
  statusCode,
  headers: corsHeaders,
  body: JSON.stringify(body),
});

exports.handler = async (event) => {
  // CORS preflight
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers: corsHeaders, body: "" };
  }

  if (!GENIUS_PK || !GENIUS_SK) {
    return reply(500, { ok: false, err: "Clés API manquantes dans les variables d'environnement." });
  }

  const action = event.queryStringParameters?.action || "";

  // ── POST ?action=initiate ─────────────────────────────────────
  if (event.httpMethod === "POST" && action === "initiate") {
    try {
      const body = JSON.parse(event.body || "{}");
      const { amount, description, email, name, phone, ref, payment_method, success_url, error_url } = body;

      if (!amount || Number(amount) < 200) {
        return reply(400, { ok: false, err: "Montant minimum : 200 FCFA" });
      }

      // Payload conforme à la doc GeniusPay
      // Sans payment_method → page checkout (l'utilisateur choisit)
      // Avec payment_method → redirection directe vers le gateway
      const payload = {
        amount:      Number(amount),
        currency:    "XOF",
        description: description || "Paiement JurisLearn",
        customer: {
          name:  name  || "Étudiant JurisLearn",
          email: email || "",
          phone: phone || "",
        },
        success_url: success_url || "https://jurislearn.netlify.app",
        error_url:   error_url   || "https://jurislearn.netlify.app",
        metadata:    { site: "JurisLearn", ref, user_email: email },
      };

      // Ajouter le moyen de paiement seulement s'il est spécifié
      if (payment_method && payment_method.trim() !== "") {
        payload.payment_method = payment_method;
      }

      const res = await fetch(`${GENIUS_BASE}/payments`, {
        method:  "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-Key":    GENIUS_PK,
          "X-API-Secret": GENIUS_SK,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (data?.success) {
        const url = data.data?.checkout_url || data.data?.payment_url;
        const ref_out = data.data?.reference;
        if (url) return reply(200, { ok: true, url, ref: ref_out });
      }

      return reply(400, {
        ok:  false,
        err: data?.error?.message || data?.message || "Échec de l'initialisation du paiement.",
        raw: data,
      });

    } catch (e) {
      return reply(500, { ok: false, err: "Erreur serveur : " + e.message });
    }
  }

  // ── GET ?action=verify&ref=MTX-xxx ────────────────────────────
  if (event.httpMethod === "GET" && action === "verify") {
    const ref = event.queryStringParameters?.ref;
    if (!ref) return reply(400, { ok: false, err: "Référence manquante." });

    try {
      const res = await fetch(`${GENIUS_BASE}/payments/${encodeURIComponent(ref)}`, {
        headers: {
          "X-API-Key":    GENIUS_PK,
          "X-API-Secret": GENIUS_SK,
        },
      });
      const data = await res.json();
      const status = data?.data?.status;
      const paid   = ["completed", "success", "paid"].includes(status);
      return reply(200, { ok: true, paid, status, ref });
    } catch (e) {
      return reply(500, { ok: false, paid: false, err: e.message });
    }
  }

  return reply(405, { ok: false, err: "Méthode non supportée." });
};
