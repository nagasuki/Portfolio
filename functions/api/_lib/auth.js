const JWKS_CACHE_MS = 10 * 60 * 1000;
const jwksCache = new Map();
const textEncoder = new TextEncoder();

function asBytes(value) {
  return typeof value === "string" ? textEncoder.encode(value) : new Uint8Array(value);
}

/** Compare SHA-256 digests without data-dependent early exits. */
export async function constantTimeEqual(a, b) {
  const [left, right] = await Promise.all([
    crypto.subtle.digest("SHA-256", asBytes(a)),
    crypto.subtle.digest("SHA-256", asBytes(b))
  ]);
  const leftBytes = new Uint8Array(left);
  const rightBytes = new Uint8Array(right);
  if (leftBytes.length !== rightBytes.length) {
    return false;
  }

  let difference = 0;
  for (let index = 0; index < leftBytes.length; index += 1) {
    difference |= leftBytes[index] ^ rightBytes[index];
  }
  return difference === 0;
}

function decodeBase64Url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]*$/.test(value)) {
    throw new Error("Invalid base64url value");
  }
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function decodeJsonSegment(value) {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(value)));
}

function concatBytes(...arrays) {
  const length = arrays.reduce((total, array) => total + array.length, 0);
  const result = new Uint8Array(length);
  let offset = 0;
  for (const array of arrays) {
    result.set(array, offset);
    offset += array.length;
  }
  return result;
}

function derLength(length) {
  if (length < 128) {
    return Uint8Array.of(length);
  }
  const bytes = [];
  let remaining = length;
  while (remaining > 0) {
    bytes.unshift(remaining & 0xff);
    remaining >>>= 8;
  }
  return Uint8Array.of(0x80 | bytes.length, ...bytes);
}

function derValue(tag, contents) {
  return concatBytes(Uint8Array.of(tag), derLength(contents.length), contents);
}

function derInteger(value) {
  let bytes = value;
  let firstNonZero = 0;
  while (firstNonZero < bytes.length - 1 && bytes[firstNonZero] === 0) {
    firstNonZero += 1;
  }
  bytes = bytes.slice(firstNonZero);
  if (bytes[0] & 0x80) {
    bytes = concatBytes(Uint8Array.of(0), bytes);
  }
  return derValue(0x02, bytes);
}

function rsaJwkToSpki(key) {
  if (!key || key.kty !== "RSA" || !key.n || !key.e) {
    throw new Error("Unsupported Access signing key");
  }
  const rsaPublicKey = derValue(
    0x30,
    concatBytes(derInteger(decodeBase64Url(key.n)), derInteger(decodeBase64Url(key.e)))
  );
  const rsaEncryptionOid = Uint8Array.of(
    0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01
  );
  const algorithmIdentifier = derValue(
    0x30,
    concatBytes(rsaEncryptionOid, Uint8Array.of(0x05, 0x00))
  );
  return derValue(
    0x30,
    concatBytes(algorithmIdentifier, derValue(0x03, concatBytes(Uint8Array.of(0), rsaPublicKey)))
  );
}

