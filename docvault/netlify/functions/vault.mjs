// DocVault — серверная часть (Netlify Functions v2 + Netlify Blobs).
// Сервер хранит только непрозрачные зашифрованные блоки: имена, структура и содержимое
// шифруются на устройстве, ключ на сервер не передаётся.
import { getStore } from "@netlify/blobs";

export const config = { path: "/api/*" };

const MAX_CHUNK = 5.5 * 1024 * 1024;      // лимит тела запроса функции — 6 МБ
const MAX_MANIFEST = 5 * 1024 * 1024;
const SID_RE = /^[a-f0-9]{40}$/;
const FID_RE = /^[a-z0-9]{8,40}$/;

const hdr = (extra = {}) => ({
  "cache-control": "no-store",
  "x-docvault": "1",
  "x-content-type-options": "nosniff",
  ...extra,
});
const reply = (status, body = null, extra = {}) => new Response(body, { status, headers: hdr(extra) });
const BIN = { "content-type": "application/octet-stream" };

export default async (req) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api/, "") || "/";

  if (path === "/ping") return reply(200, "ok", { "content-type": "text/plain" });

  const sid = req.headers.get("x-sid") || "";
  if (!SID_RE.test(sid)) return reply(400, "bad session id");

  const store = getStore({ name: "docvault", consistency: "strong" });

  try {
    /* ---- манифест сеанса: GET /api/m, PUT /api/m ---- */
    if (path === "/m") {
      const key = `${sid}/m`;
      if (req.method === "GET") {
        const cur = await store.getWithMetadata(key, { type: "arrayBuffer" });
        if (!cur) return reply(404);
        const rev = Number(cur.metadata?.rev || 1);
        const have = url.searchParams.get("have");
        if (have !== null && Number(have) === rev) return reply(204, null, { "x-rev": String(rev) });
        return reply(200, cur.data, { ...BIN, "x-rev": String(rev) });
      }
      if (req.method === "PUT") {
        const body = await req.arrayBuffer();
        if (body.byteLength > MAX_MANIFEST) return reply(413, "too large");
        if (body.byteLength < 29) return reply(400, "bad body");
        const base = Number(req.headers.get("x-base-rev") || 0);
        const cur = await store.getWithMetadata(key, { type: "arrayBuffer" });
        const curRev = cur ? Number(cur.metadata?.rev || 1) : 0;
        if (cur && curRev !== base) return reply(409, cur.data, { ...BIN, "x-rev": String(curRev) });
        await store.set(key, body, { metadata: { rev: curRev + 1 } });
        return reply(200, null, { "x-rev": String(curRev + 1) });
      }
      return reply(405);
    }

    /* ---- блоки файлов: PUT/GET /api/b/<fid>/<n>, DELETE /api/b/<fid> ---- */
    const m = /^\/b\/([a-z0-9]+)(?:\/(\d{1,6}))?$/.exec(path);
    if (m && FID_RE.test(m[1])) {
      const fid = m[1], n = m[2];
      if (req.method === "PUT" && n !== undefined) {
        const body = await req.arrayBuffer();
        if (body.byteLength > MAX_CHUNK) return reply(413, "too large");
        if (body.byteLength < 29) return reply(400, "bad body");
        await store.set(`${sid}/b/${fid}/${n}`, body);
        return reply(200);
      }
      if (req.method === "GET" && n !== undefined) {
        const data = await store.get(`${sid}/b/${fid}/${n}`, { type: "arrayBuffer" });
        return data ? reply(200, data, BIN) : reply(404);
      }
      if (req.method === "DELETE" && n === undefined) {
        const { blobs } = await store.list({ prefix: `${sid}/b/${fid}/` });
        await Promise.all(blobs.map((b) => store.delete(b.key)));
        return reply(200);
      }
      return reply(405);
    }
    return reply(404);
  } catch (e) {
    console.error("vault error:", e);
    return reply(500, "internal error");
  }
};
