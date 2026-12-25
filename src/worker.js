import { DurableObject } from "cloudflare:workers";

export class Counter extends DurableObject {
    constructor(ctx, env) {
        super(ctx, env);

        this.ctx.storage.sql.exec(`
            CREATE TABLE IF NOT EXISTS counter (
                id INTEGER PRIMARY KEY,
                value INTEGER NOT NULL
            )
        `);

        this.ctx.storage.sql.exec(`
            INSERT OR IGNORE INTO counter (id, value)
            VALUES (1, 0)
        `);

        this.ctx.storage.sql.exec(`
            CREATE TABLE IF NOT EXISTS visitors (
                browser_id TEXT PRIMARY KEY,
                first_seen INTEGER NOT NULL,
                last_seen INTEGER NOT NULL,
                visits INTEGER NOT NULL
            )
        `);
    }

    async fetch(request) {
        const url = new URL(request.url);

        if (url.pathname === "/api/visit") {
            if (request.method !== "POST" && request.method !== "DELETE") {
                return new Response("Method not allowed", {
                    status: 405,
                    headers: { "Allow": "POST, DELETE" }
                });
            }

            let body;

            try {
                body = await request.json();
            } catch {
                return Response.json({ error: "Invalid JSON" }, { status: 400 });
            }

            const browserId = body?.browserId;

            if (typeof browserId !== "string" ||
                !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(browserId)) {
                return Response.json({ error: "Invalid browser ID" }, { status: 400 });
            }

            if (request.method === "DELETE") {
                this.ctx.storage.sql.exec(
                    "DELETE FROM visitors WHERE browser_id = ?",
                    browserId
                );

                const total = this.ctx.storage.sql
                    .exec("SELECT COUNT(*) AS total FROM visitors")
                    .toArray()[0].total;

                return Response.json(
                    { deleted: true, activeBrowsers: total },
                    { headers: { "Cache-Control": "no-store" } }
                );
            }

            const now = Date.now();
            const retentionLimit = now - 90 * 24 * 60 * 60 * 1000;

            this.ctx.storage.sql.exec(
                "DELETE FROM visitors WHERE last_seen < ?",
                retentionLimit
            );

            this.ctx.storage.sql.exec(
                `INSERT INTO visitors (browser_id, first_seen, last_seen, visits)
                 VALUES (?, ?, ?, 1)
                 ON CONFLICT(browser_id) DO UPDATE SET
                    last_seen = excluded.last_seen,
                    visits = visitors.visits + 1`,
                browserId,
                now,
                now
            );

            const visitor = this.ctx.storage.sql
                .exec("SELECT visits FROM visitors WHERE browser_id = ?", browserId)
                .toArray()[0];

            const total = this.ctx.storage.sql
                .exec("SELECT COUNT(*) AS total FROM visitors")
                .toArray()[0].total;

            return Response.json(
                { visits: visitor.visits, activeBrowsers: total },
                { headers: { "Cache-Control": "no-store" } }
            );
        }

        if (url.pathname === "/api/counter" && request.method === "GET") {
            const row = this.ctx.storage.sql
                .exec("SELECT value FROM counter WHERE id = 1")
                .toArray()[0];

            return Response.json(
                { value: row.value },
                { headers: { "Cache-Control": "no-store" } }
            );
        }

        if (url.pathname === "/api/counter" && request.method === "POST") {
            this.ctx.storage.sql.exec(
                "UPDATE counter SET value = value + 1 WHERE id = 1"
            );

            const row = this.ctx.storage.sql
                .exec("SELECT value FROM counter WHERE id = 1")
                .toArray()[0];

            return Response.json(
                { value: row.value },
                { headers: { "Cache-Control": "no-store" } }
            );
        }

        return new Response("Method not allowed", {
            status: 405,
            headers: { "Allow": "GET, POST" }
        });
    }
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);

        if (url.pathname === "/api/counter" || url.pathname === "/api/visit") {
            const id = env.COUNTER.idFromName("global-counter");
            const counter = env.COUNTER.get(id);
            return counter.fetch(request);
        }

        return env.ASSETS.fetch(request);
    }
};