function normalizeTeamDomain(value) {
  const domain = String(value || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "");
  if (!domain || /[/?#]/.test(domain) || !/^[a-z0-9.-]+$/i.test(domain)) {
    return "";
  }
  return domain.toLowerCase();
}

async function getJwks(url) {
  const now = Date.now();
  const cached = jwksCache.get(url);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const response = await fetch(url, { headers: { accept: "application/json" } });
  if (!response.ok) {
    throw new Error("Unable to fetch Access signing keys");
  }
  const value = await response.json();
  if (!value || !Array.isArray(value.keys)) {
    throw new Error("Invalid Access signing keys");
  }

  jwksCache.set(url, { value, expiresAt: now + JWKS_CACHE_MS });
  return value;
}

/** Cloudflare Access applications each carry their own AUD tag. */
export function accessAudiences(env = {}) {
  return String(env.ACCESS_AUD || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

/** Verify a Cloudflare Access JWT signed with an RS256 JWKS key. */
export async function verifyAccessJwt(request, env = {}) {
  const assertion = request.headers.get("Cf-Access-Jwt-Assertion");
  const teamDomain = normalizeTeamDomain(env.ACCESS_TEAM_DOMAIN);
  const audiences = accessAudiences(env);
  if (!assertion || !teamDomain || audiences.length === 0) {
    return { ok: false, reason: "Access credentials are missing" };
  }

  try {
    const parts = assertion.split(".");
    if (parts.length !== 3) {
      throw new Error("Malformed JWT");
    }
    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    const header = decodeJsonSegment(encodedHeader);
    const payload = decodeJsonSegment(encodedPayload);
    if (!header || header.alg !== "RS256" || typeof header.kid !== "string") {
      throw new Error("Unsupported JWT algorithm or key");
    }

    const issuer = `https://${teamDomain}`;
    const jwksUrl = env.ACCESS_CERTS_URL || `${issuer}/cdn-cgi/access/certs`;
    const jwks = await getJwks(jwksUrl);
    const jwk = jwks.keys.find((candidate) => candidate.kid === header.kid);
    if (!jwk || (jwk.alg && jwk.alg !== "RS256") || (jwk.use && jwk.use !== "sig")) {
      throw new Error("Access signing key was not found");
    }

    const publicKey = await crypto.subtle.importKey(
      "spki",
      rsaJwkToSpki(jwk),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const signingInput = textEncoder.encode(`${encodedHeader}.${encodedPayload}`);
    const signature = decodeBase64Url(encodedSignature);
    const signatureValid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      signature,
      signingInput
    );
    if (!signatureValid) {
      throw new Error("Invalid JWT signature");
    }

    const tokenAudiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!tokenAudiences.some((value) => audiences.includes(value))) {
      // Carry the observed audience back to the caller: the request already
      // passed the outer Access policy, so this only reaches the owner, and it
      // turns a misconfigured ACCESS_AUD into a one-step fix.
      const mismatch = new Error("JWT audience mismatch");
      mismatch.observedAudiences = tokenAudiences.filter((value) => typeof value === "string");
      throw mismatch;
    }
    if (payload.iss !== issuer) {
      throw new Error("JWT issuer mismatch");
    }
    if (!Number.isFinite(Number(payload.exp)) || Number(payload.exp) <= Date.now() / 1000) {
      throw new Error("JWT has expired");
    }
    if (
      typeof env.ADMIN_EMAIL !== "string" ||
      !env.ADMIN_EMAIL.trim() ||
      typeof payload.email !== "string" ||
      payload.email.toLowerCase() !== String(env.ADMIN_EMAIL).trim().toLowerCase()
    ) {
      throw new Error("JWT email is not allowed");
    }

    return { ok: true, email: typeof payload.email === "string" ? payload.email : "" };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : "Invalid Access assertion",
      observedAudiences: Array.isArray(error?.observedAudiences) ? error.observedAudiences : undefined
    };
  }
}

function accessConfigured(env) {
  return Boolean(
    String(env.ACCESS_TEAM_DOMAIN || "").trim() &&
      String(env.ACCESS_AUD || "").trim() &&
      String(env.ADMIN_EMAIL || "").trim()
  );
}

/**
 * The Access path is only trusted when the team domain, the audience and the
 * owner's email are all configured. Without ADMIN_EMAIL any identity that
 * passes the outer Access policy would be accepted, so a partially configured
 * Access setup must degrade to "not configured" instead of silently widening
 * access to every authenticated user.
 */
function accessPartiallyConfigured(env) {
  const anyAccessValue = [env.ACCESS_TEAM_DOMAIN, env.ACCESS_AUD, env.ADMIN_EMAIL].some((value) =>
    Boolean(String(value || "").trim())
  );
  return anyAccessValue && !accessConfigured(env);
}

/**
 * Which admin credential paths are configured. The dashboard reads this from a
 * failed request so it can offer a Google sign-in instead of a token field when
 * Access is the only way in, and the README's "token is optional" claim stays
 * honest for local work.
 */
export function adminAuthMode(env = {}) {
  const token = Boolean(String(env.ADMIN_TOKEN || "").trim());
  const access = accessConfigured(env);

  if (token && access) {
    return "token+access";
  }
  if (access) {
    return "access";
  }
  if (token) {
    return "token";
  }
  if (accessPartiallyConfigured(env)) {
    return "access-incomplete";
  }
  return "unconfigured";
}

function adminResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

/** Return null for an authorized request, otherwise a fail-closed JSON response. */
export async function requireAdmin(request, env = {}) {
  const mode = adminAuthMode(env);
  const configuredToken = String(env.ADMIN_TOKEN || "");

  if (configuredToken) {
    const providedToken = request.headers.get("x-admin-token") || "";
    const authorization = request.headers.get("authorization") || "";
    const bearerMatch = /^Bearer\s+(.+)$/i.exec(authorization);
    const bearerToken = bearerMatch ? bearerMatch[1] : "";
    if (
      (providedToken && (await constantTimeEqual(providedToken, configuredToken))) ||
      (bearerToken && (await constantTimeEqual(bearerToken, configuredToken)))
    ) {
      return null;
    }
  }

  let accessReason = "";
  let accessAudience = "";
  if (mode === "access" || mode === "token+access") {
    const result = await verifyAccessJwt(request, env);
    if (result.ok) {
      return null;
    }
    accessReason = result.reason || "Invalid Access assertion";
    if (Array.isArray(result.observedAudiences) && result.observedAudiences.length > 0) {
      accessAudience = ` (token audience: ${result.observedAudiences.join(", ")})`;
    }
  }

  if (mode === "unconfigured") {
    return adminResponse(503, {
      error: "Admin is not configured",
      mode,
      detail:
        "Set ADMIN_TOKEN for local/CLI use, or set ACCESS_TEAM_DOMAIN, ACCESS_AUD and ADMIN_EMAIL for Cloudflare Access."
    });
  }

  if (mode === "access-incomplete") {
    return adminResponse(503, {
      error: "Admin is not configured",
      mode,
      detail:
        "Cloudflare Access is only partially configured. Set ACCESS_TEAM_DOMAIN, ACCESS_AUD and ADMIN_EMAIL together."
    });
  }

  return adminResponse(401, {
    error: "Unauthorized",
    mode,
    detail: accessReason
      ? `${accessReason}${accessAudience}`
      : mode === "token"
        ? "No admin token was provided."
        : "Access did not authorize this request."
  });
}
